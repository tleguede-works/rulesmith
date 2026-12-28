// The measured gates: indicators held to a threshold or to the baseline, new code measured on its own, the Stop hook
// that refuses the end of a turn on a failing lint, and the indicators init proposes from the project's own tools.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { cli, makeProject, readyProject, cleanEnv } from './helpers.ts';
import { readConfig, writeConfig, DIMENSIONS, MEASURES, type Indicator } from '../cli/core/config.ts';
import { parseLcov, lcovCoverage, judge, indicatorProblems, blocks } from '../cli/core/quality.ts';
import { detectIndicators } from '../cli/core/detect.ts';
import { renderShim } from '../cli/core/hooks.ts';

const g = (d: string, ...a: string[]): string => execFileSync('git', a, { cwd: d, env: cleanEnv(), stdio: 'pipe', encoding: 'utf8' });

function setIndicators(d: string, indicators: Indicator[], patch: (c: ReturnType<typeof readConfig>) => void = () => {}): void {
  const c = readConfig(d);
  c.indicators = indicators;
  patch(c);
  writeConfig(d, c);
}

const say = (text: string): string => `node -e "console.log('${text}')"`;

test('lcov: line coverage over the whole report, and over the given lines only', () => {
  const report = parseLcov('TN:\nSF:src/a.ts\nDA:1,1\nDA:2,0\nDA:3,4\nend_of_record\nSF:src/b.ts\nDA:1,0\nend_of_record\n', '/p', '/p');
  assert.deepEqual(lcovCoverage(report), { percent: 50, covered: 2, total: 4 });
  assert.deepEqual(lcovCoverage(report, new Map([['src/a.ts', new Set([2, 3])]])), { percent: 50, covered: 1, total: 2 });
  assert.equal(lcovCoverage(report, new Map([['src/c.ts', new Set([1])]])).percent, null);
  // Rounded down: 2 of 3 is 66.66, never 66.67.
  assert.equal(lcovCoverage(parseLcov('SF:x.ts\nDA:1,1\nDA:2,1\nDA:3,0\nend_of_record\n', '/p', '/p')).percent, 66.66);
});

test('judge: the threshold first, then the baseline, and an absent tool never passes', () => {
  const ind: Indicator = { id: 'cov', command: 'x', pattern: '(\\d+)', better: 'higher', threshold: 80 };
  assert.equal(judge(ind, { value: 85, failure: null, output_tail: '' }, null).status, 'pass');
  assert.equal(judge(ind, { value: 79.99, failure: null, output_tail: '' }, null).status, 'fail');
  assert.equal(judge(ind, { value: null, failure: 'not found', output_tail: '' }, null).status, 'absent');
  const ratchet: Indicator = { id: 'dup', command: 'x', pattern: '(\\d+)', better: 'lower' };
  const baseline = { indicators: [{ id: 'dup', command: 'x', status: 'measured', value: 12, better: 'lower', output_tail: '' }] } as any;
  assert.equal(judge(ratchet, { value: 12, failure: null, output_tail: '' }, baseline).status, 'pass');
  assert.equal(judge(ratchet, { value: 12.5, failure: null, output_tail: '' }, baseline).status, 'fail');
  const free = judge(ratchet, { value: 12, failure: null, output_tail: '' }, null);
  assert.equal(free.status, 'unbounded');
  assert.equal(blocks(free), false);
  assert.equal(blocks(free, true), true);
  const exit: Indicator = { id: 'sast', command: 'x', measure: 'exit', better: 'lower' };
  assert.equal(judge(exit, { value: 1, failure: null, output_tail: '' }, null).status, 'fail');
  assert.equal(judge(exit, { value: 0, failure: null, output_tail: '' }, null).status, 'pass');
});

test('indicator problems: a malformed indicator is named before anything runs', () => {
  const problems = indicatorProblems({ indicators: [
    { id: 'a', command: 'x', better: 'higher' },
    { id: 'a', command: 'y', pattern: '(', better: 'up' },
    { id: 'b', command: 'z', measure: 'exit', better: 'lower', scope: 'new-code', dimension: 'speed' },
  ] } as any, DIMENSIONS, MEASURES);
  assert.ok(problems.some((p) => /needs a pattern/.test(p)));
  assert.ok(problems.some((p) => /used twice/.test(p)));
  assert.ok(problems.some((p) => /better must be/.test(p)));
  assert.ok(problems.some((p) => /does not compile/.test(p)));
  assert.ok(problems.some((p) => /dimension must be/.test(p)));
  assert.ok(problems.some((p) => /\{base\}/.test(p)));
});

