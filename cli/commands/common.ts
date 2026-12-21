import fs from 'node:fs';
import path from 'node:path';
import type { Ctx } from '../core/context.ts';
import { RulesmithError, EXIT } from '../core/output.ts';
import { isRepo, repoRoot } from '../core/git.ts';
import { cliPathFile, statePath } from '../core/paths.ts';
import { readText, writeAtomic } from '../core/fsx.ts';

/** Project root: the Git repository root. */
export function projectRoot(ctx: Ctx): string {
  if (!isRepo(ctx.cwd)) throw new RulesmithError('E-PREREQ-REPO', 'not inside a Git repository', 'run git init (or cd into the project)', EXIT.MISSING_PREREQ);
  return repoRoot(ctx.cwd);
}
export const isRulesmithProject = (root: string): boolean => fs.existsSync(statePath(root));

export function kitVersion(kitRoot: string): string {
  return JSON.parse(readText(path.join(kitRoot, 'package.json'))).version as string;
}

/** Record the CLI the hooks run. `.rulesmith/local/` is ignored by Git, so every clone records it once. */
export function recordCliPath(root: string, cliPath: string): string {
  const file = cliPathFile(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeAtomic(file, `${path.resolve(cliPath)}\n`);
  return file;
}

/** Approval commands need a real terminal: an agent without one gets exit 4. */
export function requireHuman(ctx: Ctx, what: string): void {
  if (!ctx.prompter.interactive) throw new RulesmithError('E-HUMAN-REQUIRED', `${what} needs a human decision and a terminal`, 'ask the owner to run this command in their own terminal', EXIT.HUMAN_DECISION);
}

/** Standard input as text, or the injected reader in a test. */
export function stdin(ctx: Ctx): string {
  // Windows PowerShell 5.1 pipes a UTF-8 byte order mark first: JSON.parse refuses it, and a guard that cannot parse its event allows the action.
  return (ctx.readStdin ? ctx.readStdin() : fs.readFileSync(0, 'utf8')).replace(/^\uFEFF/, '');
}
