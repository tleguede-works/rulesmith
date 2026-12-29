// The owner's path: the situation, the next step and who acts, and the debt a clean-up can take, all derived from state.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cli, yes, makeProject } from './helpers.ts';
import { witness, ready, read } from './rules-fixture.ts';
import { journeyOf, openMigrationRows, cleanupItems } from '../cli/core/journey.ts';
import type { Baseline } from '../cli/core/baseline.ts';
import type { Config } from '../cli/core/config.ts';

const cfg = (over: Partial<Config> = {}): Config => ({ schema_version: 1, project: 'p', language: 'en', profile: 'owned', confirmed: false, modules: [], ...over } as Config);
const baseline = (over: Partial<Baseline> = {}): Baseline => ({
  schema_version: 1, measured_at: '', head: '', tool_versions: { node: '', git: '' }, mode: 'ratchet', has_source: true,
  gates: [], indicators: [], summary: { green: 0, red: 0, absent: 0 }, ...over,
} as Baseline);

test('a new project starts at the scan, and has no clean-up step', () => {
  const j = journeyOf({ hasSource: false, baseline: null, cfg: cfg(), openQuestions: 0, askedQuestions: 0, agentTodo: 5, approval: 'none', migrationRows: 0 });
  assert.equal(j.situation, 'new-project');
  assert.equal(j.stage, 'scan');
  assert.deepEqual(j.steps.map((s) => s.id), ['scan', 'confirm', 'questions', 'rules', 'approve']);
  assert.equal(j.steps.filter((s) => s.state === 'now').length, 1);
  assert.equal(j.steps.find((s) => s.id === 'confirm')!.who, 'owner');
  assert.equal(j.steps.find((s) => s.id === 'questions')!.state, 'todo', 'no question asked yet is not a round answered');
});

test('an existing project, scanned and confirmed, waits on its open questions, then on the rule files', () => {
  const b = baseline();
  const asked = journeyOf({ hasSource: true, baseline: b, cfg: cfg({ confirmed: true }), openQuestions: 2, askedQuestions: 2, agentTodo: 3, approval: 'none', migrationRows: 0 });
  assert.equal(asked.situation, 'existing-project');
  assert.equal(asked.stage, 'questions');
  assert.equal(asked.steps.find((s) => s.id === 'questions')!.detail, '2 open');
  assert.equal(asked.steps.find((s) => s.id === 'rules')!.state, 'todo');
  const answered = journeyOf({ hasSource: true, baseline: b, cfg: cfg({ confirmed: true }), openQuestions: 0, askedQuestions: 2, agentTodo: 3, approval: 'none', migrationRows: 0 });
  assert.equal(answered.stage, 'rules');
});

test('the clean-up lists red gates, indicators past their limit or unmeasured, and open migration rows', () => {
  const b = baseline({
    gates: [
      { module: 'app', id: 'lint', command: 'npm run lint', status: 'red', exit_code: 1, duration_ms: 0, output_tail: '' },
      { module: 'app', id: 'test', command: 'npm test', status: 'green', exit_code: 0, duration_ms: 0, output_tail: '' },
    ],
    indicators: [
      { id: 'coverage', command: 'npm run cov', status: 'measured', value: 61, better: 'higher', output_tail: '' },
      { id: 'duplication', command: 'jscpd', status: 'measured', value: 1, better: 'lower', output_tail: '' },
      { id: 'audit', command: 'npm audit', status: 'failed', value: null, better: 'lower', output_tail: '' },
    ],
  });
  const c = cfg({ indicators: [{ id: 'coverage', command: 'npm run cov', better: 'higher', threshold: 80 }, { id: 'duplication', command: 'jscpd', better: 'lower', threshold: 3 }] as Config['indicators'] });
  const items = cleanupItems(b, c, 2);
  assert.deepEqual(items.map((i) => `${i.kind}:${i.id}`), ['gate:app/lint', 'indicator:coverage', 'indicator-absent:audit', 'migration:MIGRATION.md']);
  const approved = journeyOf({ hasSource: true, baseline: b, cfg: { ...c, confirmed: true }, openQuestions: 0, askedQuestions: 0, agentTodo: 0, approval: 'approved', migrationRows: 2 });
  assert.equal(approved.stage, 'cleanup');
  assert.equal(approved.steps.find((s) => s.id === 'cleanup')!.detail, '4 item(s)');
  const clean = journeyOf({ hasSource: true, baseline: baseline(), cfg: cfg({ confirmed: true }), openQuestions: 0, askedQuestions: 0, agentTodo: 0, approval: 'approved', migrationRows: 0 });
  assert.equal(clean.stage, 'done');
});

