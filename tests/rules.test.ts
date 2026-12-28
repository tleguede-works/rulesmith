// Every audit check has a mutation that makes it fail and a witness that passes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cli, readyProject, makeProject, yes, no, edit } from './helpers.ts';
import { read, put, witness, ready, SECURITY } from './rules-fixture.ts';
import { readConfig, writeConfig } from '../cli/core/config.ts';

/** Set the project's one-way doors in the config, as the owner would. */
const appendDoors = (d: string, doors: Record<string, unknown[]>): void => { const cfg = readConfig(d); cfg.one_way_doors = doors as never; writeConfig(d, cfg); };
/** Add to the project's exceptions block without replacing what the fixture put there. */
const addExceptions = (d: string, more: Record<string, unknown[]>): void => {
  const cfg = readConfig(d);
  cfg.exceptions = { ...(cfg.exceptions ?? {}), ...more } as typeof cfg.exceptions;
  writeConfig(d, cfg);
};

const status = async (d: string, id: string) => (await cli(['audit', '--json'], d)).json.data.checks.find((c: any) => c.id === id);

const gateYaml = (lines: string[]): string => ['gates:', ...lines].join('\n');
const moreGates = (d: string, yaml: string): void =>
  edit(d, '.rulesmith/rules/quality-gates.md', (s) => `${s}\n## More gates\n\n\`\`\`yaml\n${yaml}\n\`\`\`\n`);

test('witness: a clean wired rule set passes all fifteen checks', async () => {
  const d = await witness();
  const r = await cli(['audit', '--json'], d);
  assert.equal(r.code, 0, JSON.stringify(r.json.data.checks.filter((c: any) => c.status !== 'pass')));
  assert.equal(r.json.data.checks.length, 15);
  assert.ok(r.json.data.checks.every((c: any) => c.status === 'pass'));
});

const mutations: [string, string, (d: string) => void][] = [
  ['wiring', 'opencode.json missing', (d) => fs.rmSync(path.join(d, 'opencode.json'))],
  ['wiring', 'opencode.json is not JSON', (d) => put(d, 'opencode.json', '{ nope')],
  ['wiring', 'instructions do not cover the rules directory', (d) => put(d, 'opencode.json', '{"instructions":["README.md"]}')],
  ['wiring', 'instructions point at a missing file', (d) => put(d, 'opencode.json', '{"instructions":[".rulesmith/rules/*.md","docs/ghost.md"]}')],
  ['index', 'a rule file is not listed', (d) => put(d, '.rulesmith/rules/testing.md', '# Testing\n\nWrite tests.\n')],
  ['index', 'the index lists a file that does not exist', (d) => edit(d, 'AGENTS.md', (s) => s.replace('| `security.md`', '| `.rulesmith/rules/ghost.md` | x | y |\n| `security.md`'))],
  ['placeholders', 'a template placeholder survived', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s + '\nOwner: {{OWNER}}\n')],
  ['placeholders', 'a placeholder inside a code span', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s + '\nLint: `{{npm run lint}}` exits 0.\n')],
  ['placeholders', 'a placeholder in a gates block', (d) => moreGates(d, gateYaml(['  - id: g9', '    rule: quality-gates.md §Limits', '    on: "{{src glob}}"', '    forbid: x']))],
  ['no-contamination', 'a generator-notes block left in the file', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s + '\n<!--\nGENERATOR NOTES — delete this block in the emitted file.\n-->\n')],
  ['no-contamination', 'a provenance line names the template', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s + '\n<!-- adapted from: domain/forms.md -->\n')],
  ['template-coverage', 'a template section is gone and the report does not say why', (d) => edit(d, '.rulesmith/project/rules-report.md', (s) => s.replace(/^- omitted: security\.md §Token Handling.*\n/m, ''))],
  ['template-coverage', 'an omission without a reason', (d) => edit(d, '.rulesmith/project/rules-report.md', (s) => s.replace(/^(- omitted: security\.md §Token Handling).*$/m, '$1'))],
  ['template-coverage', 'a section with a heading and nothing under it', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s + '\n## Token Handling\n\n<!-- later -->\n')],
  ['placeholders', 'a TODO survived', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s + '\nTODO write this\n')],
  ['cross-references', 'a section reference points at nothing', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s.replace('§Commands', '§Nonexistent'))],
  ['cross-references', 'a reference names a file outside the rule set', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s + '\nSee ghost.md §Intro.\n')],
  ['thresholds', 'two files, two coverage thresholds', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s + '\nCoverage minimum 90 %.\n')],
  ['no-tool-coupling', 'a rule file names the tool that produced it', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s + '\nRun `rulesmith status` first.\n')],
  ['no-contamination', 'a library the project does not have', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s + '\nUse Riverpod providers for state.\n')],
  ['no-contamination', 'a file path that does not exist', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s + '\nSee `src/ghost/auth.ts` for the pattern.\n')],
  ['no-contamination', 'a self reference to the source template', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s + '\nAs in the web profile.\n')],
  ['no-contamination', 'process vocabulary of another project', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s + '\nTrack work in MIGRATION_ROADMAP.\n')],
  ['no-unenforceable-prose', 'a vague word', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s + '\nHandle errors gracefully.\n')],
  ['no-unenforceable-prose', 'a French vague form', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s + '\nRelire si besoin.\n')],
  ['no-unenforceable-prose', 'a hedged rule', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s + '\nProbably use the helper, but verify.\n')],
  ['gates-are-commands', 'the configured test command is stated by no rule', (d) => { edit(d, '.rulesmith/rules/quality-gates.md', (s) => s.replace('`npm test`', 'the test suite')); edit(d, 'AGENTS.md', (s) => s.replaceAll('`npm test`', 'the suite')); }],
  ['gates-are-commands', 'a fictional script', (d) => edit(d, '.rulesmith/rules/quality-gates.md', (s) => s + '\nLint: `npm run lint` exits 0.\n')],
  ['gates-are-commands', 'the entry file has no Definition of done', (d) => edit(d, 'AGENTS.md', (s) => s.replace('## Definition of done', '## Finish line'))],
  ['budget', 'entry file over its ceiling', (d) => edit(d, 'AGENTS.md', (s) => s.replace('## Rule files', 'Filler line.\n'.repeat(160) + '\n## Rule files'))],
  ['budget', 'one rule file over its ceiling', (d) => edit(d, '.rulesmith/rules/security.md', (s) => s + 'A fact.\n'.repeat(501))],
  ['gates-resolve', 'a gate points at a section that does not exist', (d) => moreGates(d, gateYaml(['  - id: g1', '    rule: quality-gates.md §Ghost', '    on: "src/**/*.ts"', '    forbid: x']))],
  ['gates-resolve', 'a glob that misses every file of its extension', (d) => moreGates(d, gateYaml(['  - id: g5', '    rule: quality-gates.md §Limits', '    on: "scr/**/*.ts"', '    forbid: x']))],
  ['gates-resolve', 'a gate section cited by one letter', (d) => moreGates(d, gateYaml(['  - id: g6', '    rule: quality-gates.md §L', '    on: "src/**/*.ts"', '    forbid: x']))],
  ['gates-resolve', 'a gate with no fix', (d) => edit(d, '.rulesmith/rules/quality-gates.md', (s) => s.replace(/\n    fix: [^\n]*/, ''))],
  ['gates-resolve', 'a warn gate with no reason', (d) => moreGates(d, gateYaml(['  - id: g7', '    rule: quality-gates.md §Limits', '    on: "src/**/*.ts"', '    forbid: x', '    severity: warn']))],
  ['gates-resolve', 'two gates share an id', (d) => moreGates(d, gateYaml(['  - id: no-any', '    rule: quality-gates.md §Limits', '    on: "src/**/*.ts"', '    forbid: x']))],
  ['gates-resolve', 'a forbid regex does not compile', (d) => moreGates(d, gateYaml(['  - id: g2', '    rule: quality-gates.md §Limits', '    on: "src/**/*.ts"', "    forbid: '['"]))],
  ['gates-resolve', 'a gate names two kinds', (d) => moreGates(d, gateYaml(['  - id: g3', '    rule: quality-gates.md §Limits', '    on: "src/**/*.ts"', '    forbid: x', '    max-lines: 10']))],
  ['exceptions', 'a broad review exception', (d) => addExceptions(d, { review: [{ path: '**/*', reason: 'all' }] })],
  ['exceptions', 'a gate exclusion without a reason', (d) => moreGates(d, gateYaml(['  - id: g4', '    rule: quality-gates.md §Limits', '    on: "src/**/*.ts"', '    forbid: x', '    exclude: ["src/app.ts"]']))],
  ['exceptions', 'an unknown gate exception', (d) => addExceptions(d, { gates: [{ gate: 'ghost', path: 'src/app.ts', reason: 'nope' }] })],
  ['exceptions', 'a control path', (d) => addExceptions(d, { review: [{ path: '.opencode/agents/**', reason: 'reviewer itself' }] })],
];
for (const [check, name, mutate] of mutations) {
  test(`${check} fails on: ${name}`, async () => {
    const d = await witness();
    mutate(d);
    const c = await status(d, check);
    assert.equal(c.status, 'fail', `expected ${check} to fail; detail: ${c.detail}`);
    assert.ok(c.offenders.length > 0 || check === 'wiring', 'a failure names what to fix');
  });
}

