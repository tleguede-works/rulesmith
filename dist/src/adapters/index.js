// Tool adapters: every tool-specific detail lives here. `rulesmith sync` writes the files a project needs to load the
// rule set and the reviewer in its target tool.
import fs from 'node:fs';
import path from 'node:path';
import { injectFacts } from "../../cli/core/facts.js";
import { readText, writeAtomic, parseJsonc } from "../../cli/core/fsx.js";
import { splitFrontMatter } from "../../cli/core/yaml.js";
import { RULES_DIR } from "../../cli/core/paths.js";
export const TOOLS = ['opencode', 'claude-code', 'both'];
/** Project-relative output paths. */
export const AGENT_PATH = (tool) => tool === 'opencode' ? '.opencode/agents/rules-reviewer.md' : '.claude/agents/rules-reviewer.md';
export const COMMAND_PATH = (tool) => tool === 'opencode' ? '.opencode/commands/rules-review.md' : '.claude/commands/rules-review.md';
export const PLUGIN_PATH = '.opencode/plugins/rulesmith-guard.js';
export const CLAUDE_GUARD_PATH = '.claude/rulesmith-guard.mjs';
/** Commands the reviewer may run: the CLI, git reads, nothing that writes. */
export const REVIEWER_COMMANDS = [
    'git diff*', 'git log*', 'git show*', 'git status*',
    'rulesmith review context*', 'rulesmith review submit*', 'rulesmith audit*', 'rulesmith status*', 'rulesmith where*',
    'node *',
];
/** Convert the Claude-native agent to an OpenCode subagent (read-only is a permission there). */
export function convertAgent(text) {
    const { data, body } = splitFrontMatter(text);
    const lines = ['---', `description: ${JSON.stringify(String(data.description))}`, 'mode: subagent'];
    if (data.model && data.model !== 'inherit')
        lines.push(`model: ${data.model}`);
    lines.push('permission:', '  edit: deny', '  bash:', '    "*": deny', ...REVIEWER_COMMANDS.map((c) => `    ${JSON.stringify(c)}: allow`));
    lines.push('---', '');
    return lines.join('\n') + body;
}
/** The `/rules-review` command for a tool. OpenCode runs it in the reviewer agent itself, in a child session. */
export function commandFile(tool = 'claude-code') {
    return [
        '---',
        'description: Review the staged diff against the project rules and record the verdict.',
        ...(tool === 'opencode' ? ['agent: rules-reviewer', 'subtask: true'] : []),
        '---',
        '',
        '# /rules-review',
        '',
        'Run `rulesmith review context --staged`, hand the bundle to the `rules-reviewer` agent, and submit its verdict with',
        '`rulesmith review submit --staged`. Report the result verbatim: a `blocking` finding is not a suggestion.',
        '',
        'If the reviewer cannot read a changed file, it must name it in `unreadable_without`; the CLI then refuses the review.',
        '',
    ].join('\n');
}
/** The files a project needs for one tool. `cliPath` is the absolute entry the hook runs. */
export function filesFor(tool, kitRoot, cliPath, facts) {
    const agent = readText(path.join(kitRoot, 'agents', 'rules-reviewer.md'));
    const out = [];
    if (tool === 'opencode') {
        out.push({ path: AGENT_PATH('opencode'), content: convertAgent(agent) });
        out.push({ path: COMMAND_PATH('opencode'), content: commandFile('opencode') });
        const plugin = readText(path.join(kitRoot, 'src', 'adapters', 'opencode', 'guard-plugin.js'));
        out.push({ path: PLUGIN_PATH, content: injectFacts(plugin, facts).result });
    }
    else {
        out.push({ path: AGENT_PATH('claude-code'), content: agent });
        out.push({ path: COMMAND_PATH('claude-code'), content: commandFile() });
        out.push({ path: CLAUDE_GUARD_PATH, content: injectFacts(claudeGuardWrapper(), facts).result });
    }
    return out;
}
/** The Claude Code hook wrapper: no absolute path in the committed settings, and fail-closed without the CLI. */
export function claudeGuardWrapper() {
    return [
        '// Rulesmith guard for Claude Code. Generated from the kit: do not edit, run rulesmith sync.',
        'import { spawnSync } from "node:child_process";',
        'import fs from "node:fs";',
        'import path from "node:path";',
        '',
        'const COMMIT_PUSH = new RegExp({{fact-json:guard.commit-push-pattern}}, "i");',
        '',
        'function findProject(dir) {',
        '  let d = path.resolve(dir || process.cwd());',
        '  for (;;) {',
        '    if (fs.existsSync(path.join(d, ".rulesmith", "state.json"))) return d;',
        '    const up = path.dirname(d);',
        '    if (up === d) return null;',
        '    d = up;',
        '  }',
        '}',
        '',
        'const input = fs.readFileSync(0, "utf8");',
        'const root = findProject(process.env.CLAUDE_PROJECT_DIR || process.cwd()) || process.cwd();',
        'let recorded = "";',
        'try { recorded = fs.readFileSync(path.join(root, ".rulesmith", "local", "cli"), "utf8").trim(); } catch { /* not set up on this machine */ }',
        '',
        '// The recorded CLI first (no shell), then the one on PATH. The guard always exits 0, so any other status means',
        '// that candidate did not run (on Windows a missing command exits 1 through the shell): try the next one.',
        'const candidates = [];',
        'if (recorded && fs.existsSync(recorded)) candidates.push([process.execPath, [recorded, "guard"]]);',
        'candidates.push(["rulesmith", ["guard"]]);',
        'for (const [command, args] of candidates) {',
        '  const r = spawnSync(command, args, {',
        '    input, encoding: "utf8", windowsHide: true,',
        '    shell: command === "rulesmith" && process.platform === "win32",',
        '  });',
        '  if (r.error || r.status !== 0) continue;',
        '  if (r.stdout) process.stdout.write(r.stdout);',
        '  process.exit(0);',
        '}',
        '',
        '// No CLI: fail closed on a commit or push and on a direct write to a control file, stay silent otherwise.',
        'let event = {};',
        'try { event = JSON.parse(input); } catch { /* not JSON: no command to judge */ }',
        'const ti = event?.tool_input ?? {};',
        'const command = typeof ti.command === "string" ? ti.command : "";',
        'const file = String(ti.file_path ?? ti.notebook_path ?? "").replace(/\\\\/g, "/");',
        'const CONTROL = /(^|\\/)(\\.git\\/|\\.rulesmith\\/(?!rules\\/)|\\.claude\\/(settings\\.json|rulesmith-guard\\.mjs))/i;',
        'const deny = (why) => process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "rulesmith-guard: the CLI was not found. " + why } }) + "\\n");',
        'if (COMMIT_PUSH.test(command)) deny("A commit or push is refused until the guard works.");',
        'else if (file && CONTROL.test(file)) deny("A write to a Rulesmith or Git control file is refused until the guard works.");',
        'process.exit(0);',
        '',
    ].join('\n');
}
/** The Claude Code PreToolUse entry: exec form keeps the path portable and placeholder-safe. */
export function claudeSettings() {
    return {
        hooks: {
            PreToolUse: [{
                    matcher: 'Bash|PowerShell|Write|Edit|MultiEdit|NotebookEdit',
                    hooks: [{ type: 'command', command: 'node', args: [`\${CLAUDE_PROJECT_DIR}/${CLAUDE_GUARD_PATH}`] }],
                }],
        },
    };
}
const isOurClaudeHook = (h) => {
    if (!h || typeof h !== 'object')
        return false;
    const command = typeof h.command === 'string' ? h.command : '';
    const args = Array.isArray(h.args) ? h.args.map(String) : [];
    return command === 'node' && args.some((a) => a.endsWith(`/${CLAUDE_GUARD_PATH}`));
};
/** Merge the guard entry into .claude/settings.json, keeping every other key. */
export function mergeClaudeSettings(file) {
    let current = {};
    if (fs.existsSync(file)) {
        try {
            current = JSON.parse(readText(file));
        }
        catch {
            return 'invalid';
        }
    }
    const hooks = (current.hooks ?? {});
    const pre = Array.isArray(hooks.PreToolUse) ? hooks.PreToolUse : [];
    const entry = claudeSettings().hooks.PreToolUse[0];
    const ours = pre.find((e) => Array.isArray(e?.hooks) && e.hooks.some(isOurClaudeHook));
    if (ours)
        ours.hooks = entry.hooks;
    else
        pre.push(entry);
    hooks.PreToolUse = pre;
    current.hooks = hooks;
    const next = JSON.stringify(current, null, 2) + '\n';
    const prior = fs.existsSync(file) ? readText(file) : '';
    if (next === prior)
        return 'unchanged';
    writeAtomic(file, next);
    return prior ? 'updated' : 'created';
}
/** Append one `@` import per rule file to CLAUDE.md; never replace the file. */
export function wireClaude(root, files) {
    const file = path.join(root, 'CLAUDE.md');
    const text = fs.existsSync(file) ? readText(file) : '';
    const have = new Set([...text.matchAll(/^@(\S+)\s*$/gm)].map((m) => m[1]));
    const want = ['AGENTS.md', ...files].filter((f) => !have.has(f));
    if (!want.length)
        return 'CLAUDE.md already imports the rule files.';
    writeAtomic(file, `${text.replace(/\s+$/, '')}${text ? '\n\n' : ''}${want.map((f) => `@${f}`).join('\n')}\n`);
    return `CLAUDE.md now imports ${want.length} file(s).`;
}
/** Merge the `instructions` key of opencode.json; never replace the file. */
/** The project's OpenCode config: opencode.jsonc when present, else opencode.json. */
export function openCodeConfigFile(root) {
    const jsonc = path.join(root, 'opencode.jsonc');
    return fs.existsSync(jsonc) ? jsonc : path.join(root, 'opencode.json');
}
/** Marks a wiring note that left the tool unwired: init reports it as a warning, not a success. */
export const UNWIRED = 'NOT WIRED:';
export function wireOpenCode(root) {
    const file = openCodeConfigFile(root);
    const name = path.basename(file);
    const glob = `${RULES_DIR}/*.md`;
    let json = { $schema: 'https://opencode.ai/config.json' };
    if (fs.existsSync(file)) {
        const text = readText(file);
        const parsed = parseJsonc(text);
        if (!parsed || typeof parsed !== 'object')
            return `${UNWIRED} ${name} is not valid JSON: left untouched; add "${glob}" to its "instructions" by hand.`;
        let plain = true;
        try {
            JSON.parse(text);
        }
        catch {
            plain = false;
        }
        if (!plain) {
            // Rewriting would drop the owner's comments: say what to add instead.
            const have = Array.isArray(parsed.instructions) && parsed.instructions.includes(glob);
            return have ? `${name} already wired.` : `${UNWIRED} ${name} has comments, which a rewrite would lose: add "${glob}" to its "instructions" by hand.`;
        }
        json = parsed;
    }
    const ins = Array.isArray(json.instructions) ? json.instructions : [];
    const added = !ins.includes(glob);
    if (added)
        ins.push(glob);
    json.instructions = ins;
    writeAtomic(file, JSON.stringify(json, null, 2) + '\n');
    return added ? `${name}: ${glob} added to the instructions.` : `${name} already wired.`;
}
/** What `sync` would change in the wiring, without changing it. Empty when the wiring is current. */
export function opencodeWiringProblems(root) {
    const file = openCodeConfigFile(root);
    const name = path.basename(file);
    if (!fs.existsSync(file))
        return ['opencode.json is missing (the rule files would load nowhere)'];
    const json = parseJsonc(readText(file));
    if (!json || typeof json !== 'object')
        return [`${name} is not valid JSON`];
    const ins = Array.isArray(json.instructions) ? json.instructions.map(String) : [];
    return ins.includes(`${RULES_DIR}/*.md`) ? [] : [`${name} does not load ${RULES_DIR}/*.md`];
}
/** What `sync` would change in CLAUDE.md, without changing it. */
export function claudeWiringProblems(root, files) {
    const file = path.join(root, 'CLAUDE.md');
    if (!fs.existsSync(file))
        return ['CLAUDE.md is missing (the rule files would load nowhere)'];
    const have = new Set([...readText(file).matchAll(/^@(\S+)\s*$/gm)].map((m) => m[1]));
    return ['AGENTS.md', ...files].filter((f) => !have.has(f)).map((f) => `CLAUDE.md does not import ${f}`);
}
/** What `sync` would change in .claude/settings.json, without changing it. */
export function claudeSettingsProblems(file) {
    if (!fs.existsSync(file))
        return ['.claude/settings.json is missing (the guard is not installed)'];
    let json;
    try {
        json = JSON.parse(readText(file));
    }
    catch {
        return ['.claude/settings.json is not valid JSON'];
    }
    const pre = Array.isArray(json.hooks?.PreToolUse) ? json.hooks.PreToolUse : [];
    const ours = pre.some((e) => Array.isArray(e?.hooks) && e.hooks.some(isOurClaudeHook));
    return ours ? [] : [`.claude/settings.json has no portable PreToolUse guard entry (node ${CLAUDE_GUARD_PATH})`];
}
