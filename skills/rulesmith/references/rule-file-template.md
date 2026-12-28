# Rule File Template

**This file is the fallback, not the source.** The rules live in `templates/`:
each one is a finished rule file that is copied and filled (`SKILL.md` §Step 4),
keeping its own sections, order and wording. Use this file for three things only:

1. **A concern with no template** (R11): write the file in the skeleton below, in
   the order given — it is a priority order, not a style preference: an agent
   needs to know how to build before it needs to know how to format.
2. **The `gates:` syntax** (§The Gates block), for every file, template or not.
3. **Reading a template's conditional sections** (§The tagging convention) and
   its notes (§The Generator Notes contract).
4. **Scoping a rule file to the files it governs** (§Path-scoped rule files).

Never re-cut a filled template into this skeleton.

## The tagging convention

**A conditional section carries a tag** saying when it applies. When filling a
template, keep the tagged sections that match the detected stack, delete the
rest, and delete the tag itself: an emitted rule file carries no tags. Do not add
tags to a template's untagged sections.

```markdown
<!-- universal -->
## Applies in every project

<!-- tech:react-native-expo -->
## Applies to React Native / Expo

<!-- tech:web, tech:mobile -->
## Keyboard Operation
```

| Tag | Kept when |
|---|---|
| `universal` | Always |
| `tech:<stack>` | That overlay was selected by `stack-detection.md` |
| `tech:web` / `tech:mobile` | The project has that input model |
| `<condition>` | The stated condition holds for this project |

**Why this exists.** The same rule expressed for two platforms is one rule with
two expressions, and splitting it into two files produces two near-identical
files that drift. The clearest case is keyboard operation: tab order and focus
return on the web, field chaining and the focused field sitting under the
keyboard on mobile. One section, two tagged subsections, one rule.

**A section with no tag is `universal`.** When the kit itself gains a
platform-specific section, tag it in the template.

### This is the mechanism that makes a stack reusable, not rebuilt

**Porting a pattern means taking a *section*, not inventing a file.**

The failure this prevents was measured: a React Native project was given a
Flutter-derived rule set, and the parts that were genuinely portable were
rewritten from scratch — losing the nuance that came from years of use — while
the parts that were genuinely Flutter-specific travelled along and had to be
corrected by hand.

| The situation | What to do |
|---|---|
| A section applies to this project too | **Keep it, retag it.** Change `tech:flutter-dart` → `tech:react-native-expo`, re-derive the examples, keep the rules |
| A section applies with one change | **Keep the section, change the platform branch** — the web/mobile tag above |
| A section names a Flutter-only mechanism | **Delete the section.** Do not port it "in spirit" |

**Re-derive the examples, not the rules.** A rule carries a concrete trigger; an
example carries a symbol from the source stack. `postmortems.md` Case 2's
addendum is exactly this: the contaminating word in a correctly-adapted rule is
almost always an example, not the rule around it.

**Record the provenance in the report, never in the emitted file.** Which
template and which branch a section came from goes in
`.rulesmith/project/rules-report.md`. A rule file never names its source
template (R9); the audit refuses `adapted from` and a leftover
`GENERATOR NOTES` block.

**A tagged section is still audited by the emitted set, not by the template.**
Tagging decides what survives; `audit-checklist.md` decides whether what
survived is right for *this* project. A rule carried across platforms and not
re-checked is contamination with a paper trail.

## The skeleton

Delete any section genuinely not applicable. **Never leave a section with
placeholder text or a vague heading** — an empty section is worse than no section,
because it reads as covered.

```markdown
# <Domain> Rules

## Commands
<Exact invocations relevant to this domain. Literal commands, not descriptions.>
- Install: `...`
- Lint: `...`
- Test: `...`
- Build: `...`

## Definition of Done
A change in this domain is complete when ALL of:
1. `<command>` exits 0
2. `<command>` exits 0
3. <any manual check specific to this domain>

## When Blocked
- If <specific failure> after 2 attempts: stop, report <exactly what to show>
- Never: <destructive shortcuts banned for this domain>

## When Writing <Domain>
- <task-scoped, checkable instruction>
- <task-scoped, checkable instruction>

## When Reviewing <Domain>
- <checkable review criterion, with the command that verifies it>

## Versions & Banned Patterns
- <Library/framework>: <exact version>
- Do NOT use:
  - `<banned API or pattern>` — <one-line reason>

## Canonical Example
- For <pattern X>, follow `<path/to/file.ext>` — do not paste the code here.

## Style
- <rule> — verified by `<lint command / rule ID>`
```

## Path-scoped rule files

