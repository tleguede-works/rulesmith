# ADR-0001: Purpose

## Decision

Rulesmith is a standalone skill that produces a project rule set for coding agents, plus a CLI
that audits it and a read-only reviewer that blocks a commit until the staged change respects it.

It is extracted from Forge's `forge-rules` skill. Forge drives a whole lifecycle (phases, tasks,
slices, plans, migration); Rulesmith keeps only the rules pipeline and the commit gate.

## Why

A rule set is only worth what it costs to keep honest. Two failure modes dominate:

1. the rules drift into prose nobody enforces, and
2. the rules are never read against the change that breaks them.

The skill answers the first (selection from evidence, an audit with thirteen decided checks), the
reviewer answers the second (every changed file read, every finding tied to a rule section, bound to
the exact tree that will be committed).

## Consequences

- No task, phase, plan or migration engine. A project that wants those uses Forge.
- The gate is per repository and per commit, not per tool: the Git hooks and CI do the enforcing,
  the agent hooks only stop an agent from switching them off.
