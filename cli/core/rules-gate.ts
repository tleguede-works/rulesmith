// The rule set as a standing: approved and unchanged, waived by the owner, changed after its approval, or never approved.
import fs from 'node:fs';
import path from 'node:path';
import { readConfig, exceptionsHash } from './config.ts';
import { loadFacts } from './facts.ts';
import { loadRuleSet } from './rules-audit.ts';
import { readLock, readRulesState, hashRuleSet } from './rules-state.ts';
import { readText, sha256, writeAtomic } from './fsx.ts';
import { projectDir } from './paths.ts';

export type RulesStanding = 'approved' | 'waived' | 'changed' | 'none';
export interface Waiver { by: string; reason: string; at: string }

export const waiverPath = (root: string): string => path.join(projectDir(root), 'rules-waiver.json');
export const readWaiver = (root: string): Waiver | null => (fs.existsSync(waiverPath(root)) ? (JSON.parse(readText(waiverPath(root))) as Waiver) : null);
export const writeWaiver = (root: string, w: Waiver): void => writeAtomic(waiverPath(root), JSON.stringify(w, null, 2) + '\n');

/** Where the rule set stands. */
export function rulesStanding(kitRoot: string, root: string): RulesStanding {
  if (readWaiver(root)) return 'waived';
  const lock = readLock(root);
  if (!lock) return 'none';
  const st = readRulesState(root);
  const rs = loadRuleSet(root, readConfig(root), loadFacts(kitRoot), st.domains);
  return JSON.stringify(hashRuleSet(rs.ruleFiles, rs.entryText, exceptionsHash(rs.cfg))) === JSON.stringify(lock.files) ? 'approved' : 'changed';
}
export const rulesOk = (s: RulesStanding): boolean => s === 'approved' || s === 'waived';

/** What a reviewer of the rule set binds to: the hash of every rule file and of the entry file outside the managed block. */
export function ruleSetHash(kitRoot: string, root: string): { hash: string; files: string[] } {
  const rs = loadRuleSet(root, readConfig(root), loadFacts(kitRoot), readRulesState(root).domains);
  const hashes = hashRuleSet(rs.ruleFiles, rs.entryText, exceptionsHash(rs.cfg));
  return { hash: sha256(JSON.stringify(hashes)), files: Object.keys(hashes) };
}