A rule file loads in every session unless its front matter scopes it. With `paths:`, it
loads when the agent reads or writes a file one of the globs matches, and stays out of the
context otherwise:

```markdown
---
paths:
  - "**/migrations/**"
  - "prisma/schema.prisma"
---
# Database Migrations
```

`rulesmith sync` carries the scope to each tool: Claude Code gets a copy in
`.claude/rules/rulesmith-<name>.md` with the same `paths:` (and no `@` import in
`CLAUDE.md`); OpenCode lists only the unscoped files in `instructions`, and its
`rulesmith-rules` plugin adds a scoped file to the session from the first matching file.
The source stays here: edit it, never the copies.

**Why scope at all.** A model follows each instruction less well the more unrelated
instructions it holds at once. The migration rules do nothing while a React component is
edited; scoped, they are there when a migration is.

**What may be scoped**, and with what globs (the project's own paths, read in the code):

| Rule file | Scope | Example globs |
|---|---|---|
| `database-migrations.md` | the migrations and the schema | `**/migrations/**`, `prisma/schema.prisma`, `**/*.sql` |
| `ui-components.md`, `design-system.md`, `accessibility.md`, `forms.md` | the UI source | `src/components/**`, `apps/web/**` |
| `i18n.md` | the UI source and the message catalogues | `apps/web/**`, `**/locales/**` |
| `api-design.md`, `error-codes.md` | the API layer | `src/api/**`, `apps/api/**` |
| `testing.md` | the tests | `**/*.test.*`, `**/*.spec.*`, `tests/**` |
| `cli-design.md` | the command-line entry and its commands | `bin/**`, `cli/**` |
| `messaging-and-jobs.md` | the workers and the queues | `src/jobs/**`, `apps/worker/**` |
| `delivery-and-infrastructure.md` | build and deploy files | `Dockerfile*`, `.github/workflows/**`, `infra/**` |
| a technology file of one module in a monorepo | that module | `apps/mobile/**` |

**What is never scoped:** `AGENTS.md`, the core files (`workflow.md`, `git-workflow.md`,
`coding-standards.md`, `architecture.md`, `security.md`, `quality-gates.md`,
`code-review.md`), and the cross-cutting domains (`personal-data.md`,
`dependency-security.md`, `observability.md`, `data-and-state.md`, `ai-features.md`,
`documentation.md`, `external-system-contracts.md`, `performance.md`,
`errors-and-loading-states.md`). They hold what an agent needs **before** it chooses
which files to touch: where code goes, what is banned, how a change is finished.

- **A scope is not a gate.** A `gates:` entry runs on every commit whatever is loaded;
  scoping a file changes what the agent reads, never what the hooks check.
- **A glob that matches nothing is a rule that never loads**, with nothing to say so. The
  audit refuses one; widen it, or remove `paths:`.
- **Too narrow is worse than unscoped.** When in doubt between two globs, take the wider
  one: a rule loaded once too often costs context, a rule missing costs a defect.

## The Gates block

A gate is what makes a prose rule executable: `rulesmith check --staged` runs every gate
whose `on` matches a staged file, on every commit. Five kinds exist, and a rule file may
carry any number of gates.

````markdown
## Gates
```yaml
gates:
  - id: no-any
    rule: coding-standards.md §Types
    on: "src/**/*.{ts,tsx,mts,cts}"
    forbid: '(:|\bas|<)\s*any\b'
    fix: type the value, or take unknown and narrow it at the boundary
  - id: file-size
    rule: coding-standards.md §Size
    on: "src/**/*.ts"
    max-lines: 200
    severity: warn
    reason: existing files over the limit are split over time
    fix: split the file along a responsibility it holds
```
````

| Kind | Applies to | Passes when |
|---|---|---|
| `forbid` | the added lines of matching files | the regex finds no match |
| `forbid-import` | the added lines, in `import`, `require`, `from` and `use` statements | the module is not imported (exact name, or `name/…`) |
| `require-import` | the whole staged file | at least one import of the module |
| `max-lines` | the whole staged file | the line count is at most the number |
| `no-files` | the staged file list | no path matches `on` |

- `severity: blocking` (the default) fails the commit; `severity: warn` prints and
  passes, unless `rulesmith check --strict` runs. A `warn` gate carries a `reason:` of at
  least 3 words, and a rule set with no gate at all fails the audit.
- `fix:` is what a blocked agent reads: what to change to repair the cause, in at least 3
  words ("type the value, or take unknown and narrow it"), never "do not do this". Write it
  as the instruction you would give in review; an agent that only sees the regex patches the
  symptom (a cast, a rename, a suppression). The audit refuses a gate without it.
- `rule:` must name a section that exists in the rule set. The audit (`gates-resolve`)
  refuses a gate that points at nothing, a duplicate id, an invalid glob, or a regex that
  does not compile.
- A gate reads the added lines one at a time (an import split over two lines is read as one). Write the glob for every
  extension of the language (`{ts,tsx,mts,cts}`) and the regex for every form of the thing (`: any`, `as any`, `<any>`).
- A gate is not a substitute for the sentence that states the rule: the sentence is what
  a human reads, the gate is what the commit runs.
- Do not invent a gate for a rule that needs judgement. Those stay prose, and the
  reviewer judges them.


## The Generator Notes contract

Every template opens with a `GENERATOR NOTES` block, marked *delete this block in
the emitted file*. **This is the single most important convention in this
library, and it has a failure mode worth stating explicitly.**

The notes hold the reasoning: why a rule is shaped the way it is, which failure
mode it prevents, where the rule came from, and what happens if it is dropped.
**All of it is discarded on emit.** The emitted file gets the rule and nothing
else.

That is correct for *derivation* — an agent needs to obey the rule, not
reconstruct why it exists. It is wrong for *application* — a rule whose
reasoning has been thrown away cannot be extended to a case the template didn't
anticipate, and a rule set nobody can reason about is a rule set nobody
maintains. That decay is one of the failure modes this skill exists to prevent.

**So: the rule must carry its own why, in one clause, on the rule itself.**

| Belongs in the notes (deleted) | Belongs on the rule (kept) |
|---|---|
| Why this template consolidates what it consolidates | The one clause that changes how the rule is applied at a boundary |
| Which source project a rule came from | The concrete trigger condition |
| The defect that motivated a correction | Why the obvious alternative is wrong, when the agent would otherwise reach for it |
| How to fill the template | Nothing — that's instruction, not rule |
| What a previous version got wrong | Nothing — that's history |

**The test:** after the notes are deleted, could an agent apply this rule to a
case the template didn't anticipate? If not, the missing clause belongs on the
rule.

Concretely, in a template: a note reading *"Most agents place this here, which
puts it in the first paint; the audited project moved it because that was the
measured cost"* should produce a rule reading *"place it after the first paint —
placing it earlier was the measured cost in the audited project"*.

## What NOT to fill in

- **No prose explaining *why* a convention exists** in a paragraph. That belongs
  in human-facing docs — a README, an ADR. If the "why" matters to a judgement
  call the agent will need to make, compress it into one clause attached to the
  rule.
- **No adjectives without a check attached** — "carefully", "cleanly",
  "robustly", "gracefully", "where appropriate", "as needed". No command, no
  concrete trigger, cut it or give it one.
- **No long code samples.** Reference a file. Pasted code goes stale silently; a
  file reference stays current.
- **No unranked list of things that could conflict.** If two items pull in
  different directions, label them.
- **No countable claim about a tool-generated file.** Cite a lint rule's *name*,
  never a count — counts drift on the next dependency bump and are false the
  moment they're written.
- **No reference to anything the reader can't reach** — not a template, not a
  profile, not a file that doesn't exist, not a symbol from another codebase
  (`postmortems.md` Case 2 and its addendum).

## What NOT to cut

Before removing anything in a rewrite or a merge, apply the "would the agent
violate this?" test from `principles.md` Principle 1. Don't re-derive the test here; it
lives in one place.

The one thing worth restating locally, because it's specific to drafting and
merging: **if you're merging this file's content into another, every rule that
passes the test must survive at comparable depth** — a full sentence or an
enforcing command, not a passing mention. A single bullet replacing a 100-line
file is a structural change wearing a success's clothing.

## What a template must never contain

Templates are copied into every project that selects them. Three categories are
therefore forbidden outright, regardless of how well-written they are:

| Forbidden | Why | Where it belongs instead |
|---|---|---|
| **Project-specific values** — a colour, a font, a token list, a domain name, a company | Wrong in every project that isn't that one, and confidently so | The project. `design-system.md` *references* the contract; it never restates it |
| **A count** — "44 lint rules", "13 files", "3 variants" | False the moment anything is added, and nobody re-checks it | Nothing. State the rule names |
| **A hedged rule** — "probably X, but verify" | Carries a rule's authority with a guess's reliability; the agent acts on it | A question, a proposed ADR, or an unconfirmed finding |

And one more, which is the failure mode of *this* library specifically: **a
template may not name another template or a source profile.** The rules must
stand alone in the project they land in.
