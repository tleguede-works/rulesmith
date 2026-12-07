// sync (the tool files) and doctor (what is installed).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cli, yes, readyProject } from './helpers.ts';
import { witness, ready, read } from './rules-fixture.ts';

test('sync writes the OpenCode agent, command and guard, and --check reports drift', async () => {
  const d = await readyProject();
  const r = await cli(['sync'], d);
  assert.equal(r.code, 0, r.out + r.err);
  for (const f of ['.opencode/agents/rules-reviewer.md', '.opencode/commands/rules-review.md', '.opencode/plugins/rulesmith-guard.js']) {
    assert.ok(fs.existsSync(path.join(d, f)), `${f} written`);
  }
  const agent = read(d, '.opencode/agents/rules-reviewer.md');
  assert.match(agent, /mode: subagent/);
  assert.match(agent, /edit: deny/);
  const plugin = read(d, '.opencode/plugins/rulesmith-guard.js');
  assert.match(plugin, /id: 'rulesmith\.guard'/);
  assert.match(plugin, /async setup\(ctx\)/);
  assert.match(plugin, /async server\(\)/);
  assert.equal((await cli(['sync', '--check'], d)).code, 0);
  fs.appendFileSync(path.join(d, '.opencode/agents/rules-reviewer.md'), 'drift\n');
  const drift = await cli(['sync', '--check'], d);
  assert.equal(drift.code, 1);
  assert.match(drift.err, /DRIFT/);
});

test('sync --tool claude-code writes the agent, the command and the guard hook, keeping other settings', async () => {
  const d = await readyProject();
  fs.mkdirSync(path.join(d, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(d, '.claude', 'settings.json'), JSON.stringify({ model: 'mine', hooks: {} }));
  const r = await cli(['sync', '--tool', 'claude-code'], d);
  assert.equal(r.code, 0, r.out + r.err);
  assert.ok(fs.existsSync(path.join(d, '.claude', 'agents', 'rules-reviewer.md')));
  const settings = JSON.parse(read(d, '.claude/settings.json'));
  assert.equal(settings.model, 'mine', 'every other key is kept');
  assert.ok(Array.isArray(settings.hooks.PreToolUse));
  assert.equal(settings.hooks.PreToolUse[0].hooks[0].command, 'node');
  assert.match(settings.hooks.PreToolUse[0].hooks[0].args[0], /rulesmith-guard\.mjs$/);
  assert.ok(fs.existsSync(path.join(d, '.claude', 'rulesmith-guard.mjs')), 'the portable wrapper is generated');
  assert.ok(!read(d, '.claude/settings.json').includes(d), 'no absolute project path in the committed settings');
});

test('sync --check reports wiring drift, not only generated files', async () => {
  const d = await readyProject();
  assert.equal((await cli(['sync'], d)).code, 0);
  const j = JSON.parse(read(d, 'opencode.json'));
  j.instructions = [];
  fs.writeFileSync(path.join(d, 'opencode.json'), JSON.stringify(j, null, 2));
  const r = await cli(['sync', '--check'], d);
  assert.equal(r.code, 1);
  assert.match(r.err, /opencode\.json does not load/);
});

test('sync --tool claude-code --check reports a missing @ import', async () => {
  const d = await readyProject();
  assert.equal((await cli(['sync', '--tool', 'claude-code'], d)).code, 0);
  assert.equal((await cli(['sync', '--tool', 'claude-code', '--check'], d)).code, 0);
  fs.writeFileSync(path.join(d, 'CLAUDE.md'), '# no imports\n');
  const r = await cli(['sync', '--tool', 'claude-code', '--check'], d);
  assert.equal(r.code, 1);
  assert.match(r.err, /CLAUDE\.md does not import AGENTS\.md/);
});

test('doctor passes on an approved project and names the first missing piece on a bare one', async () => {
  const d = await witness();
  await ready(d);
  assert.equal((await cli(['sync'], d)).code, 0);
  assert.equal((await cli(['approve', '--by', 'Owner'], d, yes)).code, 0);
  const ok = await cli(['doctor'], d);
  assert.equal(ok.code, 0, ok.out + ok.err);

  const bare = await readyProject();
  const bad = await cli(['doctor'], bare);
  assert.equal(bad.code, 1);
  assert.match(bad.err, /FAIL/);
  assert.match(bad.err, /audit fails/);
});
