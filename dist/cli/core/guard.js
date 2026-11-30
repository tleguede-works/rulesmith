// Guard decisions: what an agent is refused when it uses a tool. The hook is a thin transport; the rules live here.
// Refused: skipping the Git hooks, overriding the hook path, force pushes, and direct writes to the files only the CLI writes.
import fs from 'node:fs';
import path from 'node:path';
import { list, rx } from "./facts.js";
import { allCommands } from "./shell.js";
const allow = { decision: 'allow' };
const block = (rule, reason) => ({ decision: 'block', rule, reason: `rulesmith-guard: ${reason} (rule ${rule}). The Git hooks and the CI check stay on; ask the owner if this is really needed.` });
/** The Rulesmith project root above a directory, or null: outside a project the guard is silent. */
export function findProject(dir) {
    let d = path.resolve(dir);
    for (;;) {
        if (fs.existsSync(path.join(d, '.rulesmith', 'state.json')))
            return d;
        const up = path.dirname(d);
        if (up === d)
            return null;
        d = up;
    }
}
const norm = (p) => p.replace(/\\/g, '/').replace(/^\.\//, '');
const isStatePath = (p, res) => { const n = norm(p); return res.some((r) => r.test(n) || r.test(`${n}/`)); };
/** Short option clusters: does the cluster contain `flag` before a letter that takes a value? */
const clusterHas = (arg, flag, takesValue) => {
    if (!/^-[A-Za-z]+/.test(arg) || arg.startsWith('--'))
        return false;
    for (const ch of arg.slice(1)) {
        if (ch === flag)
            return true;
        if (takesValue.includes(ch))
            return false;
    }
    return false;
};
function gitRules(args, f) {
    const noVerify = list(f['guard.no-verify-subcommands']);
    let i = 0;
    while (i < args.length && args[i].startsWith('-')) {
        const a = args[i];
        if (a === '-c' && args[i + 1]) {
            if (/core\.hookspath/i.test(args[i + 1]))
                return block('hooks-override', 'git -c core.hooksPath switches the hooks off for one command');
            i += 2;
            continue;
        }
        if (a.startsWith('-c') && a.length > 2 && /core\.hookspath/i.test(a))
            return block('hooks-override', 'git -c core.hooksPath switches the hooks off for one command');
        if (['-C', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--super-prefix'].includes(a)) {
            i += 2;
            continue;
        }
        i++;
    }
    const sub = args[i];
    const rest = args.slice(i + 1);
    if (!sub)
        return allow;
    if (noVerify.includes(sub)) {
        if (rest.some((a) => a.length >= 7 && '--no-verify'.startsWith(a) && a.startsWith('--no-ve')))
            return block('no-verify', `git ${sub} --no-verify skips the rules gate`);
        if (sub === 'commit' && rest.some((a) => clusterHas(a, 'n', 'mFCcSu')))
            return block('no-verify', 'git commit -n is --no-verify: it skips the rules gate');
    }
    if (sub === 'push') {
        if (rest.some((a) => /^--force(-with-lease|-if-includes)?(=.*)?$/.test(a) || a === '--mirror' || clusterHas(a, 'f', 'o')))
            return block('force-push', 'a force push rewrites shared history');
        if (rest.some((a) => /^\+[^\s]/.test(a)))
            return block('force-push', 'a refspec starting with + is a force push');
    }
    if (sub === 'commit-tree')
        return block('commit-tree', 'git commit-tree creates a commit without running any hook');
    if (sub === 'config') {
        const reads = rest.some((a) => ['--get', '--get-all', '--get-regexp', '--list', '-l', '--show-origin', '--get-urlmatch'].includes(a));
        if (!reads && rest.some((a) => /core\.hookspath/i.test(a) || /no-verify/i.test(a)))
            return block('hooks-override', 'git config must not change core.hooksPath or add a no-verify alias');
    }
    return allow;
}
function simpleRules(s, f, res) {
    const wrappers = new Set(list(f['guard.wrappers'])), shells = new Set(list(f['guard.shells'])), anyArg = list(f['guard.verbs-any-argument']), lastArg = list(f['guard.verbs-last-argument']), editors = list(f['guard.in-place-editors']), removers = list(f['guard.verbs-remove']);
    let w = [...s.words];
    while (w.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0]) || wrappers.has(path.posix.basename(norm(w[0]))) || (w[0].startsWith('-') && w.length > 1))) {
        if (/^GIT_CONFIG/.test(w[0]) && /hookspath/i.test(w[0]))
            return block('hooks-override', 'GIT_CONFIG variables must not change core.hooksPath');
        w = w.slice(1);
    }
    if (!w.length)
        return allow;
    const cmd = path.posix.basename(norm(w[0])).replace(/\.exe$/i, '');
    const args = w.slice(1);
    if (shells.has(cmd)) {
        const k = args.findIndex((a) => /^-[a-z]*c$/.test(a));
        if (k >= 0 && args[k + 1])
            return decideShell(args[k + 1], f, res);
    }
    if (cmd === 'eval')
        return decideShell(args.join(' '), f, res);
    if (cmd === 'git')
        return gitRules(args, f);
    const touches = (xs) => xs.some((x) => isStatePath(x, res));
    const dirRoot = /(^|\/)\.(rulesmith|git|opencode|claude)\/?$/;
    if (removers.includes(cmd) && args.some((a) => dirRoot.test(norm(a))))
        return block('state-write', `${cmd} would remove the folder that holds the controls`);
    if (anyArg.includes(cmd) && touches(args))
        return block('state-write', `${cmd} changes a file only the rulesmith CLI may write`);
    if (lastArg.includes(cmd) && touches(args.slice(-1)))
        return block('state-write', `${cmd} overwrites a file only the rulesmith CLI may write`);
    if (cmd === 'dd' && touches(args.filter((a) => a.startsWith('of=')).map((a) => a.slice(3))))
        return block('state-write', 'dd overwrites a file only the rulesmith CLI may write');
    if (editors.includes(cmd) && args.some((a) => /^-[a-zA-Z]*i/.test(a) || a === '--in-place' || a.startsWith('--in-place=')) && touches(args))
        return block('state-write', `${cmd} -i edits a file only the rulesmith CLI may write`);
    return allow;
}
function decideShell(command, f, res) {
    for (const s of allCommands(command)) {
        const d = simpleRules(s, f, res);
        if (d.decision === 'block')
            return d;
        if (s.redirects.some((r) => isStatePath(r, res)))
            return block('state-write', 'a redirection writes a file only the rulesmith CLI may write');
    }
    return allow;
}
const PATHY = /(path|file|target|dest|destination|to|from|dir|directory)$/i;
const PATCH_PATH = /(?:\*\*\* (?:Update|Add|Delete) File: |\*\*\* Move to: |\+\+\+ [ab]\/|--- [ab]\/)(.+)$/gm;
function strings(v, key, out, depth = 0) {
    if (depth > 5)
        return;
    if (typeof v === 'string')
        out.push({ key, value: v });
    else if (Array.isArray(v))
        for (const x of v)
            strings(x, key, out, depth + 1);
    else if (v && typeof v === 'object')
        for (const [k, x] of Object.entries(v))
            strings(x, k, out, depth + 1);
}
/** The whole decision for one tool call. `facts` come from src/facts/guard.yaml. */
export function decide(ev, f) {
    const tool = String(ev.tool ?? '').toLowerCase();
    if (list(f['guard.read-only-tools']).includes(tool))
        return allow;
    const res = list(f['guard.state-paths']).map(rx);
    const args = ev.args ?? {};
    if (typeof args.command === 'string')
        return decideShell(args.command, f, res);
    const found = [];
    strings(args, '', found);
    for (const { key, value } of found) {
        if (PATHY.test(key) && !value.includes('\n') && isStatePath(value, res))
            return block('state-write', `${tool} would write ${norm(value)}, a file only the rulesmith CLI may write`);
        for (const m of value.matchAll(PATCH_PATH))
            if (isStatePath(m[1].trim(), res))
                return block('state-write', `${tool} would patch ${norm(m[1].trim())}, a file only the rulesmith CLI may write`);
    }
    return allow;
}
/** The fail-closed rule: only a command that commits or pushes is refused when the guard cannot answer. */
export function isCommitOrPush(ev, f) {
    return typeof ev.args?.command === 'string' && new RegExp(String(f['guard.commit-push-pattern']), 'i').test(ev.args.command);
}
