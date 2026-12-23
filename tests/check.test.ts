// The commit gate: audit, then the gates on the staged diff, then the review record bound to the tree.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cli, yes, edit } from './helpers.ts';
import { witness, ready, put, appendExceptions } from './rules-fixture.ts';

const APPROVE = ['approve', '--by', 'Owner'];

/** A project whose rule set is approved and ready for a commit. */
async function gated(): Promise<string> {
  const d = await witness();
  await ready(d);
  const a = await cli(APPROVE, d, yes);
  assert.equal(a.code, 0, `${a.out}${a.err}`);
  return d;
}

const review = (d: string, json: unknown) => cli(['review', 'submit', '--staged'], d, undefined, JSON.stringify(json));

test('the gate blocks a staged ": any" before the review is even considered', async () => {
  const d = await gated();
  put(d, 'src/app.ts', 'export const x: any = 1;\n');
  const { execFileSync } = await import('node:child_process');
  execFileSync('git', ['add', 'src/app.ts'], { cwd: d });
  const r = await cli(['check', '--staged'], d);
  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.err, /no-any/);
  assert.match(r.err, /quality-gates\.md §Limits/);
  // The blocked agent reads what to change, not only what matched.
  assert.match(r.err, /fix: type the value, or take unknown and narrow it/);
});

test('a clean tree with a clean review passes the gate', async () => {
  const d = await gated();
  const { execFileSync } = await import('node:child_process');
  put(d, 'src/app.ts', 'export const x: number = 1;\n');
  execFileSync('git', ['add', 'src/app.ts'], { cwd: d });
  const blocked = await cli(['check', '--staged'], d);
  assert.equal(blocked.code, 4, 'no review record yet');
  assert.match(blocked.err, /review context --staged/);
  const submitted = await review(d, { reviewer: 'rules-reviewer', findings: [], areas_read: [{ file: 'src/app.ts', lines: '1-1' }] });
  assert.equal(submitted.code, 0, submitted.out + submitted.err);
  const ok = await cli(['check', '--staged'], d);
  assert.equal(ok.code, 0, ok.out + ok.err);
  assert.match(ok.out, /reviewed clean by rules-reviewer/);
});

test('editing a file after the review invalidates the record: the tree hash changed', async () => {
  const d = await gated();
  const { execFileSync } = await import('node:child_process');
  put(d, 'src/app.ts', 'export const x: number = 1;\n');
  execFileSync('git', ['add', 'src/app.ts'], { cwd: d });
  await review(d, { reviewer: 'rules-reviewer', findings: [], areas_read: [{ file: 'src/app.ts', lines: '1-1' }] });
  assert.equal((await cli(['check', '--staged'], d)).code, 0);
  put(d, 'src/app.ts', 'export const x: number = 2;\n');
  execFileSync('git', ['add', 'src/app.ts'], { cwd: d });
  const again = await cli(['check', '--staged'], d);
  assert.equal(again.code, 4, 'a new tree needs a new review');
});

test('nothing staged is a no-op, not a failure', async () => {
  const d = await gated();
  const r = await cli(['check', '--staged'], d);
  assert.equal(r.code, 0);
  assert.match(r.out, /nothing is staged/);
});

test('a rule file changed after approval blocks the gate with exit 4', async () => {
  const d = await gated();
  edit(d, '.rulesmith/rules/security.md', (s) => s + '\nNever log a token.\n');
  const r = await cli(['check', '--staged'], d);
  assert.equal(r.code, 4, r.out + r.err);
  assert.match(r.err, /changed after approval/);
});

