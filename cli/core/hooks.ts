// Git hook shims: small `sh` scripts that call Node, so they run in Git's bundled shell on Windows and on Linux.
import fs from 'node:fs';
import path from 'node:path';
import { sha256 } from './fsx.ts';
import { HOOKS, type HookName } from './paths.ts';

const MARK = '# rulesmith:generated';
export { HOOKS };
export type { HookName };

/** The command a hook runs, or the reason it cannot. */
const invocation = (name: HookName): string => (name === 'commit-msg' ? 'check --commit-msg "$1"' : 'check --staged --hook');

/** The shim body. `profile` decides what happens when the CLI is missing: a guest project warns, an owned one blocks. */
export function shimBody(name: HookName, profile: 'owned' | 'guest'): string {
  const onMissing = profile === 'owned'
    ? `echo "rulesmith: the CLI was not found. Install @tleguede-works/rulesmith or run rulesmith init. Commit blocked." >&2\nexit 3`
    : `echo "rulesmith: warning: the CLI was not found; this check is skipped (guest profile)." >&2\nexit 0`;
  return [
    '#!/bin/sh',
    `# Rulesmith ${name} hook (${profile} profile). Regenerate with rulesmith hook install; do not edit.`,
    '# Limit: git commit --no-verify skips this hook. The commit then has no Rulesmith-Reviewed trailer, and rulesmith verify (CI) fails it.',
    'ROOT="$(git rev-parse --show-toplevel)"',
    'CLI_FILE="$ROOT/.rulesmith/local/cli"',
    'if [ -f "$CLI_FILE" ]; then',
    '  CLI="$(cat "$CLI_FILE")"',
    '  if [ -f "$CLI" ]; then',
    `    exec node "$CLI" ${invocation(name)}`,
    '  fi',
    'fi',
    'if command -v rulesmith >/dev/null 2>&1; then',
    `  exec rulesmith ${invocation(name)}`,
    'fi',
    onMissing,
    '',
  ].join('\n');
}

export function renderShim(name: HookName, profile: 'owned' | 'guest'): string {
  const body = shimBody(name, profile);
  const lines = body.split('\n');
  return `${lines[0]}\n${MARK} hash=${sha256(body)}\n${lines.slice(1).join('\n')}`;
}

/** True when a hook file is a Rulesmith shim whose content matches its recorded hash. */
export function shimIntact(text: string): boolean {
  const m = text.replace(/\r\n/g, '\n').match(/^(#!\/bin\/sh)\n# rulesmith:generated hash=(sha256:[0-9a-f]{64})\n([\s\S]*)$/);
  return !!m && sha256(`${m[1]}\n${m[3]}`) === m[2];
}
export const isRulesmithShim = (text: string): boolean => text.includes(MARK);

export function writeShim(dir: string, name: HookName, profile: 'owned' | 'guest'): void {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, renderShim(name, profile), { encoding: 'utf8', mode: 0o755 });
  try { fs.chmodSync(file, 0o755); } catch { /* Windows: the exec bit is carried by Git, not the filesystem */ }
}
