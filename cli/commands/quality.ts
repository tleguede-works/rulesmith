import type { Ctx } from '../core/context.ts';
import { EXIT, RulesmithError, type Result } from '../core/output.ts';
import { readConfig, DIMENSIONS, MEASURES, type Config } from '../core/config.ts';
import { runQuality, blocks, indicatorProblems, type QualityResult } from '../core/quality.ts';
import { defaultBase } from '../core/diff.ts';
import { git } from '../core/git.ts';
import { readBaseline } from './baseline.ts';
import { projectRoot } from './common.ts';

const LABEL: { [k in QualityResult['status']]: string } = { pass: 'PASS', fail: 'FAIL', absent: 'ABSENT', unbounded: 'WARN', empty: 'EMPTY' };

export const qualityLine = (r: QualityResult): string =>
  `${LABEL[r.status]}  ${r.id}${r.dimension ? ` [${r.dimension}]` : ''}${r.scope === 'new-code' ? ' (new code)' : ''}: ${r.detail}`;

/** The base the new code is measured from: the one given (it must exist), else the merge-base with the default branch. */
export function qualityBase(root: string, base?: string): string | null {
  if (base) {
    if (!git(root, ['rev-parse', '--verify', '-q', `${base}^{commit}`], { allowFail: true })) {
      throw new RulesmithError('E-BASE-UNKNOWN', `the base "${base}" is not a commit in this clone`, 'fetch it first (CI: actions/checkout with fetch-depth: 0), or pass a base that exists', EXIT.MISSING_PREREQ);
    }
    return base;
  }
  return defaultBase(root);
}

/** Run the indicators and return what fails, for `quality` and for `verify --quality`. */
export function qualityFailures(ctx: Ctx, root: string, cfg: Config, base: string | null, strict = false): { results: QualityResult[]; failures: string[]; problems: string[] } {
  const problems = indicatorProblems(cfg, DIMENSIONS, MEASURES);
  if (problems.length) return { results: [], failures: problems.map((p) => `quality: ${p}`), problems };
  const results = runQuality(root, cfg, ctx.env, base, readBaseline(root));
  const failures = results.filter((r) => blocks(r, strict)).map((r) => `quality ${r.id}: ${r.detail}`);
  return { results, failures, problems };
}

/** `rulesmith quality [--base <ref>] [--strict]`: the measured gates (coverage, duplication, findings), held to their limits. */
export function runQualityCommand(ctx: Ctx, args: { base?: string; strict?: boolean }): Result {
  const root = projectRoot(ctx);
  const cfg = readConfig(root);
  if (!(cfg.indicators ?? []).length) {
    return { title: 'rulesmith quality', result: 'no indicator is configured: nothing is measured', next: 'add indicators to .rulesmith/config.yaml (README, "Measured quality gates")', data: { results: [] }, exit: EXIT.OK };
  }
  const base = qualityBase(root, args.base);
  const { results, failures, problems } = qualityFailures(ctx, root, cfg, base, args.strict);
  if (problems.length) {
    return { title: 'rulesmith quality', steps: problems.map((p) => `FAIL  ${p}`), result: `${problems.length} indicator(s) are not well formed`, next: 'fix the indicators in .rulesmith/config.yaml', data: { problems }, exit: EXIT.CHECK_FAILED };
  }
  const unbounded = results.filter((r) => r.status === 'unbounded').length;
  return {
    title: 'rulesmith quality',
    steps: results.map(qualityLine),
    result: failures.length
      ? `${failures.length} of ${results.length} indicator(s) fail`
      : `${results.length} indicator(s) hold${unbounded ? `, ${unbounded} measured without a limit` : ''}${base ? ` (new code since ${base.slice(0, 12)})` : ''}`,
    next: failures.length ? 'fix the cause the failing line names; never raise a threshold or re-record the baseline to make it pass' : undefined,
    data: { base, results, failures },
    exit: failures.length ? EXIT.CHECK_FAILED : EXIT.OK,
  };
}
