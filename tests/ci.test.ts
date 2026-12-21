// The CI layer: sync writes the workflow that runs rulesmith verify, and doctor says when nothing does.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cli, gitRun } from './helpers.ts';
import { witness } from './rules-fixture.ts';

const WORKFLOW = '.github/workflows/rulesmith.yml';
const ciItems = (r: { json: { data: { items: { status: string; message: string }[] } } }) => r.json.data.items.filter((i) => /rulesmith verify/.test(i.message));

test('sync writes the verify workflow on a GitHub project, with a full clone, and never overwrites it', async () => {
  const d = await witness();
  gitRun(d, ['remote', 'add', 'origin', 'https://github.com/acme/app.git']);
  const r = await cli(['sync', '--json'], d);
  assert.equal(r.code, 0, r.out + r.err);
  assert.deepEqual(r.json.data.ci, { path: WORKFLOW, written: true });
  const yml = fs.readFileSync(path.join(d, WORKFLOW), 'utf8');
  assert.match(yml, /fetch-depth: 0/);
  assert.match(yml, /rulesmith@[\d.]+ verify --base origin\/\$\{\{ github\.base_ref \}\}/);
  fs.writeFileSync(path.join(d, WORKFLOW), yml + '# kept\n');
  const again = await cli(['sync', '--json'], d);
  assert.equal(again.json.data.ci.written, false);
  assert.match(fs.readFileSync(path.join(d, WORKFLOW), 'utf8'), /# kept/);
});

test('doctor passes when CI runs verify, and warns on a shallow checkout or when nothing runs it', async () => {
  const d = await witness();
  gitRun(d, ['remote', 'add', 'origin', 'https://github.com/acme/app.git']);
  let w = ciItems(await cli(['doctor', '--json'], d));
  assert.equal(w.length, 1);
  assert.equal(w[0].status, 'warn');
  assert.match(w[0].message, /run rulesmith sync \(writes \.github\/workflows\/rulesmith\.yml\)/);
  await cli(['sync'], d);
  w = ciItems(await cli(['doctor', '--json'], d));
  assert.equal(w[0].status, 'warn');
  assert.match(w[0].message, /without --signers/);
  const yml0 = fs.readFileSync(path.join(d, WORKFLOW), 'utf8');
  fs.writeFileSync(path.join(d, WORKFLOW), yml0.replace(/verify --base/, 'verify --signers .github/allowed_signers --base'));
  w = ciItems(await cli(['doctor', '--json'], d));
  assert.equal(w[0].status, 'pass');
  assert.match(w[0].message, /with --signers/);
  fs.writeFileSync(path.join(d, WORKFLOW), yml0);
  fs.writeFileSync(path.join(d, WORKFLOW), fs.readFileSync(path.join(d, WORKFLOW), 'utf8').replace(/ {8}with:\n {10}fetch-depth: 0\n/, ''));
  w = ciItems(await cli(['doctor', '--json'], d));
  assert.equal(w[0].status, 'warn');
  assert.match(w[0].message, /shallow checkout/);
});

test('a project that already runs verify in another pipeline gets no new workflow', async () => {
  const d = await witness();
  fs.writeFileSync(path.join(d, '.gitlab-ci.yml'), 'verify:\n  script:\n    - npx rulesmith verify --base origin/main\n');
  const r = await cli(['sync', '--json'], d);
  assert.equal(r.json.data.ci.written, false);
  assert.ok(!fs.existsSync(path.join(d, WORKFLOW)));
  assert.match(ciItems(await cli(['doctor', '--json'], d))[0].message, /without --signers/);
});

test('the guard refuses a write to the verify workflow', async () => {
  const d = await witness();
  const r = await cli(['guard'], d, undefined, JSON.stringify({ tool: 'bash', args: { command: `rm ${WORKFLOW}` }, directory: d }));
  assert.equal(JSON.parse(r.out).data.decision, 'block');
});
