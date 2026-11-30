# ADR-0002: Runtime

## Decision

TypeScript on Node ≥ 22.6, zero runtime dependencies, `tsc` for the build, `node --test` for the
tests. The build output (`dist/`) is committed.

## Why

- The rules pipeline is already written in TypeScript and its mutation tests are the proof that the
  audit works; a rewrite would lose that.
- Zero runtime dependencies means the plugin installs with nothing to fetch, and the bundle is
  auditable in one pass.
- `dist/` is committed because a Claude Code plugin installs from a Git checkout with no build step.
  CI fails when `dist/` drifts from `cli/`.

## Consequences

- Node must be on the machine that runs the Git hooks. `rulesmith doctor` checks it.
- The YAML subset parser (no dependency) is the only config format; anchors, tags and multi-line
  scalars are rejected with an error rather than half-supported.