test('the budget is per file: many files within their ceiling pass, and the total is reported, not a gate (witness)', async () => {
  const d = await witness();
  for (let i = 0; i < 12; i++) put(d, `.rulesmith/rules/extra-${i}.md`, `# Extra ${i}\n` + 'A fact.\n'.repeat(140));
  edit(d, 'AGENTS.md', (s) => s.replace('\n<!-- rulesmith:start -->', Array.from({ length: 12 }, (_, i) => `| \`extra-${i}.md\` | extra ${i} | never |`).join('\n') + '\n\n<!-- rulesmith:start -->'));
  const c = await status(d, 'budget');
  assert.equal(c.status, 'pass', JSON.stringify(c.offenders));
  assert.match(c.detail, /14 rule file\(s\), \d{4} lines in total/);
});

test('domain-signals: an omission with no contradicting signal passes (witness)', async () => {
  const d = await witness();
  await cli(['domain', 'forms', '--status', 'not-applicable', '--reason', 'no form in the code'], d);
  await cli(['domain', 'performance', '--status', 'not-applicable', '--reason', 'no runtime service'], d);
  assert.equal((await status(d, 'domain-signals')).status, 'pass');
});

const SIGNAL_CASES: [string, string, (d: string) => void][] = [
  ['ui-components', 'a UI dependency', (d) => put(d, 'package.json', JSON.stringify({ name: 'p', scripts: { test: 'echo' }, dependencies: { react: '^19.0.0' } }))],
  ['ui-components', 'tsx files', (d) => put(d, 'src/App.tsx', 'export const App = () => null;\n')],
  ['i18n', 'an i18n library', (d) => put(d, 'package.json', JSON.stringify({ name: 'p', scripts: { test: 'echo' }, dependencies: { i18next: '^23.0.0' } }))],
  ['data-and-state', 'a persistence library', (d) => put(d, 'package.json', JSON.stringify({ name: 'p', scripts: { test: 'echo' }, dependencies: { prisma: '^6.0.0' } }))],
  ['error-codes', 'a server framework', (d) => put(d, 'package.json', JSON.stringify({ name: 'p', scripts: { test: 'echo' }, dependencies: { fastify: '^5.0.0' } }))],
  ['api-design', 'a server framework', (d) => put(d, 'package.json', JSON.stringify({ name: 'p', scripts: { test: 'echo' }, dependencies: { hono: '^4.0.0' } }))],
  ['observability', 'a logging library', (d) => put(d, 'package.json', JSON.stringify({ name: 'p', scripts: { test: 'echo' }, dependencies: { pino: '^9.0.0' } }))],
  ['database-migrations', 'a migration tool', (d) => put(d, 'package.json', JSON.stringify({ name: 'p', scripts: { test: 'echo' }, devDependencies: { 'drizzle-kit': '^0.30.0' } }))],
  ['messaging-and-jobs', 'a job queue', (d) => put(d, 'package.json', JSON.stringify({ name: 'p', scripts: { test: 'echo' }, dependencies: { bullmq: '^5.0.0' } }))],
  ['delivery-and-infrastructure', 'terraform files', (d) => put(d, 'infra/main.tf', 'terraform {}\n')],
  ['personal-data', 'an auth library', (d) => put(d, 'package.json', JSON.stringify({ name: 'p', scripts: { test: 'echo' }, dependencies: { 'next-auth': '^5.0.0' } }))],
  ['ai-features', 'a model SDK', (d) => put(d, 'package.json', JSON.stringify({ name: 'p', scripts: { test: 'echo' }, dependencies: { '@anthropic-ai/sdk': '^0.60.0' } }))],
  ['cli-design', 'a command-line library', (d) => put(d, 'package.json', JSON.stringify({ name: 'p', scripts: { test: 'echo' }, dependencies: { commander: '^14.0.0' } }))],
  ['cli-design', 'a bin entry', (d) => put(d, 'package.json', JSON.stringify({ name: 'p', bin: { p: 'dist/cli.js' }, scripts: { test: 'echo' } }))],
  ['documentation', 'a documentation generator', (d) => put(d, 'package.json', JSON.stringify({ name: 'p', scripts: { test: 'echo' }, devDependencies: { vitepress: '^2.0.0' } }))],
  ['external-system-contracts', 'an HTTP client', (d) => put(d, 'package.json', JSON.stringify({ name: 'p', scripts: { test: 'echo' }, dependencies: { axios: '^1.0.0' } }))],
  ['forms', 'a form library', (d) => put(d, 'package.json', JSON.stringify({ name: 'p', scripts: { test: 'echo' }, dependencies: { formik: '^2.0.0' } }))],
  ['testing', 'a configured test command', () => undefined],
  ['dependency-security', 'declared dependencies', (d) => put(d, 'package.json', JSON.stringify({ name: 'p', scripts: { test: 'echo' }, devDependencies: { typescript: '^5.0.0' } }))],
];
for (const [domain, name, setup] of SIGNAL_CASES) {
  test(`domain-signals fails when ${domain} is omitted but the project has ${name}`, async () => {
    const d = await witness();
    setup(d);
    await cli(['domain', domain, '--status', 'not-applicable', '--reason', 'omitted for the test'], d);
    const c = await status(d, 'domain-signals');
    assert.equal(c.status, 'fail', c.detail);
    assert.match(c.offenders[0], new RegExp(`^${domain} is marked not-applicable`));
  });
}

