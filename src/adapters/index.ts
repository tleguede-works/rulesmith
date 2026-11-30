// Tool adapters: every tool-specific detail lives here. `rulesmith sync` writes the files a project needs to load the
// rule set and the reviewer in its target tool.
import fs from 'node:fs';
import path from 'node:path';
import { injectFacts, type Facts } from '../../cli/core/facts.ts';
import { readText, writeAtomic } from '../../cli/core/fsx.ts';
import { splitFrontMatter } from '../../cli/core/yaml.ts';
import { RULES_DIR } from '../../cli/core/paths.ts';

export const TOOLS = ['opencode', 'claude-code', 'both'] as const;
export type Tool = (typeof TOOLS)[number];

/** Project-relative output paths. */
export const AGENT_PATH = (tool: 'opencode' | 'claude-code'): string =>
  tool === 'opencode' ? '.opencode/agents/rules-reviewer.md' : '.claude/agents/rules-reviewer.md';
export const COMMAND_PATH = (tool: 'opencode' | 'claude-code'): string =>
  tool === 'opencode' ? '.opencode/commands/rules-review.md' : '.claude/commands/rules-review.md';
export const PLUGIN_PATH = '.opencode/plugins/rulesmith-guard.js';

/** Commands the reviewer may run: the CLI, git reads, nothing that writes. */
export const REVIEWER_COMMANDS = [
  'git diff*', 'git log*', 'git show*', 'git status*',
  'rulesmith review context*', 'rulesmith review submit*', 'rulesmith audit*', 'rulesmith status*', 'rulesmith where*',
  'node *',
];

/** Convert the Claude-native agent to an OpenCode subagent (read-only is a permission there). */
export function convertAgent(text: string): string {
  const { data, body } = splitFrontMatter(text);
  const lines = ['---', `description: ${JSON.stringify(String(data.description))}`, 'mode: subagent'];
  if (data.model && data.model !== 'inherit') lines.push(`model: ${data.model}`);
  lines.push('permission:', '  edit: deny', '  bash:', '    "*": deny', ...REVIEWER_COMMANDS.map((c) => `    ${JSON.stringify(c)}: allow`));
  lines.push('---', '');
  return lines.join('\n') + body;
}