test('quality holds a pattern indicator to its threshold, and fails under it', async () => {
  const d = await readyProject();
  setIndicators(d, [{ id: 'coverage', dimension: 'coverage', command: say('All files 85.5%'), pattern: '(\\d+(?:\\.\\d+)?)%', better: 'higher', threshold: 80 }]);
  const ok = await cli(['quality'], d);
  assert.equal(ok.code, 0, ok.out + ok.err);
  assert.match(ok.out, /PASS {2}coverage \[coverage\]: 85\.5, limit ≥ 80/);
  setIndicators(d, [{ id: 'coverage', command: say('All files 85.5%'), pattern: '(\\d+(?:\\.\\d+)?)%', better: 'higher', threshold: 90 }]);
  const ko = await cli(['quality'], d);
  assert.equal(ko.code, 1);
  assert.match(ko.err, /FAIL {2}coverage: 85\.5, limit ≥ 90/);
});

test('quality: a missing tool is absent, and absent blocks', async () => {
  const d = await readyProject();
  setIndicators(d, [{ id: 'sast', command: 'rulesmith-no-such-tool-xyz --error', measure: 'exit', better: 'lower' }]);
  const r = await cli(['quality'], d);
  assert.equal(r.code, 1);
  assert.match(r.err, /ABSENT {2}sast: the command was not found/);
});

test('quality: an indicator with neither threshold nor baseline warns, and --strict fails it', async () => {
  const d = await readyProject();
  setIndicators(d, [{ id: 'dup', command: say('4.2'), pattern: '(\\d+\\.\\d+)', better: 'lower' }]);
  const r = await cli(['quality'], d);
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /WARN {2}dup: 4\.2, measured but held to nothing/);
  assert.equal((await cli(['quality', '--strict'], d)).code, 1);
});

test('quality: a new-code lcov indicator counts only the lines the branch adds', async () => {
  const d = await readyProject();
  g(d, 'add', '-A'); g(d, 'commit', '--no-verify', '-qm', 'chore: adopt');
  g(d, 'checkout', '-qb', 'feat');
  fs.writeFileSync(path.join(d, 'src', 'new.ts'), 'export const a = 1;\nexport const b = 2;\n');
  g(d, 'add', '-A'); g(d, 'commit', '--no-verify', '-qm', 'feat: new');
  // The old file is covered at 0 %, the new one at 50 %: the project figure and the new-code figure differ.
  const lcov = 'SF:src/app.ts\\nDA:1,0\\nend_of_record\\nSF:src/new.ts\\nDA:1,3\\nDA:2,0\\nend_of_record\\n';
  fs.writeFileSync(path.join(d, 'write-lcov.mjs'), `import fs from 'node:fs';\nfs.mkdirSync('coverage', { recursive: true });\nfs.writeFileSync('coverage/lcov.info', '${lcov}');\n`);
  setIndicators(d, [
    { id: 'coverage-new', dimension: 'coverage', command: 'node write-lcov.mjs', measure: 'lcov', scope: 'new-code', better: 'higher', threshold: 50 },
    { id: 'coverage-all', dimension: 'coverage', command: 'node write-lcov.mjs', measure: 'lcov', better: 'higher', threshold: 50 },
  ]);
  const r = await cli(['quality', '--json'], d);
  const byId = Object.fromEntries(r.json.data.results.map((x: any) => [x.id, x]));
  assert.equal(byId['coverage-new'].value, 50);
  assert.equal(byId['coverage-new'].status, 'pass');
  assert.equal(byId['coverage-all'].value, 33.33);
  assert.equal(byId['coverage-all'].status, 'fail');
  assert.equal(r.code, 1);
});

test('quality: {base} is replaced by the base commit, and without a base the indicator is absent', async () => {
  const d = await readyProject();
  setIndicators(d, [{ id: 'sast', command: 'node -e "process.exit(process.argv[1] ? 0 : 1)" {base}', measure: 'exit', better: 'lower', scope: 'new-code' }]);
  // On main itself there is no base: the new code cannot be delimited.
  const none = await cli(['quality'], d);
  assert.equal(none.code, 1);
  assert.match(none.err, /ABSENT {2}sast \(new code\): no base commit/);
  const head = g(d, 'rev-parse', 'HEAD').trim();
  const given = await cli(['quality', '--base', head], d);
  assert.equal(given.code, 0, given.out + given.err);
  assert.equal((await cli(['quality', '--base', 'no-such-ref'], d)).code, 3);
});

test('the pre-push hook runs verify with --quality', () => {
  assert.match(renderShim('pre-push', 'owned'), /verify --base "\$base" --quality/);
});

