// The Git hooks: install, refuse a foreign hook, and the real commit path through the gate.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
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
  assert.equal((await cli(['hook', 'uninstall'], d)).code, 4, 'an agent cannot remove the gate');
  assert.ok(fs.existsSync(path.join(d, '.git', 'hooks', 'pre-commit')));
  assert.equal((await cli(['hook', 'uninstall'], d, yes)).code, 0);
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
  const r = await cli(['verify', '--base', 'HEAD'], d);
  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.err, /generated tool files or wiring drift/);
});

/** A commit that carries a well-formed trailer for its own tree, as a hook would write it. */
function trailered(d: string, message: string): void {
  const tree = gitRun(d, ['write-tree']).out.trim().slice(0, 12);
  const r = gitRun(d, ['commit', '-q', '--no-verify', '-m', message, '-m', `Rulesmith-Reviewed: rules-reviewer ${tree}`]);
  assert.equal(r.code, 0, r.out);
}

test('verify fails, never passes empty, when the base is not in the clone', async () => {
  const d = await gated();
  const r = await cli(['verify', '--base', 'origin/does-not-exist'], d);
  assert.equal(r.code, 3, r.out + r.err);
  assert.match(r.err, /E-BASE-UNKNOWN/);
  assert.equal((await cli(['check', '--range', '--base', 'nope'], d)).code, 3);
});

test('the gates read the diff in a neutral mode: a -diff attribute, a NUL byte or a colour setting hides nothing', async () => {
  const d = await gated();
  put(d, '.gitattributes', '*.ts -diff\n');
  put(d, 'src/app.ts', 'export const x: any = 1; // \u0000\n');
  gitRun(d, ['add', '.gitattributes', 'src/app.ts']);
  trailered(d, 'feat: hidden');
  gitRun(d, ['config', 'color.diff', 'always']);
  gitRun(d, ['config', 'diff.mnemonicPrefix', 'true']);
  const r = await cli(['verify', '--base', 'HEAD~1'], d);
  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.err, /no-any/);
});

test('verify accepts a clean merge and refuses a merge that adds content of its own', async () => {
  const d = await gated();
  const base = gitRun(d, ['rev-parse', 'HEAD']).out.trim();
  const main = gitRun(d, ['rev-parse', '--abbrev-ref', 'HEAD']).out.trim();
  gitRun(d, ['checkout', '-q', '-b', 'side']);
  put(d, 'src/side.ts', 'export const side = 1;\n');
  gitRun(d, ['add', 'src/side.ts']);
  trailered(d, 'feat: side');
  gitRun(d, ['checkout', '-q', main]);
  put(d, 'src/main.ts', 'export const main = 1;\n');
  gitRun(d, ['add', 'src/main.ts']);
  trailered(d, 'feat: main');

  assert.equal(gitRun(d, ['merge', '-q', '--no-ff', '--no-verify', '-m', 'merge side', 'side']).code, 0);
  const clean = await cli(['verify', '--base', base], d);
  assert.equal(clean.code, 0, clean.out + clean.err);

  gitRun(d, ['reset', '-q', '--hard', 'HEAD~1']);
  assert.equal(gitRun(d, ['merge', '-q', '--no-ff', '--no-commit', 'side']).code, 0);
  put(d, 'src/evil.ts', 'export const evil = 1;\n');
  gitRun(d, ['add', 'src/evil.ts']);
  assert.equal(gitRun(d, ['commit', '-q', '--no-verify', '-m', 'merge side']).code, 0);
  const evil = await cli(['verify', '--base', base], d);
  assert.equal(evil.code, 1, evil.out + evil.err);
  assert.match(evil.err, /a merge that adds content of its own/);
});

test('baseline never overwrites a recorded reference without the owner', async () => {
  const d = await gated();
  assert.equal((await cli(['baseline'], d)).code, 0);
  const again = await cli(['baseline'], d);
  assert.equal(again.code, 4, again.out + again.err);
  assert.match(again.out + again.err, /not overwritten/);
});

/** A commit signed with an SSH key, carrying the trailer for its own tree. */
function signed(d: string, key: string, message: string): void {
  const tree = gitRun(d, ['write-tree']).out.trim().slice(0, 12);
  const r = gitRun(d, ['-c', 'gpg.format=ssh', '-c', `user.signingkey=${key}`, 'commit', '-q', '-S', '--no-verify', '-m', message, '-m', `Rulesmith-Reviewed: rules-reviewer ${tree}`]);
  assert.equal(r.code, 0, r.out);
}

