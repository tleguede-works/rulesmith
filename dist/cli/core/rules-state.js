// Rules workflow state (.rulesmith/project/rules.json), decisions (D-NNN.md) and the approval lock (rules.lock).
import fs from 'node:fs';
import path from 'node:path';
import { readText, writeAtomic, sha256 } from "./fsx.js";
import { projectDir } from "./paths.js";
export const rulesStatePath = (root) => path.join(projectDir(root), 'rules.json');
export const rulesLockPath = (root) => path.join(projectDir(root), 'rules.lock');
export const decisionsDir = (root) => path.join(projectDir(root), 'decisions');
export function readRulesState(root) {
    const p = rulesStatePath(root);
    return fs.existsSync(p) ? JSON.parse(readText(p)) : { schema_version: 1, questions: [], domains: {}, counters: { question: 0, decision: 0 } };
}
export const writeRulesState = (root, s) => writeAtomic(rulesStatePath(root), JSON.stringify(s, null, 2) + '\n');
export function readLock(root) {
    const p = rulesLockPath(root);
    return fs.existsSync(p) ? JSON.parse(readText(p)) : null;
}
/** Hash of each rule file, the entry file outside the managed block, and the project exceptions. */
export function hashRuleSet(files, entryText, exceptionsHash) {
    const out = { 'AGENTS.md': sha256(entryText) };
    if (exceptionsHash)
        out['config.yaml#exceptions'] = exceptionsHash;
    for (const [f, t] of [...files.entries()].sort(([a], [b]) => a.localeCompare(b)))
        out[f] = sha256(t);
    return out;
}
/** Next decision id, from the files on disk. */
export function nextDecisionId(root) {
    const d = decisionsDir(root);
    const max = fs.existsSync(d) ? Math.max(0, ...fs.readdirSync(d).map((f) => Number(f.match(/^D-(\d+)\.md$/)?.[1] ?? 0))) : 0;
    return `D-${String(max + 1).padStart(3, '0')}`;
}
export function writeDecision(root, s, q, now) {
    const id = nextDecisionId(root);
    s.counters.decision += 1;
    writeAtomic(path.join(decisionsDir(root), `${id}.md`), [
        `# ${id}: ${q.text}`, '', `- Date: ${now.toISOString().slice(0, 10)}`, `- Decided by: ${q.by}${q.via === 'agent' ? ' (relayed by an agent)' : q.via === 'terminal' ? ' (typed in a terminal)' : ''}`, `- Domain: ${q.domain}`, `- Question: ${q.id}`,
        `- Options: ${q.options.length ? q.options.join(' | ') : 'free answer'}`, `- Recommended: ${q.recommended ?? 'none'}`, `- Answer: ${q.answer}`, '',
    ].join('\n'));
    return id;
}
