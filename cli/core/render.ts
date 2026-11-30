// Human rendering of a result. Two themes:
// - rich: a terminal, NO_COLOR unset. Symbols (Unicode, or ASCII without a UTF-8 locale) and colour for state and the next action.
// - plain: anything else (a pipe, CI, an agent, NO_COLOR). Words only, no escape code, the same layout.
// The JSON output does not go through this file.

export interface Theme { rich: boolean; unicode: boolean }
export type Kind = 'pass' | 'fail' | 'warn' | 'skip' | 'info' | 'done' | 'doing' | 'wait' | 'todo' | 'stale';
/** A line of a view: an optional state and a text. */
export interface ViewLine { kind?: Kind; text: string; fix?: string }
export interface View { header?: string; sections: { label: string; lines: ViewLine[] }[]; /** The result line adds nothing a person needs (status). */ hideResult?: boolean }

const SYM_U: Record<Kind, string> = { pass: '✔', fail: '✖', warn: '⚠', skip: '○', info: '•', done: '✔', doing: '▸', wait: '◐', todo: '○', stale: '⚠' };
const SYM_A: Record<Kind, string> = { pass: '+', fail: 'x', warn: '!', skip: '-', info: '*', done: '+', doing: '>', wait: '~', todo: '.', stale: '!' };
const WORD: Record<Kind, string> = { pass: 'PASS', fail: 'FAIL', warn: 'WARN', skip: 'SKIP', info: '', done: '', doing: '', wait: '', todo: '', stale: 'STALE' };
const COLOR: Record<Kind, number> = { pass: 32, fail: 31, warn: 33, skip: 90, info: 90, done: 32, doing: 36, wait: 33, todo: 90, stale: 33 };

export const paint = (t: Theme, code: number, s: string): string => (t.rich ? `\u001b[${code}m${s}\u001b[0m` : s);
const bold = (t: Theme, s: string): string => paint(t, 1, s);
export const dim = (t: Theme, s: string): string => paint(t, 90, s);

/** The mark in front of a line: a coloured symbol in the rich theme, a padded word (or nothing) in the plain one. */
export function mark(t: Theme, k: Kind): string {
  if (t.rich) return paint(t, COLOR[k], (t.unicode ? SYM_U : SYM_A)[k]);
  return WORD[k] ? WORD[k].padEnd(5) : '';
}
const arrow = (t: Theme): string => (t.rich ? paint(t, 36, t.unicode ? '→' : '>') + ' ' : '');

/** Split "message (fix: command)" so the fix stands on its own line. */
export function splitFix(s: string): { text: string; fix?: string } {
  const m = s.match(/^(.*?)\s*\(fix: (.*)\)\s*$/);
  return m ? { text: m[1], fix: m[2] } : { text: s };
}

const STATUS_WORD = /^(PASS|FAIL|WARN|SKIP|ABSENT)\s+/;
const KIND_OF: Record<string, Kind> = { PASS: 'pass', FAIL: 'fail', WARN: 'warn', SKIP: 'skip', ABSENT: 'skip' };
const CODE_FIRST = /^[A-Z]{2,}(?:-[A-Z0-9]+)+\s/;

/** A detail that lists many items separated by "; " keeps the first ones and counts the rest. */
export const CLIP_AFTER = 4;
export function clip(text: string): string {
  const parts = text.split(/;\s+/);
  if (parts.length <= CLIP_AFTER + 1) return text;
  return `${parts.slice(0, CLIP_AFTER).join('; ')}; and ${parts.length - CLIP_AFTER} more (--json for all)`;
}

/** "CODE path:line message" where the message already names the path: the path is said once. */
export function dedupePath(s: string): string {
  const m = s.match(/^([A-Z]{2,}(?:-[A-Z0-9]+)+) (\S+?)(:\d+)? (.*)$/);
  return m && m[2].includes('/') && m[4].includes(m[2]) ? `${m[1]} ${m[4]}` : s;
}

