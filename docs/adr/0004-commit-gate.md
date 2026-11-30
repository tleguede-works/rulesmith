# ADR-0004: The commit gate

## Decision

Three layers:

1. `.git/hooks/pre-commit` runs `rulesmith check --staged`: the audit must pass, the rule set must be
   approved and unchanged, the gates must pass on the staged diff, and a `clean` review record must
   exist for the exact tree that will be committed.
2. `agents/rules-reviewer.md` reads the bundle from `rulesmith review context --staged`, reads every
   changed file, and submits a verdict the CLI validates (real files, real lines, real rule sections,
   every changed file read).
3. CI runs `rulesmith verify --base <ref>`: the audit, the gates over the range, and a
   `Rulesmith-Reviewed:` trailer on every commit.

Review records are local (`.rulesmith/local/reviews/`, gitignored) because they bind to a tree that
does not exist yet. The durable trace is the commit trailer, written by the `commit-msg` hook.

## Why

- A review that is not bound to a tree is a review of something else: any edit after the review must
  invalidate it.
- A record that is committed cannot bind to its own commit (adding the file changes the tree), hence
  the split between local evidence and a trailer.
- Layer 3 is what makes `--no-verify` visible instead of invisible.

## Limits

A hand-typed trailer is possible. CI re-runs the gates on the range regardless, so the trailer proves
the hooks ran, not that the code is good. The gate protects against a forgotten review, not a
determined forger.
