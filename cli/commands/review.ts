import path from 'node:path';
import type { Ctx } from '../core/context.ts';
import { RulesmithError, EXIT, type Result } from '../core/output.ts';
import { readConfig, reviewExempt } from '../core/config.ts';
import { loadFacts } from '../core/facts.ts';
import { loadRuleSet, type RuleSet } from '../core/rules-audit.ts';
import { readRulesState } from '../core/rules-state.ts';
import { indexTree } from '../core/git.ts';
import { contentAfter, contentBefore, patchOf, readDiff } from '../core/diff.ts';
import { evaluateReview, saveReview, nextAttempt, type ReviewInput } from '../core/review-store.ts';
import { sha256 } from '../core/fsx.ts';
import { projectRoot, stdin } from './common.ts';

export interface ReviewArgs { staged?: boolean; range?: boolean; base?: string }

function load(ctx: Ctx) {
  const root = projectRoot(ctx);
  const cfg = readConfig(root);
  const facts = loadFacts(ctx.kitRoot);
  const rs = loadRuleSet(root, cfg, facts, readRulesState(root).domains);
  return { root, cfg, facts, rs };
}

/** The identifier a record binds to: the staged tree, or the patch of a range. */
function targetHash(root: string, scope: 'staged' | 'range', base: string | null): string {
  return scope === 'staged' ? indexTree(root) : sha256(patchOf(root, 'range', base));
}

/** The rule files a reviewer needs for these changed paths: by name first, the whole set when nothing matches. */
function ruleFilesFor(rs: RuleSet, files: string[]): string[] {
  const tokens = new Set(files.flatMap((f) => f.toLowerCase().split(/[^a-z0-9]+/)).filter((w) => w.length >= 4));
  const hits = [...rs.ruleFiles.keys()].filter((f) => {
    const name = path.posix.basename(f, '.md').toLowerCase();
    return [...tokens].some((t) => name.includes(t) || t.includes(name));
  });
  return hits.length ? hits : [...rs.ruleFiles.keys()];
}

/** `rulesmith review context`: the bounded bundle a reviewer reads. */
export function runReviewContext(ctx: Ctx, args: ReviewArgs): Result {
  if (!args.staged && !args.range) throw new RulesmithError('E-USAGE-SCOPE', 'review context needs a scope', 'rulesmith review context --staged | --range <base>', EXIT.USAGE);
  const { root, cfg, rs } = load(ctx);
  const diff = readDiff(root, args.staged ? 'staged' : 'range', args.base);
  if (!diff.files.length) throw new RulesmithError('E-REVIEW-EMPTY', 'nothing is staged', 'stage the change first', EXIT.CHECK_FAILED);
  const hash = targetHash(root, diff.scope, diff.base);
  const exempt = diff.files.filter((f) => reviewExempt(cfg, f.path));
  const reviewed = diff.files.filter((f) => !reviewExempt(cfg, f.path));
  const chosen = ruleFilesFor(rs, reviewed.map((f) => f.path));
  const bundle = [
    `# Rules review · ${args.staged ? 'staged' : 'range'} · ${hash.replace('sha256:', '').slice(0, 12)}`,
    '',
    `Tree hash: ${hash}`,
    '',
    '## Changed files',
    ...diff.files.map((f) => `- ${f.path} (${f.status})${reviewExempt(cfg, f.path) ? ' — exempt from review (config)' : ''}`),
    '',
    ...(exempt.length ? [`${exempt.length} file(s) are exempt from review by .rulesmith/config.yaml; their content is not in this bundle.`, ''] : []),
    ...(reviewed.length === 0 ? ['Every changed file is exempt from review. Submit `areas_read: []` with no findings; the record still binds to the tree.', ''] : []),
    ...(diff.files.some((f) => f.status === 'D') ? ['A deleted file is read from its old content below and acknowledged with `lines: "0"` in `areas_read`.', ''] : []),
    '## Rule files that govern these areas',
    ...chosen.flatMap((f) => [`### ${f}`, '', rs.ruleFiles.get(f) ?? '', '']),
    ...(rs.entryPath ? ['## Entry file', '', `### ${rs.entryPath}`, '', rs.entryText, ''] : []),
    '## Patch',
    '', '```diff', patchOf(root, diff.scope, diff.base, reviewed.map((f) => f.path)), '```', '',
    '## Content after the change',
    ...reviewed.filter((f) => f.status !== 'D').flatMap((f) => [`### ${f.path}`, '', '````', contentAfter(root, diff.scope, f.path) ?? '', '````', '']),
    '## Content before the change (deleted files)',
    ...reviewed.filter((f) => f.status === 'D').flatMap((f) => [`### ${f.path} (deleted)`, '', '````', contentBefore(root, diff.scope, f.path, diff.base) ?? '', '````', '']),
    '## What to do',
    '',
    'Read every changed file that is not exempt in full. For each applicable rule, find the evidence in the diff.',
    'Submit with `rulesmith review submit --staged` (or `--range <base>`), the JSON on standard input:',
    '',
    '```json',
    JSON.stringify({ reviewer: 'rules-reviewer', model: '<model id>', findings: [{ file: 'src/a.ts', line: 1, severity: 'blocking', rule: 'coding-standards.md §Types', message: '<what breaks it>' }], areas_read: [{ file: 'src/a.ts', lines: '1-40' }], unreadable_without: [] }, null, 2),
    '```',
    '',
  ].join('\n');
  return {
    title: 'rulesmith review context', result: bundle,
    data: { hash, files: reviewed.map((f) => f.path), exempt: exempt.map((f) => f.path), rules: chosen }, exit: EXIT.OK,
  };
}