test('a library that the project does own is not contamination (witness)', async () => {
  const d = await witness();
  put(d, 'package.json', JSON.stringify({ name: 'fixture-project', type: 'module', scripts: { test: 'node --test' }, dependencies: { zustand: '^5.0.0' } }));
  edit(d, '.rulesmith/rules/security.md', (s) => s + '\nState lives in a Zustand store.\n');
  assert.equal((await status(d, 'no-contamination')).status, 'pass');
});

test('a project that owns something named rulesmith is not coupled to the tool (witness)', async () => {
  const d = await witness();
  put(d, 'skills/rulesmith/SKILL.md', '# skill\n');
  edit(d, '.rulesmith/rules/security.md', (s) => s + '\nThe rulesmith skill lives in `skills/rulesmith/SKILL.md`.\n');
  assert.equal((await status(d, 'no-tool-coupling')).status, 'pass');
  edit(d, '.rulesmith/rules/security.md', (s) => s + '\nPaths live under .rulesmith/rules.\n');
  assert.equal((await status(d, 'no-tool-coupling')).status, 'fail');
});

test('wording lint exempts code spans and the non-blocking recommendations section (witness)', async () => {
  const d = await witness();
  edit(d, '.rulesmith/rules/security.md', (s) => s + '\nThe banned word `gracefully` stays in a code span.\n');
  assert.equal((await status(d, 'no-unenforceable-prose')).status, 'pass');
});

test('guest profile: wiring is reported as skip, never as pass', async () => {
  const d = await readyProject('guest');
  put(d, '.rulesmith/rules/security.md', SECURITY);
  const c = (await cli(['audit', '--json'], d)).json.data.checks.find((x: any) => x.id === 'wiring');
  assert.equal(c.status, 'skip');
  assert.match((await cli(['wire'], d)).err, /E-WIRE-GUEST/);
});

test('wire merges into an existing opencode.json and keeps every other key', async () => {
  const d = await readyProject();
  put(d, 'opencode.json', JSON.stringify({ model: 'mine/model', instructions: ['CONTRIBUTING.md'], permission: { bash: 'ask' } }));
  await cli(['wire'], d);
  const j = JSON.parse(read(d, 'opencode.json'));
  assert.deepEqual(j.instructions, ['CONTRIBUTING.md', '.rulesmith/rules/*.md']);
  assert.equal(j.model, 'mine/model');
  assert.deepEqual(j.permission, { bash: 'ask' });
  assert.match((await cli(['wire'], d)).out, /already wired/i);
});

