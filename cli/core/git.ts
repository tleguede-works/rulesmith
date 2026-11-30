import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { RulesmithError, EXIT } from './output.ts';

export function git(cwd: string, args: string[], opts: { allowFail?: boolean } = {}): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (r.error) throw new RulesmithError('E-PREREQ-GIT', `git is not available: ${r.error.message}`, 'install Git and put it on PATH', EXIT.MISSING_PREREQ);
  if (r.status !== 0) {
    if (opts.allowFail) return '';
    throw new RulesmithError('E-GIT', `git ${args.join(' ')} failed: ${r.stderr.trim()}`, 'check the repository state with git status');
  }
  return r.stdout.trim();
}

export const isRepo = (cwd: string): boolean => spawnSync('git', ['rev-parse', '--git-dir'], { cwd, encoding: 'utf8' }).status === 0;

/** Repository root, with forward slashes. */
export const repoRoot = (cwd: string): string => path.resolve(git(cwd, ['rev-parse', '--show-toplevel']));

export const gitDir = (cwd: string): string => path.resolve(cwd, git(cwd, ['rev-parse', '--git-dir']));

export const currentBranch = (cwd: string): string => git(cwd, ['symbolic-ref', '--short', 'HEAD'], { allowFail: true });

export const headCommit = (cwd: string): string => git(cwd, ['rev-parse', 'HEAD'], { allowFail: true });

/** Tree hash of what is staged (what a commit would contain). */
export const indexTree = (cwd: string): string => git(cwd, ['write-tree']);

export const stagedFiles = (cwd: string): string[] => git(cwd, ['diff', '--cached', '--name-only']).split('\n').filter(Boolean);

/** True when tracked files have unstaged changes; `.rulesmith/` is ignored because hooks write there. */
export const hasUnstagedChanges = (cwd: string): boolean => spawnSync('git', ['diff', '--quiet', '--', '.', ':(exclude).rulesmith'], { cwd }).status !== 0;

export const gitVersion = (): string | null => {
  try { return execFileSync('git', ['--version'], { encoding: 'utf8' }).replace('git version ', '').trim(); } catch { return null; }
};

/** True when any tracked file, staged or not, differs from HEAD (nothing excluded). */
export const differsFromHead = (cwd: string, outsideRulesmith = false): boolean => spawnSync('git', ['diff', 'HEAD', '--quiet', ...(outsideRulesmith ? ['--', '.', ':(exclude).rulesmith'] : [])], { cwd }).status !== 0;

export const gitUser = (cwd: string): string => git(cwd, ['config', 'user.name'], { allowFail: true }) || process.env.USER || process.env.USERNAME || 'unknown';
