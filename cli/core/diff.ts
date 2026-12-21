// What changed, at the two levels the gate reads: staged (what a commit would contain) and range (what a branch adds).
// One reader of `git diff` for every diff-based check.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { git } from './git.ts';
import { RulesmithError, EXIT } from './output.ts';
import { readText } from './fsx.ts';

export type Scope = 'staged' | 'range';
export interface ChangedFile { path: string; status: 'A' | 'M' | 'D' }
export interface AddedLine { line: number; text: string }
export interface Diff { scope: Scope; base: string | null; files: ChangedFile[]; added: Map<string, AddedLine[]> }

/** The empty tree, asked of Git: its id depends on the repository's hash (SHA-1 or SHA-256), so it is never hard-coded.
 *  (A hard-coded id that was wrong made a diff from the root fail, and the failure used to read as an empty diff.) */
const emptyTree = (root: string): string => {
  const r = spawnSync('git', ['hash-object', '-t', 'tree', '--stdin'], { cwd: root, encoding: 'utf8', input: '' });
  if (r.status !== 0) throw new RulesmithError('E-GIT-DIFF', `git hash-object failed: ${(r.stderr ?? '').trim()}`, 'check the repository with git status', EXIT.MISSING_PREREQ);
  return r.stdout.trim();
};
// The diff is read in a neutral mode: a user or repository setting (colour, prefixes, an external diff driver,
// a textconv filter, a `-diff` attribute, a NUL byte) must never change what the gates see.
const GIT = [
  '-c', 'core.quotepath=false', '-c', 'color.diff=false', '-c', 'color.ui=false',
  '-c', 'diff.noprefix=false', '-c', 'diff.mnemonicPrefix=false', '-c', 'diff.srcPrefix=a/', '-c', 'diff.dstPrefix=b/',
  '-c', 'diff.relative=false', '-c', 'diff.external=',
];
const NEUTRAL = ['--no-ext-diff', '--no-textconv', '--text', '--no-color', '--src-prefix=a/', '--dst-prefix=b/'];

/** Run a read-only git diff. A failure is an error, never an empty diff: an empty diff passes every gate. */
function raw(root: string, args: string[]): string {
  const [cmd, ...rest] = args;
  const full = cmd === 'diff' ? ['diff', ...NEUTRAL, ...rest] : args;
  const r = spawnSync('git', [...GIT, ...full], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw new RulesmithError('E-GIT-DIFF', `git ${full.join(' ')} failed: ${(r.stderr ?? '').trim() || r.error?.message || 'no output'}`, 'check the base ref and the clone depth (CI: fetch-depth: 0)', EXIT.MISSING_PREREQ);
  return r.stdout;
}

const refExists = (root: string, ref: string): boolean => spawnSync('git', ['rev-parse', '--verify', '-q', `${ref}^{commit}`], { cwd: root }).status === 0;

/** Base of a range: the given ref, else the merge-base with the default branch. */
export function defaultBase(root: string, preferred?: string | null): string | null {
  if (preferred && refExists(root, preferred)) return preferred;
  for (const ref of ['origin/HEAD', 'origin/main', 'origin/master', 'main', 'master']) {
    if (!refExists(root, ref)) continue;
    const mb = git(root, ['merge-base', ref, 'HEAD'], { allowFail: true });
    if (mb && mb !== git(root, ['rev-parse', 'HEAD'], { allowFail: true })) return mb;
  }
  return null;
}

/** Parse `git diff -U0`: added lines with their line numbers in the new file. */
export function parseAdded(patch: string): Map<string, AddedLine[]> {
  const out = new Map<string, AddedLine[]>();
  let file: string | null = null;
  let next = 0;
  for (const l of patch.split('\n')) {
    if (l.startsWith('+++ ')) { const p = l.slice(4).replace(/\t.*$/, ''); file = p === '/dev/null' ? null : p.replace(/^b\//, ''); if (file) out.set(file, out.get(file) ?? []); continue; }
    if (l.startsWith('--- ') || l.startsWith('diff --git')) continue;
    const h = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (h) { next = Number(h[1]); continue; }
    if (file && l.startsWith('+')) { out.get(file)!.push({ line: next, text: l.slice(1) }); next++; }
  }
  return out;
}

function parseStatus(text: string): ChangedFile[] {
  return text.split('\n').filter(Boolean).map((l) => {
    const [s, ...p] = l.split('\t');
    return { path: p.join('\t'), status: (s[0] === 'A' ? 'A' : s[0] === 'D' ? 'D' : 'M') as ChangedFile['status'] };
  });
}

export function readDiff(root: string, scope: Scope, base?: string | null): Diff {
  if (scope === 'staged') {
    const files = parseStatus(raw(root, ['diff', '--cached', '--no-renames', '--name-status']));
    return { scope, base: null, files, added: parseAdded(raw(root, ['diff', '--cached', '--no-renames', '-U0'])) };
  }
  if (base && !refExists(root, base)) {
    throw new RulesmithError('E-BASE-UNKNOWN', `the base "${base}" is not a commit in this clone`, 'fetch it first (CI: actions/checkout with fetch-depth: 0), or pass a base that exists', EXIT.MISSING_PREREQ);
  }
  const b = base ?? defaultBase(root);
  const range = b ? `${b}...HEAD` : null;
  const args = (extra: string[]) => (range ? ['diff', range, '--no-renames', ...extra] : ['diff', emptyTree(root), 'HEAD', '--no-renames', ...extra]);
  return { scope, base: b, files: parseStatus(raw(root, args(['--name-status']))), added: parseAdded(raw(root, args(['-U0']))) };
}

/** The patch text itself, for a reviewer that needs it. `paths` restricts it (an empty list gives an empty patch). */
export function patchOf(root: string, scope: Scope, base?: string | null, paths?: string[]): string {
  if (paths && paths.length === 0) return '';
  const spec = paths ? ['--', ...paths] : [];
  if (scope === 'staged') return raw(root, ['diff', '--cached', '--no-renames', ...spec]);
  const b = base ?? defaultBase(root);
  return raw(root, b ? ['diff', `${b}...HEAD`, '--no-renames', ...spec] : ['diff', emptyTree(root), 'HEAD', '--no-renames', ...spec]);
}

/** The content a changed file will have once the change lands: the index, or HEAD. */
export function contentAfter(root: string, scope: Scope, file: string): string | null {
  if (scope === 'staged') { const r = spawnSync('git', ['show', `:${file}`], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); return r.status === 0 ? r.stdout.replace(/\r\n/g, '\n') : null; }
  const r = spawnSync('git', ['show', `HEAD:${file}`], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status === 0) return r.stdout.replace(/\r\n/g, '\n');
  const p = path.join(root, file);
  return fs.existsSync(p) ? readText(p) : null;
}

/** The content a changed file had before the change, for a deleted file the reviewer can still read. */
export function contentBefore(root: string, scope: Scope, file: string, base?: string | null): string | null {
  const ref = scope === 'staged' ? 'HEAD' : base ?? 'HEAD';
  const r = spawnSync('git', ['show', `${ref}:${file}`], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0 ? r.stdout.replace(/\r\n/g, '\n') : null;
}
