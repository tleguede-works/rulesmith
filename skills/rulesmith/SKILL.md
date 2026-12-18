---
name: rulesmith
description: Produces the rule set a coding agent follows in a project - the entry file AGENTS.md plus scoped rule files in .rulesmith/rules, built from a template library selected by the detected stack, on any stack. Load it when rulesmith status names the rules step, or when the owner asks for project rules, coding standards for agents, or an audit of existing instruction files.
---

# rulesmith

Produces a rule set an agent follows, not a style guide it skims. The CLI proves every
claim: a failed `rulesmith audit` check is a defect to fix, never a point to discuss.
Sources: [principles](references/principles.md) and the recorded failures in
[postmortems](references/postmortems.md).

## Inputs

- `rulesmith status --json` (the `next` field) and `rulesmith map` (modules, commands).
- The recorded baseline from `rulesmith baseline`.
- The template library under `references/templates/` (read-only).

## Rules of the skill

- **R1 Audit is a command.** Run `rulesmith audit`; fix every failed check; report its output verbatim. Source: postmortems Case 4.
- **R2 Scan first.** Run `rulesmith map` then `rulesmith baseline` before writing any threshold. The scan decides greenfield or ratchet; never ask the owner. Source: [baseline scan](references/baseline-scan.md).
- **R3 Select, never copy.** Select templates with [stack detection](references/stack-detection.md). Record the signal behind each emitted template and the row that excluded each omitted one. Never edit a template during a run.
- **R4 Sourced claims.** Every technology-specific rule names a rung of [documentation sources](references/documentation-sources.md) or a recorded decision. An unsourced claim becomes a question, never a hedged rule.
- **R5 One fact, one place.** A rule lives in one file. Other files cite it as `file.md §Section`.
- **R6 Gates are commands.** A threshold, a command or a banned list is a gate: it names a command with a pass condition (exit 0), or a `gates:` entry the CLI runs on the diff. A gate with neither is prose, and prose is cut first.
- **R7 Preserve in consolidation.** Remove only tutorial prose and exact duplicates, and report `N preserved, M absorbed, K lines cut` with the denominator. Source: postmortems Case 1.
- **R8 No contradiction with code.** Detect the real conventions first ([adoption](references/existing-project-protocol.md)). A rule that contradicts working code is not emitted.
- **R9 No self-reference.** A rule file never names its source template, the kit, or another project's files. Every symbol it names is greppable in the project. Source: postmortems Case 2.
- **R10 A kit limit is reported at once.** A template that was wrong, or a stack with no overlay: record it in `.rulesmith/project/rules-report.md` and open an issue against the skill before continuing.
- **R11 Any stack.** A stack with no tech overlay gets the core and domain tiers plus a technology section built from the project's own commands and cited documentation (`stack-detection.md` §A stack with no template).

## Procedure

1. Run `rulesmith status --json` and follow `next`. Run `rulesmith map`, ask the owner to
   confirm the commands (`rulesmith init --confirm`, in their terminal), then run
   `rulesmith baseline`. Report the gates, the mode and every `absent` to the owner.
   Do not stop while the owner confirms: an owner step runs in parallel with the drafting,
   and the rule set is not done until the files under `.rulesmith/rules/` exist.
2. Pick the situation: bootstrap (no instruction files), consolidation (existing rules),
   adoption (existing code). The adoption protocol is mandatory when code exists.
3. Select templates (R3). Decide which domains are emitted. A core domain is never not-applicable. Domains are emitted by default; omit one only with a recorded signal (`rulesmith domain <name> --status not-applicable|unknown-blocking --reason "<signal>"`), and the audit refuses an omission the project contradicts (`domain-signals`). A domain is marked `covered` only at step 6, once its file is written: the command refuses a missing or empty file.
4. Verify each technology claim against the source ladder (R4).
5. Record every gap the code cannot answer: `rulesmith ask --domain <d> --text "<question>" --options "<a>|<b>" --recommended "<a>"`. Run `rulesmith questions` and put the round to the owner word for word. Record each reply: `rulesmith answer <Qn> --answer "<reply>" --by "<owner name>"`.
6. Draft from the selected templates and [rule file shape](references/rule-file-template.md). Order inside a file is fixed: commands, Definition of done, escalation, task sections, versions and bans, style last. Delete every generator-notes comment on emit. Write `AGENTS.md` (the entry file, at most the ceiling in the facts) and `.rulesmith/rules/<domain>.md`. The entry file carries an index table: one row per rule file, nothing else. After writing each `.rulesmith/rules/<domain>.md`, run `rulesmith domain <domain> --status covered`.
7. Give every ban, threshold and required import a `gates:` entry in the rule file that states it (R6), using the shape in [rule file shape](references/rule-file-template.md) §Gates. A rule with a gate is enforced on every commit; a rule without one is prose the reviewer must judge.
8. End each top-level rule line with its status when the rule came from somewhere: `[deduced: src/file.js:12]` is a rule read from existing code, `[decided: D-004]` is a rule an owner answer produced (the decision file must exist), `[imposed: <standard or contract>]` is a rule someone outside the project requires. `[recommended]` is allowed only under the recommendations heading: a recommendation becomes a rule when the owner accepts it, and its line then takes the status `decided`.
9. Run `rulesmith wire`. It merges the `instructions` key and keeps every other key.
10. Run `rulesmith audit` until every check passes. Then apply Part B of the [audit checklist](references/audit-checklist.md). Never report a judgement item as verified when it was not checked.
11. Run `rulesmith status` until it exits 0. Exit 1 means the agent still has work: fix every `TO FIX` item (`data.agent_todo`), even while owner items are pending. Exit 4 means only a human decision is left (`data.owner_todo`): a domain is unknown-blocking, a question is unanswered, the commands are unconfirmed, or a rule file changed after approval. Never mark a domain not-applicable to make it pass.
12. Tell the owner to run `rulesmith approve --by "<name>"` in their own terminal. The command refuses an agent (exit 4); never run it.
13. Commit the rule set: `git add -A`, then run the reviewer on the staged diff (the rule set is a diff like any other, and the pre-commit gate will ask for it), then `git commit -m "docs(rules): rule set approved"`. This message needs no task id.
14. Read-back test from a cold session: state the build command, the Definition of done, and the rule file for an area (`rulesmith where <area>`). If it fails, fix the wiring and the index before adding content.

## Output schema

- `AGENTS.md` at the project root: commands, Definition of done, priorities, escalation, rule-file index. Nothing names the tool outside its managed block.
- `.rulesmith/rules/<domain>.md` for every domain marked covered, with a `gates:` block wherever the file states a ban, a threshold or a required import.
- Optional `.rulesmith/project/rules-report.md`: the template selection with the signal behind each choice. It is a record, not checked by the CLI.

## Out of scope

- Git hooks and the Definition of done checks: the CLI owns them.
- Session memory: there is no memory subsystem; a finding goes in the report or the postmortems.
- Any target other than OpenCode and Claude Code ([target format](references/target-formats.md)).
- Approving the rule set: it is the owner's.

## Done when

- `rulesmith audit` exits 0.
- `rulesmith status` exits 0.
- The owner ran `rulesmith approve`: `rulesmith status --json` reports `approval: approved`.
- The first commit passed `rulesmith check --staged`.

## Recommendations (non-blocking)

- Ask the owner one round of questions at a time and keep each question answerable in one line.
- Prefer pointing at one canonical example file in the project over pasting a code sample.
- Prefer one gate over three paragraphs: a gate the CLI runs is worth more than a rule the reviewer has to remember.
