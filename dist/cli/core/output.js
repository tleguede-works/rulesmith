// Output conventions: human-readable by default, stable JSON with --json.
// Order: title, steps, result, next action. Every error has a stable code, the cause and the fixing command.
import { renderHuman, renderHumanError } from "./render.js";
export const EXIT = { OK: 0, CHECK_FAILED: 1, USAGE: 2, MISSING_PREREQ: 3, HUMAN_DECISION: 4, INTERNAL: 10 };
/** A failure the CLI reports with a stable code. */
export class RulesmithError extends Error {
    code;
    fix;
    exit;
    constructor(code, message, fix, exit = EXIT.CHECK_FAILED) {
        super(message);
        this.name = 'RulesmithError';
        this.code = code;
        this.fix = fix;
        this.exit = exit;
    }
}
const theme = (s) => ({ rich: s.color, unicode: Boolean(s.unicode) });
export function renderResult(r, style) {
    if (style.json) {
        return JSON.stringify({ ok: (r.exit ?? 0) === 0, title: r.title, steps: r.steps ?? [], result: r.result, next: r.next ?? null, data: r.data ?? {} }, null, 2);
    }
    return renderHuman(r, theme(style));
}
export function renderError(e, style) {
    if (style.json)
        return JSON.stringify({ ok: false, error: { code: e.code, cause: e.message, fix: e.fix, exit: e.exit } }, null, 2);
    return renderHumanError(e.code, e.message, e.fix, theme(style));
}
