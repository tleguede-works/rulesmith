# Measured quality gates

The SonarQube dimensions, measured on your machine before the pipeline.

A SonarQube quality gate judges reliability, maintainability, security, security hotspots, coverage and duplication, on the
new code. Rulesmith measures the same dimensions on the machine first, with the project's own tools, so the pipeline confirms
what is already known. Each measured gate is an **indicator** in `.rulesmith/config.yaml`:

```yaml
indicators:
  - id: coverage-new
    dimension: coverage          # reliability | maintainability | security | hotspots | coverage | duplication | vulnerabilities | secrets | dead-code
    command: npm run test:coverage
    measure: lcov                # pattern (a number read with `pattern`) | exit (exit 0 = no finding) | lcov (an lcov report)
    report: coverage/lcov.info
    scope: new-code              # project (default) | new-code: only what the branch adds
    better: higher
    threshold: 80
  - id: sast
    dimension: security
    command: semgrep scan --error --baseline-commit {base}
    measure: exit
    scope: new-code
    better: lower
```

- `rulesmith quality [--base <ref>]` runs them. An indicator fails over its `threshold`; without one, it fails when it is
  worse than the recorded baseline (`rulesmith baseline`), and one held to neither is reported, and fails only under
  `--strict`. A tool that is not installed is `ABSENT`, which fails: a gate that cannot run never passes.
- New code: `{base}` in a command is replaced by the base commit (the merge-base with the default branch, or `--base`), and
  an lcov indicator counts only the added lines, which is the condition SonarQube applies to coverage on new code.
- `init` proposes the indicators the project's tools can already measure (a coverage script, jscpd, knip, `npm audit` on a
  lockfile, a semgrep or gitleaks config), unconfirmed like the commands. The pre-push hook runs `verify --quality`; CI runs
  them when its `verify` step passes `--quality` after installing the dependencies, and `doctor` warns when it does not.
- Hotspots: the `no-bare-suppression` gate blocks an added `nosemgrep`, `NOSONAR`, `# nosec`, `gitleaks:allow` (and the lint
  and type suppressions) that does not state its reason on the same line.
- `quality-gates.md` carries a row per dimension, and a "SonarQube in the pipeline" section where the project has one;
  [sonar mapping](../skills/rulesmith/references/sonar-mapping.md) gives the local tool per dimension and stack.
