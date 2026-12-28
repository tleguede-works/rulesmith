// `rulesmith finish`: the end of an agent's turn is a gate too. A rule that says "run the lint before you stop" is a wish;
// a Stop hook that runs it and refuses the stop while it fails is a check. It runs only the fast commands (lint and
// typecheck), only when the working tree changed, and within a time budget: the slow ones belong to the pre-push hook.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { Ctx } from '../core/context.ts';
import { EXIT, type Result } from '../core/output.ts';
import { readConfig, type Config } from '../core/config.ts';
import { findProject } from '../core/guard.ts';
import { loadFacts } from '../core/facts.ts';
import { git } from '../core/git.ts';
import { localDir } from '../core/paths.ts';
import { sha256, writeAtomic } from '../core/fsx.ts';
import { stdin } from './common.ts';

interface FinishState { fingerprint: string; failed: string[] }
const statePathOf = (root: string): string => path.join(localDir(root), 'finish.json');
const allow = (why: string, message?: string): Result => ({ title: 'rulesmith finish', result: why, raw: message ? JSON.stringify({ systemMessage: `rulesmith finish: ${message}` }) : '', exit: EXIT.OK });

/** What the working tree holds that HEAD does not, Rulesmith's own machine-local files left out. */
function changes(root: string): string {
  const status = git(root, ['status', '--porcelain', '--untracked-files=all'], { allowFail: true })
    .split('\n').filter((l) => l.trim() && !/\.rulesmith\/local\//.test(l)).join('\n');
  if (!status) return '';
  return `${status}\n${git(root, ['diff', 'HEAD'], { allowFail: true })}`;
}

const tailOf = (s: string, lines = 15): string => s.trim().split('\n').slice(-lines).join('\n').slice(-2000);

export function runFinish(ctx: Ctx): Result {
  let event: Record<string, any>;
  try { event = JSON.parse(stdin(ctx) || '{}'); } catch { return allow('unreadable event'); }
  const root = findProject(String(event.cwd ?? ctx.cwd));
  if (!root) return allow('outside a project');
  let cfg: Config;
  try { cfg = readConfig(root); } catch { return allow('no readable config'); }
  // Unconfirmed commands are a detection, not the owner's checks: they do not hold the agent.
  if (!cfg.confirmed) return allow('the commands are not confirmed');
  const changed = changes(root);
  if (!changed) return allow('the working tree is clean: nothing to check');
  const fingerprint = sha256(changed);

  const facts = loadFacts(ctx.kitRoot);
  const budgetMs = Number(facts['quality.finish-timeout-seconds'] ?? 180) * 1000;
  const started = Date.now();
  const failed: { id: string; command: string; out: string }[] = [];
  for (const m of cfg.modules) {
    for (const id of ['lint', 'typecheck'] as const) {
      const command = m.commands[id];
      if (!command) continue;
      const left = budgetMs - (Date.now() - started);
      if (left <= 0) return allow('time budget spent', `the ${id} of ${m.name} was not run: the ${budgetMs / 1000} s budget was spent. Run it before committing.`);
      const r = spawnSync(command, { cwd: path.join(root, m.path), shell: true, encoding: 'utf8', env: ctx.env, timeout: left, maxBuffer: 64 * 1024 * 1024 });
      if ((r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT') return allow('timed out', `\`${command}\` did not finish within the ${budgetMs / 1000} s budget; it was not checked. Run it before committing.`);
      if (r.status !== 0) failed.push({ id: `${m.name}/${id}`, command, out: `${r.stdout ?? ''}${r.stderr ?? ''}` });
    }
  }

  const file = statePathOf(root);
  let prior: FinishState | null = null;
  try { prior = JSON.parse(fs.readFileSync(file, 'utf8')) as FinishState; } catch { /* no prior refusal */ }
  if (!failed.length) {
    if (prior) fs.rmSync(file, { force: true });
    return allow('the lint and typecheck pass');
  }
  const ids = failed.map((f) => f.id);
  // Refused once already, and nothing changed since: refusing again would only loop. The stop goes through, said aloud.
  if (event.stop_hook_active && prior?.fingerprint === fingerprint) {
    return allow('still failing, nothing changed', `${ids.join(', ')} still fail${failed.length > 1 ? '' : 's'} and nothing changed since the last refusal: the turn ends with a failing check.`);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeAtomic(file, JSON.stringify({ fingerprint, failed: ids } satisfies FinishState) + '\n');
  const reason = [
    `rulesmith finish: the turn cannot end while a check fails (${ids.join(', ')}).`,
    ...failed.map((f) => `\`${f.command}\` failed:\n${tailOf(f.out)}`),
    'Fix the cause the output names. Do not disable the rule, widen a type, or add a suppression to make it pass.',
  ].join('\n\n');
  return { title: 'rulesmith finish', result: `block: ${ids.join(', ')}`, raw: JSON.stringify({ decision: 'block', reason }), exit: EXIT.OK };
}
