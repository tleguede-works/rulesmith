import fs from 'node:fs';
import path from 'node:path';
import type { Ctx } from '../core/context.ts';
import { RulesmithError, EXIT, type Result } from '../core/output.ts';
import { isRepo, gitDir } from '../core/git.ts';
import { buildMap } from '../core/mapper.ts';
import { mapPath } from './map.ts';
import { readConfig, writeConfig, type Config } from '../core/config.ts';
import { configPath, rulesmithDir, statePath } from '../core/paths.ts';
import { writeAtomic } from '../core/fsx.ts';
import { mergeBlock } from '../core/agentsmd.ts';
import { writeShim } from '../core/hooks.ts';
import { runSync } from './sync.ts';
import { loadFacts } from '../core/facts.ts';
import { filesFor } from '../../src/adapters/index.ts';
import { detectIndicators } from '../core/detect.ts';
import { kitVersion, projectRoot, recordCliPath, requireHuman } from './common.ts';

export interface InitArgs {
  profile?: string; language?: string; name?: string; tool?: string; confirm?: boolean;
  build?: string; lint?: string; typecheck?: string; test?: string; noInput?: boolean;
}

const TOOLS = ['opencode', 'claude-code', 'both'];

/** Adopt Rulesmith in a project: detect the commands, write the config, install the hooks. Nothing is trusted until the owner confirms. */
export async function runInit(ctx: Ctx, args: InitArgs): Promise<Result> {
  if (!isRepo(ctx.cwd)) throw new RulesmithError('E-PREREQ-REPO', 'not inside a Git repository', 'run git init first', EXIT.MISSING_PREREQ);
  const root = projectRoot(ctx);
  if (args.confirm) return confirmConfig(ctx, root);
  if (fs.existsSync(statePath(root))) throw new RulesmithError('E-INIT-EXISTS', 'this project already uses Rulesmith', 'run rulesmith status');
  const profile = (args.profile ?? 'owned') as Config['profile'];
  if (!['owned', 'guest'].includes(profile)) throw new RulesmithError('E-USAGE-PROFILE', `unknown profile "${profile}"`, 'use --profile owned or --profile guest', EXIT.USAGE);
  const tool = args.tool ?? 'opencode';
  if (!TOOLS.includes(tool)) throw new RulesmithError('E-USAGE-TOOL', `unknown tool "${tool}"`, `use one of: ${TOOLS.join(', ')}`, EXIT.USAGE);

  const map = buildMap(root);
  const detected = map.modules[0].commands;
  const commands = {
    build: args.build ?? detected.build,
    lint: args.lint ?? detected.lint,
    typecheck: args.typecheck ?? detected.typecheck,
    test: args.test ?? detected.test,
  };
  if (args.noInput && !commands.test && !args.test) {
    throw new RulesmithError('E-USAGE-TEST', 'no test command could be detected, and --no-input forbids a prompt', 'pass --test "<command>" (or run rulesmith init --confirm in a terminal)', EXIT.USAGE);
  }
  const config: Config = {
    schema_version: 1, project: args.name ?? path.basename(root), language: args.language ?? 'en', profile,
    ...(tool !== 'opencode' ? { tool: tool as Config['tool'] } : {}), confirmed: false,
    modules: map.modules.map((m) => ({ name: m.name, path: m.path, commands: m.name === map.modules[0].name ? commands : m.commands })),
  };
  const steps: string[] = [`detected stack: ${[...new Set(map.modules.map((m) => m.stack))].join('+')} (${map.modules.map((m) => m.manifests.join(',') || 'no manifest').join('; ')})`];
  const kitFacts = loadFacts(ctx.kitRoot);
  const proposal = detectIndicators(root, { coverage: Number(kitFacts['quality.coverage-min'] ?? 80), duplication: Number(kitFacts['quality.duplication-max'] ?? 3) });
  if (proposal.indicators.length) config.indicators = proposal.indicators;
  steps.push(...proposal.signals.map((s) => `quality: ${s}`));
  if (proposal.indicators.length) steps.push(`proposed ${proposal.indicators.length} quality indicator(s), unconfirmed: ${proposal.indicators.map((i) => i.id).join(', ')}`);

  fs.mkdirSync(rulesmithDir(root), { recursive: true });
  writeAtomic(path.join(rulesmithDir(root), '.gitignore'), 'local/\n');
  writeConfig(root, config);
  writeAtomic(statePath(root), JSON.stringify({ schema_version: 1, project: config.project, tool, adopted_at: ctx.now().toISOString() }, null, 2) + '\n');
  writeAtomic(mapPath(root), JSON.stringify(map, null, 2) + '\n');
  steps.push(`wrote ${path.relative(root, configPath(root)).split(path.sep).join('/')} (unconfirmed) and the project map`);

  // The CLI that will run from the hooks: the entry script, so `node <path>` works from any directory.
  recordCliPath(root, ctx.cliPath);
  steps.push('recorded the CLI path for the Git hooks (.rulesmith/local/cli)');

  if (profile === 'guest') {
    const exclude = path.join(gitDir(root), 'info', 'exclude');
    fs.mkdirSync(path.dirname(exclude), { recursive: true });
    const prev = fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : '';
    const add = ['.rulesmith/', '.opencode/', '.claude/'].filter((l) => !prev.split('\n').includes(l));
    if (add.length) fs.appendFileSync(exclude, (prev && !prev.endsWith('\n') ? '\n' : '') + add.join('\n') + '\n');
    steps.push('guest profile: Rulesmith files excluded locally (.git/info/exclude); no shared file touched, so the rules stay on this machine and CI cannot verify them');
  } else {
    steps.push(`AGENTS.md: managed block ${mergeBlock(path.join(root, 'AGENTS.md'))}`);
  }

  // The tool's files (reviewer agent, review command, guard, wiring): without them the tool has no reviewer and doctor fails.
  // A guest touches no shared file (opencode.json, CLAUDE.md): it runs rulesmith sync itself when it wants them.
  const warnings: string[] = [];
  if (profile === 'owned') {
    // A file of the project's own at a generated path is kept as .bak, never replaced in silence.
    const facts = loadFacts(ctx.kitRoot);
    for (const t of (tool === 'both' ? ['opencode', 'claude-code'] : [tool]) as ('opencode' | 'claude-code')[]) {
      for (const f of filesFor(t, ctx.kitRoot, ctx.cliPath, facts)) {
        const p = path.join(root, f.path);
        if (fs.existsSync(p) && fs.readFileSync(p, 'utf8') !== f.content) {
          fs.copyFileSync(p, `${p}.bak`);
          warnings.push(`${f.path} existed and was replaced by the generated file; yours is kept as ${f.path}.bak`);
        }
      }
    }
    const synced = runSync(ctx, { tool });
    const data = synced.data as { files: string[]; unwired?: string[] };
    steps.push(`${tool} files: ${data.files.join(', ')}`);
    const skills = (synced.data as { skills?: string[] }).skills ?? [];
    if (skills.length) steps.push(`the rulesmith skill: ${skills.join(', ')} (a local copy, ignored by Git)`);
    warnings.push(...(data.unwired ?? []));
  }
  steps.push(...warnings.map((w) => `WARN  ${w}`));

  const cmds = map.modules.map((m) => `${m.name} [${Object.entries(m.name === map.modules[0].name ? commands : m.commands).map(([k, v]) => `${k}: ${v ?? 'absent'}`).join(', ')}]`).join('; ');
  return {
    title: 'rulesmith init',
    steps,
    result: `Rulesmith adopted (${profile} profile, ${tool})${warnings.length ? `, with ${warnings.length} warning(s) above` : ''}. Detected commands, not yet confirmed: ${cmds}`,
    // Read by a person who just ran init in a terminal, or by the agent that ran it: each finds its own next step.
    next: `run rulesmith init --confirm in this terminal to check the commands the gates will run, then open ${tool === 'claude-code' ? 'Claude Code' : tool === 'opencode' ? 'OpenCode' : 'OpenCode or Claude Code'} in this folder and type /rulesmith: it guides you through the rest (an agent that ran init: run the rulesmith skill; the confirmation is the owner's and does not block the drafting)`,
    data: { profile, tool, commands, modules: map.modules.length, confirmed: false, indicators: proposal.indicators.map((i) => i.id), sonar: proposal.sonar },
    exit: EXIT.OK,
  };
}

