// Path-scoped rule files: a `paths:` front matter keeps a rule out of every session and loads it with its files, in
// Claude Code (.claude/rules/ copies) and in OpenCode (listed instructions plus the rules plugin).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { cli, cliEnv } from './helpers.ts';
import { witness, ready, put, read } from './rules-fixture.ts';
import { readConfig, writeConfig } from '../cli/core/config.ts';
import { scopeOf, partition, scopeProblems, claudeRulePath } from '../cli/core/scope.ts';
import { openCodeInstructions } from '../src/adapters/index.ts';

const SCOPED = '---\npaths:\n  - "**/*.test.ts"\n---\n# testing\n\nEvery test asserts something.\n';

async function project(tool: 'opencode' | 'claude-code' = 'opencode'): Promise<string> {
  const d = await witness();
  await ready(d);
  if (tool !== 'opencode') { const c = readConfig(d); c.tool = tool; writeConfig(d, c); }
  put(d, 'src/app.test.ts', 'import "./app.ts";\n');
  put(d, '.rulesmith/rules/testing.md', SCOPED);
  return d;
}

const check = async (d: string, id: string): Promise<{ status: string; offenders: string[] }> =>
  (await cli(['audit', '--json'], d)).json.data.checks.find((c: { id: string }) => c.id === id);

test('scopeOf: a glob, a list, or nothing; a malformed scope is a problem, never a silent "always"', () => {
  assert.equal(scopeOf('a.md', '# A\n'), null);
  assert.equal(scopeOf('a.md', '---\ntitle: x\n---\n# A\n'), null);
  assert.deepEqual(scopeOf('a.md', '---\npaths: "src/**"\n---\n# A\n')?.paths, ['src/**']);
  const s = scopeOf('a.md', '---\npaths: ["src/**", "lib/*.ts"]\n---\n\n# A\nbody\n')!;
  assert.deepEqual(s.paths, ['src/**', 'lib/*.ts']);
  assert.equal(s.body, '# A\nbody\n');
  assert.match(scopeOf('a.md', '---\npaths: []\n---\n# A\n')!.problems[0], /non-empty list/);
  assert.match(scopeOf('a.md', '---\npaths: "/abs/**"\n---\n# A\n')!.problems[0], /project-relative/);
});

test('scopeProblems: a scope that matches no file of the project would never load', () => {
  const { scoped, always } = partition(new Map([['.rulesmith/rules/a.md', '# A\n'], ['.rulesmith/rules/b.md', '---\npaths: "db/**"\n---\n# B\n']]));
  assert.deepEqual(always, ['.rulesmith/rules/a.md']);
  assert.match(scopeProblems(scoped, new Set(['src/x.ts']))[0], /matches no file/);
  assert.deepEqual(scopeProblems(scoped, new Set(['db/001.sql'])), []);
});

test('openCodeInstructions: the glob and the scoped files go, the owner\'s entries stay, each other rule file is listed', () => {
  assert.deepEqual(
    openCodeInstructions(['CONTRIBUTING.md', '.rulesmith/rules/*.md', '.rulesmith/rules/t.md'], ['.rulesmith/rules/a.md'], ['.rulesmith/rules/t.md']),
    ['CONTRIBUTING.md', '.rulesmith/rules/a.md'],
  );
});

