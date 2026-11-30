import type { Ctx } from '../core/context.ts';
import { EXIT, type Result } from '../core/output.ts';
import { readConfig } from '../core/config.ts';
import { loadFacts } from '../core/facts.ts';
import { audit, loadRuleSet } from '../core/rules-audit.ts';
import { readRulesState } from '../core/rules-state.ts';
import { rulesStanding } from '../core/rules-gate.ts';
import { readDiff } from '../core/diff.ts';
import { runGates, type Violation } from '../core/check.ts';
import { parseTrailer } from '../core/trailer.ts';
import { git } from '../core/git.ts';
import { projectRoot } from './common.ts';

interface Commit { sha: string; subject: string; trailer: string | null }

function commitsIn(root: string, base: string | null): Commit[] {
  const range = base ? `${base}..HEAD` : 'HEAD';
  const shas = git(root, ['rev-list', '--no-merges', range], { allowFail: true }).split('\n').filter(Boolean);
  return shas.map((sha) => {
    const message = git(root, ['log', '-1', '--format=%B', sha], { allowFail: true });
    return { sha, subject: message.split('\n')[0] ?? '', trailer: parseTrailer(message) };
  });
}

/** `rulesmith verify --base <ref>`: the CI entry point. It trusts nothing recorded on a developer's machine. */
export function runVerify(ctx: Ctx, args: { base?: string }): Result {
  const root = projectRoot(ctx);
  const cfg = readConfig(root);
  const facts = loadFacts(ctx.kitRoot);
  const rs = loadRuleSet(root, cfg, facts, readRulesState(root).domains);
  const failures: string[] = [];

  const failedChecks = audit(rs).filter((c) => c.status === 'fail');
  for (const c of failedChecks) failures.push(`audit ${c.id}: ${c.detail}`);
  const standing = rulesStanding(ctx.kitRoot, root);
  if (standing !== 'approved' && standing !== 'waived') failures.push(`the rule set is ${standing}, not approved`);

  const diff = readDiff(root, 'range', args.base);
  const violations: Violation[] = runGates(rs.gates, diff, root);
  for (const v of violations.filter((x) => x.severity === 'blocking')) failures.push(`${v.file}:${v.line} ${v.gate}: ${v.rule}`);

  const commits = commitsIn(root, diff.base);
  const missing = commits.filter((c) => !c.trailer);
  for (const c of missing) failures.push(`${c.sha.slice(0, 8)} ${c.subject}: no Rulesmith-Reviewed trailer (the hooks did not run)`);

  return {
    title: 'rulesmith verify',
    steps: [
      ...failures.slice(0, 30).map((f) => `FAIL  ${f}`),
      ...(failures.length > 30 ? [`FAIL  and ${failures.length - 30} more (--json)`] : []),
    ],
    result: failures.length
      ? `${failures.length} failure(s) on the checked-out tree`
      : `${commits.length} commit(s) carry their trailer, ${rs.gates.length} gate(s) pass over ${diff.files.length} file(s), the audit is green`,
    data: { failures, commits: commits.length, base: diff.base, audit: failedChecks.map((c) => c.id) },
    exit: failures.length ? EXIT.CHECK_FAILED : EXIT.OK,
  };
}
