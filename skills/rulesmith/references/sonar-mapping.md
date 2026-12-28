# SonarQube dimensions, measured locally

Read this when filling `quality-gates.md`, and whenever the project is analysed by
SonarQube or SonarCloud (a `sonar-project.properties`, a scanner step in CI, a
`sonar` block in the build file). The aim: every dimension the pipeline's quality
gate judges has a gate that runs on the developer's machine first, so the pipeline
confirms what is already known.

## What a SonarQube quality gate judges

The default gate ("Sonar way") judges **new code**, not the whole project:

| Dimension | Condition on new code | What it is |
|---|---|---|
| Reliability | no new issue (rating A) | Bugs: code that fails at run time |
| Maintainability | no new issue (rating A) | Code smells: code that is hard to change |
| Security | no new issue (rating A) | Vulnerabilities in the project's own code |
| Security hotspots | 100 % reviewed | Sensitive code a person must look at; not a defect by itself |
| Coverage | ≥ 80 % | Lines of new code run by the tests |
| Duplication | ≤ 3 % | Lines of new code that duplicate other code |

The kit's defaults (`quality.coverage-min`, `quality.duplication-max`) match it.
A project whose server uses another gate states the server's values in the
Gate Table, and the local limits are set at or under them.

## The local tool, per dimension and stack

Propose only a tool the project already has, or one the owner agrees to add;
a tool that is not installed is a gate with status `absent`, never a gate that
passes.

| Dimension | Node / TypeScript | Python | Java / Kotlin | Go | .NET |
|---|---|---|---|---|---|
| Reliability | `eslint-plugin-sonarjs`, type-checked `typescript-eslint` (`no-floating-promises`, `no-misused-promises`), TypeScript `strict` | ruff, mypy (strict) | SpotBugs, the compiler with warnings as errors | `go vet`, golangci-lint (staticcheck) | Roslyn analyzers, `TreatWarningsAsErrors` |
| Maintainability | `sonarjs/cognitive-complexity` (≤ `quality.cognitive-complexity-max`), knip for dead code | ruff (C901, complexity), vulture for dead code | PMD, Checkstyle | golangci-lint (gocognit, unused) | analyzers CA1502/CA1505, `dotnet format` |
| Security | semgrep, CodeQL | bandit, semgrep | semgrep, SpotBugs with find-sec-bugs | gosec, semgrep | security analyzers, semgrep |
| Hotspots | the `no-bare-suppression` gate: every suppression carries its reason | same | same | same | same |
| Coverage | c8, Vitest or Jest with the lcov reporter | coverage.py (`coverage lcov`) | JaCoCo (export lcov, or read its own report) | `go test -coverprofile`, converted to lcov | coverlet (lcov output) |
| Duplication | jscpd | jscpd | PMD CPD, or jscpd | jscpd | jscpd |
| Vulnerabilities (dependencies) | `npm audit`, osv-scanner | pip-audit, osv-scanner | OWASP dependency-check, osv-scanner | govulncheck | `dotnet list package --vulnerable` |
| Secrets | gitleaks | gitleaks | gitleaks | gitleaks | gitleaks |

`eslint-plugin-sonarjs` is published by SonarSource: it carries a large share
of the JavaScript/TypeScript rules the SonarQube analyzer applies, which makes
it the closest local reading of the server's reliability and maintainability
issues for that stack.

## From a row to an indicator

Every row that yields a number or a verdict becomes an indicator in the project
configuration, with the same command as the row:

```yaml
indicators:
  - id: coverage-new
    dimension: coverage
    command: npm run test:coverage
    measure: lcov              # reads coverage/lcov.info
    report: coverage/lcov.info
    scope: new-code            # only the lines the branch adds
    better: higher
    threshold: 80
  - id: sast
    dimension: security
    command: semgrep scan --error --baseline-commit {base}
    measure: exit              # exit 0 = no finding
    scope: new-code
    better: lower
  - id: duplication
    dimension: duplication
    command: npx jscpd --threshold 3 src
    measure: exit
    better: lower
```

- `measure: pattern` reads the number from the output with `pattern` (one
  capture group); `exit` takes the exit code as the verdict; `lcov` reads the
  line coverage of an lcov report.
- `scope: new-code` measures the change: `{base}` is replaced by the base
  commit, and an lcov indicator counts only the added lines.
- Without `threshold`, the recorded baseline is the limit (the ratchet). An
  indicator held to neither is reported as measured and held to nothing: give it
  one.
- A tool that exits non-zero for a reason other than a finding (no network for
  `npm audit`) reads as a failure. That is deliberate: an indicator that cannot
  run is never counted as passed.

## SonarQube itself, on the machine

- **SonarQube for IDE** (formerly SonarLint) in connected mode loads the
  server's quality profile into the editor: the same rules as the pipeline,
  while typing. It blocks nothing; it is the earliest signal.
- **`sonar-scanner -Dsonar.qualitygate.wait=true`** makes the scanner wait for
  the server's verdict and exit non-zero when the quality gate fails. It needs a
  server and a token and takes minutes: run it before a change the pipeline is
  may refuse, not on every push. It is not proposed as an indicator by
  default, because its result depends on a server the machine may not reach.

## Numbers that do not match

The local tools and the server do not count the same way (a duplicated block,
an excluded file, a line that counts as code). Do not try to make them equal:
set the local limits at or under the server's, and treat a pipeline that fails
after a green push as a gap in the Gate Table, to close with a row or a stricter
limit.
