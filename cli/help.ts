// Help for people: a short screen grouped by use, one command on request, and the markdown reference.
export interface CommandSpec {
  name: string;
  usage: string;
  summary: string;
  group: 'start' | 'rules' | 'gate' | 'diagnose';
  flags?: string[];
  example?: string;
}

const GROUPS: { id: CommandSpec['group']; label: string }[] = [
  { id: 'start', label: 'Start here' },
  { id: 'rules', label: 'The rule set' },
  { id: 'gate', label: 'The commit gate' },
  { id: 'diagnose', label: 'Diagnose' },
];

export const COMMANDS: CommandSpec[] = [
  { name: 'init', usage: 'init [--tool opencode|claude-code|both] [--profile owned|guest] [--build C] [--lint C] [--typecheck C] [--test C] [--no-input] | init --confirm', summary: 'Detect the stack and the commands, write .rulesmith/ and the tool files (reviewer, guard, wiring). --confirm, the owner\'s in a terminal, confirms the commands and installs the commit hooks.', group: 'start', flags: ['--tool', '--profile', '--language', '--name', '--build', '--lint', '--typecheck', '--test', '--confirm', '--no-input'], example: 'rulesmith init --tool opencode' },
  { name: 'map', usage: 'map [--check]', summary: 'Produce the project map (modules, commands, languages); --check fails when the manifests changed since.', group: 'start', flags: ['--check'] },
  { name: 'baseline', usage: 'baseline [--check | --update]', summary: 'Measure the quality reference; --check is the ratchet, --update the owner\'s re-measure.', group: 'start', flags: ['--check', '--update'] },

  { name: 'audit', usage: 'audit', summary: 'The fifteen decided checks on the rule set. A failed check is a defect to fix, never a point to discuss.', group: 'rules' },
  { name: 'status', usage: 'status', summary: 'Where the rule set stands: domains, open questions, approval, and the next action.', group: 'rules' },
  { name: 'domain', usage: 'domain <name> --status covered|not-applicable|unknown-blocking [--reason "<signal>"]', summary: 'Record whether a domain applies to this project.', group: 'rules', flags: ['--status', '--reason'] },
  { name: 'ask', usage: 'ask --domain <name> --text "<question>" [--options "a|b"] [--recommended "<a>"]', summary: 'Record a question only the owner can answer.', group: 'rules', flags: ['--domain', '--text', '--options', '--recommended'] },
  { name: 'questions', usage: 'questions', summary: 'The next round of open questions, to put to the owner word for word.', group: 'rules' },
  { name: 'answer', usage: 'answer <Qn> --answer "<answer>" --by "<owner name>"', summary: 'Close a question and write the decision record (D-NNN).', group: 'rules', flags: ['--answer', '--by'] },
  { name: 'wire', usage: 'wire [--tool opencode|claude-code|both]', summary: 'Load the rule files in the target tool: opencode.json instructions, or CLAUDE.md @ imports.', group: 'rules', flags: ['--tool'] },
  { name: 'where', usage: 'where <area>', summary: 'The rule file that governs an area, from the index table.', group: 'rules' },
  { name: 'approve', usage: 'approve --by "<name>"', summary: 'Owner only, terminal only: bind the current rule set to a lock.', group: 'rules', flags: ['--by'] },
  { name: 'waive', usage: 'waive --reason "<why>"', summary: 'Owner only: commit without a rule set, with the reason on record.', group: 'rules', flags: ['--reason'] },

  { name: 'check', usage: 'check --staged | --range <base> [--strict]', summary: 'The gate: the audit, then the gates on the diff, then the review record bound to the tree.', group: 'gate', flags: ['--staged', '--range', '--strict', '--hook', '--commit-msg'] },
  { name: 'review', usage: 'review context --staged | review submit --staged < review.json', summary: 'The bounded bundle a reviewer reads, then the verdict the CLI validates and records.', group: 'gate', flags: ['--staged', '--range'] },
  { name: 'hook', usage: 'hook install [--force] | uninstall | status', summary: 'Install, remove or inspect the pre-commit, commit-msg and pre-push hooks.', group: 'gate', flags: ['--force'] },
  { name: 'guard', usage: 'guard', summary: 'One tool call as JSON on stdin, an allow or a block on stdout. Used by the agent hooks.', group: 'gate' },
  { name: 'verify', usage: 'verify [--base <ref>] [--signers <allowed-signers file>|gpg] [--review "<reviewer command>"] [--quality]', summary: 'The CI entry point: audit, gates over the range, and the review trailer of every commit; --signers also requires the approval commit to be signed by a key listed on the base; --review runs the reviewer in CI on the range and judges its verdict; --quality also runs the quality indicators (the pre-push hook passes it).', group: 'gate', flags: ['--base', '--signers', '--review', '--quality'] },
  { name: 'quality', usage: 'quality [--base <ref>] [--strict]', summary: 'The measured gates: run every indicator of the config (coverage, duplication, findings, secrets…) and hold it to its threshold, or to the recorded baseline; new-code indicators measure only what the range adds. --strict also fails an indicator held to nothing.', group: 'gate', flags: ['--base', '--strict'] },
  { name: 'finish', usage: 'finish', summary: 'A Stop event as JSON on stdin: when the working tree changed, run the lint and typecheck commands and refuse the end of the agent\'s turn while one fails. Used by the agent hooks.', group: 'gate' },
  { name: 'setup', usage: 'setup [--tool opencode|claude-code|both] [--check]', summary: 'Install the rulesmith skill for every project of this user (~/.config/opencode/skills, ~/.claude/skills); --check fails when missing or stale.', group: 'gate', flags: ['--tool', '--check'] },
  { name: 'sync', usage: 'sync [--tool opencode|claude-code|both] [--check]', summary: 'Regenerate the tool files (agent, command, guard); --check fails on drift.', group: 'gate', flags: ['--tool', '--check'] },

  { name: 'doctor', usage: 'doctor [--strict]', summary: 'Node, git, hooks, CLI path, wiring, agent, audit: what is installed and what drifted. Warnings fail only with --strict.', group: 'diagnose', flags: ['--strict'] },
  { name: 'exceptions', usage: 'exceptions [--check] [--strict]', summary: 'List review and gate exceptions and the one-way doors switched off; --check fails on a broad, unreasoned, unknown or unapproved exception.', group: 'diagnose', flags: ['--check', '--strict'] },
  { name: 'help', usage: 'help [command]', summary: 'This screen, or one command. help --json prints the markdown reference (docs/cli.md).', group: 'diagnose' },
];

