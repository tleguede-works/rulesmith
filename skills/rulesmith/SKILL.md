---
name: rulesmith
description: Produces the rule set a coding agent follows in a project - the entry file AGENTS.md plus scoped rule files in .rulesmith/rules, filled from a template library selected by the detected stack, on any stack. Load it when rulesmith status names the rules step; when the owner types /rulesmith or just "rulesmith", asks to be guided, or asks for project rules, coding standards for agents, or an audit of existing instruction files; or when they ask to clean up existing code against the approved rules.
---

# rulesmith

Produces a rule set an agent follows, not a style guide it skims. The rules themselves
already exist: every file under [`templates/`](templates/) is a finished rule file with
holes. This skill selects the templates the project needs, copies them, fills the holes
from the project's own code and decisions, and proves the result with the CLI. A failed
`rulesmith audit` check is a defect to fix, never a point to discuss.

Read [principles](references/principles.md) once per session before drafting, and
[postmortems](references/postmortems.md) before a consolidation or a port.

## Rules of the skill

- **R1 Audit is a command.** Run `rulesmith audit`; fix every failed check; report its output verbatim. Source: postmortems Case 4.
- **R2 Scan first.** Run `rulesmith map` then `rulesmith baseline` before writing any threshold. The scan decides greenfield or ratchet; never ask the owner. Source: [baseline scan](references/baseline-scan.md).
- **R3 The template is the source.** Select templates with [stack detection](references/stack-detection.md), then copy each selected file and fill it (Step 4). Never rewrite, reorder or paraphrase a template's rules: the wording and the order are the result of the failures in the postmortems. Record the signal behind each emitted template and the row that excluded each omitted one in the report. Never edit a template during a run.
- **R4 Sourced claims.** Every technology-specific rule names a rung of [documentation sources](references/documentation-sources.md) or a recorded decision. An unsourced claim becomes a question, never a hedged rule.
- **R5 One fact, one place.** A rule lives in one file. Other files cite it as `file.md §Section`.
- **R6 Gates are commands.** A threshold, a command or a banned list is a gate: it names a command with a pass condition (exit 0), or a `gates:` entry the CLI runs on the diff. A gate with neither is prose, and prose is cut first.
- **R7 Preserve in consolidation.** Remove only tutorial prose and exact duplicates, and report `N preserved, M absorbed, K lines cut` with the denominator. Source: postmortems Case 1.
- **R8 No contradiction with code.** Detect the real conventions first ([adoption](references/existing-project-protocol.md)). A rule that contradicts working code is not emitted.
- **R9 No self-reference.** A rule file never names its source template, the kit, or another project's files. Provenance goes in the report. Every symbol a rule names is greppable in the project. Source: postmortems Case 2.
- **R10 A kit limit is reported at once.** A template that was wrong, or a stack with no overlay: record it in `.rulesmith/project/rules-report.md` and open an issue against the skill before continuing. The fix goes in the template, which is what the next project copies.
- **R11 Any stack.** A stack with no tech overlay gets the core and domain tiers plus a technology section built from the project's own commands and cited documentation (`stack-detection.md` §A stack with no template), in the shape of [rule file template](references/rule-file-template.md).

Rule files are written in the project language (`language` in `.rulesmith/config.yaml`); the templates stay in English and are translated as they are filled, never summarised.

## Procedure

**Guided session.** When an owner is in the session, take them along. This holds whenever
the skill loads with no instruction, or with plain words instead of a command. The owner
may not know Rulesmith at all. Follow [guided session](references/guided-session.md):

1. Before any other command, say where the project stands from `rulesmith status --json` → `data.journey`.
2. Settle the goal once: rules for new code only, or rules plus a plan for the old code.
3. Explain each command the owner has to run in their own terminal.
4. Ask questions through the tool's question tool.
5. Close with what the next commit goes through.

The same file holds the **clean-up** of existing code once the rules are approved. A run
nobody watches follows the steps below as written.

