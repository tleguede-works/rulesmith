# ADR-0003: Rule format — prose first, an optional gates block

## Decision

A rule is a sentence in a markdown file under `.rulesmith/rules/`. A ban, a threshold or a required
import may also carry a `gates:` entry in a fenced `yaml` block:

```yaml
gates:
  - id: no-any
    rule: coding-standards.md §Types
    on: "src/**/*.ts"
    forbid: ': any'
```

Five kinds exist: `forbid`, `forbid-import`, `require-import`, `max-lines`, `no-files`.

## Why

Prose is what a human reads and what a reviewer judges; a gate is what a commit can prove. Without a
gate, "no `any`" is a wish. With only gates, everything a script cannot express disappears.

The `rule:` field is mandatory: a gate that points at no section is a rule nobody can trace, and the
audit refuses it (`gates-resolve`).

## Consequences

- The rule file stays readable: the gate block is at the end, and the prose section remains the source.
- A rule that needs judgement stays prose; the reviewer is asked to judge it, not the gate.
- A gate runs on the added lines of a diff, so an existing violation is not reported forever.