export const EXIT_TABLE = [
  ['0', 'success'],
  ['1', 'a check failed'],
  ['2', 'wrong usage'],
  ['3', 'missing prerequisite'],
  ['4', 'a human decision is needed'],
  ['10', 'internal error'],
];

export interface Painter { bold: (s: string) => string; dim: (s: string) => string }

const DOCS = 'https://github.com/tleguede-works/rulesmith';

export function helpScreen(version: string, p: Painter): string {
  const out: string[] = [`${p.bold(`rulesmith ${version}`)} — project rule sets for coding agents`, ''];
  for (const g of GROUPS) {
    out.push(p.bold(g.label));
    for (const c of COMMANDS.filter((x) => x.group === g.id)) {
      out.push(`  ${p.bold(c.name.padEnd(10))} ${c.summary}`);
    }
    out.push('');
  }
  out.push(p.bold('Examples'));
  out.push('  rulesmith init --tool opencode');
  out.push('  rulesmith audit && rulesmith status');
  out.push('  rulesmith check --staged');
  out.push('');
  out.push(`${p.dim('Exit')}  ${EXIT_TABLE.map(([n, t]) => `${n} ${t}`).join(' · ')}`);
  out.push(`${p.dim('Docs')}  ${DOCS}`);
  out.push(`${p.dim('One command')}  rulesmith help <command>`);
  return out.join('\n');
}

export function commandHelp(name: string, p: Painter): string | null {
  const c = COMMANDS.find((x) => x.name === name);
  if (!c) return null;
  const out = [p.bold(`rulesmith ${c.usage}`), '', c.summary];
  if (c.flags?.length) out.push('', `${p.dim('Flags')}  ${c.flags.join(' ')}`);
  out.push('', `${p.dim('Global')}  --json --no-color --no-input -q/--quiet -h/--help -v/--version`);
  if (c.example) out.push('', `${p.dim('Example')}  ${c.example}`);
  out.push('', `${p.dim('Docs')}  ${DOCS}`);
  return out.join('\n');
}

/** The full reference, for docs/cli.md. */
export function helpMarkdown(version: string): string {
  const out = ['# rulesmith CLI', '', `Generated by \`rulesmith help --json\`. Version ${version}. Do not edit.`, ''];
  for (const g of GROUPS) {
    out.push(`## ${g.label}`, '');
    for (const c of COMMANDS.filter((x) => x.group === g.id)) {
      out.push(`- \`rulesmith ${c.usage}\`: ${c.summary}`);
    }
    out.push('');
  }
  out.push('## Output and exit codes', '', 'Human-readable by default; `--json` gives stable JSON. No colour when the output is not a terminal.', '', '| Exit | Meaning |', '|---|---|');
  for (const [n, t] of EXIT_TABLE) out.push(`| ${n} | ${t} |`);
  out.push('');
  return out.join('\n');
}
