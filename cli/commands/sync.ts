import fs from 'node:fs';
import path from 'node:path';
import type { Ctx } from '../core/context.ts';
import { RulesmithError, EXIT, type Result } from '../core/output.ts';
import { readConfig } from '../core/config.ts';
import { loadFacts } from '../core/facts.ts';
import { readRulesState } from '../core/rules-state.ts';
import { loadRuleSet } from '../core/rules-audit.ts';
import { readText } from '../core/fsx.ts';
import { filesFor, mergeClaudeSettings, wireClaude, wireOpenCode, TOOLS, type Tool } from '../../src/adapters/index.ts';
import { projectRoot } from './common.ts';

/** `rulesmith sync [--check]`: regenerate the tool files; `--check` fails on drift. */
export function runSync(ctx: Ctx, args: { tool?: string; check?: boolean }): Result {
  const root = projectRoot(ctx);
  const cfg = readConfig(root);
  const tool = (args.tool ?? cfg.tool ?? 'opencode') as Tool;
  if (!TOOLS.includes(tool)) throw new RulesmithError('E-USAGE-TOOL', `unknown tool "${tool}"`, `use one of: ${TOOLS.join(', ')}`, EXIT.USAGE);
  const facts = loadFacts(ctx.kitRoot);
  const rs = loadRuleSet(root, cfg, facts, readRulesState(root).domains);
  const targets: ('opencode' | 'claude-code')[] = tool === 'both' ? ['opencode', 'claude-code'] : [tool];

  const writes = targets.flatMap((t) => filesFor(t, ctx.kitRoot, ctx.cliPath, facts).map((f) => ({ ...f, tool: t })));
  if (args.check) {
    const drift = writes.filter((w) => { const p = path.join(root, w.path); return !fs.existsSync(p) || readText(p) !== w.content; });
    return {
      title: 'rulesmith sync --check',
      steps: drift.map((d) => `DRIFT ${d.path}`),
      result: drift.length ? `${drift.length} generated file(s) differ from the kit` : `${writes.length} generated file(s) are up to date`,
      next: drift.length ? 'rulesmith sync' : undefined,
      data: { drift: drift.map((d) => d.path) }, exit: drift.length ? EXIT.CHECK_FAILED : EXIT.OK,
    };
  }

  for (const w of writes) {
    const p = path.join(root, w.path);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, w.content, 'utf8');
  }
  const notes: string[] = [`${writes.length} generated file(s) written`];
  if (targets.includes('opencode')) notes.push(wireOpenCode(root));
  if (targets.includes('claude-code')) {
    notes.push(wireClaude(root, [...rs.ruleFiles.keys()]));
    notes.push(`.claude/settings.json: guard ${mergeClaudeSettings(path.join(root, '.claude', 'settings.json'), path.resolve(ctx.cliPath))}`);
  }
  return {
    title: 'rulesmith sync', steps: writes.map((w) => `${w.path}`), result: notes.join(' '),
    next: 'rulesmith audit', data: { tool, files: writes.map((w) => w.path) }, exit: EXIT.OK,
  };
}
