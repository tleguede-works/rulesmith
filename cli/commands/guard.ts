import type { Ctx } from '../core/context.ts';
import { EXIT, type Result } from '../core/output.ts';
import { loadFacts } from '../core/facts.ts';
import { decide, findProject, type GuardEvent } from '../core/guard.ts';
import { stdin } from './common.ts';

/**
 * `rulesmith guard`: one tool call on standard input, an allow or a block on standard output.
 * Two shapes are accepted: Claude Code's PreToolUse event (`tool_name`, `tool_input`, `cwd`) and the neutral
 * `{tool, args, directory}` the OpenCode plugin sends. The answer is written verbatim, not rendered.
 */
export function runGuard(ctx: Ctx): Result {
  const facts = loadFacts(ctx.kitRoot);
  let event: Record<string, any>;
  try { event = JSON.parse(stdin(ctx) || '{}'); } catch { return { title: 'rulesmith guard', result: 'unreadable event', raw: '', exit: EXIT.OK }; }
  const claude = typeof event.tool_name === 'string';
  const ev: GuardEvent = claude
    ? { tool: String(event.tool_name), args: (event.tool_input ?? {}) as GuardEvent['args'], directory: String(event.cwd ?? ctx.cwd) }
    : { tool: String(event.tool ?? ''), args: (event.args ?? {}) as GuardEvent['args'], directory: String(event.directory ?? ctx.cwd) };
  const root = findProject(ev.directory ?? ctx.cwd);
  if (!root) return { title: 'rulesmith guard', result: 'outside a project', raw: claude ? '' : JSON.stringify({ ok: true, data: { decision: 'allow' } }), exit: EXIT.OK };
  const d = decide(ev, facts);
  if (claude) {
    if (d.decision === 'allow') return { title: 'rulesmith guard', result: 'allow', raw: '', exit: EXIT.OK };
    const out = { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: d.reason ?? 'rulesmith-guard: refused' } };
    return { title: 'rulesmith guard', result: 'block', raw: JSON.stringify(out), exit: EXIT.OK };
  }
  return { title: 'rulesmith guard', result: d.decision, raw: JSON.stringify({ ok: true, data: d }), exit: EXIT.OK };
}
