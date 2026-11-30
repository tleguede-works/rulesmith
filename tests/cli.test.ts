// The CLI contract: help, version, exit codes, JSON, no colour off a terminal, no prompt without one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cli, proc, makeProject } from './helpers.ts';

const notARepo = (): string => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rulesmith-norepo-'));
  return d;
};

test('--version prints the package version and exits 0', () => {
  const r = proc(['--version'], notARepo());
  assert.equal(r.code, 0);
  assert.match(r.out.trim(), /^\d+\.\d+\.\d+$/);
});

test('-h and --help exit 0 and lead with the groups', () => {
  for (const flag of ['-h', '--help']) {
    const r = proc([flag], notARepo());
    assert.equal(r.code, 0, `${flag}: ${r.err}`);
    assert.match(r.out, /Start here/);
    assert.match(r.out, /The commit gate/);
  }
});

test('help <command> explains one command and an unknown one exits 2', () => {
  const ok = proc(['help', 'check'], notARepo());
  assert.equal(ok.code, 0);
  assert.match(ok.out, /rulesmith check --staged/);
  const bad = proc(['help', 'nope'], notARepo());
  assert.equal(bad.code, 2);
  assert.match(bad.err, /unknown command/);
});

test('no arguments prints the screen and exits 2 (a usage error, not a crash)', () => {
  const r = proc([], notARepo());
  assert.equal(r.code, 2);
  assert.match(r.out, /rulesmith \d+\.\d+\.\d+/);
});

test('an unknown flag exits 2 with a fix line', () => {
  const r = proc(['audit', '--bogus'], notARepo());
  assert.equal(r.code, 2);
  assert.match(r.err, /E-USAGE/);
  assert.match(r.err, /rulesmith help/);
});

test('outside a Git repository, a project command exits 3 naming the prerequisite', () => {
  const r = proc(['audit'], notARepo());
  assert.equal(r.code, 3);
  assert.match(r.err, /E-PREREQ-REPO/);
});

test('--json gives a stable shape, and only JSON, on stdout', async () => {
  const d = makeProject();
  await cli(['init'], d);
  const r = await cli(['audit', '--json'], d);
  assert.ok(r.json, r.out);
  assert.equal(typeof r.json.ok, 'boolean');
  assert.equal(typeof r.json.title, 'string');
  assert.ok(Array.isArray(r.json.steps));
  assert.equal(typeof r.json.result, 'string');
});

test('piped output carries no ANSI escape', () => {
  const r = proc(['--help'], notARepo());
  assert.ok(!/\u001b\[/.test(r.out), 'no escape code on a pipe');
});

test('a command that needs the owner refuses a non-interactive stdin with exit 4', async () => {
  const d = makeProject();
  await cli(['init'], d);
  const r = proc(['approve', '--by', 'Owner'], d);
  assert.equal(r.code, 4);
  assert.match(r.err, /E-HUMAN-REQUIRED/);
});

test('--no-input without a test command exits 2 naming the flag that supplies it', () => {
  const d = makeProject();
  const pkg = JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8'));
  delete pkg.scripts;
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify(pkg));
  const r = proc(['init', '--no-input'], d);
  assert.equal(r.code, 2);
  assert.match(r.err, /--test/);
});
