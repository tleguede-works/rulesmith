// doctor: what is installed, what is only a warning, and the fresh-clone CLI path.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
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
  assert.match(doc.out + doc.err, /WARN  the rulesmith skill for opencode is different from the copy this CLI ships/);
});

test('init says when it cannot wire a commented opencode.json, and keeps a file it replaces as .bak', async () => {
  const d = makeProject();
  fs.writeFileSync(path.join(d, 'opencode.json'), '{\n  // mine\n  "model": "x",\n}\n');
  fs.mkdirSync(path.join(d, '.opencode', 'agents'), { recursive: true });
  fs.writeFileSync(path.join(d, '.opencode', 'agents', 'rules-reviewer.md'), 'MY OWN REVIEWER\n');
  const r = await cli(['init', '--tool', 'opencode', '--no-input'], d);
  const all = r.out + r.err;
  assert.equal(r.code, 0, all);
  assert.match(all, /WARN  opencode\.json has comments, which a rewrite would lose/);
  assert.match(all, /WARN  \.opencode\/agents\/rules-reviewer\.md existed and was replaced/);
  assert.equal(fs.readFileSync(path.join(d, '.opencode', 'agents', 'rules-reviewer.md.bak'), 'utf8'), 'MY OWN REVIEWER\n');
  assert.match(fs.readFileSync(path.join(d, 'opencode.json'), 'utf8'), /\/\/ mine/);
  // Wired by hand, with the comment kept: the audit reads JSONC.
  fs.writeFileSync(path.join(d, 'opencode.json'), '{\n  // mine\n  "instructions": [".rulesmith/rules/*.md"],\n}\n');
  const s = await cli(['sync', '--check'], d);
  assert.doesNotMatch(s.out + s.err, /opencode\.json/);
});

test('setup --check reports a file the kit does not ship', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rulesmith-home-'));
  const d = makeProject();
  assert.equal((await cliEnv(['setup', '--tool', 'opencode'], d, { RULESMITH_HOME: home })).code, 0);
  fs.writeFileSync(path.join(home, '.config', 'opencode', 'skills', 'rulesmith', 'references', 'extra.md'), 'x\n');
  const r = await cliEnv(['setup', '--check', '--tool', 'opencode'], d, { RULESMITH_HOME: home });
  assert.equal(r.code, 1);
  assert.match(r.out + r.err, /references\/extra\.md \(not in the kit\)/);
});

test('init copies the skill into the project, out of Git; doctor checks it; sync --check does not need it', async () => {
  const d = makeProject();
  assert.equal((await cli(['init', '--tool', 'both', '--no-input'], d)).code, 0);
  for (const dir of ['.opencode/skills/rulesmith', '.claude/skills/rulesmith']) {
    assert.ok(fs.existsSync(path.join(d, dir, 'SKILL.md')), dir);
    const ignored = spawnSync('git', ['check-ignore', '-q', `${dir}/SKILL.md`], { cwd: d });
    assert.equal(ignored.status, 0, `${dir} is ignored by Git`);
  }
  let doc = await cli(['doctor'], d);
  assert.match(doc.out + doc.err, /PASS  the project's copy of the rulesmith skill is current \(\.opencode\/skills\/rulesmith\)/);
  fs.appendFileSync(path.join(d, '.claude', 'skills', 'rulesmith', 'SKILL.md'), '\nedited\n');
  doc = await cli(['doctor'], d);
  assert.match(doc.out + doc.err, /WARN  the project's copy of the rulesmith skill \(\.claude\/skills\/rulesmith\) is different/);
  // A fresh clone has no copy (it is ignored): the CI's sync --check must still pass.
  fs.rmSync(path.join(d, '.opencode', 'skills'), { recursive: true });
  fs.rmSync(path.join(d, '.claude', 'skills'), { recursive: true });
  assert.equal((await cli(['sync', '--check'], d)).code, 0);
});