test('wire --tool claude-code appends the @ imports and keeps the rest of CLAUDE.md', async () => {
  const d = await readyProject();
  put(d, 'CLAUDE.md', '# House rules\n\nKeep this line.\n');
  put(d, '.rulesmith/rules/security.md', SECURITY);
  const r = await cli(['wire', '--tool', 'claude-code'], d);
  assert.equal(r.code, 0, r.err);
  const text = read(d, 'CLAUDE.md');
  assert.match(text, /Keep this line\./);
  assert.match(text, /^@AGENTS\.md$/m);
  assert.match(text, /^@\.rulesmith\/rules\/security\.md$/m);
});

test('questions are asked in rounds, answered into decision files, and a closed decision is not rewritten', async () => {
  const d = await readyProject();
  for (let i = 1; i <= 9; i++) await cli(['ask', '--domain', 'git-workflow', '--text', `Question ${i}?`, '--options', 'trunk-based|git-flow', '--recommended', 'trunk-based'], d);
  const q = await cli(['questions', '--json'], d);
  assert.equal(q.json.data.round.length, 7, 'rounds of seven');
  assert.equal(q.json.data.open, 9);
  assert.equal((await cli(['answer', 'Q1', '--answer', 'svn', '--by', 'Owner'], d)).code, 2, 'an option outside the list is refused');
  assert.equal((await cli(['answer', 'Q1', '--answer', 'recommended', '--by', 'Owner'], d)).code, 0);
  const dec = read(d, '.rulesmith/project/decisions/D-001.md');
  assert.match(dec, /- Answer: trunk-based/);
  assert.match(dec, /- Decided by: Owner/);
  assert.match((await cli(['answer', 'Q1', '--answer', 'git-flow', '--by', 'Owner'], d)).err, /E-QUESTION-CLOSED/);
  assert.equal((await cli(['answer', 'Q2', '--answer', 'x'], d)).code, 2, 'an answer needs the name of who decided');
});

test('domain statuses: core domains cannot be not-applicable; a reason is mandatory; covered needs its rule file', async () => {
  const d = await witness();
  assert.match((await cli(['domain', 'security', '--status', 'not-applicable', '--reason', 'x'], d)).err, /E-DOMAIN-CORE/);
  assert.match((await cli(['domain', 'forms', '--status', 'not-applicable'], d)).err, /E-USAGE-REASON/);
  assert.equal((await cli(['domain', 'forms', '--status', 'not-applicable', '--reason', 'no form in the code'], d)).code, 0);
  const missing = await cli(['domain', 'testing', '--status', 'covered'], d);
  assert.equal(missing.code, 1);
  assert.match(missing.err, /E-DOMAIN-NO-FILE/);
  put(d, '.rulesmith/rules/testing.md', '  \n');
  assert.match((await cli(['domain', 'testing', '--status', 'covered'], d)).err, /E-DOMAIN-EMPTY-FILE/);
  put(d, '.rulesmith/rules/testing.md', '# Testing\n\nEvery bug fix adds a test that fails before the fix.\n');
  assert.equal((await cli(['domain', 'testing', '--status', 'covered'], d)).code, 0);
  put(d, '.rulesmith/rules/testing.md', '');
  const s = await cli(['status', '--json'], d);
  assert.ok(s.json.data.to_fix.some((x: string) => /testing.*is empty/.test(x)), 'a file emptied after the status was set is reported');
});

test('template-coverage: a section filled under the template heading passes; its omission line is not needed', async () => {
  const d = await witness();
  edit(d, '.rulesmith/project/rules-report.md', (s) => s.replace(/^- omitted: security\.md §Token Handling.*\n/m, ''));
  edit(d, '.rulesmith/rules/security.md', (s) => s + '\n## Token Handling\n\n- Tokens live in memory only, never in localStorage.\n');
  const c = await status(d, 'template-coverage');
  assert.equal(c.status, 'pass', JSON.stringify(c.offenders));
  assert.match(c.detail, /rule file\(s\) compared with their template/);
});

test('template-coverage: in another language the headings are translated, so the sections are counted', async () => {
  const d = await witness();
  edit(d, '.rulesmith/config.yaml', (s) => s.replace(/^language: .*$/m, 'language: fr'));
  // security.md holds one section (§Secrets); two template sections are now due.
  edit(d, '.rulesmith/project/rules-report.md', (s) => s.replace(/^- omitted: security\.md §(Token Handling|Session Teardown).*\n/gm, ''));
  const missing = await status(d, 'template-coverage');
  assert.equal(missing.status, 'fail', missing.detail);
  assert.match(missing.offenders.join('\n'), /security\.md has \d+ section\(s\); its template has 2/);
  edit(d, '.rulesmith/rules/security.md', (s) => s + '\n## Gestion des jetons\n\n- Les jetons restent en mémoire.\n');
  assert.equal((await status(d, 'template-coverage')).status, 'pass');
});

test('placeholders: an interpolation with a space inside a code span is not a hole', async () => {
  const d = await witness();
  edit(d, '.rulesmith/rules/security.md', (s) => s + '\nNever bind a token into a template (`{{ user.token }}`).\n');
  assert.equal((await status(d, 'placeholders')).status, 'pass');
});

test('status: the agent work comes first; an owner step pending never hides a missing rule file', async () => {
  const d = makeProject();
  assert.equal((await cli(['init'], d)).code, 0);
  const s = await cli(['status', '--json'], d);
  assert.equal(s.code, 1, 'domains left to settle are agent work, even with the commands unconfirmed');
  assert.ok(s.json.data.owner_todo.some((x: string) => /init --confirm/.test(x)));
  assert.ok(s.json.data.agent_todo.length > 0);
  assert.match(s.json.next, /^fix the items marked TO FIX/);
  assert.match(s.json.next, /keep working while the owner/);
  assert.doesNotMatch(s.json.next, /rulesmith questions/);
});

