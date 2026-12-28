// .rulesmith/config.yaml: commands, profile, tool, language. No command is assumed.
import fs from 'node:fs';
import { parseYaml, stringifyYaml } from './yaml.ts';
import { readText, writeAtomic, sha256 } from './fsx.ts';
import { configPath } from './paths.ts';
import { globToRegExp } from './glob.ts';
import { RulesmithError, EXIT } from './output.ts';

export interface Commands { build: string | null; lint: string | null; typecheck: string | null; test: string | null }
/** The quality dimensions a SonarQube quality gate judges, plus the ones it leaves to other tools. */
export const DIMENSIONS = ['reliability', 'maintainability', 'security', 'hotspots', 'coverage', 'duplication', 'vulnerabilities', 'secrets', 'dead-code'] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export const MEASURES = ['pattern', 'exit', 'lcov'] as const;
export type Measure = (typeof MEASURES)[number];

/**
 * A measured number beyond pass/fail (coverage, duplication, vulnerabilities).
 * - `measure: pattern` (the default) reads the number from the output with `pattern`, which has one capture group.
 * - `measure: exit` counts the run as 0 findings on exit 0 and 1 otherwise: for a tool whose verdict is its exit code.
 * - `measure: lcov` runs the command, then reads the line coverage from the lcov report (`report`, default coverage/lcov.info).
 * `scope: new-code` measures what the change adds: `{base}` in the command is replaced by the base commit, and an lcov
 * indicator counts only the lines the range adds. `threshold` is the absolute limit; without one, the baseline is the limit.
 */
export interface Indicator {
  id: string; command: string; pattern?: string; better: 'higher' | 'lower';
  dimension?: Dimension; threshold?: number; scope?: 'project' | 'new-code'; measure?: Measure; report?: string;
}

/** One path exception. A reason is optional for compatibility, and required by the audit for new entries. */
export interface ExceptionEntry { path: string; reason?: string }
/** A gate exception names the gate it weakens, so it cannot silently disable every gate. */
export interface GateException extends ExceptionEntry { gate: string }
export interface ExceptionsConfig {
  /** Files the reviewer does not read. */
  review?: (string | ExceptionEntry)[];
  /** Paths a named gate does not apply to. */
  gates?: GateException[];
  /** Rule files allowed to omit more of their template than the ceiling, each with the reason the owner approves. */
  omissions?: { file: string; reason?: string }[];
}

export function omissionExceptions(c: Config): { file: string; reason?: string }[] {
  return (c.exceptions?.omissions ?? [])
    .map((e) => ({ file: String(e?.file ?? '').trim(), reason: cleanReason(e?.reason) }))
    .filter((e) => e.file !== '')
    .map((e) => ({ file: e.file, ...(e.reason ? { reason: e.reason } : {}) }));
}

export interface Config {
  schema_version: number;
  project: string;
  language: string;
  profile: 'owned' | 'guest';
  /** Target tool. Absent means opencode: a project written before a target existed does not change. */
  tool?: 'opencode' | 'claude-code' | 'both';
  confirmed: boolean;
  modules: { name: string; path: string; commands: Commands }[];
  indicators?: Indicator[];
  /** Legacy review exemptions. Kept as an alias of `exceptions.review`. */
  review_exempt?: (string | ExceptionEntry)[];
  /**
   * Who may record an answer. `relayed` (default): an agent may record the owner's chat reply, and approve shows the
   * owner every relayed answer before it is approved. `human`: only the owner, in a terminal.
   */
  answers?: 'relayed' | 'human';
  /** Project-level exceptions. Gate exceptions are added to the gate's own `exclude` globs. */
  exceptions?: ExceptionsConfig;
  /** Actions the guard refuses to the agent because they cannot be undone (src/facts/guard.yaml §one-way-doors). */
  one_way_doors?: { add?: { id?: string; pattern?: string; reason?: string }[]; allow?: { id?: string; reason?: string }[] };
}

