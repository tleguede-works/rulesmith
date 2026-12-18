// Rules workflow state (.rulesmith/project/rules.json), decisions (D-NNN.md) and the approval lock (rules.lock).
import fs from 'node:fs';
import path from 'node:path';
import { readText, writeAtomic, sha256 } from './fsx.ts';
import { projectDir } from './paths.ts';

export interface Question {
  id: string; domain: string; text: string; recommended: string | null; options: string[];
  status: 'open' | 'answered'; asked_at: string; answer?: string; by?: string; decision?: string; answered_at?: string;
  /** Who typed the answer: the owner in a terminal, or an agent relaying the owner's reply from a chat. */
  via?: 'terminal' | 'agent';
}
export interface RulesState {
  schema_version: 1;
  questions: Question[];
  domains: { [domain: string]: { status: 'covered' | 'not-applicable' | 'unknown-blocking'; reason?: string } };
  counters: { question: number; decision: number };
}
export interface RulesLock { approved_at: string; approved_by: string; files: { [rel: string]: string } }

export const rulesStatePath = (root: string): string => path.join(projectDir(root), 'rules.json');
export const rulesLockPath = (root: string): string => path.join(projectDir(root), 'rules.lock');
export const decisionsDir = (root: string): string => path.join(projectDir(root), 'decisions');

export function readRulesState(root: string): RulesState {
  const p = rulesStatePath(root);
  return fs.existsSync(p) ? (JSON.parse(readText(p)) as RulesState) : { schema_version: 1, questions: [], domains: {}, counters: { question: 0, decision: 0 } };
}
export const writeRulesState = (root: string, s: RulesState): void => writeAtomic(rulesStatePath(root), JSON.stringify(s, null, 2) + '\n');

export function readLock(root: string): RulesLock | null {
  const p = rulesLockPath(root);
  return fs.existsSync(p) ? (JSON.parse(readText(p)) as RulesLock) : null;
}

/** Hash of each rule file, the entry file outside the managed block, and the project exceptions. */
export function hashRuleSet(files: Map<string, string>, entryText: string, exceptionsHash?: string): { [rel: string]: string } {
  const out: { [rel: string]: string } = { 'AGENTS.md': sha256(entryText) };
  if (exceptionsHash) out['config.yaml#exceptions'] = exceptionsHash;
  for (const [f, t] of [...files.entries()].sort(([a], [b]) => a.localeCompare(b))) out[f] = sha256(t);
  return out;
}

/** Next decision id, from the files on disk. */
export function nextDecisionId(root: string): string {
  const d = decisionsDir(root);
  const max = fs.existsSync(d) ? Math.max(0, ...fs.readdirSync(d).map((f) => Number(f.match(/^D-(\d+)\.md$/)?.[1] ?? 0))) : 0;
  return `D-${String(max + 1).padStart(3, '0')}`;
}

export function writeDecision(root: string, s: RulesState, q: Question, now: Date): string {
  const id = nextDecisionId(root);
  s.counters.decision += 1;
  writeAtomic(path.join(decisionsDir(root), `${id}.md`), [
    `# ${id}: ${q.text}`, '', `- Date: ${now.toISOString().slice(0, 10)}`, `- Decided by: ${q.by}${q.via === 'agent' ? ' (relayed by an agent)' : q.via === 'terminal' ? ' (typed in a terminal)' : ''}`, `- Domain: ${q.domain}`, `- Question: ${q.id}`,
    `- Options: ${q.options.length ? q.options.join(' | ') : 'free answer'}`, `- Recommended: ${q.recommended ?? 'none'}`, `- Answer: ${q.answer}`, '',
  ].join('\n'));
  return id;
}
