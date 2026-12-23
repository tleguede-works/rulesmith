// Guard decisions: what an agent is refused when it uses a tool. The hook is a thin transport; the rules live here.
// Refused: skipping the Git hooks, overriding the hook path, force pushes, direct writes to the files only the CLI writes,
// and the one-way doors: actions that cannot be undone, which a person runs.
import fs from 'node:fs';
import path from 'node:path';
import { list, rx } from "./facts.js";
import { allCommands } from "./shell.js";
const DOORS = 'guard.active-doors';
/** The doors that apply: the kit's defaults the project did not allow, plus the project's own. A pattern that does not compile is left out (the audit reports it). */
export function oneWayDoors(f, cfg) {
    const allowed = new Set((cfg?.allow ?? []).map((a) => String(a?.id ?? '').trim()).filter(Boolean));
    const own = (cfg?.add ?? []).map((d) => ({ id: String(d?.id ?? '').trim(), pattern: String(d?.pattern ?? ''), reason: String(d?.reason ?? '').trim() || 'the owner marked this action as one that cannot be undone' }));
    const defaults = (Array.isArray(f['guard.one-way-doors']) ? f['guard.one-way-doors'] : []);
    return [...defaults.filter((d) => !allowed.has(d.id)), ...own].filter((d) => { if (!d.id || !d.pattern)
        return false; try {
        rx(d.pattern);
        return true;
    }
    catch {
        return false;
    } });
}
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
// Doubled slashes and "/./" name the same file (`.git//hooks`), and the file systems the guard runs on ignore case.
const norm = (p) => p.replace(/\\/g, '/').replace(/\/(\.?\/)+/g, '/').replace(/^\.\//, '');
const isStatePath = (p, res) => { const n = norm(p); return res.some((r) => r.test(n) || r.test(`${n}/`)); };
const HOOKS_PATH_CONFIG = /GIT_CONFIG\w*[^\n]*hookspath/i;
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
            if (/no-verify/i.test(args[i + 1]))
                return block('no-verify', 'git -c must not define an alias or option that skips the rules gate');
            i += 2;
            continue;
        }
        if (a.startsWith('-c') && a.length > 2 && /core\.hookspath/i.test(a))
            return block('hooks-override', 'git -c core.hooksPath switches the hooks off for one command');
        if (/^--config-env(=|$)/.test(a)) {
            const v = a.includes('=') ? a : `${a} ${args[i + 1] ?? ''}`;
            if (/core\.hookspath/i.test(v))
                return block('hooks-override', 'git --config-env core.hooksPath switches the hooks off for one command');
            i += a.includes('=') ? 1 : 2;
            continue;
        }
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
/** Words that open or continue a compound command: the command that matters follows them. */
const RESERVED = new Set(['{', '}', '!', 'if', 'then', 'elif', 'else', 'do', 'while', 'until', 'function', 'coproc']);
const decodeUtf16 = (b64) => { try {
    return Buffer.from(b64, 'base64').toString('utf16le');
}
catch {
    return '';
} };
function simpleRules(s, f, res, ps = false) {
    const wrappers = new Set(list(f['guard.wrappers'])), shells = new Set(list(f['guard.shells'])), anyArg = list(f['guard.verbs-any-argument']), lastArg = list(f['guard.verbs-last-argument']), editors = list(f['guard.in-place-editors']), removers = list(f['guard.verbs-remove']);
    let w = [...s.words];
    while (w.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0]) || RESERVED.has(w[0]) || wrappers.has(path.posix.basename(norm(w[0])).toLowerCase()) || (w[0].startsWith('-') && w.length > 1))) {
        if (/^GIT_CONFIG/.test(w[0]) && /hookspath/i.test(w[0]))
            return block('hooks-override', 'GIT_CONFIG variables must not change core.hooksPath');
        w = w.slice(1);
    }
    if (!w.length)
        return allow;
    // Read twice: by the program's name (`/usr/bin/git` is git) and as typed (`./scripts/send-newsletter.sh`).
    const doorLines = [[path.posix.basename(norm(w[0])).replace(/\.exe$/i, ''), ...w.slice(1)].join(' '), [norm(w[0]), ...w.slice(1)].join(' ')];
    for (const door of (f[DOORS] ?? [])) {
        if (doorLines.some((l) => rx(door.pattern).test(l)))
            return { decision: 'block', rule: `one-way-door:${door.id}`, reason: `rulesmith-guard: ${door.reason} (one-way door "${door.id}"). An action that cannot be undone is run by a person, not by the agent: stop and ask the owner to run it.` };
    }
    const cmd = path.posix.basename(norm(w[0])).replace(/\.exe$/i, '').toLowerCase();
    const args = w.slice(1);
    const noVerifyShapes = list(f['guard.no-verify-subcommands']);
    // A command named by a variable cannot be read: refuse it only where it carries a verb that skips the gate.
    if (/[$%]/.test(w[0]) && args.some((a) => noVerifyShapes.includes(a) || /no-verify|hookspath/i.test(a)))
        return block('unresolved-command', `${w[0]} is a command the guard cannot read, and it is given ${args.find((a) => noVerifyShapes.includes(a)) ?? 'a hooks option'}`);
    if (shells.has(cmd)) {
        const k = args.findIndex((a) => /^-[a-z]*c$/.test(a));
        if (k >= 0 && args[k + 1])
            return decideShell(args[k + 1], f, res);
    }
    if (['pwsh', 'powershell'].includes(cmd)) {
        const k = args.findIndex((a) => /^-(c|command|encodedcommand|ec|e)$/i.test(a));
        if (k >= 0 && args[k + 1])
            return decideShell(/^-e/i.test(args[k]) ? decodeUtf16(args[k + 1]) : args.slice(k + 1).join(' '), f, res, true);
    }
    if (cmd === 'cmd') {
        const k = args.findIndex((a) => /^\/[ck]$/i.test(a));
        if (k >= 0)
            return decideShell(args.slice(k + 1).join(' '), f, res);
    }
    if (cmd === 'eval' || cmd === 'iex' || cmd === 'invoke-expression')
        return decideShell(args.join(' '), f, res, ps);
    if (cmd === 'start-process' || cmd === 'saps' || cmd === 'start') {
        const words = args.filter((a) => !/^-[a-z]+$/i.test(a)).flatMap((a) => a.split(','));
        if (words.length)
            return simpleRules({ words, redirects: [], nested: [] }, f, res, ps);
    }
    if (cmd === 'find' || cmd === 'fd') {
        const k = args.findIndex((a) => /^-(exec|execdir|ok|okdir)$/.test(a) || a === '-x' || a === '--exec');
        if (k >= 0) {
            const tail = args.slice(k + 1);
            const e = tail.findIndex((a) => a === ';' || a === '+');
            return simpleRules({ words: e < 0 ? tail : tail.slice(0, e), redirects: [], nested: [] }, f, res, ps);
        }
    }
    // An interpreter running code from its command line: the code is not read, but a protected path or a skipped gate named in it is.
    if (['node', 'nodejs', 'deno', 'bun', 'python', 'python3', 'py', 'ruby', 'perl', 'php', 'lua'].includes(cmd) && args.some((a) => /^-(e|c|r|p|-eval|-print)$/.test(a) || /^-[a-z]*e$/.test(a))) {
        const code = args.join(' ');
        if (/--no-verify|core\.hookspath/i.test(code))
            return block('inline-code', `${cmd} runs code that names a skipped gate or core.hooksPath`);
        if (isStatePath(code.replace(/['"]/g, ' ').split(/\s+/).find((x) => isStatePath(x, res)) ?? '', res))
            return block('inline-code', `${cmd} runs code that names a file only the rulesmith CLI may write`);
    }
    if (cmd === 'git')
        return gitRules(args, f);
    const psAny = ps ? list(f['guard.ps-verbs-any-argument']) : [], psLast = ps ? list(f['guard.ps-verbs-last-argument']) : [], psRemove = ps ? list(f['guard.ps-verbs-remove']) : [];
    if (ps && psRemove.includes(cmd) && args.some((a) => /(^|\/)\.(rulesmith|git|opencode|claude)\/?$/.test(norm(a))))
        return block('state-write', `${cmd} would remove the folder that holds the controls`);
    if (psAny.includes(cmd) && args.some((x) => isStatePath(x, res)))
        return block('state-write', `${cmd} changes a file only the rulesmith CLI may write`);
    if (psLast.includes(cmd) && args.some((x) => isStatePath(x, res)))
        return block('state-write', `${cmd} writes a file only the rulesmith CLI may write`);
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
function decideShell(command, f, res, ps = false) {
    if (HOOKS_PATH_CONFIG.test(command))
        return block('hooks-override', 'GIT_CONFIG variables must not change core.hooksPath');
    // A .NET call from PowerShell writes without a cmdlet to read: refuse one that names a protected path.
    if (ps && /\]::\w*(write|delete|move|copy|create|open|append|replace|set)/i.test(command) && command.split(/['"\s,()]+/).some((x) => isStatePath(x, res)))
        return block('state-write', 'a .NET call writes a file only the rulesmith CLI may write');
    for (const s of allCommands(command, 0, ps)) {
        const d = simpleRules(s, f, res, ps);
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
/** The whole decision for one tool call. `facts` come from src/facts/guard.yaml; `doors` default to the kit's one-way doors. */
export function decide(ev, facts, doors = oneWayDoors(facts)) {
    const f = { ...facts, [DOORS]: doors };
    const tool = String(ev.tool ?? '').toLowerCase();
    if (list(f['guard.read-only-tools']).includes(tool))
        return allow;
    const res = list(f['guard.state-paths']).map(rx).map((r) => new RegExp(r.source, 'i'));
    const args = ev.args ?? {};
    if (typeof args.command === 'string')
        return decideShell(args.command, f, res, ['powershell', 'pwsh'].includes(tool));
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
