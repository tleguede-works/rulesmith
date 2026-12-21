import path from 'node:path';
/** Every Rulesmith location inside a project. Stored paths use forward slashes; these are OS paths. */
export const rulesmithDir = (root) => path.join(root, '.rulesmith');
export const statePath = (root) => path.join(rulesmithDir(root), 'state.json');
export const configPath = (root) => path.join(rulesmithDir(root), 'config.yaml');
export const rulesDir = (root) => path.join(rulesmithDir(root), 'rules');
export const projectDir = (root) => path.join(rulesmithDir(root), 'project');
export const localDir = (root) => path.join(rulesmithDir(root), 'local');
export const hooksDir = (root) => path.join(rulesmithDir(root), 'hooks');
export const cliPathFile = (root) => path.join(localDir(root), 'cli');
/** Project-relative, POSIX. */
export const RULES_DIR = '.rulesmith/rules';
export const ENTRY_FILE = 'AGENTS.md';
export const HOOKS = ['pre-commit', 'commit-msg', 'pre-push'];
export const toPosix = (p) => p.split(path.sep).join('/');
