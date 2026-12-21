import fs from 'node:fs';
import path from 'node:path';
import type { Ctx } from '../core/context.ts';
import { RulesmithError, EXIT, type Result } from '../core/output.ts';
import { gitDir } from '../core/git.ts';
import { readConfig } from '../core/config.ts';
import { HOOKS, isRulesmithShim, shimIntact, writeShim, type HookName } from '../core/hooks.ts';
import { projectRoot, recordCliPath, requireHuman } from './common.ts';

const hooksDir = (root: string): string => path.join(gitDir(root), 'hooks');
const fileOf = (root: string, name: HookName): string => path.join(hooksDir(root), name);

/** `rulesmith hook install|uninstall|status`: the Git hooks that carry the gate. */
export function runHook(ctx: Ctx, sub: string, args: { force?: boolean }): Result {
  const root = projectRoot(ctx);
  if (sub === 'install') {
    const profile = readConfig(root).profile;
    const steps: string[] = [];
    for (const name of HOOKS) {
      const file = fileOf(root, name);
      if (fs.existsSync(file)) {
        const text = fs.readFileSync(file, 'utf8');
        if (!isRulesmithShim(text)) {
          if (!args.force) throw new RulesmithError('E-HOOK-FOREIGN', `${file} exists and was not written by Rulesmith`, `rulesmith hook install --force (the existing hook is kept as ${name}.bak)`, EXIT.USAGE);
          fs.renameSync(file, `${file}.bak`);
          steps.push(`${name}: existing hook kept as ${name}.bak`);
        }
      }
      writeShim(hooksDir(root), name, profile);
      steps.push(`${name}: installed (${profile} profile)`);
    }
    recordCliPath(root, ctx.cliPath);
    steps.push('CLI path recorded for the hooks (.rulesmith/local/cli)');
    return { title: 'rulesmith hook install', steps, result: 'The commit gate is installed.', next: 'git add -A && git commit (the gate reviews the staged diff first)', exit: EXIT.OK };
  }
  if (sub === 'uninstall') {
    requireHuman(ctx, 'removing the commit gate');
    const steps: string[] = [];
    for (const name of HOOKS) {
      const file = fileOf(root, name);
      if (fs.existsSync(file) && isRulesmithShim(fs.readFileSync(file, 'utf8'))) { fs.rmSync(file); steps.push(`${name}: removed`); }
      else steps.push(`${name}: not a Rulesmith hook, left alone`);
    }
    return { title: 'rulesmith hook uninstall', steps, result: 'Rulesmith hooks removed. The CI check still fails a commit whose hooks did not run.', exit: EXIT.OK };
  }
  if (sub === 'status') {
    const steps: string[] = [];
    let broken = 0;
    for (const name of HOOKS) {
      const file = fileOf(root, name);
      if (!fs.existsSync(file)) { steps.push(`ABSENT  ${name}`); broken++; continue; }
      const text = fs.readFileSync(file, 'utf8');
      if (!isRulesmithShim(text)) { steps.push(`FOREIGN ${name} (not written by Rulesmith)`); broken++; continue; }
      if (!shimIntact(text)) { steps.push(`EDITED  ${name} (hand-edited: reinstall)`); broken++; continue; }
      steps.push(`PASS    ${name}`);
    }
    return {
      title: 'rulesmith hook status', steps,
      result: broken ? `${broken} hook(s) need attention` : 'the commit gate is installed and intact',
      next: broken ? 'rulesmith hook install' : undefined, data: { broken }, exit: broken ? EXIT.CHECK_FAILED : EXIT.OK,
    };
  }
  throw new RulesmithError('E-USAGE', `unknown hook command "${sub}". Valid: install, uninstall, status`, 'rulesmith hook install', EXIT.USAGE);
}