**Finding the CLI.** Use `rulesmith` when it is on PATH. Otherwise read
`.rulesmith/local/cli` at the project root: it holds the absolute path of the CLI that
`init` and `sync` ran from, and every command below runs as `node "<that path>" <command>`.
If neither exists, stop and ask the owner to install it (`npm i -g @tleguede-works/rulesmith`,
which also runs `rulesmith setup`). Never search the npm install directory for the CLI or
the kit: this skill's own folder holds the templates and references. Read nothing outside the
project and this skill's folder: the CLI's source, other folders on the machine and other
projects are not inputs. What a check expects is in its output (`--json`, `rulesmith help <command>`).
Run `rulesmith status --json` first and follow `next`. An owner step (`init --confirm`,
a question, the approval) runs in parallel with the drafting: never stop the procedure to
wait for it. The rule set is not done until every file under `.rulesmith/rules/` exists.

### Step 0b — Scan, and let the scan decide

Run `rulesmith map`, ask the owner to confirm the commands (`rulesmith init --confirm`, in
their terminal), then run `rulesmith baseline`. Report the gates, the mode and every
`absent` to the owner in the six-line form of [baseline scan](references/baseline-scan.md).
"The command is not installed" is a result: record it as `absent`; never write a number
no command produced.

### Step 1 — Probe, then ask

The stack comes from the scan. Ask only what the code cannot answer: the git strategy,
the structural choices `stack-detection.md` marks as decided, the monorepo scope. Record
each gap with `rulesmith ask --domain <d> --text "<question>" --options "<a>|<b>" --recommended "<a>"`,
run `rulesmith questions`, and put the round to the owner word for word. Record each reply
with `rulesmith answer <Qn> --answer "<reply>" --by "<owner name>"`: the CLI marks it as relayed by
you and `approve` shows it to the owner, so record the reply word for word, never your reading
of it. Never answer for the owner: a question nobody replied to stays open. With `answers: human` in the config, the owner types the answer in a terminal. Keep drafting the
domains the questions do not touch.

### Step 2 — Verify against real sources

Check each technology claim of the selected overlays against the source ladder (R4). A
claim the current documentation contradicts is a kit limit (R10).

### Step 3 — Choose the mode

| Situation | Mode | Protocol |
|---|---|---|
| No `AGENTS.md`, `CLAUDE.md` or other instruction file | **Bootstrap** | Steps 4 to 6 as written |
| Instruction files exist | **Consolidation** | Step 4 runs the absorb check (Step 4b) and Step 5 the content-preservation count (Step 5b) |
| Code exists | **Adoption** (mandatory, combined with either mode above) | [existing-project-protocol](references/existing-project-protocol.md): conventions read from the code with `file:line` evidence before any rule is filled |

Select the templates now (R3): the core tier always, each domain template the code
signals, the tech overlay and its variants for the detected stack. A domain is emitted by
default; omit one only with a recorded signal:
`rulesmith domain <name> --status not-applicable|unknown-blocking --reason "<signal>"`.
A core domain is never not-applicable, and the audit refuses an omission the project
contradicts (`domain-signals`).

### Step 4 — Draft: copy each template, fill it

For every selected template, `templates/<tier>/<name>.md` becomes
`.rulesmith/rules/<name>.md` (the entry file template becomes `AGENTS.md`):

