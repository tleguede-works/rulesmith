// The owner's path through Rulesmith, derived from the project's state and never asked:
// which situation the project is in, which step is next, who acts, and what existing debt a clean-up can take.
// The skill reads it to guide someone who does not know the tool; status prints it for a person.
import type { Baseline } from './baseline.ts';
import type { Config } from './config.ts';

export type Situation = 'new-project' | 'existing-project';
export type StepState = 'done' | 'now' | 'todo';
export interface JourneyStep { id: 'scan' | 'confirm' | 'questions' | 'rules' | 'approve' | 'cleanup'; who: 'agent' | 'owner'; label: string; state: StepState; detail?: string }
export interface CleanupItem { kind: 'gate' | 'indicator' | 'indicator-absent' | 'migration'; id: string; detail: string }
export interface Journey { situation: Situation; why: string; stage: JourneyStep['id'] | 'done'; steps: JourneyStep[]; cleanup: CleanupItem[] }

export interface JourneyInput {
  hasSource: boolean;
  baseline: Baseline | null;
  cfg: Config;
  openQuestions: number;
  /** Questions ever recorded, open or answered. */
  askedQuestions: number;
  agentTodo: number;
  approval: 'none' | 'approved' | 'changed' | 'waived';
  /** MIGRATION.md at the project root: open rows of the migration table (a row whose stage is not "done"). */
  migrationRows: number;
}

/** Open rows of a MIGRATION.md table: a table row that is neither the header nor its rule, and whose last cell does not say done. */
export function openMigrationRows(text: string | null): number {
  if (!text) return 0;
  // The first row of each table is its header.
  let open = 0, inTable = false;
  for (const l of text.split('\n')) {
    const row = /^\s*\|/.test(l);
    if (!row) { inTable = false; continue; }
    if (/^\s*\|[\s:|-]+\|\s*$/.test(l)) continue;
    if (!inTable) { inTable = true; continue; }
    if (!/\b(done|fait|terminé|termine)\b/i.test(l)) open++;
  }
  return open;
}

/** What existing code still owes: red gates, indicators past their limit or never measured, and the open migration rows. */
export function cleanupItems(b: Baseline | null, cfg: Config, migrationRows: number): CleanupItem[] {
  const out: CleanupItem[] = [];
  if (b) {
    for (const g of b.gates.filter((x) => x.status === 'red')) out.push({ kind: 'gate', id: `${g.module}/${g.id}`, detail: `${g.command} is red today (exit ${g.exit_code})` });
    for (const i of b.indicators) {
      const ind = (cfg.indicators ?? []).find((x) => x.id === i.id);
      if (i.value === null) { out.push({ kind: 'indicator-absent', id: i.id, detail: `${i.command ?? i.id} gave no number` }); continue; }
      if (ind?.threshold === undefined) continue;
      const past = i.better === 'higher' ? i.value < ind.threshold : i.value > ind.threshold;
      if (past) out.push({ kind: 'indicator', id: i.id, detail: `${i.value} today, limit ${i.better === 'higher' ? '>=' : '<='} ${ind.threshold}` });
    }
  }
  if (migrationRows) out.push({ kind: 'migration', id: 'MIGRATION.md', detail: `${migrationRows} open row(s) in the migration plan` });
  return out;
}

export function journeyOf(i: JourneyInput): Journey {
  const situation: Situation = i.hasSource ? 'existing-project' : 'new-project';
  const why = i.hasSource ? 'the project already has source code: the rules describe it and hold every new commit' : 'no source code yet: the rules are the targets the first lines of code start from';
  const approved = i.approval === 'approved' || i.approval === 'waived';
  const cleanup = situation === 'existing-project' ? cleanupItems(i.baseline, i.cfg, i.migrationRows) : [];
  const raw: Omit<JourneyStep, 'state'>[] = [
    { id: 'scan', who: 'agent', label: 'scan the project (rulesmith map, rulesmith baseline)' },
    { id: 'confirm', who: 'owner', label: 'check the commands the gates will run (rulesmith init --confirm, in your terminal)' },
    { id: 'questions', who: 'owner', label: 'answer the questions the code cannot answer', ...(i.openQuestions ? { detail: `${i.openQuestions} open` } : {}) },
    { id: 'rules', who: 'agent', label: 'write the rule files and pass the audit', ...(i.agentTodo ? { detail: `${i.agentTodo} item(s) left` } : {}) },
    { id: 'approve', who: 'owner', label: 'approve the rule set (rulesmith approve, in your terminal)', ...(i.approval === 'changed' ? { detail: 'a rule file changed since the approval' } : {}) },
    ...(situation === 'existing-project' ? [{ id: 'cleanup' as const, who: 'agent' as const, label: 'clean up the existing code, one item per commit (optional)', ...(cleanup.length ? { detail: `${cleanup.length} item(s)` } : {}) }] : []),
  ];
  const doneOf: Record<JourneyStep['id'], boolean> = {
    scan: i.baseline !== null,
    confirm: i.cfg.confirmed,
    // No question asked yet is not "answered": the step is done once a round was answered, or the rules were written without one.
    questions: i.openQuestions === 0 && (i.askedQuestions > 0 || i.agentTodo === 0),
    rules: i.agentTodo === 0,
    approve: approved,
    cleanup: approved && cleanup.length === 0,
  };
  // The next step is the first one not done. Owner steps run alongside the agent's: a later step can be done before an earlier one.
  const firstOpen = raw.find((s) => !doneOf[s.id]);
  const steps: JourneyStep[] = raw.map((s) => ({ ...s, state: doneOf[s.id] ? 'done' : s === firstOpen ? 'now' : 'todo' }));
  return { situation, why, stage: firstOpen?.id ?? 'done', steps, cleanup };
}