export function renderStep(t: Theme, raw: string, failed: boolean): string[] {
  const split = splitFix(raw);
  const text = clip(dedupePath(split.text)), fix = split.fix;
  const w = text.match(STATUS_WORD);
  let line: string;
  if (w && t.rich) line = `${mark(t, KIND_OF[w[1]])} ${text.slice(w[0].length)}`;
  else if (t.rich && failed && CODE_FIRST.test(text)) { const c = text.match(CODE_FIRST)![0]; line = `${mark(t, 'fail')} ${dim(t, c.trim())} ${text.slice(c.length)}`; }
  else if (t.rich) line = `${mark(t, 'info')} ${text}`;
  else line = text;
  return [`  ${line}`, ...(fix ? [`      ${dim(t, 'fix:')} ${fix}`] : [])];
}

export function renderView(t: Theme, v: View): string[] {
  const out: string[] = [];
  if (v.header) out.push(bold(t, v.header), '');
  const width = Math.max(0, ...v.sections.map((s) => s.label.length)) + 2;
  for (const s of v.sections) {
    s.lines.forEach((l, i) => {
      const label = i === 0 ? s.label.padEnd(width) : ' '.repeat(width);
      const m = l.kind ? mark(t, l.kind) : '';
      out.push(`${i === 0 ? bold(t, label) : label}${m ? m + ' ' : ''}${clip(l.text)}`);
      if (l.fix) out.push(`${' '.repeat(width)}    ${dim(t, 'fix:')} ${l.fix}`);
    });
  }
  return out;
}

export interface Renderable { title: string; steps?: string[]; result: string; next?: string; exit?: number; view?: View }
export function renderHuman(r: Renderable, t: Theme): string {
  const failed = (r.exit ?? 0) !== 0;
  const lines: string[] = [];
  if (r.view) lines.push(...renderView(t, r.view));
  else {
    lines.push(bold(t, r.title));
    if (r.steps?.length) { lines.push(''); for (const s of r.steps) lines.push(...renderStep(t, s, failed)); }
  }
  lines.push('');
  const k: Kind = !failed ? 'pass' : r.exit === 4 ? 'warn' : 'fail';
  if (!r.view?.hideResult) lines.push(t.rich ? `${mark(t, k)} ${paint(t, COLOR[k], r.result)}` : r.result);
  if (r.next) lines.push(`${arrow(t)}${t.rich ? bold(t, 'next:') : 'next:'} ${r.next}`);
  return lines.join('\n');
}

/** An error: the code and the cause, the details of a "cause: a; b" message one per line, then the fix. */
export function renderHumanError(code: string, message: string, fix: string, t: Theme): string {
  const m = message.match(/^([^:]+?):\s+(.+;\s.+)$/);
  const head = m ? m[1] : message;
  const details = m ? m[2].split(/;\s+/) : [];
  const first = t.rich ? `${mark(t, 'fail')} ${paint(t, 31, code)}  ${bold(t, head)}` : `${code}: ${head}`;
  return [first, ...details.map((d) => `    ${d}`), `  ${t.rich ? bold(t, 'fix:') : 'fix:'} ${fix}`].join('\n');
}

/** The style of a terminal run: rich only on a terminal (stdout and stderr), without NO_COLOR, and not a dumb terminal;
 * Unicode symbols when the locale says UTF-8 (Windows terminals render them too). */
export function terminalStyle(env: NodeJS.ProcessEnv, outTTY: boolean, errTTY: boolean, platform: string): { json: false; color: boolean; unicode: boolean } {
  const color = outTTY && errTTY && !env.NO_COLOR && env.TERM !== 'dumb';
  return { json: false, color, unicode: platform === 'win32' || /utf-?8/i.test(env.LC_ALL || env.LC_CTYPE || env.LANG || '') };
}

/** Problems grouped under one label each (a file), in the order met: a long check reads by place, not as one list. */
export function groupedView(header: string, items: { group: string; text: string; fix?: string }[]): View {
  const groups = new Map<string, ViewLine[]>();
  for (const i of items) { if (!groups.has(i.group)) groups.set(i.group, []); groups.get(i.group)!.push({ kind: 'fail', text: i.text, fix: i.fix }); }
  return { header, sections: [...groups].map(([g, lines]) => ({ label: `${g} (${lines.length})`, lines })) };
}
