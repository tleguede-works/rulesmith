// doctor: what is installed, what is only a warning, and the fresh-clone CLI path.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cli, yes, edit } from './helpers.ts';
import { witness, ready } from './rules-fixture.ts';

test('hook install records the CLI path on a fresh clone', async () => {
  const d = await witness();
  await ready(d);
  fs.rmSync(path.join(d, '.rulesmith', 'local'), { recursive: true, force: true });
  assert.equal((await cli(['hook', 'install'], d)).code, 0);
  const recorded = fs.readFileSync(path.join(d, '.rulesmith', 'local', 'cli'), 'utf8').trim();
  assert.ok(recorded.length > 0);
  assert.ok(fs.existsSync(recorded));
  const r = await cli(['doctor'], d);
  assert.doesNotMatch(r.out, /the CLI path is not recorded/);
});

test('doctor warns instead of failing when the configured tool differs from the installed one', async () => {
  const d = await witness();
  await ready(d);
  assert.equal((await cli(['approve', '--by', 'Owner'], d, yes)).code, 0);
  assert.equal((await cli(['wire', '--tool', 'claude-code'], d)).code, 0);
  edit(d, '.rulesmith/config.yaml', (s) => s.replace('profile: owned', 'profile: owned\ntool: claude-code'));
  assert.equal((await cli(['sync', '--tool', 'opencode'], d)).code, 0);

  const r = await cli(['doctor'], d);
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /WARN.*configured tool is claude-code/);
  assert.match(r.out, /warning\(s\)/);
});

test('doctor --strict turns the same warning into a failure', async () => {
  const d = await witness();
  await ready(d);
  assert.equal((await cli(['approve', '--by', 'Owner'], d, yes)).code, 0);
  assert.equal((await cli(['wire', '--tool', 'claude-code'], d)).code, 0);
  edit(d, '.rulesmith/config.yaml', (s) => s.replace('profile: owned', 'profile: owned\ntool: claude-code'));
  assert.equal((await cli(['sync', '--tool', 'opencode'], d)).code, 0);

  const r = await cli(['doctor', '--strict'], d);
  assert.equal(r.code, 1, r.out + r.err);
  assert.match(`${r.out}${r.err}`, /WARN.*configured tool is claude-code/);
});
