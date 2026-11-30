# Architecture Decision Guide

The structural decisions — how many files, split how, what loads when. Format
and destination questions are in `target-formats.md`; template selection is in
`stack-detection.md`; adopting an existing project's conventions is in
`existing-project-protocol.md`.

## 1. Which files does this project get?

**Not a free choice — a lookup.** Run the detection probe in
`stack-detection.md` and use the set it returns. Every emitted file records the
signal that triggered it; every omitted one records the reason.

The reason this decision is a lookup rather than a judgement: an agent reading a
manifest forms an impression of the stack, selects from the impression, and gets
it subtly wrong. A lookup produces the same set for the same repository, every
time, and produces a justification for each inclusion.

**This guide governs what happens after the selection** — the shape of what came
back.

## 2. One file per concern, and the absorb/reference rule

The default is **one file per coherent concern** — "the data rules", "the
accessibility rules" — not one per file type, not one per individual technology.
If two technologies are always used together, they're one file.

- **Merge** when a file would be under ~100 lines and is closely related to a
  neighbour. **Merge means absorb at full depth**, not summarise into a bullet.
  Run the verification immediately: list the source's discrete rules, confirm
  each survives in the target. A 100-line file becoming five lines is not a
  merge, it's undocumented deletion (`postmortems.md` Case 1).
- **Split** when a file approaches ~400–500 lines. That's usually the point where
  it's doing two jobs.
- **Reference, don't repeat.** Where a fact is stated in the canonical file,
  every other file cites it **by section**, not by file name. A file-level
  reference breaks when the file is split; a section reference survives it.

**There is a hard ceiling on merging: don't create a second layer that restates
in condensed form what a file already says in full.** A file with a "Rules"
summary section duplicating its own body is intra-file redundancy, and it's
invisible to any cross-file check (`postmortems.md` Case 4).

## 3. One canonical location per fact, and it must be findable

Cross-cutting rules live in exactly one file. Two things make that work:

- **The canonical file states it in full.** Not a pointer to where it might be.
- **Everything else references it by section.**

**A fact stated in two places with different wording is the dominant real-world
failure mode** — not a bad individual rule, but the same rule drifting until the
two versions quietly disagree. And it's a specific risk here: several source
projects each had a section literally labelled "canonical — do not restate it",
which was then restated in three other files. A label is not a mechanism.

**Two files stating different thresholds for the same thing** — file size, list
length, staleness, coverage — is the same defect wearing plausible clothes. Both
numbers are individually reasonable, which is exactly why nothing flags them.

## 4. There are no activation modes: the limit is per file

OpenCode loads every file matched by the `instructions` glob in every session,
and `AGENTS.md` with them. A file cannot be loaded "only when relevant", so
splitting a file lowers no total. The enforced limit is per file; the levers that work:

1. **Keep trigger-based content out of always-loaded files.** A section that
   applies only when a diff touches authentication is paid for in every session.
2. **Compress the framing before the rule.** A rule loses its justification
   clause before it loses its threshold, its command or its ban.
3. **Cut tutorial prose first**, whole rules last. The per-file ceilings are in the
   facts and checked by `rulesmith audit` (`budget`), which also reports the
   total.

**A rule is not essential because it matters.** It earns space only if the agent
could violate it. This is the largest context-budget lever in the system and the
most commonly got wrong.

## 5. Monorepos

One rules directory at the root; module rules in `<module>-<domain>.md`; deltas
only; the root states what is universal (`stack-detection.md` §Monorepos).

## 6. Where living learnings live

There is no memory subsystem. A correction goes in the rule file it belongs to,
as a contrast (what went wrong, what is right), and the rule line carries
`[decided: D-NNN]` when an owner answer produced it. A correction with no rule
file to land in is a question, not a diary entry.

**The promotion path is stated in both directions:** how a correction becomes a
rule in a rule file, and how a finding in the external-contracts file becomes a
rule. A learning log with no promotion path is a diary (`postmortems.md` Case
3), and a path with no caller never runs (`postmortems.md` Case 5). The
`rulesmith status` command reports an open question until the owner answers it.

## 7. Final sanity pass

Before calling the architecture done:

- [ ] Every emitted file has a recorded selection signal; every omitted one, a
      recorded reason.
- [ ] No fact in two places. Every cross-reference names a section, and resolves
      to **one** owner — a reference that points at a rule which points back is
      a rule with no home.
- [ ] No two files with different thresholds for the same thing.
- [ ] No file containing a second, condensed restatement of its own content.
- [ ] **Every file is within its per-file ceiling, and the total is known.** The
      audit measures both; the total is a cost, not a gate. The read-back test
      cannot see an oversized file, so measure it.
- [ ] Activation modes match real scope.
- [ ] Monorepo children carry deltas only.
- [ ] Every emitted file is referenced from the index; every index row points at
      a file that exists.
- [ ] The target's wiring file exists, parses, and points at files that are
      there (`target-formats.md`).
- [ ] Every file traces to the ordering above. Nothing skips to style.
