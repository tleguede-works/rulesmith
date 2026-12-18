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