test('status: green only when domains are resolved, questions answered and the audit passes; approve is human-only', async () => {
  const d = await witness();
  assert.equal((await cli(['status'], d)).code, 1, 'domains without a status are not ready');
  await ready(d);
  await cli(['ask', '--domain', 'git-workflow', '--text', 'Branching strategy?'], d);
  const open = await cli(['status'], d);
  assert.equal(open.code, 4, 'an open question needs a human');
  await cli(['answer', 'Q1', '--answer', 'trunk-based', '--by', 'Owner'], d);
  const s = await cli(['status', '--json'], d);
  assert.equal(s.code, 0, JSON.stringify(s.json.data));
  assert.match(s.json.next, /rulesmith approve/);
  assert.equal((await cli(['approve', '--by', 'Owner'], d)).code, 4, 'an agent cannot approve');
  assert.equal((await cli(['approve', '--by', 'Owner'], d, no)).code, 4);
  assert.equal((await cli(['approve', '--by', 'Owner'], d, yes)).code, 0);
  assert.equal(JSON.parse(read(d, '.rulesmith/project/rules.lock')).approved_by, 'Owner');
  assert.equal((await cli(['status', '--json'], d)).json.data.approval, 'approved');
  edit(d, '.rulesmith/rules/security.md', (x) => x + '\nNever log a token.\n');
  const changed = await cli(['status', '--json'], d);
  assert.equal(changed.code, 4, 'a rule file changed after approval needs a new approval');
  assert.equal(changed.json.data.approval, 'changed');
});

test('approve shows the owner every template section left out, with its reason, before asking', async () => {
  const d = await witness();
  await ready(d);
  let asked = '';
  const r = await cli(['approve', '--by', 'Owner'], d, { interactive: true, confirm: async (q: string) => { asked = q; return true; } });
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(asked, /Template sections left out \(\.rulesmith\/project\/rules-report\.md\):/);
  assert.match(asked, /architecture\.md §Folder Layout — this test fixture has no folder layout to describe/);
  assert.match(asked, /… and \d+ more/);
  assert.match(asked, /template section\(s\) left out\)\?/);
});

test('approve refuses a rule set that is not ready, naming the first problem', async () => {
  const d = await witness();
  const r = await cli(['approve', '--by', 'Owner'], d, yes);
  assert.equal(r.code, 1);
  assert.match(r.err, /E-RULES-NOT-READY/);
});

test('where answers the read-back question: which rule file governs an area', async () => {
  const d = await witness();
  assert.deepEqual((await cli(['where', 'authentication', '--json'], d)).json.data.files, ['security.md']);
  assert.deepEqual((await cli(['where', 'new authentication code', '--json'], d)).json.data.files, ['security.md'], 'a phrase that is not the index wording still finds the file');
  assert.deepEqual((await cli(['where', 'before committing a change', '--json'], d)).json.data.files, ['quality-gates.md']);
  assert.match((await cli(['where', 'kubernetes'], d)).err, /E-AREA-UNKNOWN/);
});

test('an unknown command exits 2 naming the valid ones', async () => {
  const d = makeProject();
  const r = await cli(['bogus'], d);
  assert.equal(r.code, 2);
  assert.match(r.err, /valid commands:/);
});

test('rule-statuses: a status needs its evidence; a recommendation outside its section is refused', async () => {
  const d = await witness();
  const gates = read(d, '.rulesmith/rules/quality-gates.md');
  const withRule = (line: string) => put(d, '.rulesmith/rules/quality-gates.md', gates.replace('## Limits', `## Limits\n\n${line}\n`));
  assert.equal((await status(d, 'rule-statuses')).status, 'pass', 'untagged lines are allowed');
  put(d, 'src/app.js', 'import { run } from "./app.test.js";\n// tests live beside the code\nexport const app = 1;\n{\n');
  withRule('- Tests live beside the code. [deduced: src/app.js:2]');
  assert.equal((await status(d, 'rule-statuses')).status, 'pass', 'deduced with an existing line (witness)');
  for (const [name, line, why] of [
    ['deduced from a ghost file', '- Tests live beside the code. [deduced: src/ghost.js:2]', /deduced from src\/ghost.js:2/],
    ['deduced from a line that does not exist', '- Tests live beside the code. [deduced: src/app.js:99]', /no such line/],
    ['deduced from a line holding only a brace', '- Tests live beside the code. [deduced: src/app.js:4]', /a line with nothing in it/],
    ['deduced from a line unrelated to the rule', '- Money is stored in cents. [deduced: src/app.js:3]', /shares no word with the rule/],
    ['imposed by common sense', '- Keep logs. [imposed: common sense]', /names no one/],
    ['a numbered rule is read too', '1. Tests live beside the code. [deduced: src/ghost.js:2]', /deduced from src\/ghost.js:2/],
    ['deduced with no evidence', '- Tests live beside the code. [deduced]', /deduced from nothing/],
    ['decided with no recorded decision', '- Use tabs. [decided: D-042]', /not a recorded decision/],
    ['imposed with no source', '- Keep logs. [imposed]', /no source/],
    ['a recommendation inside the rules', '- Prefer small commits. [recommended]', /outside the recommendations section/],
  ] as [string, string, RegExp][]) {
    withRule(line);
    const c = await status(d, 'rule-statuses');
    assert.equal(c.status, 'fail', name);
    assert.match(c.offenders.join('\n'), why, name);
  }
  put(d, '.rulesmith/rules/quality-gates.md', gates.replace('- Ideally keep commits small.', '- Ideally keep commits small. [recommended]'));
  assert.equal((await status(d, 'rule-statuses')).status, 'pass', 'a recommendation in its own section (witness)');
  put(d, '.rulesmith/project/decisions/D-004.md', '# D-004: tabs\n');
  withRule('- Use tabs. [decided: D-004]');
  assert.equal((await status(d, 'rule-statuses')).status, 'pass', 'decided with a recorded decision (witness)');
});

