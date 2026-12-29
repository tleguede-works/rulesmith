import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Ctx } from '../core/context.ts';
import { RulesmithError, EXIT, type Result } from '../core/output.ts';

export const SETUP_TOOLS = ['opencode', 'claude-code', 'both'] as const;
const SKILL = 'rulesmith';

/** Where each tool discovers a skill for every project of this user. */
export function skillHome(env: NodeJS.ProcessEnv, tool: 'opencode' | 'claude-code'): string {
  const home = env.RULESMITH_HOME || os.homedir();
  if (tool === 'claude-code') return path.join(home, '.claude', 'skills', SKILL);
  const config = (!env.RULESMITH_HOME && env.XDG_CONFIG_HOME) || path.join(home, '.config');
  return path.join(config, 'opencode', 'skills', SKILL);
}

/** Where each tool discovers a skill for one project. */
export function projectSkillDir(root: string, tool: 'opencode' | 'claude-code'): string {
  return path.join(root, tool === 'claude-code' ? '.claude' : '.opencode', 'skills', SKILL);
}

/**
 * The project's copy ignores itself: it follows the CLI installed on each machine, so committing it would make two
 * versions of the CLI fight over 50 files. Each developer gets it from rulesmith init or sync.
 */
const SELF_IGNORE = '.gitignore';
const SELF_IGNORE_TEXT = '# Written by rulesmith sync from the CLI installed on this machine.\n*\n';

/** Replace dir with the kit's skill. `selfIgnore` adds a .gitignore that keeps the copy out of Git. */
export function installSkill(kitRoot: string, dir: string, selfIgnore = false): number {
  const files = kitSkill(kitRoot);
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [rel, bytes] of files) {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, bytes);
  }
  if (selfIgnore) fs.writeFileSync(path.join(dir, SELF_IGNORE), SELF_IGNORE_TEXT);
  return files.size;
}

/** Every file of the kit's skill, relative to its directory, with its bytes. */
function kitSkill(kitRoot: string): Map<string, Buffer> {
  const dir = path.join(kitRoot, 'skills', SKILL);
  const out = new Map<string, Buffer>();
  const walk = (d: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out.set(path.relative(dir, p).split(path.sep).join('/'), fs.readFileSync(p));
    }
  };
  walk(dir);
  return out;
}

/** What differs between the kit's skill and an installed copy. */
export function skillDrift(kitRoot: string, target: string): string[] {
  if (!fs.existsSync(path.join(target, 'SKILL.md'))) return ['not installed'];
  const drift: string[] = [];
  const kit = kitSkill(kitRoot);
  for (const [rel, bytes] of kit) {
    const p = path.join(target, rel);
    if (!fs.existsSync(p) || !fs.readFileSync(p).equals(bytes)) drift.push(rel);
  }
  // A file the kit does not ship (left by an older version, or added by hand) is read by the agent too.
  const walk = (d: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else { const rel = path.relative(target, p).split(path.sep).join('/'); if (!kit.has(rel) && rel !== SELF_IGNORE) drift.push(`${rel} (not in the kit)`); }
    }
  };
  walk(target);
  return drift;
}

const targetsOf = (tool: string): ('opencode' | 'claude-code')[] => tool === 'both' ? ['opencode', 'claude-code'] : [tool as 'opencode' | 'claude-code'];

/**
 * `rulesmith setup [--tool opencode|claude-code|both] [--check]`: install the rulesmith skill where the tool finds it for
 * every project, so an agent asked to "set up rulesmith" in an empty folder has the skill without searching the npm
 * install. The copy replaces the previous one: a skill left from an older version would describe another CLI.
 */
export function runSetup(ctx: Ctx, args: { tool?: string; check?: boolean }): Result {
  const tool = args.tool ?? 'both';
  if (!(SETUP_TOOLS as readonly string[]).includes(tool)) throw new RulesmithError('E-USAGE-TOOL', `unknown tool "${tool}"`, `use one of: ${SETUP_TOOLS.join(', ')}`, EXIT.USAGE);
  const targets = targetsOf(tool).map((t) => ({ tool: t, dir: skillHome(ctx.env, t) }));

  if (args.check) {
    const steps = targets.map(({ tool: t, dir }) => {
      const d = skillDrift(ctx.kitRoot, dir);
      return d.length ? `DRIFT ${t}: ${dir} ${d[0] === 'not installed' ? 'has no rulesmith skill' : `differs from the kit (${d.slice(0, 3).join(', ')})`}` : `OK    ${t}: ${dir}`;
    });
    const drift = steps.filter((s) => s.startsWith('DRIFT')).length;
    return {
      title: 'rulesmith setup --check', steps,
      result: drift ? `${drift} skill location(s) missing or out of date` : 'the rulesmith skill is installed and current',
      next: drift ? `rulesmith setup --tool ${tool}` : undefined,
      data: { drift }, exit: drift ? EXIT.CHECK_FAILED : EXIT.OK,
    };
  }

  const files = kitSkill(ctx.kitRoot);
  for (const { dir } of targets) installSkill(ctx.kitRoot, dir);
  return {
    title: 'rulesmith setup', steps: targets.map(({ tool: t, dir }) => `${t}: ${dir}`),
    result: `the rulesmith skill (${files.size} files) is installed for ${targets.map((t) => t.tool).join(' and ')}`,
    next: 'in a project, run rulesmith init, then open the tool there and type /rulesmith: the skill guides you through the rest',
    data: { tool, locations: targets.map((t) => t.dir), files: files.size }, exit: EXIT.OK,
  };
}
