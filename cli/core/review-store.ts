// Review records. A reviewer submits through the CLI; the CLI hashes what was reviewed, checks that every citation is real,
// and decides the result. A record for another tree hash is ignored.
import fs from 'node:fs';
import path from 'node:path';
import type { Facts } from './facts.ts';
import { readText, writeAtomic } from './fsx.ts';
import { localDir } from './paths.ts';
import type { RuleSet } from './rules-audit.ts';
import { sectionExists } from './rules-audit.ts';

export interface ReviewFinding { file: string; line: number; severity: string; rule: string; message: string }
export interface ReviewArea { file: string; lines: string }
export interface ReviewInput { reviewer?: string; model?: string; findings?: ReviewFinding[]; areas_read?: ReviewArea[]; unreadable_without?: string[] }
export interface ReviewRecord {
  target: string; hash: string; attempt: number; reviewer: string; model: string | null; submitted_at: string;
  findings: ReviewFinding[]; areas_read: ReviewArea[]; unreadable_without: string[];
  result: 'clean' | 'blocking' | 'blocked' | 'incomplete';
}

export const reviewsDir = (root: string): string => path.join(localDir(root), 'reviews');

const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

export interface ReviewCtx {
  root: string; facts: Facts; rs: RuleSet; target: string; hash: string;
  /** The changed files of the diff under review, project-relative. */
  changedFiles: string[];
  /** Lines of a file as it will be after the change (the index for a staged review). */
  lineCount: (file: string) => number | null;
  /** Files deleted by the change: their old content is in the bundle and `lines: "0"` acknowledges them. */
  deletedFiles: Set<string>;
  now: Date; attempt: number;
}

/** Validate a submission against the diff and compute the result. Returns problems instead of a record when it is malformed. */
export function evaluateReview(input: ReviewInput, ctx: ReviewCtx): { record?: ReviewRecord; problems: string[] } {
  const problems: string[] = [];
  const sev = list(ctx.facts['review.severities']);
  const reviewer = (input.reviewer ?? '').trim();
  if (!reviewer) problems.push('reviewer: name the reviewing agent');
  const findings = Array.isArray(input.findings) ? input.findings : [];
  const areas = Array.isArray(input.areas_read) ? input.areas_read : [];
  const unreadable = Array.isArray(input.unreadable_without) ? input.unreadable_without.map(String) : [];
  if (!Array.isArray(input.findings)) problems.push('findings: give a list (empty when there is none)');
  const changed = new Set(ctx.changedFiles);
  findings.forEach((f, i) => {
    const file = String(f.file ?? '');
    if (!changed.has(file)) problems.push(`findings[${i}]: "${file}" is not in the diff under review`);
    const n = ctx.lineCount(file);
    if (n === null) problems.push(`findings[${i}]: "${file}" is not a readable file`);
    else if (!Number.isInteger(f.line) || f.line < 1 || f.line > n) problems.push(`findings[${i}]: line ${f.line} is outside ${file} (1-${n})`);
    if (!sev.includes(String(f.severity))) problems.push(`findings[${i}]: severity must be ${sev.join(' or ')}`);
    if (!String(f.message ?? '').trim()) problems.push(`findings[${i}]: a finding needs a message`);
    const rule = String(f.rule ?? '').trim();
    if (!rule) problems.push(`findings[${i}]: a finding names the rule it breaks ("file.md §Section")`);
    else { const res = sectionExists(ctx.rs, rule); if (!res.ok) problems.push(`findings[${i}]: ${res.why}`); }
  });
  if (!areas.length && !unreadable.length && ctx.changedFiles.length > 0) problems.push('areas_read: list every file read with its lines, including the areas with no finding');
  areas.forEach((a, i) => {
    const file = String(a.file ?? '');
    if (!changed.has(file)) { problems.push(`areas_read[${i}]: "${file}" is not in the diff under review`); return; }
    const n = ctx.lineCount(file);
    const m = String(a.lines ?? '').match(/^(\d+)(?:-(\d+))?$/);
    if (ctx.deletedFiles.has(file)) {
      if (!m || m[1] !== '0' || m[2] !== undefined) problems.push(`areas_read[${i}]: a deleted file is acknowledged with lines "0"`);
      return;
    }
    if (n === null) problems.push(`areas_read[${i}]: "${file}" is not a readable file`);
    else if (!m || Number(m[1]) < 1 || Number(m[2] ?? m[1]) > n || Number(m[2] ?? m[1]) < Number(m[1])) problems.push(`areas_read[${i}]: lines "${a.lines}" must be "a-b" inside 1-${n}`);
  });
  if (problems.length) return { problems };
  const seen = new Set([...areas.map((a) => a.file), ...findings.map((f) => f.file), ...unreadable]);
  const missing = ctx.changedFiles.filter((f) => !seen.has(f));
  const result: ReviewRecord['result'] = unreadable.length ? 'blocked' : findings.some((f) => f.severity === 'blocking') ? 'blocking' : missing.length ? 'incomplete' : 'clean';
  return {
    problems: result === 'incomplete' ? [`not read: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ` (+${missing.length - 5})` : ''}; read them, or declare them in unreadable_without`] : [],
    record: { target: ctx.target, hash: ctx.hash, attempt: ctx.attempt, reviewer, model: input.model ? String(input.model) : null, submitted_at: ctx.now.toISOString(), findings, areas_read: areas, unreadable_without: unreadable, result },
  };
}

const shortHash = (hash: string): string => hash.replace('sha256:', '').slice(0, 12);
const fileOf = (root: string, target: string, hash: string, attempt: number): string => path.join(reviewsDir(root), `${target}-${shortHash(hash)}-${attempt}.json`);

/** Every record of a target for this hash, oldest first. A record for another hash is not returned. */
export function recordsFor(root: string, target: string, hash: string): ReviewRecord[] {
  const d = reviewsDir(root);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((f) => f.startsWith(`${target}-${shortHash(hash)}-`) && f.endsWith('.json'))
    .map((f) => JSON.parse(readText(path.join(d, f))) as ReviewRecord).sort((a, b) => a.attempt - b.attempt);
}

export function saveReview(root: string, r: ReviewRecord): string {
  const f = fileOf(root, r.target, r.hash, r.attempt);
  writeAtomic(f, JSON.stringify(r, null, 2) + '\n');
  return path.relative(root, f).split(path.sep).join('/');
}
export const nextAttempt = (root: string, target: string, hash: string): number => recordsFor(root, target, hash).length + 1;

const RANK = { clean: 0, incomplete: 1, blocking: 2, blocked: 3 } as const;
/** The standing result: the latest record of each reviewer, the worst of them. A later clean review does not erase a blocking one. */
export function effective(rs: ReviewRecord[]): ReviewRecord | null {
  const byReviewer = new Map<string, ReviewRecord>();
  for (const r of rs) byReviewer.set(r.reviewer, r);
  let worst: ReviewRecord | null = null;
  for (const r of byReviewer.values()) if (!worst || RANK[r.result] > RANK[worst.result]) worst = r;
  return worst;
}
