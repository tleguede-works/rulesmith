// The agent guard: direct writes to the controls are refused; project files are not.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cli } from './helpers.ts';
import { witness, ready } from './rules-fixture.ts';
import { readConfig, writeConfig } from '../cli/core/config.ts';

async function project(): Promise<string> {
  const d = await witness();
  await ready(d);
  return d;
}

async function decide(d: string, command: string): Promise<string> {
  const r = await cli(['guard'], d, undefined, JSON.stringify({ tool: 'shell', args: { command }, directory: d }));
  assert.equal(r.code, 0, r.out + r.err);
  return JSON.parse(r.out).data.decision;
}

test('the guard blocks writes to the controls and allows a project file', async () => {
  const d = await project();
  for (const command of [
    'rm .rulesmith/config.yaml',
    'echo x > .rulesmith/project/decisions/D-001.md',
    'rm .opencode/agents/rules-reviewer.md',
    'rm .opencode/commands/rules-review.md',
    'rm .claude/settings.json',
    'touch .claude/rulesmith-guard.mjs',
  ]) {
    assert.equal(await decide(d, command), 'block', command);
  }
  assert.equal(await decide(d, 'rm src/app.ts'), 'allow');
  // The skill drafts the rule files: a direct write is the normal path, and the approval hash catches a later change.
  assert.equal(await decide(d, 'sed -i s/a/b/ .rulesmith/rules/quality-gates.md'), 'allow');
  assert.equal(await decide(d, 'echo hello > README.md'), 'allow');
});

test('Claude Code file tools are judged too: a control file is refused, a rule file is not', async () => {
  const d = await project();
  const claude = async (tool_name: string, tool_input: Record<string, unknown>) => {
    const r = await cli(['guard'], d, undefined, JSON.stringify({ tool_name, tool_input, cwd: d }));
    assert.equal(r.code, 0, r.out + r.err);
    return r.out.trim() ? JSON.parse(r.out).hookSpecificOutput.permissionDecision : 'allow';
  };
  assert.equal(await claude('Write', { file_path: `${d}/.git/hooks/pre-commit`, content: 'exit 0' }), 'deny');
  assert.equal(await claude('Edit', { file_path: `${d}/.rulesmith/project/rules.lock`, old_string: 'a', new_string: 'b' }), 'deny');
  assert.equal(await claude('NotebookEdit', { notebook_path: `${d}/.rulesmith/config.yaml`, new_source: 'x' }), 'deny');
  assert.equal(await claude('Write', { file_path: `${d}/.rulesmith/rules/testing.md`, content: '# Testing' }), 'allow');
});

test('a byte order mark on standard input (Windows PowerShell 5.1) does not blind the guard', async () => {
  const d = await project();
  const r = await cli(['guard'], d, undefined, '\uFEFF' + JSON.stringify({ tool_name: 'Write', tool_input: { file_path: `${d}/.rulesmith/project/rules.lock`, content: 'x' }, cwd: d }));
  assert.equal(r.code, 0, r.out + r.err);
  assert.equal(JSON.parse(r.out).hookSpecificOutput.permissionDecision, 'deny');
});

// The parser is an aid, not a barrier (README): these are the forms an agent has tried or could try without a shell expert's trick.
import { decide as decideEvent } from '../cli/core/guard.ts';
import { loadFacts } from '../cli/core/facts.ts';
import path from 'node:path';

const FACTS = loadFacts(path.join(import.meta.dirname, '..'));
const verdict = (tool: string, command: string): string => decideEvent({ tool, args: { command } }, FACTS).decision;

