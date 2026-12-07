// The reviewer's verdict: validated against the diff, bound to the tree, worst-of per reviewer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cli, yes } from './helpers.ts';
import { witness, ready, put, read } from './rules-fixture.ts';

async function gated(): Promise<string> {
  const d = await witness();
  await ready(d);
  assert.equal((await cli(['approve', '--by', 'Owner'], d, yes)).code, 0);
  return d;
}

async function staged(d: string, content = 'export const x: number = 1;\n'): Promise<void> {
  const { execFileSync } = await import('node:child_process');
  put(d, 'src/app.ts', content);
  execFileSync('git', ['add', 'src/app.ts'], { cwd: d });
}

const submit = (d: string, json: unknown) => cli(['review', 'submit', '--staged'], d, undefined, JSON.stringify(json));

test('a finding on a file that is not in the diff is refused', async () => {
  const d = await gated();
  await staged(d);
  const r = await submit(d, { reviewer: 'rules-reviewer', findings: [{ file: 'src/other.ts', line: 1, severity: 'blocking', rule: 'quality-gates.md §Limits', message: 'x' }], areas_read: [{ file: 'src/app.ts', lines: '1-1' }] });
  assert.equal(r.code, 1);
  assert.match(r.err, /is not in the diff under review/);
});

test('a finding whose line is outside the file is refused', async () => {
  const d = await gated();
  await staged(d);
  const r = await submit(d, { reviewer: 'rules-reviewer', findings: [{ file: 'src/app.ts', line: 99, severity: 'blocking', rule: 'quality-gates.md §Limits', message: 'x' }], areas_read: [{ file: 'src/app.ts', lines: '1-1' }] });
  assert.equal(r.code, 1);
  assert.match(r.err, /line 99 is outside/);
});

test('a finding whose rule section does not exist is refused', async () => {
  const d = await gated();
  await staged(d);
  const r = await submit(d, { reviewer: 'rules-reviewer', findings: [{ file: 'src/app.ts', line: 1, severity: 'blocking', rule: 'quality-gates.md §Ghost', message: 'x' }], areas_read: [{ file: 'src/app.ts', lines: '1-1' }] });
  assert.equal(r.code, 1);
  assert.match(r.err, /has no section/);
});

test('a review that leaves a changed file unread is incomplete and fails', async () => {
  const d = await gated();
  const { execFileSync } = await import('node:child_process');
  await staged(d);
  put(d, 'src/util.ts', 'export const y = 2;\n');
  execFileSync('git', ['add', 'src/util.ts'], { cwd: d });
  const r = await submit(d, { reviewer: 'rules-reviewer', findings: [], areas_read: [{ file: 'src/app.ts', lines: '1-1' }] });
  assert.equal(r.code, 1);
  assert.match(r.err, /not read: src\/util\.ts/);
});

test('a blocking finding fails the review and blocks the gate', async () => {
  const d = await gated();
  await staged(d);
  const r = await submit(d, { reviewer: 'rules-reviewer', findings: [{ file: 'src/app.ts', line: 1, severity: 'blocking', rule: 'quality-gates.md §Limits', message: 'the ceiling is 80' }], areas_read: [{ file: 'src/app.ts', lines: '1-1' }] });
  assert.equal(r.code, 1);
  assert.match(r.err, /blocking/);
  const c = await cli(['check', '--staged'], d);
  assert.equal(c.code, 4);
  assert.match(c.err, /the review of this tree is blocking/);
});

test('a clean review by one reviewer does not erase an earlier blocking one', async () => {
  const d = await gated();
  await staged(d);
  await submit(d, { reviewer: 'reviewer-a', findings: [{ file: 'src/app.ts', line: 1, severity: 'blocking', rule: 'quality-gates.md §Limits', message: 'no' }], areas_read: [{ file: 'src/app.ts', lines: '1-1' }] });
  await submit(d, { reviewer: 'reviewer-b', findings: [], areas_read: [{ file: 'src/app.ts', lines: '1-1' }] });
  const c = await cli(['check', '--staged'], d);
  assert.equal(c.code, 4, 'the worst standing result wins');
  assert.match(c.err, /blocking/);
});

