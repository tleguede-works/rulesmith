import fs from 'node:fs';
import path from 'node:path';
import { RulesmithError, EXIT } from "../core/output.js";
import { readConfig } from "../core/config.js";
import { loadFacts } from "../core/facts.js";
import { readRulesState } from "../core/rules-state.js";
import { loadRuleSet } from "../core/rules-audit.js";
import { readText } from "../core/fsx.js";
import { filesFor, mergeClaudeSettings, wireClaude, wireOpenCode, opencodeWiringProblems, claudeWiringProblems, claudeSettingsProblems, writeClaudeScoped, claudeScopedProblems, TOOLS, UNWIRED } from "../../src/adapters/index.js";
import { partition } from "../core/scope.js";
import { projectRoot, recordCliPath, kitVersion } from "./common.js";
import { ensureWorkflow } from "../core/ci.js";
import { installSkill, projectSkillDir, skillDrift, skillHome } from "./setup.js";
import { toPosix } from "../core/paths.js";
/** `rulesmith sync [--check]`: regenerate the tool files; `--check` fails on drift. */
export function runSync(ctx, args) {
    const root = projectRoot(ctx);
    const cfg = readConfig(root);
    const tool = (args.tool ?? cfg.tool ?? 'opencode');
    if (!TOOLS.includes(tool))
        throw new RulesmithError('E-USAGE-TOOL', `unknown tool "${tool}"`, `use one of: ${TOOLS.join(', ')}`, EXIT.USAGE);
    const facts = loadFacts(ctx.kitRoot);
    const rs = loadRuleSet(root, cfg, facts, readRulesState(root).domains);
    const targets = tool === 'both' ? ['opencode', 'claude-code'] : [tool];
    // A path-scoped rule loads when the agent works on its files; the others load in every session.
    const { always, scoped } = partition(rs.ruleFiles);
    const scopedFiles = scoped.map((s) => s.file);
    const writes = targets.flatMap((t) => filesFor(t, ctx.kitRoot, ctx.cliPath, facts).map((f) => ({ ...f, tool: t })));
    if (args.check) {
        const drift = writes.filter((w) => { const p = path.join(root, w.path); return !fs.existsSync(p) || readText(p) !== w.content; }).map((w) => `${w.path} differs from the kit`);
        if (targets.includes('opencode'))
            drift.push(...opencodeWiringProblems(root, always, scopedFiles));
        if (targets.includes('claude-code')) {
            drift.push(...claudeWiringProblems(root, always, scopedFiles));
            drift.push(...claudeScopedProblems(root, scoped));
            drift.push(...claudeSettingsProblems(path.join(root, '.claude', 'settings.json')));
        }
        return {
            title: 'rulesmith sync --check',
            steps: drift.map((d) => `DRIFT ${d}`),
            result: drift.length ? `${drift.length} item(s) differ from what sync would write` : `${writes.length} generated file(s) and the wiring are up to date`,
            next: drift.length ? 'rulesmith sync' : undefined,
            data: { drift }, exit: drift.length ? EXIT.CHECK_FAILED : EXIT.OK,
        };
    }
    const changed = [];
    for (const w of writes) {
        const p = path.join(root, w.path);
        if (fs.existsSync(p) && readText(p) === w.content)
            continue;
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, w.content, 'utf8');
        changed.push(w.path);
    }
    recordCliPath(root, ctx.cliPath);
    // The skill next to the project, so the agent finds it, and through .rulesmith/local/cli the CLI, without searching.
    const skills = targets.map((t) => { installSkill(ctx.kitRoot, projectSkillDir(root, t), true); return toPosix(path.relative(root, projectSkillDir(root, t))); });
    // The CI layer: a project on GitHub with no workflow that runs rulesmith verify gets one. A guest touches no shared file.
    const ci = cfg.profile === 'guest' ? null : ensureWorkflow(root, kitVersion(ctx.kitRoot));
    const notes = [(changed.length ? `${changed.length} of ${writes.length} generated file(s) written` : `${writes.length} generated file(s) already current`), 'CLI path recorded (.rulesmith/local/cli)', `rulesmith skill copied to ${skills.join(', ')} (ignored by Git)`];
    if (targets.includes('opencode'))
        notes.push(wireOpenCode(root, always, scopedFiles));
    if (targets.includes('claude-code')) {
        notes.push(wireClaude(root, always, scopedFiles));
        const copies = writeClaudeScoped(root, scoped);
        if (scoped.length || copies.removed.length)
            notes.push(`.claude/rules: ${scoped.length} path-scoped rule(s)${copies.written.length ? `, ${copies.written.length} written` : ''}${copies.removed.length ? `, ${copies.removed.length} stale copy removed` : ''}.`);
        const merged = mergeClaudeSettings(path.join(root, '.claude', 'settings.json'));
        notes.push(merged === 'invalid' ? `${UNWIRED} .claude/settings.json is not valid JSON: the guard hook is not installed; fix the file, then rulesmith sync.` : `.claude/settings.json: guard ${merged}`);
    }
    if (ci)
        notes.push(ci.note);
    // Claude Code takes a personal skill over a project skill of the same name: an old personal copy hides the one just copied.
    if (targets.includes('claude-code') && fs.existsSync(skillHome(ctx.env, 'claude-code')) && skillDrift(ctx.kitRoot, skillHome(ctx.env, 'claude-code')).length) {
        notes.push(`${UNWIRED} ${skillHome(ctx.env, 'claude-code')} is an older rulesmith skill, and Claude Code loads it in place of the project's copy: run rulesmith setup --tool claude-code.`);
    }
    return {
        title: 'rulesmith sync', steps: [...writes.map((w) => `${w.path}`), ...(ci?.written ? [ci.path] : []), ...skills.map((s) => `${s}/ (the skill, ignored by Git)`), ...notes.filter((n) => n.startsWith(UNWIRED)).map((n) => `WARN  ${n.slice(UNWIRED.length).trim()}`)], result: notes.join(' '),
        next: 'rulesmith audit', data: { tool, files: writes.map((w) => w.path), skills, ci: ci ? { path: ci.path, written: ci.written } : null, unwired: notes.filter((n) => n.startsWith(UNWIRED)).map((n) => n.slice(UNWIRED.length).trim()) }, exit: EXIT.OK,
    };
}