test('an answer an agent records is marked relayed, and approve shows it to the owner before asking', async () => {
  const d = await witness();
  await ready(d);
  await cli(['ask', '--domain', 'git-workflow', '--text', 'Branching strategy?'], d);
  assert.equal((await cli(['answer', 'Q1', '--answer', 'trunk-based', '--by', 'Owner'], d)).code, 0);
  assert.equal(JSON.parse(read(d, '.rulesmith/project/rules.json')).questions[0].via, 'agent');
  let asked = '';
  const r = await cli(['approve', '--by', 'Owner'], d, { interactive: true, confirm: async (q: string) => { asked = q; return true; } });
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(asked, /Answers recorded by an agent on your behalf/);
  assert.match(asked, /Q1 Branching strategy\? → trunk-based \(for Owner\)/);
});

test('answers: human in the config refuses an answer without a terminal', async () => {
  const d = await witness();
  await ready(d);
  edit(d, '.rulesmith/config.yaml', (s) => s.replace('profile: owned', 'profile: owned\nanswers: human'));
  await cli(['ask', '--domain', 'git-workflow', '--text', 'Branching strategy?'], d);
  const agent = await cli(['answer', 'Q1', '--answer', 'trunk-based', '--by', 'Owner'], d);
  assert.equal(agent.code, 4, agent.out + agent.err);
  assert.match(agent.err, /E-HUMAN-REQUIRED/);
  assert.equal((await cli(['answer', 'Q1', '--answer', 'trunk-based', '--by', 'Owner'], d, yes)).code, 0);
  assert.equal(JSON.parse(read(d, '.rulesmith/project/rules.json')).questions[0].via, 'terminal');
});