test('OpenCode: a scoped rule leaves the instructions, the others are listed, and sync, the audit and the round trip agree', async () => {
  const d = await project();
  assert.equal((await cli(['sync'], d)).code, 0);
  const ins: string[] = JSON.parse(read(d, 'opencode.json')).instructions;
  assert.ok(!ins.includes('.rulesmith/rules/*.md'), ins.join(','));
  assert.ok(!ins.includes('.rulesmith/rules/testing.md'));
  assert.ok(ins.includes('.rulesmith/rules/quality-gates.md'));
  assert.ok(fs.existsSync(path.join(d, '.opencode', 'plugins', 'rulesmith-rules.js')));
  assert.equal((await cli(['sync', '--check'], d)).code, 0);
  assert.equal((await check(d, 'wiring')).status, 'pass');
  assert.equal((await check(d, 'index')).status, 'pass', JSON.stringify(await check(d, 'index')));
  // The scope removed: the glob comes back and the listed files fold into it.
  put(d, '.rulesmith/rules/testing.md', '# testing\n\nEvery test asserts something.\n');
  assert.equal((await cli(['sync', '--check'], d)).code, 1, 'the rule is no longer listed: sync has to put the glob back');
  assert.equal((await cli(['sync'], d)).code, 0);
  assert.deepEqual(JSON.parse(read(d, 'opencode.json')).instructions.filter((i: string) => i.startsWith('.rulesmith/')), ['.rulesmith/rules/*.md']);
});

test('OpenCode: the glob left in place, or the plugin missing, fails the wiring', async () => {
  const d = await project();
  assert.equal((await cli(['sync', '--check'], d)).code, 1, 'the glob still loads the scoped rule');
  const w = await check(d, 'wiring');
  assert.equal(w.status, 'fail');
  assert.ok(w.offenders.some((o) => /loads the path-scoped rules in every session/.test(o)), w.offenders.join('\n'));
  await cli(['sync'], d);
  fs.rmSync(path.join(d, '.opencode', 'plugins', 'rulesmith-rules.js'));
  assert.ok((await check(d, 'wiring')).offenders.some((o) => /rulesmith-rules\.js is missing/.test(o)));
});

test('the audit refuses a scope that matches nothing in the project', async () => {
  const d = await project();
  put(d, '.rulesmith/rules/testing.md', '---\npaths: "nowhere/**"\n---\n# testing\n\nEvery test asserts something.\n');
  await cli(['sync'], d);
  const idx = await check(d, 'index');
  assert.equal(idx.status, 'fail');
  assert.ok(idx.offenders.some((o) => /matches no file of the project/.test(o)), idx.offenders.join('\n'));
});

test('Claude Code: a scoped rule is copied to .claude/rules with its paths, and is not imported by CLAUDE.md', async () => {
  const d = await project('claude-code');
  assert.equal((await cli(['sync'], d)).code, 0);
  const copy = claudeRulePath('.rulesmith/rules/testing.md');
  assert.equal(copy, '.claude/rules/rulesmith-testing.md');
  const text = read(d, copy);
  assert.match(text, /^---\npaths:\n {2}- "\*\*\/\*\.test\.ts"\n---\n<!-- Generated by rulesmith sync from \.rulesmith\/rules\/testing\.md/);
  assert.match(text, /Every test asserts something\./);
  const claude = read(d, 'CLAUDE.md');
  assert.doesNotMatch(claude, /^@\.rulesmith\/rules\/testing\.md$/m);
  assert.match(claude, /^@\.rulesmith\/rules\/quality-gates\.md$/m);
  assert.equal((await cli(['sync', '--check'], d)).code, 0);
  assert.equal((await check(d, 'wiring')).status, 'pass');
  // An edited copy is drift; the source wins at the next sync.
  put(d, copy, `${text}\nlocal edit\n`);
  assert.equal((await cli(['sync', '--check'], d)).code, 1);
  // Unscoped again: the copy goes, the import comes back.
  put(d, '.rulesmith/rules/testing.md', '# testing\n\nEvery test asserts something.\n');
  assert.equal((await cli(['sync'], d)).code, 0);
  assert.ok(!fs.existsSync(path.join(d, copy)));
  assert.match(read(d, 'CLAUDE.md'), /^@\.rulesmith\/rules\/testing\.md$/m);
  assert.equal((await cli(['sync', '--check'], d)).code, 0);
});

