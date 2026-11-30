---
description: Run the Rulesmith CLI for the project rule set (audit, status, review, check, doctor).
argument-hint: "[init|audit|status|review|check|doctor]"
allowed-tools: Bash, Read, Grep, Glob
---

# /rulesmith

Run the Rulesmith CLI in the current project and report its output.

Resolve the CLI once:

- `rulesmith` on `PATH`, or
- the path recorded in `.rulesmith/local/cli` (`node "$(cat .rulesmith/local/cli)"`).

Then run `$ARGUMENTS`, or `status` when no argument is given, with `--json` and render the
result for the owner: the title, what passed or failed, and the `next` command. Quote
failures verbatim; do not summarise a failed check into a success.

Never run `approve` or `waive`: they are the owner's, in their own terminal, and they
refuse a non-interactive stdin on purpose. When the CLI exits 4, say which human step is
needed and stop.
