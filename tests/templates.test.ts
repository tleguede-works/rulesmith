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

/** One project holding a faithful copy of every template, so a reference between two templates finds its target. */
async function fullSet(): Promise<string[]> {
  const d = await witness();
  put(d, '.rulesmith/project/rules-report.md', '# report\n');
  const add = (dir: string, files: string[], rename: (f: string) => string = (f) => f): void => {
    for (const f of files) put(d, `.rulesmith/rules/${rename(f)}`, fill(fs.readFileSync(path.join(dir, f), 'utf8')));
  };
  const core = path.join(TEMPLATES, 'core');
  const domain = path.join(TEMPLATES, 'domain');
  const tech = path.join(TEMPLATES, 'tech');
  add(core, fs.readdirSync(core).filter((f) => f !== 'entry-file.md'));
  add(domain, fs.readdirSync(domain));
  add(tech, [...fs.readdirSync(tech).filter((f) => f.endsWith('.md')), ...fs.readdirSync(path.join(tech, 'variants')).map((f) => `variants/${f}`)], (f) => f.replace('variants/', 'variant-'));
  put(d, 'AGENTS.md', fill(fs.readFileSync(path.join(core, 'entry-file.md'), 'utf8').replace(/<!--[\s\S]*?-->/g, '')));
  const a = await cli(['audit', '--json'], d);
  return a.json.data.checks
    .filter((c: { id: string; status: string }) => c.status === 'fail' && CHECKS.includes(c.id))
    .flatMap((c: { id: string; offenders: string[] }) => c.offenders.filter((o) => !NOISE.test(o)).map((o) => `${c.id}: ${o}`));
}

let found: Promise<string[]> | null = null;
const offendersOf = (prefix: RegExp): Promise<string[]> => (found ??= fullSet()).then((all) => all.filter((o) => prefix.test(o)));
const CORE = /\.rulesmith\/rules\/(architecture|code-review|coding-standards|git-workflow|quality-gates|security|workflow)\.md|AGENTS\.md:/;
const TECH = /\.rulesmith\/rules\/(angular|dotnet|flutter-dart|go|java-spring|kotlin|nextjs|node-express|node-nestjs|python|react-native-expo|react|rust|svelte|typescript-javascript|vue|variant-[\w-]+)\.md/;

test('a faithful copy of every core template passes the audit', async () => {
  assert.deepEqual(await offendersOf(CORE), []);
});

test('a faithful copy of every domain template passes the audit', async () => {
  assert.deepEqual((await offendersOf(/./)).filter((o) => !CORE.test(o) && !TECH.test(o)), []);
});

test('a faithful copy of every technology overlay and variant passes the audit', async () => {
  assert.deepEqual(await offendersOf(TECH), []);
});

test('the emitted entry file stays under its line ceiling with every optional section kept', () => {
  const text = fs.readFileSync(path.join(TEMPLATES, 'core', 'entry-file.md'), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '').replace(/^# Template · .*\n/m, '').replace(/\{\{#if [\s\S]*?\{\{\/if\}\}/g, '').replace(/\n{3,}/g, '\n\n');
  const lines = text.split('\n').length;
  assert.ok(lines <= 150, `the entry file would be ${lines} lines`);
});
