// The agent guard: direct writes to the controls are refused; project files are not.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cli } from './helpers.ts';
import { witness, ready } from './rules-fixture.ts';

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