test('finish: a failing lint on a changed tree blocks the stop, once per state of the tree', async () => {
  const d = await readyProject();
  const c = readConfig(d);
  fs.writeFileSync(path.join(d, 'lint.mjs'), "console.error('src/app.ts:1 no-unused-vars'); process.exit(1);\n");
  c.modules[0].commands.lint = 'node lint.mjs';
  writeConfig(d, c);
  const event = (active: boolean): string => JSON.stringify({ hook_event_name: 'Stop', cwd: d, stop_hook_active: active });
  const first = await cli(['finish'], d, undefined, event(false));
  assert.equal(first.code, 0);
  const out = JSON.parse(first.out);
  assert.equal(out.decision, 'block');
  assert.match(out.reason, /no-unused-vars/);
  // Refused already and nothing changed: the stop goes through, said aloud, instead of looping.
  const again = JSON.parse((await cli(['finish'], d, undefined, event(true))).out);
  assert.equal(again.decision, undefined);
  assert.match(again.systemMessage, /still fails/);
  // A change after the refusal is checked again.
  fs.writeFileSync(path.join(d, 'src', 'app.ts'), 'export const x = 2;\n');
  assert.equal(JSON.parse((await cli(['finish'], d, undefined, event(true))).out).decision, 'block');
});

test('finish: a clean tree, an unconfirmed config and a passing lint all let the turn end', async () => {
  const d = await readyProject();
  const c = readConfig(d);
  c.modules[0].commands.lint = 'node -e "process.exit(0)"';
  writeConfig(d, c);
  const ev = JSON.stringify({ hook_event_name: 'Stop', cwd: d });
  assert.equal((await cli(['finish'], d, undefined, ev)).out.trim(), '');
  g(d, 'add', '-A'); g(d, 'commit', '--no-verify', '-qm', 'chore: adopt');
  c.modules[0].commands.lint = 'node -e "process.exit(1)"';
  writeConfig(d, c);
  g(d, 'add', '-A'); g(d, 'commit', '--no-verify', '-qm', 'chore: lint');
  assert.equal((await cli(['finish'], d, undefined, ev)).out.trim(), '', 'a clean tree has nothing to check');
  const u = makeProject();
  await cli(['init'], u);
  const uc = readConfig(u);
  uc.modules[0].commands.lint = 'node -e "process.exit(1)"';
  writeConfig(u, uc);
  assert.equal((await cli(['finish'], u, undefined, JSON.stringify({ cwd: u }))).out.trim(), '', 'unconfirmed commands hold nothing');
  const outside = await cli(['finish'], d, undefined, JSON.stringify({ cwd: path.dirname(d) }));
  assert.equal(outside.out.trim(), '');
});

test('init proposes the indicators the project\'s own tools measure, unconfirmed', async () => {
  const d = makeProject();
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name: 'x', scripts: { test: 'node --test', 'test:coverage': 'c8 node --test' }, devDependencies: { jscpd: '^4', knip: '^5' } }));
  fs.writeFileSync(path.join(d, 'package-lock.json'), '{}');
  fs.writeFileSync(path.join(d, '.semgrep.yml'), 'rules: []\n');
  fs.writeFileSync(path.join(d, 'sonar-project.properties'), 'sonar.projectKey=x\n');
  const p = detectIndicators(d, { coverage: 80, duplication: 3 });
  assert.deepEqual(p.indicators.map((i) => i.id), ['coverage', 'duplication', 'dead-code', 'vulnerabilities', 'sast']);
  assert.equal(p.sonar, true);
  assert.deepEqual(indicatorProblems({ indicators: p.indicators } as any, DIMENSIONS, MEASURES), []);
  const r = await cli(['init', '--json'], d);
  assert.equal(r.code, 0, r.out + r.err);
  assert.deepEqual(r.json.data.indicators, ['coverage', 'duplication', 'dead-code', 'vulnerabilities', 'sast']);
  assert.equal(readConfig(d).indicators?.[0].threshold, 80);
  assert.equal(readConfig(d).confirmed, false);
  assert.deepEqual(detectIndicators(makeProject(), { coverage: 80, duplication: 3 }).indicators, []);
});

test('verify --quality adds the failing indicators to the CI verdict; without the flag they do not run', async () => {
  const { witness, ready } = await import('./rules-fixture.ts');
  const { yes } = await import('./helpers.ts');
  const d = await witness();
  await ready(d);
  assert.equal((await cli(['approve', '--by', 'Owner'], d, yes)).code, 0);
  setIndicators(d, [{ id: 'coverage', command: say('41%'), pattern: '(\\d+)%', better: 'higher', threshold: 80 }]);
  const without = await cli(['verify', '--json'], d);
  assert.ok(!without.json.data.failures.some((f: string) => /^quality/.test(f)), without.out);
  assert.equal(without.json.data.quality, null);
  const withQ = await cli(['verify', '--quality', '--json'], d);
  assert.equal(withQ.code, 1);
  assert.ok(withQ.json.data.failures.includes('quality coverage: 41, limit ≥ 80'), withQ.out);
});
