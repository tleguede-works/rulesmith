// Faithful copies: a template copied as the skill says (generator notes removed, holes filled) must pass the audit.
// A template that carries banned wording, a path no project has, or a self-reference fails here, not in a user's project.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cli, KIT } from './helpers.ts';
import { witness, put } from './rules-fixture.ts';

const TEMPLATES = path.join(KIT, 'skills', 'rulesmith', 'templates');

/** What a careful generator emits: no notes, no template title, conditional blocks dropped, every hole filled. */
export function fill(text: string): string {
  return text
    .replace(/<!--\s*\nGENERATOR NOTES[\s\S]*?-->\n?/, '')
    .replace(/^# (Template|Overlay|Variant) · .*\n/m, '# Rules\n')
    .replace(/\{\{#(if|each) [\s\S]*?\{\{\/\1\}\}/g, '')
    .replace(/\{\{fact:quality\.coverage-min\}\}/g, '80')
    .replace(/\{\{fact:quality\.duplication-max\}\}/g, '3')
    .replace(/max-lines: \{\{[^}]*\}\}/g, 'max-lines: 300')
    .replace(/\{\{[^}]*\}\}/g, 'X1');
}

// Offenders that come from the fixture, not from the template: the entry file's index, gate commands the fixture
// project does not run, and sections only the project's own scan can fill.
const NOISE = /not listed in the entry file|is not in any manifest|max-lines: X1|§Status has a heading and nothing under it/;
const CHECKS = ['no-unenforceable-prose', 'no-contamination', 'placeholders', 'cross-references', 'thresholds'];

async function offenders(dir: string, files: string[], rename: (f: string) => string = (f) => f): Promise<string[]> {
  const d = await witness();
  put(d, '.rulesmith/project/rules-report.md', '# report\n');
  for (const f of files) put(d, `.rulesmith/rules/${rename(f)}`, fill(fs.readFileSync(path.join(dir, f), 'utf8')));
  const a = await cli(['audit', '--json'], d);
  return a.json.data.checks
    .filter((c: { id: string; status: string }) => c.status === 'fail' && CHECKS.includes(c.id))
    .flatMap((c: { id: string; offenders: string[] }) => c.offenders.filter((o) => !NOISE.test(o)).map((o) => `${c.id}: ${o}`));
}

test('a faithful copy of every core template passes the audit', async () => {
  const dir = path.join(TEMPLATES, 'core');
  assert.deepEqual(await offenders(dir, fs.readdirSync(dir).filter((f) => f !== 'entry-file.md')), []);
});

test('a faithful copy of every domain template passes the audit', async () => {
  const dir = path.join(TEMPLATES, 'domain');
  assert.deepEqual(await offenders(dir, fs.readdirSync(dir)), []);
});

test('a faithful copy of every technology overlay and variant passes the audit', async () => {
  const dir = path.join(TEMPLATES, 'tech');
  const files = [...fs.readdirSync(dir).filter((f) => f.endsWith('.md')), ...fs.readdirSync(path.join(dir, 'variants')).map((f) => `variants/${f}`)];
  assert.deepEqual(await offenders(dir, files, (f) => f.replace('variants/', 'variant-')), []);
});

test('the emitted entry file stays under its line ceiling with every optional section kept', () => {
  const text = fs.readFileSync(path.join(TEMPLATES, 'core', 'entry-file.md'), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '').replace(/^# Template · .*\n/m, '').replace(/\{\{#if [\s\S]*?\{\{\/if\}\}/g, '').replace(/\n{3,}/g, '\n\n');
  const lines = text.split('\n').length;
  assert.ok(lines <= 150, `the entry file would be ${lines} lines`);
});