test('verify --signers: the approval commit is signed by a key the base lists, not one the branch added', async (t) => {
  if (spawnSync('ssh-keygen', ['-?'], { encoding: 'utf8' }).error) { t.skip('ssh-keygen is not available'); return; }
  const d = await gated();
  const keys = fs.mkdtempSync(path.join(os.tmpdir(), 'rulesmith-keys-'));
  for (const k of ['owner', 'intruder']) assert.equal(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', k, '-f', path.join(keys, k)]).status, 0);
  const line = (k: string) => `test@example.com namespaces="git" ${fs.readFileSync(path.join(keys, `${k}.pub`), 'utf8').trim()}\n`;
  put(d, '.github/allowed_signers', line('owner'));
  gitRun(d, ['add', '.github/allowed_signers']);
  assert.equal(gitRun(d, ['commit', '-q', '--no-verify', '-m', 'chore: allowed signers']).code, 0);
  const base = gitRun(d, ['rev-parse', 'HEAD']).out.trim();
  const verify = () => cli(['verify', '--base', base, '--signers', '.github/allowed_signers'], d);

  gitRun(d, ['add', '-A']);
  trailered(d, 'docs(rules): approve the rule set');
  const unsigned = await verify();
  assert.equal(unsigned.code, 1, unsigned.out + unsigned.err);
  assert.match(unsigned.err, /approved the rule set is not signed/);

  assert.equal((await cli(['approve', '--by', 'Owner Two'], d, yes)).code, 0);
  gitRun(d, ['add', '-A']);
  signed(d, path.join(keys, 'owner.pub'), 'docs(rules): approve the rule set, signed');
  const good = await verify();
  assert.equal(good.code, 0, good.out + good.err);
  assert.match(good.out, /the approval is signed by test@example\.com/);

  edit(d, '.github/allowed_signers', (s) => s + line('intruder'));
  assert.equal((await cli(['approve', '--by', 'Someone Else'], d, yes)).code, 0);
  gitRun(d, ['add', '-A']);
  signed(d, path.join(keys, 'intruder.pub'), 'docs(rules): approve with my own key');
  const forged = await verify();
  assert.equal(forged.code, 1, forged.out + forged.err);
  assert.match(forged.err, /not in the allowed signers/);

  const noBase = await cli(['verify', '--signers', '.github/allowed_signers'], d);
  assert.equal(noBase.code, 2, noBase.out + noBase.err);
  fs.rmSync(keys, { recursive: true, force: true });
});

test('verify --review runs the reviewer in CI and judges its verdict like review submit', async () => {
  const d = await gated();
  const { execFileSync } = await import('node:child_process');
  put(d, 'src/app.ts', 'export const x: number = 1;\n');
  execFileSync('git', ['add', 'src/app.ts'], { cwd: d });
  await cli(['review', 'submit', '--staged'], d, undefined, JSON.stringify({ reviewer: 'rules-reviewer', findings: [], areas_read: [{ file: 'src/app.ts', lines: '1-1' }] }));
  assert.equal(gitRun(d, ['commit', '-m', 'feat: a change']).code, 0);

  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'rulesmith-ci-reviewer-'));
  const reviewer = (name: string, verdict: object): string => {
    const f = path.join(bin, `${name}.mjs`);
    // The bundle arrives on standard input; the verdict may sit in prose around a json block.
    fs.writeFileSync(f, `let s='';process.stdin.on('data',c=>s+=c).on('end',()=>{if(!s.includes('src/app.ts'))process.exit(3);console.log('Review done.\\n\`\`\`json\\n'+${JSON.stringify(JSON.stringify(verdict))}+'\\n\`\`\`');});`);
    return `node "${f}"`;
  };
  const clean = await cli(['verify', '--base', 'HEAD~1', '--review', reviewer('clean', { reviewer: 'ci', findings: [], areas_read: [{ file: 'src/app.ts', lines: '1-1' }] })], d);
  assert.equal(clean.code, 0, clean.out + clean.err);
  assert.match(clean.out, /the CI review is clean/);

  const blocking = await cli(['verify', '--base', 'HEAD~1', '--review', reviewer('blocking', { reviewer: 'ci', findings: [{ file: 'src/app.ts', line: 1, severity: 'blocking', rule: 'security.md §Secrets', message: 'a secret' }], areas_read: [{ file: 'src/app.ts', lines: '1-1' }] })], d);
  assert.equal(blocking.code, 1);
  assert.match(blocking.err, /review: src\/app\.ts:1 security\.md §Secrets: a secret/);

  const unread = await cli(['verify', '--base', 'HEAD~1', '--review', reviewer('unread', { reviewer: 'ci', findings: [], areas_read: [] })], d);
  assert.equal(unread.code, 1);
  assert.match(unread.err, /the CI review is not valid: areas_read/);

  const broken = await cli(['verify', '--base', 'HEAD~1', '--review', 'node -e "process.exit(5)"'], d);
  assert.equal(broken.code, 1);
  assert.match(broken.err, /the reviewer command failed \(exit 5\)/);
});

test('a reviewer output with two JSON verdicts is refused, and a crash names its cause, not the Node version', async () => {
  const { reviewJsonIn } = await import('../cli/commands/review.ts');
  const { stderrCause } = await import('../cli/commands/verify.ts');
  const two = 'Done.\n```json\n{"reviewer":"ci","findings":[{"severity":"blocking"}]}\n```\nAlso:\n```json\n{"reviewer":"ci","findings":[]}\n```\n';
  assert.match(reviewJsonIn(two).error ?? '', /2 JSON verdicts/);
  assert.equal(reviewJsonIn('```json\n{"reviewer":"ci","findings":[]}\n```').input?.reviewer, 'ci');
  assert.equal(stderrCause('file:///x.mjs:1\nthrow new Error("ANTHROPIC_API_KEY is not set")\n^\n\nError: ANTHROPIC_API_KEY is not set\n    at file:///x.mjs:1:7\n\nNode.js v22.21.1\n'), ': Error: ANTHROPIC_API_KEY is not set');
});

import { shimBody } from '../cli/core/hooks.ts';
import { exceptionsHash } from '../cli/core/config.ts';
test('a pre-push shim verifies the pushed range and passes the CLI exit code through', () => {
  const body = shimBody('pre-push', 'owned');
  assert.match(body, /verify --base "\$base"/);
  assert.match(body, /exit \$RC/);
  assert.match(body, /Commit blocked/);
  assert.match(shimBody('pre-push', 'guest'), /skipped \(guest profile\)/);
});

test('switching the profile changes the approval hash, and the owned default leaves it unchanged', () => {
  const base = { profile: 'owned' } as never;
  assert.notEqual(exceptionsHash(base), exceptionsHash({ profile: 'guest' } as never));
  assert.equal(exceptionsHash(base), exceptionsHash({} as never));
});