/** The `/rules-review` command for a tool. */
export function commandFile(): string {
  return [
    '---',
    'description: Review the staged diff against the project rules and record the verdict.',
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

export interface SyncFile { path: string; content: string }

/** The files a project needs for one tool. `cliPath` is the absolute entry the hook runs. */
export function filesFor(tool: 'opencode' | 'claude-code', kitRoot: string, cliPath: string, facts: Facts): SyncFile[] {
  const agent = readText(path.join(kitRoot, 'agents', 'rules-reviewer.md'));
  const out: SyncFile[] = [];
  if (tool === 'opencode') {
    out.push({ path: AGENT_PATH('opencode'), content: convertAgent(agent) });
    out.push({ path: COMMAND_PATH('opencode'), content: commandFile() });
    const plugin = readText(path.join(kitRoot, 'src', 'adapters', 'opencode', 'guard-plugin.js'));
    out.push({ path: PLUGIN_PATH, content: injectFacts(plugin, facts).result });
  } else {
    out.push({ path: AGENT_PATH('claude-code'), content: agent });
    out.push({ path: COMMAND_PATH('claude-code'), content: commandFile() });
  }
  return out;
}

/** The Claude Code PreToolUse entry that installs the guard in a project that does not use the plugin. */
export function claudeSettings(cliPath: string): Record<string, unknown> {
  return {
    hooks: {
      PreToolUse: [{ matcher: 'Bash|PowerShell', hooks: [{ type: 'command', command: `node "${cliPath}" guard` }] }],
    },
  };
}

/** Merge the guard entry into .claude/settings.json, keeping every other key. */
export function mergeClaudeSettings(file: string, cliPath: string): 'created' | 'updated' | 'unchanged' {
  let current: Record<string, any> = {};
  if (fs.existsSync(file)) {
    try { current = JSON.parse(readText(file)); } catch { return 'unchanged'; }
  }
  const hooks = (current.hooks ?? {}) as Record<string, any>;
  const pre: any[] = Array.isArray(hooks.PreToolUse) ? hooks.PreToolUse : [];
  const ours = pre.find((e) => Array.isArray(e?.hooks) && e.hooks.some((h: any) => typeof h?.command === 'string' && h.command.includes('guard')));
  const entry = claudeSettings(cliPath).hooks as any;
  if (ours) ours.hooks = entry.PreToolUse[0].hooks;
  else pre.push(entry.PreToolUse[0]);
  hooks.PreToolUse = pre;
  current.hooks = hooks;
  const next = JSON.stringify(current, null, 2) + '\n';
  const prior = fs.existsSync(file) ? readText(file) : '';
  if (next === prior) return 'unchanged';
  writeAtomic(file, next);
  return prior ? 'updated' : 'created';
}

/** Append one `@` import per rule file to CLAUDE.md; never replace the file. */
export function wireClaude(root: string, files: string[]): string {
  const file = path.join(root, 'CLAUDE.md');
  const text = fs.existsSync(file) ? readText(file) : '';
  const have = new Set([...text.matchAll(/^@(\S+)\s*$/gm)].map((m) => m[1]));
  const want = ['AGENTS.md', ...files].filter((f) => !have.has(f));
  if (!want.length) return 'CLAUDE.md already imports the rule files.';
  writeAtomic(file, `${text.replace(/\s+$/, '')}${text ? '\n\n' : ''}${want.map((f) => `@${f}`).join('\n')}\n`);
  return `CLAUDE.md now imports ${want.length} file(s).`;
}

/** Merge the `instructions` key of opencode.json; never replace the file. */
export function wireOpenCode(root: string): string {
  const file = path.join(root, 'opencode.json');
  if (fs.existsSync(path.join(root, 'opencode.jsonc'))) return 'opencode.jsonc is present: add the instructions by hand.';
  let json: Record<string, any> = { $schema: 'https://opencode.ai/config.json' };
  if (fs.existsSync(file)) {
    try { json = JSON.parse(readText(file)); } catch { return 'opencode.json is not valid JSON: left untouched.'; }
  }
  const glob = `${RULES_DIR}/*.md`;
  const ins: string[] = Array.isArray(json.instructions) ? json.instructions : [];
  const added = !ins.includes(glob);
  if (added) ins.push(glob);
  json.instructions = ins;
  writeAtomic(file, JSON.stringify(json, null, 2) + '\n');
  return added ? `opencode.json: ${glob} added to the instructions.` : 'opencode.json already wired.';
}

/** What `sync` would change in the wiring, without changing it. Empty when the wiring is current. */
export function opencodeWiringProblems(root: string): string[] {
  const file = path.join(root, 'opencode.json');
  if (!fs.existsSync(file)) return ['opencode.json is missing (the rule files would load nowhere)'];
  let json: any;
  try { json = JSON.parse(readText(file)); } catch { return ['opencode.json is not valid JSON']; }
  const ins: string[] = Array.isArray(json.instructions) ? json.instructions.map(String) : [];
  return ins.includes(`${RULES_DIR}/*.md`) ? [] : [`opencode.json does not load ${RULES_DIR}/*.md`];
}

/** What `sync` would change in CLAUDE.md, without changing it. */
export function claudeWiringProblems(root: string, files: string[]): string[] {
  const file = path.join(root, 'CLAUDE.md');
  if (!fs.existsSync(file)) return ['CLAUDE.md is missing (the rule files would load nowhere)'];
  const have = new Set([...readText(file).matchAll(/^@(\S+)\s*$/gm)].map((m) => m[1]));
  return ['AGENTS.md', ...files].filter((f) => !have.has(f)).map((f) => `CLAUDE.md does not import ${f}`);
}

/** What `sync` would change in .claude/settings.json, without changing it. */
export function claudeSettingsProblems(file: string): string[] {
  if (!fs.existsSync(file)) return ['.claude/settings.json is missing (the guard is not installed)'];
  let json: any;
  try { json = JSON.parse(readText(file)); } catch { return ['.claude/settings.json is not valid JSON']; }
  const pre: any[] = Array.isArray(json.hooks?.PreToolUse) ? json.hooks.PreToolUse : [];
  const ours = pre.some((e) => Array.isArray(e?.hooks) && e.hooks.some((h: any) => typeof h?.command === 'string' && h.command.includes('guard')));
  return ours ? [] : ['.claude/settings.json has no PreToolUse guard entry'];
}