test('Claude Code: an import of a scoped rule left in CLAUDE.md is drift, and sync removes it', async () => {
  const d = await project('claude-code');
  assert.equal((await cli(['sync'], d)).code, 0);
  put(d, 'CLAUDE.md', `${read(d, 'CLAUDE.md').replace(/\s+$/, '')}\n@.rulesmith/rules/testing.md\n`);
  const drift = await cli(['sync', '--check', '--json'], d);
  assert.ok(drift.json.data.drift.some((x: string) => /imports the path-scoped/.test(x)), drift.out);
  await cli(['sync'], d);
  assert.doesNotMatch(read(d, 'CLAUDE.md'), /^@\.rulesmith\/rules\/testing\.md$/m);
});

test('the OpenCode rules plugin adds a scoped rule to the session once a matching file is touched', async () => {
  const d = await project();
  await cli(['sync'], d);
  const mod = await import(`${pathToFileURL(path.join(d, '.opencode', 'plugins', 'rulesmith-rules.js')).href}?t=${Date.now()}`);
  const hooks: Record<string, (e: any) => Promise<void>> = {};
  const ctx = { location: { directory: d }, tool: { hook: async (n: string, f: any) => { hooks[`tool.${n}`] = f; } }, session: { hook: async (n: string, f: any) => { hooks[`session.${n}`] = f; } } };
  await mod.default.setup(ctx);
  const before = { system: ['base'], sessionID: 's1' };
  await hooks['session.context'](before);
  assert.deepEqual(before.system, ['base'], 'nothing touched yet: no scoped rule');
  await hooks['tool.execute.before']({ tool: 'read', sessionID: 's1', input: { filePath: path.join(d, 'src', 'app.ts') } });
  const other = { system: ['base'], sessionID: 's1' };
  await hooks['session.context'](other);
  assert.equal(other.system.length, 1, 'a file the scope does not match brings nothing');
  await hooks['tool.execute.before']({ tool: 'edit', sessionID: 's1', input: { filePath: 'src/app.test.ts' } });
  const after = { system: ['base'], sessionID: 's1' };
  await hooks['session.context'](after);
  assert.equal(after.system.length, 2);
  assert.match(after.system[1], /Path-scoped project rule \.rulesmith\/rules\/testing\.md .*loaded because src\/app\.test\.ts/);
  assert.match(after.system[1], /Every test asserts something\./);
  // OpenCode 2 holds the system prompt as parts and refuses a bare string in it.
  const v2 = { system: [{ type: 'text', text: 'You are OpenCode' }] as any[], sessionID: 's1' };
  await hooks['session.context'](v2);
  assert.equal(v2.system.length, 2);
  assert.equal(v2.system[1].type, 'text');
  assert.match(v2.system[1].text, /Every test asserts something\./);
  const elsewhere = { system: [] as string[], sessionID: 's2' };
  await hooks['session.context'](elsewhere);
  assert.deepEqual(elsewhere.system, [], 'another session has not touched the file');
  // A patch names its files in its text.
  await hooks['tool.execute.before']({ tool: 'apply_patch', sessionID: 's3', input: { patchText: '*** Begin Patch\n*** Update File: src/app.test.ts\n@@\n-a\n+b\n*** End Patch' } });
  const patched = { system: [] as string[], sessionID: 's3' };
  await hooks['session.context'](patched);
  assert.equal(patched.system.length, 1);
});

test('sync warns when an older personal rulesmith skill would hide the project copy from Claude Code', async () => {
  const d = await project('claude-code');
  const home = fs.mkdtempSync(path.join(path.dirname(d), 'home-'));
  const env = { RULESMITH_HOME: home };
  assert.doesNotMatch((await cliEnv(['sync'], d, env)).out, /older rulesmith skill/, 'no personal copy: nothing to say');
  put(home, '.claude/skills/rulesmith/SKILL.md', '---\nname: rulesmith\ndescription: an old copy\n---\n');
  assert.match((await cliEnv(['sync'], d, env)).out, /older rulesmith skill, and Claude Code loads it in place of the project's copy: run rulesmith setup/);
  assert.equal((await cliEnv(['setup', '--tool', 'claude-code'], d, env)).code, 0);
  assert.doesNotMatch((await cliEnv(['sync'], d, env)).out, /older rulesmith skill/);
});