/** One-way doors the owner switched off, each with its reason: a weakening, so it enters the approval hash. */
export function allowedDoors(c: Config): { id: string; reason?: string }[] {
  return (c.one_way_doors?.allow ?? [])
    .map((a) => ({ id: String(a?.id ?? '').trim(), reason: cleanReason(a?.reason) }))
    .filter((a) => a.id !== '')
    .map((a) => ({ id: a.id, ...(a.reason ? { reason: a.reason } : {}) }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

const cleanReason = (reason: unknown): string | undefined => (typeof reason === 'string' && reason.trim() ? reason.trim() : undefined);

/** Strings and `{ path, reason }` are accepted; blank paths are ignored. */
export function normalizeExceptionList(list?: (string | ExceptionEntry)[]): ExceptionEntry[] {
  return (list ?? [])
    .map((entry) => (typeof entry === 'string' ? { path: entry } : { path: String(entry?.path ?? ''), reason: cleanReason(entry?.reason) }))
    .filter((entry) => entry.path.trim() !== '')
    .map((entry) => ({ path: entry.path.trim(), ...(entry.reason ? { reason: entry.reason } : {}) }));
}

export function reviewExceptions(c: Config): ExceptionEntry[] {
  return [...normalizeExceptionList(c.review_exempt), ...normalizeExceptionList(c.exceptions?.review)];
}

export function gateExceptions(c: Config): GateException[] {
  return (c.exceptions?.gates ?? [])
    .map((entry) => ({ gate: String(entry?.gate ?? '').trim(), path: String(entry?.path ?? '').trim(), reason: cleanReason(entry?.reason) }))
    .filter((entry) => entry.gate !== '' && entry.path !== '')
    .map((entry) => ({ gate: entry.gate, path: entry.path, ...(entry.reason ? { reason: entry.reason } : {}) }));
}

const stable = (list: { path: string; gate?: string; reason?: string }[]): typeof list =>
  [...list].sort((a, b) => a.path.localeCompare(b.path) || (a.gate ?? '').localeCompare(b.gate ?? '') || (a.reason ?? '').localeCompare(b.reason ?? ''));

/** The exception block as it enters the approval lock: changing it changes the rule-set standing. */
export function exceptionsHash(c: Config): string {
  const omissions = omissionExceptions(c).sort((a, b) => a.file.localeCompare(b.file));
  const doors = allowedDoors(c);
  // Absent when empty, so a lock approved before this key existed stays valid.
  // The profile joins the hash only when it is not the owned default, so a lock approved before this key existed stays valid
  // and a switch between owned and guest changes the standing.
  return sha256(JSON.stringify({ review: stable(reviewExceptions(c)), gates: stable(gateExceptions(c)), ...(omissions.length ? { omissions } : {}), ...(doors.length ? { allowed_doors: doors } : {}), ...(c.profile && c.profile !== 'owned' ? { profile: c.profile } : {}) }));
}

/** True when a changed path is exempt from the reviewer's per-file read. */
export const reviewExempt = (c: Config, p: string): boolean => reviewExceptions(c).some((e) => globToRegExp(e.path).test(p));

export function readConfig(root: string): Config {
  const p = configPath(root);
  if (!fs.existsSync(p)) throw new RulesmithError('E-CONFIG-MISSING', '.rulesmith/config.yaml is missing', 'run rulesmith init', EXIT.MISSING_PREREQ);
  try { return parseYaml(readText(p)) as Config; } catch (e) { throw new RulesmithError('E-CONFIG-PARSE', `config.yaml: ${(e as Error).message}`, 'fix the YAML syntax (the subset is documented in cli/core/yaml.ts)'); }
}

export function writeConfig(root: string, c: Config): void {
  const header = '# Written by rulesmith init. A change to the commands is the owner\'s (rulesmith init --confirm).\n';
  writeAtomic(configPath(root), header + stringifyYaml(c));
}
