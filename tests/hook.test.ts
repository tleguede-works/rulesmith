// The Git hooks: install, refuse a foreign hook, and the real commit path through the gate.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cli, yes, makeProject, gitRun, readyProject, edit } from './helpers.ts';
import { witness, ready, put, read } from './rules-fixture.ts';

async function gated(): Promise<string> {
  const d = await witness();
  await ready(d);
  assert.equal((await cli(['approve', '--by', 'Owner'], d, yes)).code, 0);
  return d;
}

test('hook status reports the two hooks installed and intact', async () => {
  const d = await readyProject();
  const r = await cli(['hook', 'status'], d);
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /pre-commit/);
  assert.match(r.out, /commit-msg/);
});

test('hook install refuses a foreign hook and --force keeps it as .bak', async () => {
  const d = makeProject();
  await cli(['init'], d);
  await cli(['init', '--confirm'], d, yes);
  fs.writeFileSync(path.join(d, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\necho custom\n');
  const refused = await cli(['hook', 'install'], d);
  assert.equal(refused.code, 2);
  assert.match(refused.err, /E-HOOK-FOREIGN/);
  const forced = await cli(['hook', 'install', '--force'], d);
  assert.equal(forced.code, 0, forced.out + forced.err);
  assert.ok(fs.existsSync(path.join(d, '.git', 'hooks', 'pre-commit.bak')));
});

test('hook uninstall removes only its own hooks', async () => {
  const d = await readyProject();
  assert.equal((await cli(['hook', 'uninstall'], d)).code, 0);
  assert.ok(!fs.existsSync(path.join(d, '.git', 'hooks', 'pre-commit')));
  const status = await cli(['hook', 'status'], d);
  assert.equal(status.code, 1);
});

test('a real commit is blocked until a reviewer read the staged tree, then it carries its trailer', async () => {
  const d = await gated();
  const { execFileSync } = await import('node:child_process');
  put(d, 'src/app.ts', 'export const x: number = 1;\n');
  execFileSync('git', ['add', 'src/app.ts'], { cwd: d });

  const blocked = gitRun(d, ['commit', '-m', 'feat: a change']);
  assert.notEqual(blocked.code, 0, blocked.out);
  assert.match(blocked.out, /review context --staged/);

  const submitted = await cli(['review', 'submit', '--staged'], d, undefined, JSON.stringify({ reviewer: 'rules-reviewer', findings: [], areas_read: [{ file: 'src/app.ts', lines: '1-1' }] }));
  assert.equal(submitted.code, 0, submitted.out + submitted.err);

  const committed = gitRun(d, ['commit', '-m', 'feat: a change']);
  assert.equal(committed.code, 0, committed.out);
  const message = gitRun(d, ['log', '-1', '--format=%B']).out;
  assert.match(message, /^Rulesmith-Reviewed: rules-reviewer [0-9a-f]{12}$/m);
});

test('a commit that skips the hook fails verify: no trailer, and the gate sees the range', async () => {
  const d = await gated();
  const { execFileSync } = await import('node:child_process');
  put(d, 'src/app.ts', 'export const x: number = 1;\n');
  execFileSync('git', ['add', 'src/app.ts'], { cwd: d });
  const skipped = gitRun(d, ['commit', '-m', 'chore: bypass', '--no-verify']);
  assert.equal(skipped.code, 0, skipped.out);
  const r = await cli(['verify', '--base', 'HEAD~1'], d);
  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.err, /no Rulesmith-Reviewed trailer/);
});

test('verify passes on a branch whose commit carries its trailer and whose gates pass', async () => {
  const d = await gated();
  const { execFileSync } = await import('node:child_process');
  put(d, 'src/app.ts', 'export const x: number = 1;\n');
  execFileSync('git', ['add', 'src/app.ts'], { cwd: d });
  await cli(['review', 'submit', '--staged'], d, undefined, JSON.stringify({ reviewer: 'rules-reviewer', findings: [], areas_read: [{ file: 'src/app.ts', lines: '1-1' }] }));
  assert.equal(gitRun(d, ['commit', '-m', 'feat: a change']).code, 0);
  const r = await cli(['verify', '--base', 'HEAD~1'], d);
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /carry their trailer/);
});

test('the shim points at the recorded CLI path and carries its generated hash', async () => {
  const d = await readyProject();
  const text = read(d, '.git/hooks/pre-commit');
  assert.match(text, /# rulesmith:generated hash=sha256:[0-9a-f]{64}/);
  assert.match(text, /check --staged --hook/);
  const commitMsg = read(d, '.git/hooks/commit-msg');
  assert.match(commitMsg, /check --commit-msg "\$1"/);
});

test('verify refuses a trailer whose hash is not the commit tree', async () => {
  const d = await gated();
  const { execFileSync } = await import('node:child_process');
  put(d, 'src/app.ts', 'export const x: number = 2;\n');
  execFileSync('git', ['add', 'src/app.ts'], { cwd: d });
  execFileSync('git', ['commit', '-qm', 'feat: forged\n\nRulesmith-Reviewed: rules-reviewer 000000000000', '--no-verify'], { cwd: d });
  const r = await cli(['verify', '--base', 'HEAD~1'], d);
  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.err, /does not match the commit tree/);
});

test('verify refuses a generated reviewer that drifted from the kit', async () => {
  const d = await gated();
  edit(d, '.opencode/agents/rules-reviewer.md', (s) => `${s}drift\n`);
  const r = await cli(['verify', '--base', 'HEAD~1'], d);
  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.err, /generated tool files or wiring drift/);
});
