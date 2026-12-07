// What changed, at the two levels the gate reads: staged (what a commit would contain) and range (what a branch adds).
// One reader of `git diff` for every diff-based check.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { git } from "./git.js";
import { readText } from "./fsx.js";
const EMPTY_TREE = '4b825dc642cb199ee55a5d5bf5c9aa05d4d4a5b';
const GIT = ['-c', 'core.quotepath=false'];
function raw(root, args) {
    const r = spawnSync('git', [...GIT, ...args], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    return r.status === 0 ? r.stdout : '';
}
const refExists = (root, ref) => spawnSync('git', ['rev-parse', '--verify', '-q', `${ref}^{commit}`], { cwd: root }).status === 0;
/** Base of a range: the given ref, else the merge-base with the default branch. */
export function defaultBase(root, preferred) {
    if (preferred && refExists(root, preferred))
        return preferred;
    for (const ref of ['origin/HEAD', 'origin/main', 'origin/master', 'main', 'master']) {
        if (!refExists(root, ref))
            continue;
        const mb = git(root, ['merge-base', ref, 'HEAD'], { allowFail: true });
        if (mb && mb !== git(root, ['rev-parse', 'HEAD'], { allowFail: true }))
            return mb;
    }
    return null;
}
/** Parse `git diff -U0`: added lines with their line numbers in the new file. */
export function parseAdded(patch) {
    const out = new Map();
    let file = null;
    let next = 0;
    for (const l of patch.split('\n')) {
        if (l.startsWith('+++ ')) {
            const p = l.slice(4).replace(/\t.*$/, '');
            file = p === '/dev/null' ? null : p.replace(/^b\//, '');
            if (file)
                out.set(file, out.get(file) ?? []);
            continue;
        }
        if (l.startsWith('--- ') || l.startsWith('diff --git'))
            continue;
        const h = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
        if (h) {
            next = Number(h[1]);
            continue;
        }
        if (file && l.startsWith('+')) {
            out.get(file).push({ line: next, text: l.slice(1) });
            next++;
        }
    }
    return out;
}
function parseStatus(text) {
    return text.split('\n').filter(Boolean).map((l) => {
        const [s, ...p] = l.split('\t');
        return { path: p.join('\t'), status: (s[0] === 'A' ? 'A' : s[0] === 'D' ? 'D' : 'M') };
    });
}
export function readDiff(root, scope, base) {
    if (scope === 'staged') {
        const files = parseStatus(raw(root, ['diff', '--cached', '--no-renames', '--name-status']));
        return { scope, base: null, files, added: parseAdded(raw(root, ['diff', '--cached', '--no-renames', '-U0'])) };
    }
    const b = base ?? defaultBase(root);
    const range = b ? `${b}...HEAD` : null;
    const args = (extra) => (range ? ['diff', range, '--no-renames', ...extra] : ['diff', EMPTY_TREE, 'HEAD', '--no-renames', ...extra]);
    return { scope, base: b, files: parseStatus(raw(root, args(['--name-status']))), added: parseAdded(raw(root, args(['-U0']))) };
}
/** The patch text itself, for a reviewer that needs it. `paths` restricts it (an empty list gives an empty patch). */
export function patchOf(root, scope, base, paths) {
    if (paths && paths.length === 0)
        return '';
    const spec = paths ? ['--', ...paths] : [];
    if (scope === 'staged')
        return raw(root, ['diff', '--cached', '--no-renames', ...spec]);
    const b = base ?? defaultBase(root);
    return raw(root, b ? ['diff', `${b}...HEAD`, '--no-renames', ...spec] : ['diff', EMPTY_TREE, 'HEAD', '--no-renames', ...spec]);
}
/** The content a changed file will have once the change lands: the index, or HEAD. */
export function contentAfter(root, scope, file) {
    if (scope === 'staged') {
        const r = spawnSync('git', ['show', `:${file}`], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
        return r.status === 0 ? r.stdout.replace(/\r\n/g, '\n') : null;
    }
    const r = spawnSync('git', ['show', `HEAD:${file}`], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.status === 0)
        return r.stdout.replace(/\r\n/g, '\n');
    const p = path.join(root, file);
    return fs.existsSync(p) ? readText(p) : null;
}
/** The content a changed file had before the change, for a deleted file the reviewer can still read. */
export function contentBefore(root, scope, file, base) {
    const ref = scope === 'staged' ? 'HEAD' : base ?? 'HEAD';
    const r = spawnSync('git', ['show', `${ref}:${file}`], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    return r.status === 0 ? r.stdout.replace(/\r\n/g, '\n') : null;
}
