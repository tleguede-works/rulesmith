import { contentAfter } from "./diff.js";
import { globToRegExp } from "./glob.js";
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Does this line import (or require, or `use`) the module? Quoted forms first, then a bare-word form for unquoted languages. */
export function importsModule(line, module) {
    const m = escape(module);
    const quoted = new RegExp(`(?:\\bfrom\\s*|\\brequire\\s*\\(\\s*|\\bimport\\s*\\(?\\s*|\\buse\\s+)['"]${m}(?:/[^'"]*)?['"]`);
    const bare = new RegExp(`\\b(?:import|from|require|use)\\b[^\\n]*\\b${m}\\b`);
    return quoted.test(line) || bare.test(line);
}
const lineCount = (text) => text.replace(/\n$/, '').split('\n').length;
/** Every violation of the gates that govern a changed file. `warn` gates are reported, the caller decides. */
export function runGates(gates, diff, root, configExceptions = []) {
    const violations = [];
    const exemptions = [];
    for (const g of gates) {
        const glob = globToRegExp(g.on);
        const effective = [
            ...g.exclude.map((e) => ({ ...e, source: 'rule' })),
            ...configExceptions.filter((e) => e.gate === g.id).map((e) => ({ ...e, source: 'config' })),
        ];
        const files = diff.files.filter((f) => f.status !== 'D' && glob.test(f.path)).filter((f) => {
            const hit = effective.find((e) => globToRegExp(e.path).test(f.path));
            if (!hit)
                return true;
            exemptions.push({ gate: g.id, rule: g.rule, file: f.path, pattern: hit.path, ...(hit.reason ? { reason: hit.reason } : {}), source: hit.source });
            return false;
        });
        if (!files.length)
            continue;
        const push = (file, line, message) => {
            violations.push({ gate: g.id, rule: g.rule, file, line, severity: g.severity, message, ...(g.fix ? { fix: g.fix } : {}) });
        };
        if (g.kind === 'no-files') {
            for (const f of files)
                push(f.path, 1, `the rules refuse a file matching ${g.on}`);
            continue;
        }
        for (const f of files) {
            if (g.kind === 'max-lines') {
                const text = contentAfter(root, diff.scope, f.path);
                if (text === null)
                    continue;
                const n = lineCount(text);
                if (n > Number(g.arg))
                    push(f.path, Number(g.arg) + 1, `${n} lines, ceiling ${g.arg}`);
                continue;
            }
            if (g.kind === 'forbid') {
                const re = new RegExp(String(g.arg));
                const hit = (diff.added.get(f.path) ?? []).find((l) => re.test(l.text));
                if (hit)
                    push(f.path, hit.line, `matches /${g.arg}/`);
                continue;
            }
            const mod = String(g.arg);
            const lines = g.kind === 'forbid-import'
                ? diff.added.get(f.path) ?? []
                : (contentAfter(root, diff.scope, f.path) ?? '').split('\n').map((text, i) => ({ line: i + 1, text }));
            // An import split over two lines (`import {a} from`, then the module) is read as one.
            const hit = lines.find((l, i) => importsModule(l.text, mod) || (i > 0 && lines[i - 1].line === l.line - 1 && importsModule(`${lines[i - 1].text.trim()} ${l.text.trim()}`, mod)));
            if (g.kind === 'forbid-import' && hit)
                push(f.path, hit.line, `${mod} is banned by this rule`);
            if (g.kind === 'require-import' && !hit)
                push(f.path, 1, `the rules require an import of ${mod}`);
        }
    }
    return { violations, exemptions };
}