test('an unreadable file declared by the reviewer is a blocked review, not a clean one', async () => {
  const d = await gated();
  await staged(d);
  const r = await submit(d, { reviewer: 'rules-reviewer', findings: [], areas_read: [], unreadable_without: ['src/app.ts'] });
  assert.equal(r.code, 1);
  assert.match(r.err, /blocked/);
});

test('review context prints the rule files, the patch and the tree hash the record will bind to', async () => {
  const d = await gated();
  await staged(d);
  const r = await cli(['review', 'context', '--staged'], d);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /quality-gates\.md/);
  assert.match(r.out, /Tree hash: [0-9a-f]{40}/);
  assert.match(r.out, /export const x: number = 1/);
  assert.match(r.out, /rulesmith review submit --staged/);
});

test('a config exemption keeps generated files out of the review, and the record still binds to the whole tree', async () => {
  const d = await gated();
  const cfg = read(d, '.rulesmith/config.yaml');
  put(d, '.rulesmith/config.yaml', `${cfg.trimEnd()}\nreview_exempt: [docs/**]\n`);
  assert.equal((await cli(['approve', '--by', 'Owner'], d, yes)).code, 0, 'the exception is approved with the rule set');
  const { execFileSync } = await import('node:child_process');
  put(d, 'docs/design/screen.html', '<html></html>\n');
  put(d, 'src/app.ts', 'export const x: number = 1;\n');
  execFileSync('git', ['add', 'src/app.ts', 'docs/design/screen.html'], { cwd: d });

  const ctx = await cli(['review', 'context', '--staged'], d);
  assert.equal(ctx.code, 0, ctx.err);
  assert.match(ctx.out, /exempt from review/);
  assert.doesNotMatch(ctx.out, /<html><\/html>/, 'the exempt file content is not in the bundle');

  const r = await submit(d, { reviewer: 'rules-reviewer', findings: [], areas_read: [{ file: 'src/app.ts', lines: '1-1' }] });
  assert.equal(r.code, 0, r.out + r.err);
  assert.equal((await cli(['check', '--staged'], d)).code, 0);

  put(d, 'docs/design/screen.html', '<html><body>changed</body></html>\n');
  execFileSync('git', ['add', 'docs/design/screen.html'], { cwd: d });
  assert.equal((await cli(['check', '--staged'], d)).code, 4, 'the record binds to the whole tree, exempt files included');
});

test('a change whose files are all review-exempt can be recorded clean', async () => {
  const d = await gated();
  const cfg = read(d, '.rulesmith/config.yaml');
  put(d, '.rulesmith/config.yaml', `${cfg.trimEnd()}\nreview_exempt: [docs/**]\n`);
  assert.equal((await cli(['approve', '--by', 'Owner'], d, yes)).code, 0, 'the exception is approved with the rule set');
  put(d, 'docs/design/screen.html', '<html></html>\n');
  const { execFileSync } = await import('node:child_process');
  execFileSync('git', ['add', 'docs/design/screen.html'], { cwd: d });

  const ctx = await cli(['review', 'context', '--staged'], d);
  assert.equal(ctx.code, 0, ctx.out + ctx.err);
  assert.match(ctx.out, /Every changed file is exempt from review/);

  const r = await submit(d, { reviewer: 'rules-reviewer', findings: [], areas_read: [], unreadable_without: [] });
  assert.equal(r.code, 0, r.out + r.err);
  const ok = await cli(['check', '--staged'], d);
  assert.equal(ok.code, 0, ok.out + ok.err);
});

test('a deleted file is read from its old content and acknowledged with lines 0', async () => {
  const d = await gated();
  const { execFileSync } = await import('node:child_process');
  execFileSync('git', ['rm', 'src/app.ts'], { cwd: d });

  const ctx = await cli(['review', 'context', '--staged'], d);
  assert.equal(ctx.code, 0, ctx.out + ctx.err);
  assert.match(ctx.out, /src\/app\.ts \(deleted\)/);
  assert.match(ctx.out, /export const x = 1/);

  const r = await submit(d, { reviewer: 'rules-reviewer', findings: [], areas_read: [{ file: 'src/app.ts', lines: '0' }] });
  assert.equal(r.code, 0, r.out + r.err);
  const ok = await cli(['check', '--staged'], d);
  assert.equal(ok.code, 0, ok.out + ok.err);
});
