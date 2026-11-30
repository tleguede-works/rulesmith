import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
export const sha256 = (s) => 'sha256:' + crypto.createHash('sha256').update(s).digest('hex');
/** Read a text file with LF newlines. */
export const readText = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
/** Atomic write: temp file then rename. Never a symlink. */
export function writeAtomic(p, content) {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    const tmp = `${p}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, content, 'utf8');
    fs.renameSync(tmp, p);
}
/** Recursive file list, POSIX-style paths relative to `root`, sorted. */
export function listFiles(root, sub = '') {
    const dir = path.join(root, sub);
    if (!fs.existsSync(dir))
        return [];
    const out = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const rel = sub ? `${sub}/${e.name}` : e.name;
        if (e.isDirectory())
            out.push(...listFiles(root, rel));
        else
            out.push(rel);
    }
    return out.sort();
}
/** Walk up from a module URL to the folder holding this package's package.json (works from source and from dist/). */
export function findKitRoot(moduleUrl) {
    let dir = path.dirname(fileURLToPath(moduleUrl));
    for (;;) {
        const pkg = path.join(dir, 'package.json');
        if (fs.existsSync(pkg) && JSON.parse(fs.readFileSync(pkg, 'utf8')).name === '@tleguede-works/rulesmith')
            return dir;
        const up = path.dirname(dir);
        if (up === dir)
            throw new Error('kit root not found');
        dir = up;
    }
}
