// The measured quality gates: each indicator of the config, run, read, and held to its limit. A SonarQube quality gate
// judges the same dimensions in the pipeline; these run on the developer's machine first, so the pipeline confirms
// what the project already knows instead of discovering it.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { Config, Indicator } from './config.ts';
import type { Baseline } from './baseline.ts';
import { readDiff } from './diff.ts';

export type QualityStatus = 'pass' | 'fail' | 'absent' | 'unbounded' | 'empty';
export interface QualityResult {
  id: string; dimension: string | null; scope: 'project' | 'new-code'; command: string;
  status: QualityStatus; value: number | null; threshold: number | null; baseline: number | null; better: 'higher' | 'lower';
  detail: string; output_tail: string;
}
/** One run of an indicator's command, read into a number. */
export interface Measurement { value: number | null; failure: string | null; output_tail: string }

const tail = (s: string): string => s.trim().split('\n').slice(-8).join('\n');
const DEFAULT_REPORT = 'coverage/lcov.info';
/** The output of a shell that could not find the command: the tool is absent, not failing. */
const NOT_FOUND = /command not found|is not recognized as an internal or external command|n'est pas reconnu|not found: |ENOENT/i;

/**
 * Whether the program a command line starts with can be found, read without the shell: a shell's "not found" message
 * is translated with the system, so it cannot be the only test. Unknown shapes (an assignment, a builtin) count as found.
 */
