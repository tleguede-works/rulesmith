// The gates of a rule set, run against a diff. A gate is the executable half of a rule: it reads only the added lines
// (forbid, forbid-import), the whole staged file (require-import, max-lines), or the file list (no-files).
import type { AddedLine, Diff } from './diff.ts';
import { contentAfter } from './diff.ts';
import type { Gate } from './gates.ts';
import type { GateException } from './config.ts';
import { globToRegExp } from './glob.ts';

export interface Violation {
  gate: string;
  rule: string;
  file: string;
  line: number;
  severity: 'blocking' | 'warn';
  message: string;
  /** The gate's `fix:`: what to change, written for the agent that hit it. */
  fix?: string;
}

export interface GateExemption {
  gate: string;
  rule: string;
  file: string;
  pattern: string;
  reason?: string;
  source: 'rule' | 'config';
}

export interface GateRun {
  violations: Violation[];
  exemptions: GateExemption[];
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Does this line import (or require, or `use`) the module? Quoted forms first, then a bare-word form for unquoted languages. */
export function importsModule(line: string, module: string): boolean {
  const m = escape(module);
  const quoted = new RegExp(`(?:\\bfrom\\s*|\\brequire\\s*\\(\\s*|\\bimport\\s*\\(?\\s*|\\buse\\s+)['"]${m}(?:/[^'"]*)?['"]`);
  const bare = new RegExp(`\\b(?:import|from|require|use)\\b[^\\n]*\\b${m}\\b`);
  return quoted.test(line) || bare.test(line);
}

const lineCount = (text: string): number => text.replace(/\n$/, '').split('\n').length;

/** Every violation of the gates that govern a changed file. `warn` gates are reported, the caller decides. */
export function runGates(gates: Gate[], diff: Diff, root: string, configExceptions: GateException[] = []): GateRun {
  const violations: Violation[] = [];
  const exemptions: GateExemption[] = [];
  for (const g of gates) {
    const glob = globToRegExp(g.on);
    const effective = [
      ...g.exclude.map((e) => ({ ...e, source: 'rule' as const })),
      ...configExceptions.filter((e) => e.gate === g.id).map((e) => ({ ...e, source: 'config' as const })),
    ];
    const files = diff.files.filter((f) => f.status !== 'D' && glob.test(f.path)).filter((f) => {
      const hit = effective.find((e) => globToRegExp(e.path).test(f.path));
      if (!hit) return true;
      exemptions.push({ gate: g.id, rule: g.rule, file: f.path, pattern: hit.path, ...(hit.reason ? { reason: hit.reason } : {}), source: hit.source });
      return false;
    });
    if (!files.length) continue;
    const push = (file: string, line: number, message: string): void => {
      violations.push({ gate: g.id, rule: g.rule, file, line, severity: g.severity, message, ...(g.fix ? { fix: g.fix } : {}) });
    };
    if (g.kind === 'no-files') { for (const f of files) push(f.path, 1, `the rules refuse a file matching ${g.on}`); continue; }
    for (const f of files) {
      if (g.kind === 'max-lines') {
        const text = contentAfter(root, diff.scope, f.path);
        if (text === null) continue;
        const n = lineCount(text);
        if (n > Number(g.arg)) push(f.path, Number(g.arg) + 1, `${n} lines, ceiling ${g.arg}`);
        continue;
      }
      if (g.kind === 'forbid') {
        const re = new RegExp(String(g.arg));
        const hit = (diff.added.get(f.path) ?? []).find((l) => re.test(l.text));
        if (hit) push(f.path, hit.line, `matches /${g.arg}/`);
        continue;
      }
      const mod = String(g.arg);
      const lines: AddedLine[] = g.kind === 'forbid-import'
        ? diff.added.get(f.path) ?? []
        : (contentAfter(root, diff.scope, f.path) ?? '').split('\n').map((text, i) => ({ line: i + 1, text }));
      // An import split over two lines (`import {a} from`, then the module) is read as one.
      const hit = lines.find((l, i) => importsModule(l.text, mod) || (i > 0 && lines[i - 1].line === l.line - 1 && importsModule(`${lines[i - 1].text.trim()} ${l.text.trim()}`, mod)));
      if (g.kind === 'forbid-import' && hit) push(f.path, hit.line, `${mod} is banned by this rule`);
      if (g.kind === 'require-import' && !hit) push(f.path, 1, `the rules require an import of ${mod}`);
    }
  }
  return { violations, exemptions };
}