async function confirmConfig(ctx: Ctx, root: string): Promise<Result> {
  requireHuman(ctx, 'confirming the detected commands');
  const c = readConfig(root);
  const list = [
    ...c.modules.map((m) => `${m.name}: ${Object.entries(m.commands).map(([k, v]) => `${k}=${v ?? 'absent'}`).join(' ')}`),
    ...(c.indicators ?? []).map((i) => `indicator ${i.id}: ${i.command}${i.threshold !== undefined ? ` (limit ${i.better === 'higher' ? '>=' : '<='} ${i.threshold})` : ''}`),
  ].join('\n  ');
  const ok = await ctx.prompter.confirm(`Confirm these commands as the project's checks?\n  ${list}\n`);
  if (!ok) throw new RulesmithError('E-INIT-DECLINED', 'commands not confirmed', 'edit .rulesmith/config.yaml, then run rulesmith init --confirm again', EXIT.HUMAN_DECISION);
  c.confirmed = true;
  writeConfig(root, c);
  writeShim(path.join(root, '.git', 'hooks'), 'pre-commit', c.profile);
  writeShim(path.join(root, '.git', 'hooks'), 'commit-msg', c.profile);
  writeShim(path.join(root, '.git', 'hooks'), 'pre-push', c.profile);
  return { title: 'rulesmith init --confirm', result: 'Commands confirmed; the pre-commit, commit-msg and pre-push hooks are installed.', next: 'run the rulesmith skill to produce the rule set', data: { confirmed: true }, exit: EXIT.OK };
}
