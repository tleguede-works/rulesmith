// `rulesmith exceptions`: what is exempted, why, and whether the approval still covers it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cli, yes, edit } from './helpers.ts';
import { readConfig, writeConfig } from '../cli/core/config.ts';
import { witness, ready, read, put, appendExceptions } from './rules-fixture.ts';

async function gated(): Promise<string> {
  const d = await witness();
  await ready(d);
  assert.equal((await cli(['approve', '--by', 'Owner'], d, yes)).code, 0);
  return d;
}

function addExceptions(d: string): void {
  appendExceptions(d, `exceptions:\n  review:\n    - path: "docs/**"\n      reason: "design export"\n  gates:\n    - gate: no-any\n      path: "src/legacy.ts"\n      reason: "generated legacy file"\n`);
}

test('exceptions lists review and gate exemptions with their source and reason', async () => {
  const d = await gated();
  addExceptions(d);
  edit(d, '.rulesmith/rules/quality-gates.md', (s) => s.replace("    forbid: ': any'", "    forbid: ': any'\n    exclude:\n      - path: \"src/other.ts\"\n        reason: \"generated other file\""));
  assert.equal((await cli(['approve', '--by', 'Owner'], d, yes)).code, 0);

  const r = await cli(['exceptions', '--json'], d);
  assert.equal(r.code, 0, r.out + r.err);
  assert.equal(r.json.data.approved, true);
  assert.equal(r.json.data.rows.filter((row: any) => row.kind !== 'OMISSION').length, 3);
  assert.ok(r.json.data.rows.some((row: any) => row.kind === 'REVIEW' && row.reason === 'design export'));
  assert.ok(r.json.data.rows.some((row: any) => row.kind === 'GATE' && row.gate === 'no-any' && row.source === 'exceptions.gates'));
  assert.ok(r.json.data.rows.some((row: any) => row.kind === 'GATE' && row.gate === 'no-any' && /quality-gates\.md/.test(row.source)));
  assert.equal((await cli(['exceptions', '--check'], d)).code, 0);
});

test('a changed exception invalidates the approval until it is approved again', async () => {
  const d = await gated();
  addExceptions(d);
  assert.equal((await cli(['approve', '--by', 'Owner'], d, yes)).code, 0);
  const cfg = readConfig(d);
  cfg.exceptions!.review = [{ path: 'docs/**', reason: 'design export changed' }];
  writeConfig(d, cfg);
  const stale = await cli(['exceptions', '--check'], d);
  assert.equal(stale.code, 1, stale.out + stale.err);
  assert.match(stale.err, /changed after approval/);
  assert.equal((await cli(['approve', '--by', 'Owner'], d, yes)).code, 0);
  assert.equal((await cli(['exceptions', '--check'], d)).code, 0);
});

test('a broad review exception is refused by the audit and by approve', async () => {
  const d = await gated();
  appendExceptions(d, `exceptions:\n  review:\n    - path: "**/*"\n      reason: "everything"\n`);
  const r = await cli(['exceptions', '--check'], d);
  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.err, /too broad/);
  const a = await cli(['approve', '--by', 'Owner'], d, yes);
  assert.notEqual(a.code, 0);
});

test('a gate exception with no reason or an unknown gate is refused', async () => {
  const d = await gated();
  appendExceptions(d, `exceptions:\n  gates:\n    - gate: no-any\n      path: "src/legacy.ts"\n    - gate: does-not-exist\n      path: "src/other.ts"\n      reason: "nope"\n`);
  const r = await cli(['exceptions', '--check'], d);
  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.err, /needs a reason/);
  assert.match(r.err, /unknown gate/);
});

test('a legacy review_exempt string is a warning, and --strict fails it', async () => {
  const d = await gated();
  edit(d, '.rulesmith/config.yaml', (s) => `${s.trimEnd()}\nreview_exempt: [docs/**]\n`);
  assert.equal((await cli(['approve', '--by', 'Owner'], d, yes)).code, 0);
  assert.equal((await cli(['exceptions', '--check'], d)).code, 0);
  const strict = await cli(['exceptions', '--check', '--strict'], d);
  assert.equal(strict.code, 1, strict.out + strict.err);
  assert.match(strict.err, /has no reason/);
});
