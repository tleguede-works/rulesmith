import fs from 'node:fs';
import path from 'node:path';
import { EXIT } from "../core/output.js";
import { readConfig } from "../core/config.js";
import { loadFacts } from "../core/facts.js";
import { audit, loadRuleSet } from "../core/rules-audit.js";
import { readRulesState, readLock, hashRuleSet } from "../core/rules-state.js";
import { gitVersion, isRepo } from "../core/git.js";
import { HOOKS, isRulesmithShim, shimIntact } from "../core/hooks.js";
import { configPath, statePath, cliPathFile } from "../core/paths.js";
import { readText } from "../core/fsx.js";
import { projectRoot } from "./common.js";
const MIN_NODE = 22;
/** `rulesmith doctor`: what is installed, what is missing, what drifted. */
export function runDoctor(ctx) {
    const root = projectRoot(ctx);
    const steps = [];
    let broken = 0;
    const check = (ok, pass, fail) => { steps.push(`${ok ? 'PASS' : 'FAIL'}  ${ok ? pass : fail}`); if (!ok)
        broken++; };
    const major = Number(process.versions.node.split('.')[0]);
    check(major >= MIN_NODE, `node ${process.versions.node}`, `node ${process.versions.node} is older than ${MIN_NODE}`);
    check(!!gitVersion(), `git ${gitVersion()}`, 'git is not on PATH');
    check(isRepo(root), 'the project is a Git repository', 'not a Git repository');
    check(fs.existsSync(configPath(root)), '.rulesmith/config.yaml is present', '.rulesmith/config.yaml is missing: run rulesmith init');
    check(fs.existsSync(statePath(root)), '.rulesmith/state.json is present', '.rulesmith/state.json is missing: run rulesmith init');
    for (const name of HOOKS) {
        const file = path.join(root, '.git', 'hooks', name);
        if (!fs.existsSync(file)) {
            check(false, '', `${name} hook is missing: run rulesmith hook install`);
            continue;
        }
        const text = readText(file);
        check(isRulesmithShim(text) && shimIntact(text), `${name} hook is installed and intact`, `${name} hook is foreign or hand-edited: run rulesmith hook install --force`);
    }
    const cliFile = cliPathFile(root);
    const cli = fs.existsSync(cliFile) ? readText(cliFile).trim() : '';
    check(!!cli && fs.existsSync(cli), `the CLI path is recorded (${cli || 'missing'})`, 'the CLI path is not recorded: run rulesmith init');
    let approval = 'none';
    try {
        const cfg = readConfig(root);
        check(cfg.confirmed, 'the commands are confirmed', 'the commands are not confirmed: the owner runs rulesmith init --confirm');
        const facts = loadFacts(ctx.kitRoot);
        const rs = loadRuleSet(root, cfg, facts, readRulesState(root).domains);
        const failed = audit(rs).filter((c) => c.status === 'fail');
        check(!failed.length, `the audit passes (${rs.ruleFiles.size} rule files, ${rs.gates.length} gates)`, `the audit fails: ${failed.map((c) => c.id).join(', ')}`);
        const lock = readLock(root);
        if (lock)
            approval = JSON.stringify(hashRuleSet(rs.ruleFiles, rs.entryText)) === JSON.stringify(lock.files) ? 'approved' : 'changed';
        check(approval === 'approved', 'the rule set is approved and unchanged', `the rule set is ${approval}: the owner runs rulesmith approve --by "<name>"`);
        const agent = path.join(root, cfg.tool === 'claude-code' ? '.claude/agents/rules-reviewer.md' : '.opencode/agents/rules-reviewer.md');
        if (cfg.tool)
            check(fs.existsSync(agent), `the reviewer agent is installed (${path.relative(root, agent).split(path.sep).join('/')})`, 'the reviewer agent is not installed: run rulesmith sync');
    }
    catch (e) {
        check(false, '', e.message);
    }
    return {
        title: 'rulesmith doctor', steps,
        result: broken ? `${broken} problem(s)` : 'everything Rulesmith needs is in place',
        next: broken ? 'fix the items marked FAIL' : 'git commit (the gate runs on the staged diff)',
        data: { broken }, exit: broken ? EXIT.CHECK_FAILED : EXIT.OK,
    };
}
