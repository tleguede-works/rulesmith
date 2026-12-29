---
description: Rulesmith - with no argument, a guided session for the project rules; with a command (audit, status, review, check, doctor), run it and report.
argument-hint: "[audit|status|review|check|doctor]"
allowed-tools: Bash, Read, Grep, Glob
---

# /rulesmith

With no argument, or with words rather than a command ("help me set this up", "clean up the
old code"), load the `rulesmith` skill and run its guided session (the skill's "Guided session"
section): the owner may not know Rulesmith.

With a command, run the Rulesmith CLI in the current project and report its output.

Resolve the CLI once:

- `rulesmith` on `PATH`, or
- the path recorded in `.rulesmith/local/cli` (`node "$(cat .rulesmith/local/cli)"`).

Then run `$ARGUMENTS` with `--json` and render the result for the owner: the title, what
passed or failed, and the `next` command. Quote failures verbatim; do not summarise a failed
check into a success.

Never run `approve` or `waive`: they are the owner's, in their own terminal, and they
refuse a non-interactive stdin on purpose. When the CLI exits 4, say which human step is
needed and stop.
