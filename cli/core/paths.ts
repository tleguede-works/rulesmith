import path from 'node:path';

/** Every Rulesmith location inside a project. Stored paths use forward slashes; these are OS paths. */
export const rulesmithDir = (root: string): string => path.join(root, '.rulesmith');
export const statePath = (root: string): string => path.join(rulesmithDir(root), 'state.json');
export const configPath = (root: string): string => path.join(rulesmithDir(root), 'config.yaml');
export const rulesDir = (root: string): string => path.join(rulesmithDir(root), 'rules');
export const projectDir = (root: string): string => path.join(rulesmithDir(root), 'project');
export const localDir = (root: string): string => path.join(rulesmithDir(root), 'local');
export const hooksDir = (root: string): string => path.join(rulesmithDir(root), 'hooks');
export const cliPathFile = (root: string): string => path.join(localDir(root), 'cli');

/** Project-relative, POSIX. */
export const RULES_DIR = '.rulesmith/rules';
export const ENTRY_FILE = 'AGENTS.md';
export const HOOKS = ['pre-commit', 'commit-msg', 'pre-push'] as const;
export type HookName = (typeof HOOKS)[number];

export const toPosix = (p: string): string => p.split(path.sep).join('/');