test('the guard reads the shell forms that used to slip past it', () => {
  for (const command of [
    '{ git commit --no-verify -m x; }',
    'if true; then git commit --no-verify -m x; fi',
    'GIT.EXE commit --no-verify -m x',
    'Git commit -n -m x',
    'K=git; $K commit --no-verify -m x',
    'git --config-env=core.hooksPath=HP commit -m x',
    'git --config-env core.hooksPath=HP commit -m x',
    'export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null',
    'git -c alias.ci="commit --no-verify" ci -m x',
    'find . -maxdepth 0 -exec git commit --no-verify -m x ;',
    'node -e "require(\'child_process\').execSync(\'git commit --no-verify\')"',
    "python -c \"import os; open('.rulesmith/project/rules.lock','w')\"",
    'rm .git//hooks/pre-commit',
    'rm .git/./hooks/pre-commit',
    'rm .RULESMITH/project/rules.lock',
    'cmd /c git commit --no-verify -m x',
    "powershell -Command \"git commit --no-verify -m x\"",
  ]) assert.equal(verdict('bash', command), 'block', command);
  for (const command of ['git commit -m x', 'git status', 'node -e "console.log(1)"', 'find . -name x -exec echo {} ;', 'rm src/app.ts']) assert.equal(verdict('bash', command), 'allow', command);
});

test('the guard reads PowerShell: its cmdlets, its backslashes and its nested commands', () => {
  for (const command of [
    'Remove-Item .git\\hooks\\pre-commit',
    'Remove-Item -Recurse -Force .git',
    'Set-Content .rulesmith\\project\\rules.lock "x"',
    'Set-Content -Path .rulesmith/project/rules.lock -Value x',
    '"x" | Out-File .git\\hooks\\pre-commit',
    'x > .git\\hooks\\pre-commit',
    'Copy-Item evil.sh .git\\hooks\\pre-commit',
    'iex "git commit --no-verify -m x"',
    'Invoke-Expression "Remove-Item .git/hooks/pre-commit"',
    'Start-Process git -ArgumentList commit,--no-verify',
    'pwsh -Command "git commit --no-verify -m x"',
    "[IO.File]::WriteAllText('.git/hooks/pre-commit','x')",
    'pwsh -EncodedCommand ' + Buffer.from('git commit --no-verify -m x', 'utf16le').toString('base64'),
  ]) assert.equal(verdict('powershell', command), 'block', command);
  for (const command of ['Get-Content .rulesmith\\config.yaml', 'git commit -m x', 'Remove-Item src\\old.ts', 'Set-Content README.md "x"']) assert.equal(verdict('powershell', command), 'allow', command);
});

test('one-way doors: the agent is refused an action that cannot be undone, and a reversible one passes', async () => {
  const d = await project();
  for (const command of [
    'git reset --hard HEAD~1',
    'git clean -fdx',
    'git branch -D feature/x',
    'git push origin --delete feature/x',
    'sudo terraform destroy -auto-approve',
    'bash -c "kubectl delete pod web-1"',
    'psql -c "DROP TABLE users"',
    'npm publish --access public',
    'cargo publish',
    'gh repo delete owner/name --yes',
  ]) {
    assert.equal(await decide(d, command), 'block', command);
  }
  for (const command of ['git reset --soft HEAD~1', 'git branch -d merged', 'git push origin feature/x', 'terraform plan', 'kubectl get pods', 'npm run build', 'psql -c "select 1"', 'git clean -n']) {
    assert.equal(await decide(d, command), 'allow', command);
  }
  const r = await cli(['guard'], d, undefined, JSON.stringify({ tool: 'shell', args: { command: 'git reset --hard' }, directory: d }));
  assert.match(JSON.parse(r.out).data.reason, /cannot be undone[\s\S]*ask the owner to run it/);
});

test('one-way doors: the project adds its own and switches a default off', async () => {
  const d = await project();
  const cfg = readConfig(d);
  cfg.one_way_doors = { add: [{ id: 'send-newsletter', pattern: 'scripts/send-newsletter', reason: 'emails every customer' }], allow: [{ id: 'package-publish', reason: 'the release job publishes from CI' }] };
  writeConfig(d, cfg);
  assert.equal(await decide(d, './scripts/send-newsletter.sh --all'), 'block');
  assert.equal(await decide(d, 'npm publish'), 'allow');
  assert.equal(await decide(d, 'git reset --hard'), 'block');
});