export function programFound(command: string, env: NodeJS.ProcessEnv, cwd: string): boolean {
  const first = command.trim().match(/^(?:"([^"]+)"|'([^']+)'|(\S+))/);
  const word = first ? (first[1] ?? first[2] ?? first[3]) : '';
  if (!word || word.includes('=') || /^[({!]/.test(word)) return true;
  const win = process.platform === 'win32';
  const exts = win ? ['', ...String(env.PATHEXT ?? process.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)] : [''];
  const isFile = (p: string): boolean => { try { return fs.statSync(p).isFile(); } catch { return false; } };
  if (/[\\/]/.test(word)) return exts.some((e) => isFile(path.resolve(cwd, word + e)));
  const BUILTINS = new Set(['cd', 'echo', 'exit', 'test', 'true', 'false', 'set', 'export', 'type', 'call', 'start', 'if', 'for']);
  if (BUILTINS.has(word.toLowerCase())) return true;
  const pathVar = env.PATH ?? env.Path ?? process.env.PATH ?? process.env.Path ?? '';
  const dirs = pathVar.split(path.delimiter).filter(Boolean);
  if (win) dirs.unshift(cwd);
  return dirs.some((d) => exts.some((e) => isFile(path.join(d, word + e))));
}

function run(cwd: string, command: string, env: NodeJS.ProcessEnv, timeoutMs: number): { code: number | null; out: string; timedOut: boolean } {
  const r = spawnSync(command, { cwd, shell: true, encoding: 'utf8', env, timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 });
  const timedOut = (r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
  return { code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, timedOut };
}

/** The lcov report as `file -> line -> hits`, file paths project-relative and POSIX. */
export function parseLcov(text: string, root: string, reportDir: string): Map<string, Map<number, number>> {
  const out = new Map<string, Map<number, number>>();
  let lines: Map<number, number> | null = null;
  for (const raw of text.split(/\r?\n/)) {
    if (raw.startsWith('SF:')) {
      const sf = raw.slice(3).trim();
      const abs = path.isAbsolute(sf) ? sf : fs.existsSync(path.resolve(root, sf)) ? path.resolve(root, sf) : path.resolve(reportDir, sf);
      const rel = path.relative(root, abs).split(path.sep).join('/');
      lines = out.get(rel) ?? new Map();
      out.set(rel, lines);
    } else if (raw.startsWith('DA:') && lines) {
      const [ln, hits] = raw.slice(3).split(',');
      const n = Number(ln), h = Number(hits);
      if (Number.isInteger(n) && Number.isFinite(h)) lines.set(n, Math.max(lines.get(n) ?? 0, h));
    } else if (raw.startsWith('end_of_record')) lines = null;
  }
  return out;
}

/** Line coverage in percent, over every instrumented line, or over the given lines only. Null when nothing is instrumented. */
export function lcovCoverage(report: Map<string, Map<number, number>>, only?: Map<string, Set<number>>): { percent: number | null; covered: number; total: number } {
  let covered = 0, total = 0;
  for (const [file, lines] of report) {
    const wanted = only ? only.get(file) : null;
    if (only && !wanted) continue;
    for (const [n, hits] of lines) {
      if (wanted && !wanted.has(n)) continue;
      total++; if (hits > 0) covered++;
    }
  }
  // Two decimals, rounded down: a rounding step never lifts a failing measure over its threshold.
  return { percent: total ? Math.floor((covered / total) * 10000) / 100 : null, covered, total };
}

/** Run one indicator and read its number. `base` is the commit the new code is measured from. */
export function measureIndicator(root: string, ind: Indicator, env: NodeJS.ProcessEnv, base: string | null, timeoutMs = 600000): Measurement {
  const scope = ind.scope ?? 'project';
  let command = ind.command;
  if (command.includes('{base}')) {
    if (!base) return { value: null, failure: 'no base commit: the new code cannot be delimited (pass --base <ref>)', output_tail: '' };
    command = command.split('{base}').join(base);
  }
  if (!programFound(command, env, root)) return { value: null, failure: 'the command was not found: the tool is not installed', output_tail: '' };
  const r = run(root, command, { ...env, RULESMITH_BASE: base ?? '' }, timeoutMs);
  if (r.timedOut) return { value: null, failure: `the command did not finish within ${Math.round(timeoutMs / 1000)} s`, output_tail: tail(r.out) };
  if (r.code === 127 || r.code === 9009 || (r.code !== 0 && NOT_FOUND.test(r.out) && r.out.trim().split('\n').length <= 3)) return { value: null, failure: 'the command was not found: the tool is not installed', output_tail: tail(r.out) };
  const measure = ind.measure ?? 'pattern';
  if (measure === 'exit') return { value: r.code === 0 ? 0 : 1, failure: null, output_tail: tail(r.out) };
  if (measure === 'lcov') {
    const file = path.resolve(root, ind.report ?? DEFAULT_REPORT);
    if (!fs.existsSync(file)) return { value: null, failure: `no lcov report at ${ind.report ?? DEFAULT_REPORT} after the command (exit ${r.code})`, output_tail: tail(r.out) };
    const report = parseLcov(fs.readFileSync(file, 'utf8'), root, path.dirname(file));
    let only: Map<string, Set<number>> | undefined;
    if (scope === 'new-code') {
      only = new Map();
      for (const [f, lines] of readDiff(root, 'range', base).added) only.set(f, new Set(lines.map((l) => l.line)));
    }
    const c = lcovCoverage(report, only);
    // No instrumented line in the change: there is nothing to cover, which is a measurement, not a failure.
    if (c.percent === null) return { value: null, failure: scope === 'new-code' ? null : 'the lcov report holds no instrumented line', output_tail: `${c.covered}/${c.total} lines` };
    return { value: c.percent, failure: null, output_tail: `${c.covered}/${c.total} lines covered` };
  }
  if (!ind.pattern) return { value: null, failure: 'the indicator has no pattern to read its number with', output_tail: tail(r.out) };
  const m = new RegExp(ind.pattern).exec(r.out);
  const value = m ? Number(String(m[1]).replace(',', '.')) : NaN;
  if (!Number.isFinite(value)) return { value: null, failure: `the pattern found no number in the output (exit ${r.code})`, output_tail: tail(r.out) };
  return { value, failure: null, output_tail: tail(r.out) };
}

/** The limit an indicator is held to: its threshold, the threshold an `exit` measure implies, or none. */
const thresholdOf = (ind: Indicator): number | null => (ind.threshold !== undefined && ind.threshold !== null && Number.isFinite(Number(ind.threshold)) ? Number(ind.threshold) : (ind.measure === 'exit' ? 0 : null));
const meets = (value: number, limit: number, better: 'higher' | 'lower'): boolean => (better === 'higher' ? value >= limit : value <= limit);

/** Judge one measurement: the threshold first, then the recorded baseline (the ratchet), never a guess. */
export function judge(ind: Indicator, m: Measurement, baseline: Baseline | null): QualityResult {
  const scope = ind.scope ?? 'project';
  const threshold = thresholdOf(ind);
  const prior = scope === 'project' ? baseline?.indicators.find((i) => i.id === ind.id && i.value !== null)?.value ?? null : null;
  const base = { id: ind.id, dimension: ind.dimension ?? null, scope, command: ind.command, value: m.value, threshold, baseline: prior, better: ind.better, output_tail: m.output_tail };
  if (m.failure) return { ...base, status: 'absent', detail: m.failure };
  if (m.value === null) return { ...base, status: 'empty', detail: 'the change adds no instrumented line: nothing to measure' };
  const unit = ind.measure === 'exit' ? (m.value === 0 ? 'exit 0' : 'non-zero exit') : String(m.value);
  if (threshold !== null && !meets(m.value, threshold, ind.better)) return { ...base, status: 'fail', detail: `${unit}, limit ${ind.better === 'higher' ? '≥' : '≤'} ${threshold}` };
  if (prior !== null && !meets(m.value, prior, ind.better)) return { ...base, status: 'fail', detail: `${unit}, worse than the recorded baseline ${prior} (${ind.better} is better)` };
  if (threshold === null && prior === null) return { ...base, status: 'unbounded', detail: `${unit}, measured but held to nothing: give it a threshold, or record a baseline` };
  return { ...base, status: 'pass', detail: threshold !== null ? `${unit}, limit ${ind.better === 'higher' ? '≥' : '≤'} ${threshold}` : `${unit}, baseline ${prior}` };
}

/** A failed or absent indicator blocks. An unbounded one is reported and blocks only under --strict. */
export const blocks = (r: QualityResult, strict = false): boolean => r.status === 'fail' || r.status === 'absent' || (strict && r.status === 'unbounded');

export function runQuality(root: string, cfg: Config, env: NodeJS.ProcessEnv, base: string | null, baseline: Baseline | null, only?: string[]): QualityResult[] {
  return (cfg.indicators ?? [])
    .filter((ind) => !only || only.includes(ind.id))
    .map((ind) => judge(ind, measureIndicator(root, ind, env, base), baseline));
}

/** The structural problems of the indicator list, before anything runs. */
export function indicatorProblems(cfg: Config, dimensions: readonly string[], measures: readonly string[]): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  (cfg.indicators ?? []).forEach((ind, i) => {
    const at = `indicators[${i}]${ind?.id ? ` (${ind.id})` : ''}`;
    if (!ind || typeof ind !== 'object') { out.push(`${at}: an indicator is a mapping`); return; }
    if (!ind.id) out.push(`${at}: an indicator needs an id`);
    else if (ids.has(ind.id)) out.push(`${at}: id "${ind.id}" is used twice`);
    else ids.add(ind.id);
    if (!ind.command) out.push(`${at}: an indicator needs a command`);
    if (ind.better !== 'higher' && ind.better !== 'lower') out.push(`${at}: better must be higher or lower`);
    const measure = ind.measure ?? 'pattern';
    if (!measures.includes(measure)) out.push(`${at}: measure must be one of ${measures.join(', ')}`);
    if (measure === 'pattern') {
      if (!ind.pattern) out.push(`${at}: a pattern indicator needs a pattern with one capture group`);
      else { try { new RegExp(ind.pattern); } catch (e) { out.push(`${at}: the pattern does not compile: ${(e as Error).message}`); } }
    }
    if (ind.dimension !== undefined && !dimensions.includes(ind.dimension)) out.push(`${at}: dimension must be one of ${dimensions.join(', ')}`);
    if (ind.scope !== undefined && ind.scope !== 'project' && ind.scope !== 'new-code') out.push(`${at}: scope must be project or new-code`);
    if (ind.threshold !== undefined && !Number.isFinite(Number(ind.threshold))) out.push(`${at}: threshold must be a number`);
    if (ind.scope === 'new-code' && measure !== 'lcov' && !String(ind.command ?? '').includes('{base}')) out.push(`${at}: a new-code indicator either reads lcov or passes {base} to its command; otherwise it measures the whole project`);
  });
  return out;
}