1. **Read the `GENERATOR NOTES` block before anything else**, the template's and every
   overlay's, in full. It is the only place that says: the signal that selects the template
   (`Detection`), what it owns and what it leaves to another file (`Owns` / `Does not own`:
   a reference to a file the project will not have is rewritten or dropped), the standards and
   versions to re-verify against the installed stack, the conditional sections, and any
   declaration the emitted file has to carry (an overlay's status). Then write one line per
   template in the report: `notes: <file>.md — <what the notes changed in this file>`.
   The `template-coverage` check refuses a rule file whose template has notes and no such line.
2. **Copy the file as it is.** Keep its sections, their order and their wording. The
   order is already the priority order; a template is never re-cut into another shape.
   Then **delete the `GENERATOR NOTES` block** and the `# Template · …` / `# Overlay · …`
   title line (`# Variant · …` for a variant). A rule that needs its reason to be applied
   keeps that reason in one clause on the rule itself.
3. **Fill every `{{…}}` hole** from the project: a path, a command, a symbol read in the
   code (`[deduced: file:line]`), or an owner answer (`[decided: D-NNN]`). A hole the code
   cannot fill is a question (Step 1), never a guess and never left in place.
4. **Delete a conditional section that does not apply** (`<!-- tech:web -->`,
   `<!-- tech:mobile -->`, "only where…" comments), then delete the comment itself.
   Deleting a section is allowed; rewriting one is not. Any other section the project
   truly has no use for stays out only with a line in the report:
   `omitted: <file>.md §<Section heading> — <reason>`. The `template-coverage` check
   compares every rule file with its template and refuses a section that vanished
   without that line, or a heading left with nothing under it. Each reason says why
   that section does not apply to this project, in at least three words; the same
   reason on more than two sections of a file is refused; and a file may omit at most
   half of its template's required sections. A file that needs more is not a copy of
   that template: keep the sections, or ask the owner to approve it under
   `exceptions.omissions` (a file and a reason, part of the approved rule set).
5. **Merge the overlay into its host file** at the section the overlay names; an overlay
   adds rules, it does not replace the host's. Record `overlay: <name> — <where it was
   merged>` in the report. `template-coverage` requires that line for every overlay whose
   signal the project carries (`src/facts/overlay-signals.yaml`, the table in
   `stack-detection.md`), and a heading of that overlay in a rule file. An overlay that
   does not apply to a module is recorded as `no overlay: <name> — <reason>`.
6. **Give every ban, threshold and required import a `gates:` entry** in the file that
   states it (R6), with the syntax in [rule file template](references/rule-file-template.md)
   §The Gates block. Each gate has a `fix:` that tells the blocked agent what to change. A
   ban row whose "Enforced by" is `review` is one a reviewer must remember: give it a gate
   when a regex or an import can express it (`rulesmith audit` prints the share).
   List the project's one-way doors in `workflow.md` §One-Way Doors and propose the
   `one_way_doors.add` entries in the report: the owner writes them in `config.yaml`.
7. **End each rule that came from somewhere with its status**: `[deduced: src/file.js:12]`,
   `[decided: D-004]` (the decision file exists), `[imposed: <standard or contract>]`.
   `[recommended]` is allowed only under the recommendations heading. The audit reads
   the line a `deduced` tag cites: it holds code (not a brace or a blank line) and shares
   a word with the rule, within two lines. `imposed` names who imposes it ("common
   sense" and "best practice" name no one). Numbered rules carry tags like bullets.
8. **Write `AGENTS.md`** from `templates/core/entry-file.md`, with an index table: one row
   per rule file, nothing else.
9. **Scope a rule file to its files when they can be named by a glob**, with a `paths:` front
   matter (`paths: ["**/migrations/**", "**/*.sql"]`): it then loads when the agent works on one of
   those files, not in every session, in Claude Code and in OpenCode alike (`rulesmith sync` wires
   both). Scope only the files the table in [rule file template](references/rule-file-template.md)
   §Path-scoped rule files allows; a core file, `AGENTS.md` and a cross-cutting domain stay unscoped.
   The index row of a scoped file stays: the entry file is how an agent learns the rule exists. The
   audit refuses a `paths:` that matches no file of the project.
10. **After writing each rule file, mark its domain:** `rulesmith domain <name> --status covered`.
   The command refuses a missing or empty file.

Only a concern with no template at all is written from scratch, in the skeleton of
[rule file template](references/rule-file-template.md) §The skeleton (R11).

#### Step 4b — After every absorb (consolidation)

Before moving to the next file, while the source is still open: list every discrete rule
in the source, confirm each appears in the target at comparable depth, and treat a drop in
the rule count as a loss, not a condensation. The three operations (absorb, reference,
never delete-and-mention) are in [audit checklist](references/audit-checklist.md).

### Step 5 — Audit

Run `rulesmith wire` (it merges the `instructions` key and keeps every other key), then
`rulesmith audit` until every check passes. Then apply Part B of the
[audit checklist](references/audit-checklist.md). Never report a judgement item as
verified when it was not checked.

#### Step 5b — Content preservation (consolidation)

Report `N rules preserved, M absorbed with cross-references, K lines of tutorial prose cut
(listed)`, with the denominator counted before drafting. If you cannot state the numbers,
you have not checked.

### Step 6 — Approve, commit, read back

1. Run `rulesmith status` until it exits 0. Exit 1 means the agent still has work: fix
   every `TO FIX` item (`data.agent_todo`), even while owner items are pending. Exit 4
   means only a human decision is left (`data.owner_todo`). Never mark a domain
   not-applicable to make it pass.
2. Tell the owner to run `rulesmith approve --by "<name>"` in their own terminal. The
   command refuses an agent (exit 4); never run it.
3. Commit the rule set: `git add -A`, run the reviewer on the staged diff, then
   `git commit -m "docs(rules): rule set approved"`. When the CI runs `rulesmith verify --signers`,
   the commit that carries `.rulesmith/project/rules.lock` is the owner's, signed with
   `git commit -S` in their own terminal: never sign it, and never commit the lock yourself.
4. Read-back test from a cold session: state the build command, the Definition of done,
   and the rule file for an area (`rulesmith where <area>`). In adoption mode, also state
   the project's own pattern for one area; an answer that describes the template instead
   of the project means the holes were filled from the template, not from the code. If
   the test fails, fix the wiring and the index before adding content.

## Reference map

| Need | File |
|---|---|
| Why the rules are shaped this way | [principles](references/principles.md), [research summary](references/research-summary.md) |
| The rules themselves, to copy and fill | [`templates/core/`](templates/core/) (always), [`templates/domain/`](templates/domain/) (by signal), [`templates/tech/`](templates/tech/) and [`templates/tech/variants/`](templates/tech/variants/) (by stack) |
| Which templates a stack selects | [stack detection](references/stack-detection.md) |
| Scan and mode (Step 0b) | [baseline scan](references/baseline-scan.md) |
| Quality gates, SonarQube dimensions, indicators | [sonar mapping](references/sonar-mapping.md) |
| Taking the owner along; the three situations; the clean-up of existing code | [guided session](references/guided-session.md) |
| Existing code or rules (Step 3) | [existing project protocol](references/existing-project-protocol.md) |
| Source ladder (R4, Step 2) | [documentation sources](references/documentation-sources.md) |
| Monorepo | [monorepo strategy](references/monorepo-strategy.md) |
| Architecture choices after the selection | [architecture decision guide](references/architecture-decision-guide.md) |
| A concern with no template; the `gates:` syntax | [rule file template](references/rule-file-template.md) |
| Audit, judgement half, consolidation counts | [audit checklist](references/audit-checklist.md) |
| Where the rule files are loaded | [target formats](references/target-formats.md) |
| Past failures, read when consolidating or porting | [postmortems](references/postmortems.md) |

## Output schema

- `AGENTS.md` at the project root: commands, Definition of done, priorities, escalation, rule-file index. Nothing names the tool outside its managed block.
- `.rulesmith/rules/<domain>.md` for every domain marked covered: the filled template, with a `gates:` block wherever the file states a ban, a threshold or a required import.
- `.rulesmith/project/rules-report.md`: the template selection with the signal behind each choice, the row that excluded each omitted template, the provenance of every adapted section, one `notes:` line per template saying what its generator notes changed, one `omitted:` line per template section left out, one `overlay: <name> — <how it was merged>` or `no overlay: <name> — <reason>` line per technology overlay the stack calls for, and the kit limits found (R3, R9, R10).

## Out of scope

- Git hooks and the Definition of done checks: the CLI owns them.
- Session memory: there is no memory subsystem; a finding goes in the report or the postmortems.
- Any target other than OpenCode and Claude Code ([target formats](references/target-formats.md)).
- Approving the rule set: it is the owner's.

## Done when

- Every selected template has its file under `.rulesmith/rules/`, filled, with no hole left.
- `rulesmith audit` exits 0.
- `rulesmith status` exits 0.
- The owner ran `rulesmith approve`: `rulesmith status --json` reports `approval: approved`.
- The first commit passed `rulesmith check --staged`.

## Recommendations (non-blocking)

- Ask the owner one round of questions at a time and keep each question answerable in one line.
- Prefer pointing at one canonical example file in the project over pasting a code sample.
- Prefer one gate over three paragraphs: a gate the CLI runs is worth more than a rule the reviewer has to remember.
