import type { Ctx } from '../core/context.ts';
import { EXIT, type Result } from '../core/output.ts';
import { readConfig, exceptionsHash, gateExceptions, normalizeExceptionList, omissionExceptions, allowedDoors } from '../core/config.ts';
import { loadFacts } from '../core/facts.ts';
import { audit, loadRuleSet } from '../core/rules-audit.ts';
import { readRulesState, readLock, hashRuleSet } from '../core/rules-state.ts';
import { projectRoot } from './common.ts';

export interface ExceptionsArgs { check?: boolean; strict?: boolean }

interface Row { kind: 'REVIEW' | 'GATE' | 'OMISSION' | 'DOOR'; gate?: string; path: string; reason?: string; source: string }

/** `rulesmith exceptions [--check]`: every review and gate exception, its reason, and whether it is approved. */
export function runExceptions(ctx: Ctx, args: ExceptionsArgs = {}): Result {
  const root = projectRoot(ctx);
  const cfg = readConfig(root);
  const facts = loadFacts(ctx.kitRoot);
  const rs = loadRuleSet(root, cfg, facts, readRulesState(root).domains);
  const rows: Row[] = [];

  for (const e of normalizeExceptionList(cfg.review_exempt)) rows.push({ kind: 'REVIEW', path: e.path, ...(e.reason ? { reason: e.reason } : {}), source: 'review_exempt' });
  for (const e of normalizeExceptionList(cfg.exceptions?.review)) rows.push({ kind: 'REVIEW', path: e.path, ...(e.reason ? { reason: e.reason } : {}), source: 'exceptions.review' });
  for (const e of gateExceptions(cfg)) rows.push({ kind: 'GATE', gate: e.gate, path: e.path, ...(e.reason ? { reason: e.reason } : {}), source: 'exceptions.gates' });
  for (const e of omissionExceptions(cfg)) rows.push({ kind: 'OMISSION', path: e.file, ...(e.reason ? { reason: e.reason } : {}), source: 'exceptions.omissions' });
  for (const a of allowedDoors(cfg)) rows.push({ kind: 'DOOR', path: a.id, ...(a.reason ? { reason: a.reason } : {}), source: 'one_way_doors.allow' });
  for (const g of rs.gates) for (const e of g.exclude) rows.push({ kind: 'GATE', gate: g.id, path: e.path, ...(e.reason ? { reason: e.reason } : {}), source: `${g.file}:${g.line}` });

  const lock = readLock(root);
  const approved = !!lock && JSON.stringify(hashRuleSet(rs.ruleFiles, rs.entryText, exceptionsHash(cfg))) === JSON.stringify(lock.files);
  const check = audit(rs).find((c) => c.id === 'exceptions');
  const issues = [
    ...(check?.status === 'fail' ? check.offenders : []),
    ...(approved ? [] : ['the rule set or its exceptions changed after approval: run rulesmith approve']),
  ];
  const warnings = rows.filter((r) => !r.reason && r.source === 'review_exempt').map((r) => `review_exempt "${r.path}" has no reason`);

  const steps = [
    ...rows.map((r) => `${r.kind.padEnd(6)} ${r.gate ? `${r.gate} ` : ''}${r.path}${r.reason ? ` — ${r.reason}` : ''} [${r.source}]`),
    ...issues.map((i) => `FAIL  ${i}`),
    ...warnings.map((w) => `WARN  ${w}`),
  ];
  const failed = args.check ? issues.length > 0 || (args.strict && warnings.length > 0) : false;
  return {
    title: 'rulesmith exceptions',
    steps,
    result: rows.length
      ? `${rows.length} exception(s)${issues.length ? `, ${issues.length} issue(s)` : ''}${warnings.length ? `, ${warnings.length} warning(s)` : ''}`
      : issues.length ? 'no exception, but the approval is not current' : 'no exception',
    next: issues.length ? 'fix the exceptions, then run rulesmith approve --by "<name>"' : 'rulesmith status',
    data: { rows, approved, issues, warnings },
    exit: failed ? EXIT.CHECK_FAILED : EXIT.OK,
  };
}
