import type { Ctx } from '../core/context.ts';
import { EXIT, type Result } from '../core/output.ts';
import { readConfig, gateExceptions } from '../core/config.ts';
import { loadFacts } from '../core/facts.ts';
import { audit, loadRuleSet } from '../core/rules-audit.ts';
import { readRulesState } from '../core/rules-state.ts';
import { rulesStanding } from '../core/rules-gate.ts';
import { readDiff } from '../core/diff.ts';
import { runGates, type Violation } from '../core/check.ts';
import { parseTrailer } from '../core/trailer.ts';
import { git } from '../core/git.ts';
import { projectRoot } from './common.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RulesmithError } from '../core/output.ts';
import { runSync } from './sync.ts';
import { spawnSync } from 'node:child_process';
import { runReviewContext, judgeRange, reviewJsonIn } from './review.ts';
import { qualityFailures } from './quality.ts';

const REVIEW_TIMEOUT_MS = 20 * 60 * 1000;

/** The line of a failed command's stderr that says why: the last one naming an error, not Node's closing version line. */
export function stderrCause(stderr: string | null | undefined): string {
  const lines = (stderr ?? '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^Node\.js v\d/.test(l) && !/^at\s/.test(l));
  const why = [...lines].reverse().find((l) => /error|denied|not (set|found)|refused|invalid|missing|unauthori[sz]ed/i.test(l)) ?? lines.at(-1);
  return why ? `: ${why.slice(0, 300)}` : '';
}

/**
 * The CI's own review: the bundle `review context --range` builds goes to the reviewer command on standard input, and its
 * JSON verdict is judged by the same rules as `review submit` (every changed file read, every citation real). A trailer
 * only says a review happened on a developer's machine; this one happens where nobody can skip it.
 */
function reviewInCi(ctx: Ctx, root: string, base: string | undefined, command: string): { failures: string[]; result: string } {
  let bundle: string;
  try { bundle = String(runReviewContext(ctx, { range: true, base }).result); }
  catch (e) { return (e as RulesmithError).code === 'E-REVIEW-EMPTY' ? { failures: [], result: 'nothing to review' } : { failures: [`the review bundle could not be built: ${(e as Error).message}`], result: 'error' }; }
  const r = spawnSync(command, { cwd: root, input: bundle, encoding: 'utf8', shell: true, timeout: REVIEW_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024, env: { ...ctx.env, RULESMITH_REVIEW_BASE: base ?? '' } });
  if (r.error || r.status !== 0) return { failures: [`the reviewer command failed (${r.error ? r.error.message : `exit ${r.status}`})${stderrCause(r.stderr)}`], result: 'error' };
  const parsed = reviewJsonIn(r.stdout);
  if (!parsed.input) return { failures: [parsed.error!], result: 'error' };
  const j = judgeRange(ctx, base, parsed.input);
  if (j.result === 'invalid') return { failures: [`the CI review is not valid: ${j.problems[0]}`], result: 'invalid' };
  const failures = j.blocking.map((b) => `review: ${b}`);
  if (j.result !== 'clean' && !failures.length) failures.push(`the CI review is ${j.result}: ${j.result === 'blocked' ? 'the reviewer could not read a changed file' : 'a changed file was not read'}`);
  return { failures, result: j.result };
}

interface Commit { sha: string; subject: string; trailer: string | null; parents: string[] }

function commitsIn(root: string, base: string | null): Commit[] {
  const range = base ? `${base}..HEAD` : 'HEAD';
  const shas = git(root, ['rev-list', range]).split('\n').filter(Boolean);
  return shas.map((sha) => {
    const message = git(root, ['log', '-1', '--format=%B', sha]);
    const parents = git(root, ['rev-list', '--parents', '-n', '1', sha]).split(/\s+/).slice(1);
    return { sha, subject: message.split('\n')[0] ?? '', trailer: parseTrailer(message), parents };
  });
}

/** A merge adds nothing of its own when its tree is the one Git computes from its parents. Anything else (a conflict
 * resolution, a file slipped into the merge) is content no reviewer read, so it needs a trailer like any commit. */
function cleanMerge(root: string, c: Commit): boolean {
  if (c.parents.length !== 2) return false;
  const merged = git(root, ['merge-tree', '--write-tree', c.parents[0], c.parents[1]], { allowFail: true }).split('\n')[0]?.trim();
  return !!merged && merged === git(root, ['rev-parse', `${c.sha}^{tree}`]);
}

const SIGNATURE: { [code: string]: string } = {
  N: 'is not signed', B: 'has a bad signature', U: 'is signed by a key that is not in the allowed signers',
  X: 'is signed by an expired key', Y: 'is signed by an expired key', R: 'is signed by a revoked key', E: 'has a signature that cannot be checked',
};

/**
 * The approval is the owner's, so the commit that wrote it carries the owner's signature. The allowed signers are read
 * from the base, never from the branch under review: a branch that adds its own key to the list proves nothing.
 * `signers` is a path to a Git allowed-signers file (SSH keys), or `gpg` to trust the CI's GnuPG keyring.
 */
function signedApproval(root: string, signers: string, base: string | null, standing: string): { failure?: string; commit?: string; signer?: string } {
  const file = standing === 'waived' ? '.rulesmith/project/rules-waiver.json' : '.rulesmith/project/rules.lock';
  const sha = git(root, ['log', '-1', '--format=%H', '--', file]);
  if (!sha) return { failure: `${file} was never committed: the approval exists only on a developer's machine` };
  let config: string[] = [];
  let tmp: string | null = null;
  if (signers !== 'gpg') {
    if (!base) throw new RulesmithError('E-SIGNERS-BASE', '--signers reads the allowed signers from the base, and no base was given', 'rulesmith verify --base <ref> --signers <file>', EXIT.USAGE);
    const list = git(root, ['show', `${base}:${signers}`], { allowFail: true });
    if (!list.trim()) return { failure: `${signers} does not exist on the base ${base.slice(0, 12)}: add the owners' keys there first, in a change a human merges` };
    tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rulesmith-signers-')), 'allowed_signers');
    fs.writeFileSync(tmp, list.endsWith('\n') ? list : `${list}\n`);
    config = ['-c', `gpg.ssh.allowedSignersFile=${tmp}`];
  }
  try {
    const [code, signer] = git(root, [...config, 'log', '-1', '--format=%G?%x00%GS', sha], { allowFail: true }).split('\0');
    const subject = git(root, ['log', '-1', '--format=%s', sha]);
    if (code !== 'G') return { failure: `${sha.slice(0, 8)} ${subject}: the commit that ${standing === 'waived' ? 'waived the rule set' : 'approved the rule set'} ${SIGNATURE[code] ?? `has signature status ${code || '?'}`} (commit the approval with git commit -S)`, commit: sha };
    return { commit: sha, signer };
  } finally {
    if (tmp) fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
  }
}

/** `rulesmith verify --base <ref>`: the CI entry point. It trusts nothing recorded on a developer's machine. */
export function runVerify(ctx: Ctx, args: { base?: string; signers?: string; review?: string; quality?: boolean }): Result {
  const root = projectRoot(ctx);
  const cfg = readConfig(root);
  const facts = loadFacts(ctx.kitRoot);
  const rs = loadRuleSet(root, cfg, facts, readRulesState(root).domains);
  const failures: string[] = [];

  const standing = rulesStanding(ctx.kitRoot, root);
  // A waived project has no rule set to hold: the audit and the gates do not run, as in rulesmith check.
  const failedChecks = standing === 'waived' ? [] : audit(rs).filter((c) => c.status === 'fail');
  for (const c of failedChecks) failures.push(`audit ${c.id}: ${c.detail}`);
  if (standing !== 'approved' && standing !== 'waived') failures.push(`the rule set is ${standing}, not approved`);

  const sync = runSync(ctx, { tool: cfg.tool ?? 'opencode', check: true });
  if (sync.exit !== 0) {
    const drift = (sync.steps ?? []).filter((s) => s.startsWith('DRIFT')).slice(0, 5).join('; ');
    failures.push(`the generated tool files or wiring drift: ${drift || sync.result} (run rulesmith sync)`);
  }

  const diff = readDiff(root, 'range', args.base);
  const { violations, exemptions } = runGates(standing === 'waived' ? [] : rs.gates, diff, root, gateExceptions(cfg));
  for (const v of violations.filter((x) => x.severity === 'blocking')) failures.push(`${v.file}:${v.line} ${v.gate}: ${v.rule}${v.fix ? ` — fix: ${v.fix}` : ''}`);

  let approval: { commit?: string; signer?: string } | null = null;
  if (args.signers && (standing === 'approved' || standing === 'waived')) {
    const s = signedApproval(root, args.signers, diff.base, standing);
    if (s.failure) failures.push(s.failure);
    approval = { commit: s.commit, signer: s.signer };
  }

  // The measured gates run over the same range: what the branch adds is the new code they judge.
  let quality: { failures: number; indicators: number } | null = null;
  if (args.quality && (cfg.indicators ?? []).length) {
    const q = qualityFailures(ctx, root, cfg, diff.base);
    failures.push(...q.failures);
    quality = { failures: q.failures.length, indicators: q.results.length };
  }

  let review: { result: string } | null = null;
  if (args.review) {
    const r = reviewInCi(ctx, root, args.base, args.review);
    failures.push(...r.failures);
    review = { result: r.result };
  }

  const all = commitsIn(root, diff.base);
  const commits = all.filter((c) => c.parents.length < 2 || c.trailer || !cleanMerge(root, c));
  const missing = commits.filter((c) => !c.trailer);
  for (const c of missing) failures.push(`${c.sha.slice(0, 8)} ${c.subject}: no Rulesmith-Reviewed trailer (${c.parents.length > 1 ? 'a merge that adds content of its own' : 'the hooks did not run'})`);
  for (const c of commits.filter((x) => x.trailer)) {
    const hash = c.trailer!.split(/\s+/).at(-1) ?? '';
    const tree = git(root, ['rev-parse', `${c.sha}^{tree}`]).slice(0, 12);
    if (hash !== tree) failures.push(`${c.sha.slice(0, 8)} ${c.subject}: trailer hash ${hash} does not match the commit tree ${tree}`);
  }

  return {
    title: 'rulesmith verify',
    steps: [
      ...failures.slice(0, 30).map((f) => `FAIL  ${f}`),
      ...(failures.length > 30 ? [`FAIL  and ${failures.length - 30} more (--json)`] : []),
    ],
    result: failures.length
      ? `${failures.length} failure(s) on the checked-out tree`
      : `${commits.length} commit(s) carry their trailer, ${rs.gates.length} gate(s) pass over ${diff.files.length} file(s)${exemptions.length ? `, ${exemptions.length} exempt file(s)` : ''}, the audit is green${approval?.signer ? `, the approval is signed by ${approval.signer}` : ''}${review ? `, the CI review is ${review.result}` : ''}${quality ? `, ${quality.indicators} quality indicator(s) hold` : ''}`,
    data: { failures, commits: commits.length, base: diff.base, audit: failedChecks.map((c) => c.id), exemptions, approval, review, quality },
    exit: failures.length ? EXIT.CHECK_FAILED : EXIT.OK,
  };
}
