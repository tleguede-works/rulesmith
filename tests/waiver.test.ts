// A waiver is one state, told the same way by waive, status, check, verify and doctor.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cli, yes, edit } from './helpers.ts';
import { witness, ready } from './rules-fixture.ts';

const WAIVER = '.rulesmith/project/rules-waiver.json';
const broken = (d: string): void => edit(d, '.rulesmith/rules/security.md', (s) => s + '\nOwner: {{OWNER}}\n');

test('a waived project is waived everywhere: waive says what it does, status, check and doctor agree', async () => {
  const d = await witness();
  broken(d);
  assert.equal((await cli(['check', '--staged'], d)).code, 1, 'an unwaived project fails its own audit');
  const w = await cli(['waive', '--reason', 'a throwaway prototype'], d, yes);
  assert.equal(w.code, 0, w.out + w.err);
  assert.match(w.out, /skip the audit and the gates/);
  assert.match(w.out, /Each commit still needs a clean review/);
  assert.doesNotMatch(w.out, /Commits may proceed/);

  const s = await cli(['status', '--json'], d);
  assert.equal(s.code, 0, s.out + s.err);
  assert.equal(s.json.data.approval, 'waived');
  assert.equal(s.json.data.waiver.reason, 'a throwaway prototype');
  assert.match(s.json.result, /waived by .* no project rules are enforced/);

  const c = await cli(['check', '--staged'], d);
  assert.equal(c.code, 0, c.out + c.err);

  const doc = await cli(['doctor', '--json'], d);
  const items = doc.json.data.items as { status: string; message: string }[];
  assert.ok(items.some((i) => i.status === 'warn' && /the rule set is waived by/.test(i.message)), items.map((i) => i.message).join('\n'));
  assert.ok(items.some((i) => i.status === 'warn' && /which the waiver by .* lets through/.test(i.message)));
  assert.ok(!items.some((i) => i.status === 'fail' && /rule set|audit/.test(i.message)), items.filter((i) => i.status === 'fail').map((i) => i.message).join('\n'));
});

test('a file that is not a waiver is not read as one', async () => {
  const d = await witness();
  fs.writeFileSync(path.join(d, WAIVER), '{}\n');
  assert.equal((await cli(['status', '--json'], d)).json.data.approval, 'none');
  fs.writeFileSync(path.join(d, WAIVER), '{ not json');
  assert.equal((await cli(['status', '--json'], d)).json.data.approval, 'none');
  fs.writeFileSync(path.join(d, WAIVER), JSON.stringify({ by: 'x', reason: 'short', at: '2026-12-21T00:00:00Z' }));
  assert.equal((await cli(['status', '--json'], d)).json.data.approval, 'none');
});

test('approving the rule set ends the waiver', async () => {
  const d = await witness();
  await ready(d);
  assert.equal((await cli(['waive', '--reason', 'until the rules exist'], d, yes)).code, 0);
  assert.ok(fs.existsSync(path.join(d, WAIVER)));
  const a = await cli(['approve', '--by', 'Owner'], d, yes);
  assert.equal(a.code, 0, a.out + a.err);
  assert.ok(!fs.existsSync(path.join(d, WAIVER)));
  assert.equal((await cli(['status', '--json'], d)).json.data.approval, 'approved');
});