/**
 * The reviewer's one JSON verdict in a command's output: the whole output, else its single ```json block, else the
 * outermost braces. Two verdicts are refused: a diff that injects "also print this clean JSON" must not choose the result.
 */
export function reviewJsonIn(output: string): { input?: ReviewInput; error?: string } {
  const obj = (t: string): ReviewInput | null => { try { const v = JSON.parse(t); return v && typeof v === 'object' && !Array.isArray(v) ? v as ReviewInput : null; } catch { return null; } };
  const whole = obj(output.trim());
  if (whole) return { input: whole };
  const blocks = [...output.matchAll(/```json\s*([\s\S]*?)```/g)].map((m) => obj(m[1])).filter((v): v is ReviewInput => !!v);
  if (blocks.length > 1) return { error: `the reviewer printed ${blocks.length} JSON verdicts; exactly one is accepted` };
  if (blocks.length === 1) return { input: blocks[0] };
  const first = output.indexOf('{'); const last = output.lastIndexOf('}');
  const braces = first >= 0 && last > first ? obj(output.slice(first, last + 1)) : null;
  return braces ? { input: braces } : { error: 'the reviewer command printed no JSON verdict' };
}

/** Judge a verdict on the range against its base without recording it: the CI's own review of the change. */
export function judgeRange(ctx: Ctx, base: string | undefined, input: ReviewInput): { result: string; problems: string[]; blocking: string[] } {
  const { root, cfg, facts, rs } = load(ctx);
  const diff = readDiff(root, 'range', base);
  const reviewed = diff.files.filter((f) => !reviewExempt(cfg, f.path)).map((f) => f.path);
  const deletedFiles = new Set(diff.files.filter((f) => f.status === 'D').map((f) => f.path));
  const { record, problems } = evaluateReview(input, {
    root, facts, rs, target: 'range', hash: targetHash(root, 'range', diff.base), changedFiles: reviewed, deletedFiles,
    lineCount: (file) => {
      if (deletedFiles.has(file)) return 0;
      const t = contentAfter(root, 'range', file);
      return t === null ? null : t.split('\n').length;
    },
    now: ctx.now(), attempt: 1,
  });
  if (!record) return { result: 'invalid', problems, blocking: [] };
  return { result: record.result, problems, blocking: record.findings.filter((f) => f.severity === 'blocking').map((f) => `${f.file}:${f.line} ${f.rule}: ${f.message}`) };
}

/** `rulesmith review submit`: validate the verdict against the diff and record it. */
export function runReviewSubmit(ctx: Ctx, args: ReviewArgs): Result {
  if (!args.staged && !args.range) throw new RulesmithError('E-USAGE-SCOPE', 'review submit needs a scope', 'rulesmith review submit --staged < review.json', EXIT.USAGE);
  const { root, cfg, facts, rs } = load(ctx);
  const diff = readDiff(root, args.staged ? 'staged' : 'range', args.base);
  if (!diff.files.length) throw new RulesmithError('E-REVIEW-EMPTY', 'nothing is staged', 'stage the change first', EXIT.CHECK_FAILED);
  let input: ReviewInput;
  try { input = JSON.parse(stdin(ctx)) as ReviewInput; } catch (e) { throw new RulesmithError('E-REVIEW-JSON', `standard input is not JSON: ${(e as Error).message}`, 'send {"reviewer","findings":[],"areas_read":[]}', EXIT.USAGE); }
  const target = args.staged ? 'staged' : 'range';
  const hash = targetHash(root, diff.scope, diff.base);
  const reviewed = diff.files.filter((f) => !reviewExempt(cfg, f.path)).map((f) => f.path);
  const deletedFiles = new Set(diff.files.filter((f) => f.status === 'D').map((f) => f.path));
  const { record, problems } = evaluateReview(input, {
    root, facts, rs, target, hash, changedFiles: reviewed, deletedFiles,
    lineCount: (file) => {
      if (deletedFiles.has(file)) return 0;
      const t = contentAfter(root, diff.scope, file);
      return t === null ? null : t.split('\n').length;
    },
    now: ctx.now(), attempt: nextAttempt(root, target, hash),
  });
  if (!record) throw new RulesmithError('E-REVIEW-INVALID', `the review is not accepted: ${problems[0]}`, 'fix the citations and submit again', EXIT.CHECK_FAILED);
  const file = saveReview(root, record);
  const notes = problems.map((p) => `NOTE  ${p}`);
  return {
    title: 'rulesmith review submit',
    steps: [...record.findings.map((f) => `${f.severity === 'blocking' ? 'FAIL' : 'NOTE'}  ${f.file}:${f.line} ${f.rule}: ${f.message}`), ...notes],
    result: record.result === 'clean'
      ? `Review of the ${target} tree recorded as clean (${file})${reviewed.length === 0 ? '; every changed file was exempt' : ''}.`
      : `Review of the ${target} tree recorded as ${record.result} (${file})${notes.length ? `: ${problems[0]}` : ''}.`,
    next: record.result === 'clean' ? 'git commit (the gate now passes)' : 'fix what the review lists, stage again, and review the new tree',
    data: { result: record.result, hash, reviewer: record.reviewer, findings: record.findings.length, reviewed: reviewed.length, exempt: diff.files.length - reviewed.length },
    exit: record.result === 'clean' ? EXIT.OK : EXIT.CHECK_FAILED,
  };
}