test('cross-references: a same-file section and a rule file the project does not have are both checked', async () => {
  const d = await witness();
  edit(d, '.rulesmith/rules/security.md', (s) => s + '\nSee §Pagination for lists, and `error-codes.md` for the codes.\n');
  const r = await cli(['audit', '--json'], d);
  const c = r.json.data.checks.find((x: { id: string }) => x.id === 'cross-references');
  assert.equal(c.status, 'fail');
  assert.ok(c.offenders.some((o: string) => /security\.md has no section "Pagination/.test(o)), c.offenders.join('\n'));
  assert.ok(c.offenders.some((o: string) => /names error-codes\.md, which this rule set does not have/.test(o)), c.offenders.join('\n'));
});

test('template-coverage refuses a rule file whose template notes were not acknowledged in the report', async () => {
  const d = await witness();
  edit(d, '.rulesmith/project/rules-report.md', (s) => s.replace(/^- notes: security\.md — .*\n/m, ''));
  const r = await cli(['audit', '--json'], d);
  const c = r.json.data.checks.find((x: { id: string }) => x.id === 'template-coverage');
  assert.equal(c.status, 'fail');
  assert.ok(c.offenders.some((o: string) => /security\.md: no "notes: security\.md — <what its generator notes changed>" line/.test(o)), c.offenders.join('\n'));
});

test('status and audit say, for a machine, which file and line carry each problem', async () => {
  const d = await witness();
  edit(d, '.rulesmith/rules/security.md', (s) => s + '\nRead `config/ghost.yaml` before any change.\n');
  const a = await cli(['audit', '--json'], d);
  const c = a.json.data.checks.find((x: { id: string }) => x.id === 'no-contamination');
  assert.equal(c.status, 'fail');
  assert.deepEqual(c.files, ['.rulesmith/rules/security.md']);
  const hit = c.locations.find((l: { message: string }) => /ghost\.yaml/.test(l.message));
  assert.equal(hit.file, '.rulesmith/rules/security.md');
  assert.equal(typeof hit.line, 'number');
  const s = await cli(['status', '--json'], d);
  const p = s.json.data.problems.find((x: { id: string }) => x.id === 'no-contamination');
  assert.equal(p.owner, 'agent');
  assert.equal(p.kind, 'audit');
  assert.ok(p.locations.some((l: { file: string; line: number }) => l.file === '.rulesmith/rules/security.md' && l.line > 0));
  assert.ok(s.json.data.files_to_fix.includes('.rulesmith/rules/security.md'));
  const dr = await cli(['doctor', '--json'], d);
  assert.ok(Array.isArray(dr.json.data.items) && dr.json.data.items.every((i: { status: string }) => ['pass', 'warn', 'fail'].includes(i.status)));
  assert.ok(dr.json.data.audit_failures.some((f: { id: string; files: string[] }) => f.id === 'no-contamination' && f.files.includes('.rulesmith/rules/security.md')));
});

test('bulk omission is refused: a shared reason, a thin reason, and most of a template left out', async () => {
  const d = await witness();
  // A script that writes one-line files and omits everything with the same boilerplate reason.
  const lines = fs.readFileSync(path.join(d, '.rulesmith/project/rules-report.md'), 'utf8').split('\n');
  let first = true;
  const bulk = lines.map((l) => { if (!/^- omitted: security\.md/.test(l)) return l; const t = first ? ' — n/a' : ' — not needed here'; first = false; return l.replace(/ — .*$/, t); }).join('\n');
  fs.writeFileSync(path.join(d, '.rulesmith/project/rules-report.md'), bulk);
  const r = await cli(['audit', '--json'], d);
  const c = r.json.data.checks.find((x: { id: string }) => x.id === 'template-coverage');
  assert.equal(c.status, 'fail');
  assert.ok(c.offenders.some((o: string) => /security\.md: the same reason "not needed here" is given for \d+ omitted sections/.test(o)), c.offenders.join('\n'));
  assert.ok(c.offenders.some((o: string) => /fewer than 3 words/.test(o)), c.offenders.join('\n'));
});

test('a file that omits most of its template needs an approved exception with a reason', async () => {
  const d = await witness();
  const cfg = readConfig(d);
  cfg.exceptions = { ...(cfg.exceptions ?? {}), omissions: [] };
  writeConfig(d, cfg);
  let c = (await cli(['audit', '--json'], d)).json.data.checks.find((x: { id: string }) => x.id === 'template-coverage');
  assert.equal(c.status, 'fail');
  assert.ok(c.offenders.some((o: string) => /omits \d+ of \d+ template sections \(ceiling 50%\)/.test(o)), c.offenders.join('\n'));
  addExceptions(d, { omissions: [{ file: 'security.md', reason: 'a stand-in file' }, { file: 'quality-gates.md', reason: 'a stand-in file' }, ...(readConfig(d).exceptions?.omissions ?? [])] });
  c = (await cli(['audit', '--json'], d)).json.data.checks.find((x: { id: string }) => x.id === 'template-coverage');
  assert.ok(!c.offenders.some((o: string) => /ceiling 50%/.test(o)), c.offenders.join('\n'));
  // The exception is part of the approval: it lists in rulesmith exceptions.
  const e = await cli(['exceptions', '--json'], d);
  assert.ok(e.json.data.rows.some((x: { kind: string; path: string }) => x.kind === 'OMISSION' && x.path === 'security.md'));
});

const withReact = (d: string): void => put(d, 'package.json', JSON.stringify({ name: 'fixture-project', type: 'module', scripts: { test: 'node --test' }, dependencies: { react: '^19.0.0' } }));
const reportLine = (d: string, line: string): void => edit(d, '.rulesmith/project/rules-report.md', (s) => s.trimEnd() + '\n' + line + '\n');
const overlayOffenders = async (d: string): Promise<string[]> => (await status(d, 'template-coverage')).offenders.filter((o: string) => /overlay/.test(o));

test('an overlay the stack calls for must be applied or refused with a reason', async () => {
  const d = await witness();
  assert.deepEqual(await overlayOffenders(d), []);
  withReact(d);
  const none = await overlayOffenders(d);
  assert.equal(none.length, 1, none.join('\n'));
  assert.match(none[0], /overlay react applies \(dependency react\)/);
  reportLine(d, '- no overlay: react — this module renders no component tree');
  assert.deepEqual(await overlayOffenders(d), []);
});

test('an overlay recorded as merged needs one of its sections in a rule file, and a real reason', async () => {
  const d = await witness();
  withReact(d);
  reportLine(d, '- overlay: react — merged');
  assert.match((await overlayOffenders(d)).join('\n'), /fewer than 3 words/);
  edit(d, '.rulesmith/project/rules-report.md', (s) => s.replace('- overlay: react — merged', '- overlay: react — merged into security.md'));
  assert.match((await overlayOffenders(d)).join('\n'), /overlay react was merged, but none of its sections/);
  edit(d, '.rulesmith/rules/security.md', (s) => s.trimEnd() + '\n\n## Component Boundaries\n\nA component is a pure function of its props.\n');
  assert.deepEqual(await overlayOffenders(d), []);
});

test('an overlay whose name holds a hyphen is read whole from its report line', async () => {
  const d = await witness();
  put(d, 'package.json', JSON.stringify({ name: 'fixture-project', type: 'module', scripts: { test: 'node --test' }, dependencies: { express: '^4.21.0' } }));
  assert.ok((await overlayOffenders(d)).some((x: string) => /overlay node-express applies/.test(x)));
  reportLine(d, '- no overlay: node-express — this module serves no HTTP route at all');
  assert.deepEqual(await overlayOffenders(d), []);
});

test('a React runtime inside an Angular project needs no React overlay', async () => {
  const d = await witness();
  put(d, 'package.json', JSON.stringify({ name: 'fixture-project', type: 'module', scripts: { test: 'node --test' }, dependencies: { react: '^19.0.0', '@angular/core': '^20.0.0' } }));
  const o = await overlayOffenders(d);
  assert.ok(!o.some((x: string) => /overlay react/.test(x)), o.join('\n'));
  assert.ok(o.some((x: string) => /overlay angular applies/.test(x)), o.join('\n'));
});

test('guest profile: status says the rules live on this machine and CI cannot verify them', async () => {
  const d = await readyProject('guest');
  const s = await cli(['status', '--json'], d);
  assert.equal(s.json.data.profile, 'guest');
  assert.equal(s.json.data.ci_verifies_rules, false);
  assert.match(s.json.data.guest_note, /excluded from Git.*CI cannot verify them/);
  const owned = await cli(['status', '--json'], await readyProject());
  assert.equal(owned.json.data.ci_verifies_rules, undefined);
});

const pkgWith = (deps: { [k: string]: string }): string => JSON.stringify({ name: 'p', scripts: { test: 'echo' }, dependencies: deps });
for (const [overlay, file, text] of [
  ['python', 'pyproject.toml', '[project]\nname = "p"\n'],
  ['go', 'go.mod', 'module example.com/p\n\ngo 1.26\n'],
  ['rust', 'Cargo.toml', '[package]\nname = "p"\nversion = "0.1.0"\n'],
  ['dotnet', 'Shop.csproj', '<Project Sdk="Microsoft.NET.Sdk.Web" />\n'],
  ['kotlin', 'src/main/kotlin/App.kt', 'fun main() = println("p")\n'],
  ['vue', 'nuxt.config.ts', 'export default defineNuxtConfig({})\n'],
  ['svelte', 'svelte.config.js', 'export default {}\n'],
]) {
  test(`the ${overlay} overlay is required where the project carries a ${file}`, async () => {
    const d = await witness();
    put(d, file, text);
    const o = await overlayOffenders(d);
    assert.ok(o.some((x: string) => new RegExp(`overlay ${overlay} applies \\(file `).test(x)), o.join('\n'));
    reportLine(d, `- no overlay: ${overlay} — this module is a script folder with no ${overlay} code`);
    assert.deepEqual(await overlayOffenders(d), []);
  });
}

test('a one-word reason does not settle an optional domain', async () => {
  const d = await witness();
  const r = await cli(['domain', 'forms', '--status', 'not-applicable', '--reason', 'x'], d);
  assert.equal(r.code, 2, r.out + r.err);
  assert.match(r.err, /at least 3 words/);
});

test('a rule set with no gate at all fails gates-resolve', async () => {
  const d = await witness();
  edit(d, '.rulesmith/rules/quality-gates.md', (s) => s.replace(/```yaml\s*\ngates:[\s\S]*?```/, ''));
  const a = await cli(['audit', '--json'], d);
  const c = a.json.data.checks.find((x: { id: string }) => x.id === 'gates-resolve');
  assert.equal(c.status, 'fail', JSON.stringify(c));
  assert.match(c.offenders.join('\n'), /no gate is declared/);
});

for (const dep of ['pg', 'mysql2', 'mongodb']) {
  test(`a database driver (${dep}) makes data-and-state apply`, async () => {
    const d = await witness();
    put(d, 'package.json', JSON.stringify({ name: 'p', scripts: { test: 'echo' }, dependencies: { [dep]: '^1.0.0' } }));
    await cli(['domain', 'data-and-state', '--status', 'not-applicable', '--reason', 'no state in this project'], d);
    const a = await cli(['audit', '--json'], d);
    const c = a.json.data.checks.find((x: { id: string }) => x.id === 'domain-signals');
    assert.equal(c.status, 'fail', JSON.stringify(c));
  });
}

for (const [overlay, deps] of [['vue', { vue: '^3.5.0' }], ['svelte', { svelte: '^5.0.0' }], ['node-express', { express: '^5.2.0' }]] as const) {
  test(`the ${overlay} overlay is required where a manifest carries its dependency`, async () => {
    const d = await witness();
    put(d, 'package.json', pkgWith(deps));
    assert.ok((await overlayOffenders(d)).some((x: string) => new RegExp(`overlay ${overlay} applies \\(dependency `).test(x)));
  });
}

test('the kotlin overlay is required where the build applies the Kotlin plugin, and not in the android folder of a Flutter app', async () => {
  const d = await witness();
  put(d, 'build.gradle.kts', 'plugins {\n  kotlin("jvm") version "2.4.20"\n}\n');
  assert.ok((await overlayOffenders(d)).some((x: string) => /overlay kotlin applies \(dependency kotlin\("jvm"\)/.test(x)));
  const f = await witness();
  put(f, 'pubspec.yaml', 'name: p\ndependencies:\n  flutter:\n    sdk: flutter\n');
  put(f, 'android/app/src/main/kotlin/MainActivity.kt', 'class MainActivity\n');
  const o = await overlayOffenders(f);
  assert.ok(!o.some((x: string) => /overlay kotlin/.test(x)), o.join('\n'));
  assert.ok(o.some((x: string) => /overlay flutter-dart applies/.test(x)), o.join('\n'));
});

test('express under NestJS needs the NestJS overlay, not the Express one', async () => {
  const d = await witness();
  put(d, 'package.json', pkgWith({ '@nestjs/core': '^12.0.0', express: '^5.2.0' }));
  const o = await overlayOffenders(d);
  assert.ok(!o.some((x: string) => /overlay node-express/.test(x)), o.join('\n'));
  assert.ok(o.some((x: string) => /overlay node-nestjs applies/.test(x)), o.join('\n'));
});

test('audit and approve show how many bans a gate holds and how many only a reviewer remembers', async () => {
  const d = await witness();
  edit(d, '.rulesmith/rules/security.md', (s) => s.trimEnd() + '\n\n## Banned\n\n| Banned | Use instead | Enforced by |\n|---|---|---|\n| `eval` | a parser | `no-eval` gate |\n| a secret in a log line | a redacted field | review |\n')
  const a = await cli(['audit', '--json'], d);
  assert.deepEqual({ bans: a.json.data.enforcement.bans, mechanical: a.json.data.enforcement.mechanical }, { bans: 2, mechanical: 1 });
  assert.equal(a.json.data.enforcement.review_only[0].ban, 'a secret in a log line');
  const text = await cli(['audit'], d);
  assert.match(text.out + text.err, /Bans held by a gate or a tool: 1 of 2 \(50 %\); 1 by review alone/);
});

test('a one-way door switched off needs a known id and a reason, and the allow list changes the approval', async () => {
  const d = await witness();
  appendDoors(d, { allow: [{ id: 'package-publish' }, { id: 'ghost', reason: 'a door that does not exist' }], add: [{ id: 'bad', pattern: '(' }] });
  const c = await status(d, 'exceptions');
  assert.equal(c.status, 'fail');
  const all = c.offenders.join('\n');
  assert.match(all, /one_way_doors\.allow "package-publish" needs a reason/);
  assert.match(all, /unknown door "ghost"/);
  assert.match(all, /one_way_doors\.add\[0\] "bad" pattern does not compile/);
});
