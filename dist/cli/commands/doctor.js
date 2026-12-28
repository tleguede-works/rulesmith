import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { EXIT } from "../core/output.js";
import { readConfig, exceptionsHash } from "../core/config.js";
import { loadFacts } from "../core/facts.js";
import { audit, loadRuleSet } from "../core/rules-audit.js";
import { readRulesState, readLock, hashRuleSet } from "../core/rules-state.js";
import { readWaiver } from "../core/rules-gate.js";
import { git, gitVersion, gitDir, isRepo } from "../core/git.js";
import { HOOKS, isRulesmithShim, shimIntact } from "../core/hooks.js";
import { configPath, statePath, cliPathFile } from "../core/paths.js";
import { readText } from "../core/fsx.js";
import { checkData } from "../core/rules-audit.js";
import { projectRoot } from "./common.js";
import { runSync } from "./sync.js";
import { ciStatus, WORKFLOW_PATH } from "../core/ci.js";
import { skillDrift, skillHome, projectSkillDir } from "./setup.js";
const MIN_NODE = { major: 22, minor: 6 };
const AGENT = {
    opencode: '.opencode/agents/rules-reviewer.md',
    'claude-code': '.claude/agents/rules-reviewer.md',
};
/** `rulesmith doctor`: what is installed, what is missing, what drifted. Warnings do not fail unless --strict. */
export function runDoctor(ctx, args = {}) {
    const root = projectRoot(ctx);
    const steps = [];
    let failures = 0;
    let auditFailures = [];
    let warnings = 0;
    const pass = (text) => { steps.push(`PASS  ${text}`); };
    const warn = (text) => { steps.push(`WARN  ${text}`); warnings++; };
    const fail = (text) => { steps.push(`FAIL  ${text}`); failures++; };
    const check = (ok, passText, failText) => { if (ok)
        pass(passText);
    else
        fail(failText); };
    const [major, minor] = process.versions.node.split('.').map(Number);
    const nodeOk = major > MIN_NODE.major || (major === MIN_NODE.major && minor >= MIN_NODE.minor);
    check(nodeOk, `node ${process.versions.node}`, `node ${process.versions.node} is older than ${MIN_NODE.major}.${MIN_NODE.minor}`);
    check(!!gitVersion(), `git ${gitVersion()}`, 'git is not on PATH');
    check(isRepo(root), 'the project is a Git repository', 'not a Git repository');
    check(fs.existsSync(configPath(root)), '.rulesmith/config.yaml is present', '.rulesmith/config.yaml is missing: run rulesmith init');
    check(fs.existsSync(statePath(root)), '.rulesmith/state.json is present', '.rulesmith/state.json is missing: run rulesmith init');
    const customHooks = git(root, ['config', '--get', 'core.hooksPath'], { allowFail: true });
    if (customHooks)
        warn(`core.hooksPath is set to ${customHooks}: verify the Rulesmith hooks run there`);
    const hooksDir = customHooks ? path.resolve(root, customHooks) : path.join(gitDir(root), 'hooks');
    for (const name of HOOKS) {
        const file = path.join(hooksDir, name);
        if (!fs.existsSync(file)) {
            fail(`${name} hook is missing: run rulesmith hook install`);
            continue;
        }
        const text = readText(file);
        check(isRulesmithShim(text) && shimIntact(text), `${name} hook is installed and intact`, `${name} hook is foreign or hand-edited: run rulesmith hook install --force`);
    }
    const cliFile = cliPathFile(root);
    const recorded = fs.existsSync(cliFile) ? readText(cliFile).trim() : '';
    if (recorded && fs.existsSync(recorded))
        pass(`the CLI path is recorded (${recorded})`);
    else if (commandExists('rulesmith'))
        warn('the CLI path is not recorded; rulesmith is on PATH (run rulesmith hook install)');
    else
        fail('the CLI path is not recorded and rulesmith is not on PATH: run rulesmith hook install');
    let approval = 'none';
    try {
        const cfg = readConfig(root);
        check(cfg.confirmed, 'the commands are confirmed', 'the commands are not confirmed: the owner runs rulesmith init --confirm');
        const facts = loadFacts(ctx.kitRoot);
        const rs = loadRuleSet(root, cfg, facts, readRulesState(root).domains);
        const failed = audit(rs).filter((c) => c.status === 'fail');
        auditFailures = failed.map(checkData);
        const waiver = readWaiver(root);
        if (waiver && failed.length)
            warn(`the audit fails (${failed.map((c) => c.id).join(', ')}), which the waiver by ${waiver.by} lets through`);
        else
            check(!failed.length, `the audit passes (${rs.ruleFiles.size} rule files, ${rs.gates.length} gates)`, `the audit fails: ${failed.map((c) => c.id).join(', ')}`);
        const lock = readLock(root);
        if (lock)
            approval = JSON.stringify(hashRuleSet(rs.ruleFiles, rs.entryText, exceptionsHash(rs.cfg))) === JSON.stringify(lock.files) ? 'approved' : 'changed';
        if (waiver)
            warn(`the rule set is waived by ${waiver.by} (${waiver.reason}): no project rules are enforced; the owner runs rulesmith approve --by "<name>" to enforce them`);
        else
            check(approval === 'approved', 'the rule set is approved and unchanged', `the rule set is ${approval}: the owner runs rulesmith approve --by "<name>"`);
        const tool = cfg.tool ?? 'opencode';
        const hasAgent = (t) => fs.existsSync(path.join(root, AGENT[t]));
        const checkSync = (t) => {
            try {
                const r = runSync(ctx, { tool: t, check: true });
                if (r.exit === 0) {
                    pass(`the ${t === 'both' ? 'opencode and claude-code' : t} generated files and wiring are current`);
                    return;
                }
                const drift = (r.steps ?? []).filter((s) => s.startsWith('DRIFT')).slice(0, 3).join('; ');
                fail(`the ${t === 'both' ? 'opencode and claude-code' : t} generated files or wiring drift: ${drift || r.result} (run rulesmith sync --tool ${t})`);
            }
            catch (e) {
                fail(`the ${t} generated files cannot be checked: ${e.message} (run rulesmith sync --tool ${t})`);
            }
        };
        if (tool === 'both') {
            const missing = ['opencode', 'claude-code'].filter((t) => !hasAgent(t));
            if (missing.length)
                fail(`the reviewer agent is missing for ${missing.join(', ')} (run rulesmith sync --tool both)`);
            else
                checkSync('both');
        }
        else if (hasAgent(tool)) {
            checkSync(tool);
        }
        else {
            const other = tool === 'opencode' ? 'claude-code' : 'opencode';
            fail(hasAgent(other)
                ? `the ${tool} reviewer agent is missing (${AGENT[tool]}); only the ${other} one is installed, and ${tool} never reads it (run rulesmith sync, or set tool: both in .rulesmith/config.yaml if both tools are used)`
                : `the reviewer agent is not installed (${AGENT[tool]}): run rulesmith sync`);
        }
    }
    catch (e) {
        fail(e.message);
    }
    // Layer 3 is the one an agent cannot switch off, and only where something runs it. A guest touches no shared file, so no CI is asked of it.
    try {
        if (fs.existsSync(configPath(root)) && readConfig(root).profile !== 'guest') {
            const ci = ciStatus(root);
            if (ci.shallow.length)
                warn(`${ci.shallow[0]} runs rulesmith verify on a shallow checkout, which has no commit range to read: set fetch-depth: 0 on actions/checkout`);
            else if (ci.verifying.length && !ci.signed.length)
                warn(`CI runs rulesmith verify (${ci.verifying[0]}) without --signers: the approval, a waiver and a review record can be written by hand and pass. Add \`--signers .github/allowed_signers\` (or \`--signers gpg\`) to bind the approval to the owner's signed commit`);
            else if (ci.verifying.length)
                pass(`CI runs rulesmith verify with --signers (${ci.signed[0]})`);
            else
                warn(ci.github
                    ? `no CI workflow runs rulesmith verify, so a commit made with --no-verify, or in a clone without the hooks, is never checked: run rulesmith sync (writes ${WORKFLOW_PATH})`
                    : 'no CI pipeline runs rulesmith verify, so a commit made with --no-verify, or in a clone without the hooks, is never checked: add `rulesmith verify --base origin/main` to the pipeline');
            // The indicators hold on the developer's machine through the pre-push hook; only CI holds them for a push made without it.
            const indicators = (readConfig(root).indicators ?? []).length;
            if (indicators && ci.verifying.length && !ci.quality.length)
                warn(`${indicators} quality indicator(s) are configured, and CI runs rulesmith verify without --quality: a push made with --no-verify is never measured. Install the project's dependencies in the job, then add --quality to the verify step`);
            else if (indicators && ci.quality.length)
                pass(`CI runs the quality indicators (${ci.quality[0]})`);
        }
    }
    catch { /* the config error is already reported above */ }
    // The skill an agent loads to write the rules: installed once per user, current with this CLI.
    try {
        const cfgTool = fs.existsSync(configPath(root)) ? (readConfig(root).tool ?? 'opencode') : 'opencode';
        for (const t of (cfgTool === 'both' ? ['opencode', 'claude-code'] : [cfgTool])) {
            const d = skillDrift(ctx.kitRoot, skillHome(ctx.env, t));
            if (!d.length)
                pass(`the rulesmith skill is installed for ${t}`);
            else
                warn(`the rulesmith skill for ${t} is ${d[0] === 'not installed' ? 'not installed' : `different from the copy this CLI ships${t === 'claude-code' ? ', and Claude Code loads it in place of the project\'s copy' : ''}`} (${skillHome(ctx.env, t)}): run rulesmith setup --tool ${t}`);
            if (!fs.existsSync(configPath(root)))
                continue;
            // The project's own copy. OpenCode prefers it inside this project; Claude Code prefers the personal one when both exist.
            const local = projectSkillDir(root, t);
            const rel = path.relative(root, local).split(path.sep).join('/');
            const l = skillDrift(ctx.kitRoot, local);
            if (!l.length)
                pass(`the project's copy of the rulesmith skill is current (${rel})`);
            else
                warn(`the project's copy of the rulesmith skill (${rel}) is ${l[0] === 'not installed' ? 'missing' : 'different from the copy this CLI ships'}: run rulesmith sync`);
        }
    }
    catch { /* the config error is already reported above */ }
    const result = failures
        ? `${failures} problem(s)${warnings ? `, ${warnings} warning(s)` : ''}`
        : warnings
            ? `everything Rulesmith needs is in place (${warnings} warning(s))`
            : 'everything Rulesmith needs is in place';
    return {
        title: 'rulesmith doctor', steps, result,
        next: failures ? 'fix the items marked FAIL' : warnings ? 'review the warnings' : 'git commit (the gate runs on the staged diff)',
        data: {
            broken: failures, warnings,
            // One object per line, for a machine: its status, the text, the files it names and the command or action that fixes it.
            items: steps.map((s) => {
                const status = s.slice(0, 4).toLowerCase();
                const message = s.slice(6);
                const fix = message.match(/(?::|;)\s*((?:run |the owner runs )[^()]*?)\s*$/)?.[1] ?? null;
                const files = [...new Set([...message.matchAll(/(?:^|[\s(])((?:\.[\w-]+\/|[\w-]+\/)*[\w.-]+\.(?:md|json|ya?ml|mjs|ts))(?=[\s),:]|$)/g)].map((m) => m[1]))];
                return { status, message, files, fix };
            }),
            audit_failures: auditFailures,
        },
        exit: failures || (args.strict && warnings) ? EXIT.CHECK_FAILED : EXIT.OK,
    };
}
/** A command that exits 0 is available. Used for the CLI fallback, not for user input. */
function commandExists(command) {
    return spawnSync(command, ['--version'], { stdio: 'ignore', shell: process.platform === 'win32' }).status === 0;
}
