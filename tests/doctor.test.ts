// doctor: what is installed, what is only a warning, and the fresh-clone CLI path.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { cli, cliEnv, yes, edit, makeProject } from './helpers.ts';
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

test('doctor fails when only the other tool has a reviewer agent: the configured tool never reads it', async () => {
  const d = await witness();
  await ready(d);
  assert.equal((await cli(['approve', '--by', 'Owner'], d, yes)).code, 0);
  assert.equal((await cli(['wire', '--tool', 'claude-code'], d)).code, 0);
  edit(d, '.rulesmith/config.yaml', (s) => s.replace('profile: owned', 'profile: owned\ntool: claude-code'));
  fs.rmSync(path.join(d, '.claude', 'agents'), { recursive: true, force: true });
  assert.equal((await cli(['sync', '--tool', 'opencode'], d)).code, 0);

  const r = await cli(['doctor'], d);
  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.out + r.err, /FAIL.*claude-code reviewer agent is missing.*only the opencode one is installed/);
});

test('init installs the configured tool files, so doctor finds the reviewer without a second init', async () => {
  const d = makeProject();
  assert.equal((await cli(['init', '--tool', 'opencode', '--no-input'], d)).code, 0);
  for (const f of ['.opencode/agents/rules-reviewer.md', '.opencode/commands/rules-review.md', '.opencode/plugins/rulesmith-guard.js']) assert.ok(fs.existsSync(path.join(d, f)), f);
  assert.ok(!fs.existsSync(path.join(d, '.claude')));
  const r = await cli(['doctor'], d);
  const all = r.out + r.err;
  assert.match(all, /PASS  the opencode generated files and wiring are current/);
  assert.doesNotMatch(all, /reviewer agent/);
  assert.match(fs.readFileSync(path.join(d, '.opencode/commands/rules-review.md'), 'utf8'), /^agent: rules-reviewer$/m);
});

test('setup installs the skill for each tool, --check finds a stale copy, and doctor reports it', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rulesmith-home-'));
  const d = makeProject();
  const env = { RULESMITH_HOME: home };
  assert.equal((await cliEnv(['setup', '--check'], d, env)).code, 1);
  const s = await cliEnv(['setup'], d, env);
  assert.equal(s.code, 0, s.out + s.err);
  const oc = path.join(home, '.config', 'opencode', 'skills', 'rulesmith');
  assert.ok(fs.existsSync(path.join(oc, 'SKILL.md')));
  assert.ok(fs.existsSync(path.join(oc, 'templates', 'core', 'security.md')));
  assert.ok(fs.existsSync(path.join(home, '.claude', 'skills', 'rulesmith', 'SKILL.md')));
  assert.equal((await cliEnv(['setup', '--check'], d, env)).code, 0);
  fs.appendFileSync(path.join(oc, 'SKILL.md'), '\nold\n');
  const drift = await cliEnv(['setup', '--check', '--tool', 'opencode'], d, env);
  assert.match(drift.out + drift.err, /DRIFT opencode.*SKILL\.md/);
  assert.equal((await cli(['init', '--no-input'], d)).code, 0);
  const doc = await cliEnv(['doctor'], d, env);
  assert.match(doc.out + doc.err, /WARN  the rulesmith skill for opencode is older than this CLI/);
});