test('open migration rows: the header and the rule are not rows, a row marked done is closed', () => {
  const md = ['# Migration', '', '| Current | Target | Stage |', '|---|---|---|', '| fetch | client | 1 |', '| any | unknown | done |', '', '| A | B |', '| :-- | --: |', '| x | y |'].join('\n');
  assert.equal(openMigrationRows(md), 2);
  assert.equal(openMigrationRows(null), 0);
});

test('status shows the path to a person and gives it to the agent as data.journey', async () => {
  const d = makeProject();
  assert.equal((await cli(['init'], d)).code, 0);
  const r = await cli(['status', '--json'], d);
  const j = r.json.data.journey;
  assert.equal(j.situation, 'existing-project', 'src/app.ts is source code');
  assert.equal(j.stage, 'scan');
  assert.equal(j.steps.find((s: any) => s.id === 'confirm').state, 'todo');
  const human = await cli(['status'], d);
  const text = human.out + human.err;
  assert.match(text, /Your path/);
  assert.match(text, /you\s+check the commands the gates will run/);
});

test('an approved existing project with migration rows left points at the clean-up', async () => {
  const d = await witness();
  await ready(d);
  assert.equal((await cli(['baseline'], d)).code, 0);
  assert.equal((await cli(['approve', '--by', 'Owner'], d, yes)).code, 0);
  fs.writeFileSync(path.join(d, 'MIGRATION.md'), '| Current | Target | Stage |\n|---|---|---|\n| fetch in components | the api client | 1 |\n');
  const r = await cli(['status', '--json'], d);
  assert.equal(r.code, 0, r.out + r.err);
  assert.equal(r.json.data.journey.stage, 'cleanup');
  assert.match(r.json.next, /clean them up/);
});

test('init tells a person what to do next; OpenCode gets a guided /rulesmith command', async () => {
  const d = makeProject();
  const r = await cli(['init', '--json'], d);
  assert.match(r.json.next, /type \/rulesmith/);
  assert.match(read(d, '.opencode/commands/rulesmith.md'), /guided session/);
  assert.equal((await cli(['sync', '--check'], d)).code, 0);
});

test('ask refuses a choice the owner could not pick: one option, or a recommendation outside the options', async () => {
  const d = makeProject();
  assert.equal((await cli(['init'], d)).code, 0);
  const one = await cli(['ask', '--domain', 'git-workflow', '--text', 'Which strategy?', '--options', 'trunk-based / git-flow', '--recommended', 'trunk-based', '--json'], d);
  assert.equal(one.code, 2);
  assert.equal(one.json.error.code, 'E-USAGE-OPTIONS');
  const outside = await cli(['ask', '--domain', 'git-workflow', '--text', 'Which strategy?', '--options', 'git-flow|release-train', '--recommended', 'trunk-based', '--json'], d);
  assert.equal(outside.json.error.code, 'E-USAGE-RECOMMENDED');
  const ok = await cli(['ask', '--domain', 'git-workflow', '--text', 'Which strategy?', '--options', 'trunk-based|git-flow', '--recommended', 'trunk-based', '--json'], d);
  assert.equal(ok.code, 0, ok.out + ok.err);
  assert.equal((await cli(['answer', 'Q1', '--answer', 'recommended', '--by', 'Owner', '--json'], d)).code, 0);
});
