// Output conventions: human-readable by default, stable JSON with --json.
// Order: title, steps, result, next action. Every error has a stable code, the cause and the fixing command.
import { renderHuman, renderHumanError, type View } from './render.ts';

export const EXIT = { OK: 0, CHECK_FAILED: 1, USAGE: 2, MISSING_PREREQ: 3, HUMAN_DECISION: 4, INTERNAL: 10 } as const;
export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

export interface Result {
  title: string;
  steps?: string[];
  result: string;
  next?: string;
  data?: Record<string, unknown>;
  exit?: ExitCode;
  /** A layout for people (status); never part of the JSON. */
  view?: View;
  /** Written to stdout verbatim (a hook protocol); the human and JSON renderers are bypassed. */
  raw?: string;
}

/** A failure the CLI reports with a stable code. */
export class RulesmithError extends Error {
  code: string;
  fix: string;
  exit: ExitCode;
  constructor(code: string, message: string, fix: string, exit: ExitCode = EXIT.CHECK_FAILED) {
    super(message);
    this.name = 'RulesmithError';
    this.code = code;
    this.fix = fix;
    this.exit = exit;
  }
}

/** `color`: a terminal with NO_COLOR unset (the rich theme); `unicode`: the locale is UTF-8, so symbols are not ASCII. */
export interface Style { json: boolean; color: boolean; unicode?: boolean }
const theme = (s: Style) => ({ rich: s.color, unicode: Boolean(s.unicode) });

export function renderResult(r: Result, style: Style): string {
  if (style.json) {
    return JSON.stringify({ ok: (r.exit ?? 0) === 0, title: r.title, steps: r.steps ?? [], result: r.result, next: r.next ?? null, data: r.data ?? {} }, null, 2);
  }
  return renderHuman(r, theme(style));
}

export function renderError(e: RulesmithError, style: Style): string {
  if (style.json) return JSON.stringify({ ok: false, error: { code: e.code, cause: e.message, fix: e.fix, exit: e.exit } }, null, 2);
  return renderHumanError(e.code, e.message, e.fix, theme(style));
}