test('a warn gate prints and passes; --strict fails it', async () => {
  const d = await gated();
  edit(d, '.rulesmith/rules/quality-gates.md', (s) => s.replace('    forbid: \': any\'', '    forbid: \': any\'\n    severity: warn\n    reason: legacy code migrates over time'));
  // the rule set changed: re-approve so the gate can run
  assert.equal((await cli(APPROVE, d, yes)).code, 0);
  const { execFileSync } = await import('node:child_process');
  put(d, 'src/app.ts', 'export const x: any = 1;\n');
  execFileSync('git', ['add', 'src/app.ts'], { cwd: d });
  await review(d, { reviewer: 'rules-reviewer', findings: [], areas_read: [{ file: 'src/app.ts', lines: '1-1' }] });
  const relaxed = await cli(['check', '--staged'], d);
  assert.equal(relaxed.code, 0, relaxed.out + relaxed.err);
  assert.match(relaxed.out, /WARN/);
  const strict = await cli(['check', '--staged', '--strict'], d);
  assert.equal(strict.code, 1);
});

test('check --range runs the gates over a branch and needs no review record', async () => {
  const d = await gated();
  const { execFileSync } = await import('node:child_process');
  put(d, 'src/app.ts', 'export const x: any = 1;\n');
  execFileSync('git', ['add', 'src/app.ts'], { cwd: d });
  execFileSync('git', ['commit', '-qm', 'wip', '--no-verify'], { cwd: d });
  const r = await cli(['check', '--range', '--base', 'HEAD~1'], d);
  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.err, /no-any/);
});

test('a gate exclude and a config exception skip only the named gate, and are reported', async () => {
  const d = await gated();
  edit(d, '.rulesmith/rules/quality-gates.md', (s) => s.replace("    forbid: ': any'", "    forbid: ': any'\n    exclude:\n      - path: \"src/legacy.ts\"\n        reason: \"generated legacy file\""));
  appendExceptions(d, `exceptions:\n  gates:\n    - gate: no-any\n      path: "src/legacy.ts"\n      reason: "generated legacy file"\n`);
  assert.equal((await cli(APPROVE, d, yes)).code, 0);
  const { execFileSync } = await import('node:child_process');
  put(d, 'src/legacy.ts', 'export const y: any = 1;\n');
  put(d, 'src/app.ts', 'export const x: number = 1;\n');
  execFileSync('git', ['add', 'src/legacy.ts', 'src/app.ts'], { cwd: d });

  const blocked = await cli(['check', '--staged'], d);
  assert.equal(blocked.code, 4, blocked.out + blocked.err);
  assert.match(`${blocked.out}${blocked.err}`, /EXEMPT/);
  assert.match(`${blocked.out}${blocked.err}`, /src\/legacy\.ts/);

  const submitted = await review(d, { reviewer: 'rules-reviewer', findings: [], areas_read: [{ file: 'src/legacy.ts', lines: '1-1' }, { file: 'src/app.ts', lines: '1-1' }] });
  assert.equal(submitted.code, 0, submitted.out + submitted.err);
  const ok = await cli(['check', '--staged'], d);
  assert.equal(ok.code, 0, ok.out + ok.err);
  assert.match(ok.out, /exempt file/);
});

test('check --range with no base reads the whole history: the empty tree comes from Git, never a constant', async () => {
  const d = await gated();
  const { execFileSync } = await import('node:child_process');
  put(d, 'src/app.ts', 'export const x: any = 1;\n');
  execFileSync('git', ['add', '-A'], { cwd: d });
  execFileSync('git', ['commit', '-qm', 'wip', '--no-verify'], { cwd: d });
  const r = await cli(['check', '--range'], d);
  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.err, /no-any/);
});

import { importsModule, runGates } from '../cli/core/check.ts';
test('an import split over two lines is read as one', () => {
  const gate = { id: 'g', rule: 'x.md §y', on: 'src/**/*.ts', severity: 'blocking', kind: 'forbid-import', arg: 'lodash', file: 'x.md', line: 1, exclude: [] } as never;
  const diff = { scope: 'staged', files: [{ path: 'src/a.ts', status: 'A' }], added: new Map([['src/a.ts', [{ line: 1, text: 'import {' }, { line: 2, text: '  a } from' }, { line: 3, text: "  'lodash';" }]]]) } as never;
  assert.equal(importsModule("  'lodash';", 'lodash'), false);
  assert.equal(runGates([gate], diff, '.').violations.length, 1);
});
