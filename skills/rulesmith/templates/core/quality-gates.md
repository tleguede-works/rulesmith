# Template · Quality Gates

<!--
GENERATOR NOTES — delete this block in the emitted file.

The single owner of everything that **is measured**. Before this file, the
question "what is a threshold in this project" had as many answers as there were
files, and the default answer was "the agent judges". That is why a project can
display a perfect Definition of Done and 31 % duplication.

Three rules govern this template and explain its shape:

  1. **Every gate is a command that exits non-zero.** Not an intention, not a
     sentence, not "check that". A gate whose invocation cannot be quoted is not
     a gate, and the audit refuses it.
  2. **The baseline comes before the thresholds.** You cannot tell a project at
     22 % that the limit is 3 % without deciding what that means. Hence the two
     modes (`greenfield` / `ratchet`): they are not two generations of rules,
     they are two answers to the same threshold applied to different
     measurements.
  3. **Thresholds are set, not negotiated per file.** Values are decided once
     here; no other file restates them, it references them. That is what lets
     the audit's contradictory-threshold check say anything.

Do NOT put here: the commit format (`git-workflow.md`), review content
(`code-review.md`), vulnerability remediation in detail (`dependency-security.md`
§Remediation; here we only state the *gate*).

§Baseline is filled **before** the rest of the file. A rule set that declares
thresholds without having measured the project invents a starting point.

Added after the December 2026 audit: a secrets scan and a static analysis (SAST)
row, because the audit found neither, and a vulnerability is triaged by EPSS
(FIRST's estimate that a CVE is exploited in the next 30 days) and by the CISA
KEV catalogue (CVEs known to be exploited), not by CVSS alone. A row whose tool
the project does not have stays, with status `absent` (§Status), never deleted.

Added for projects a SonarQube quality gate judges in the pipeline: the table
covers every dimension that gate reads (reliability, maintainability, security,
security hotspots, coverage, duplication), so the pipeline confirms what the
machine already measured. `references/sonar-mapping.md` gives the local tool for
each dimension and each stack. Every row that yields a **number or a verdict**
is also written as an indicator in the project configuration (`id`, `command`,
`dimension`, `measure: pattern | exit | lcov`, `threshold`, `scope: project |
new-code`), with the same command as the row: the indicators are what the
pre-push hook and CI run and hold to their limits, and the configuration audit
refuses an indicator whose command no rule states. A row with no indicator is a
row nobody runs.
-->

# Quality Gates

## Status

<!--
Chosen AUTOMATICALLY from the baseline measurement, never by interview.

  - `greenfield`        no source files, or every threshold met
  - `ratchet`           source present, at least one threshold violated
  - `greenfield-dette`  every measured gate green, but a gate tool is missing

Emit ONE of the three blocks. Never two. Never none.

{{#if greenfield}}
> **New project: strict thresholds.** No existing code is exempt. All gates
> apply from the first line written.
{{/if}}

{{#if ratchet}}
> **Existing project: ratchet mode.** The baseline of {{SCAN_DATE}} is the
> starting point, not zero. Existing debt is **recorded, not tolerated**: it is
> named in the project's recorded quality baseline and a slot is reserved for it
> in the backlog.
>
> What is forbidden is **regression**: a gate fails if the measurement gets
> worse, even if the measurement stays "bad". It is measurable without being
> reachable at once, and it is the only requirement that holds in a project
> with 22 % duplication.
>
> {{#each debt}}
> - {{METRIC}}: {{CURRENT_VALUE}} on {{SCAN_DATE}}, target {{TARGET}}, due {{DATE}}, owner {{OWNER}}
> {{/each}}
{{/if}}

{{#if greenfield-dette}}
> **Gate tool missing.** The gate "{{GATE}}" is emitted but **not satisfied**:
> `{{COMMAND}}` is not installed. Its status is `absent`, not `passed`.
>
> Install it: `{{INSTALL_COMMAND}}`. While it is absent this gate **is not
> ticked** and must not be declared satisfied in a Definition of Done.
{{/if}}
-->

## The Gate Table

<!--
The heart of the file. One row = one gate. Every row MUST have a command with an
exit code, otherwise the rules audit refuses it.

Do not cut a row of this table to save space. A removed gate is a check that no
longer happens, and it stops happening without a signal: the report stays green
because nobody looks.

{{#each gate}}
| {{NAME}} | `{{COMMAND}}` | {{THRESHOLD}} | {{IF_MATCHES_THIS_WHAT}} |
{{/each}}
-->

| Gate | Command | Threshold | What a failure means |
|---|---|---|---|
| Lint | `{{npm run lint}}` | 0 errors | A rule in this set is broken in code |
| Typecheck | `{{npm run typecheck}}` | 0 errors | A type was widened or suppressed to make an error go away |
| Tests | `{{npm test}}` | 0 failures, 0 skipped | A regression, or a test deleted to hide one |
| Coverage | `{{npm run test:coverage}}` | ≥ **{{fact:quality.coverage-min}} %** | New code arrived untested |
| Duplication | `{{npx jscpd --threshold {{fact:quality.duplication-max}} src}}` | ≤ **{{fact:quality.duplication-max}} %** | A second copy exists where a shared module belongs |
| Vulnerabilities | `{{npm audit --audit-level=high}}` | **0** | A known CVE is reachable in the dependency tree |
| Doctor | `{{npx depcheck}}` or `{{mvn dependency:analyze}}` | 0 unused, 0 missing | A dependency was added for comfort, or removed and still imported |
| Secrets | `{{gitleaks git --redact}}` | **0** findings | A credential reached the history; rotate it, then remove it |
| Static analysis | `{{semgrep scan --error}}` or `{{CodeQL in CI}}` | 0 findings at {{severity}} or above | A known-dangerous pattern (injection, unsafe deserialization) entered the code |
| Reliability | `{{npm run lint}}` with `{{eslint-plugin-sonarjs and the type-checked typescript-eslint rules}}` | 0 errors | A construct that fails at run time entered the code (an unawaited promise, a condition that is always true) |
| Maintainability | `{{the lint rule sonarjs/cognitive-complexity}}` | cognitive complexity ≤ **{{fact:quality.cognitive-complexity-max}}** per function | A function grew past what a reader can hold at once |
| Dead code | `{{npx knip}}` | 0 unused files, exports or dependencies | Code nobody calls stayed, and the next reader maintains it anyway |
| Hotspots reviewed | the `no-bare-suppression` gate on the diff | every suppression states its reason on the same line | A sensitive construct was silenced instead of reviewed |

### How the measured rows run

- **Each measured row is held before it leaves the machine.** The pre-push hook
  and CI run every row that yields a number or a verdict, and the push fails
  when one is over its limit or cannot run. Running a row by hand first is
  allowed; skipping it is not.
- **The agent's turn ends on a green lint and typecheck.** When the working tree
  changed, the end of a turn runs `{{npm run lint}}` and `{{npm run typecheck}}`;
  a failure sends the output back to fix. The slow rows (tests, coverage,
  scanners) stay with the pre-push hook.
- **A hotspot is not a defect, and is not silenced either.** A construct a
  scanner marks as sensitive (a hash, a regular expression on user input, a
  dynamic `eval`) is either rewritten, or kept with its reason written on the
  suppression line (`-- {{why this is safe here}}`). A suppression without a
  reason is refused by the commit gate.

**Why this order.** Order is by cost of skipping, not by
importance — a cheap check that fails often goes first, because it costs
nothing and catches the most. The doctor goes last because it is the only
one that sometimes does not apply, and a check that only sometimes applies is
**conditional, not sequential**: run on every diff it becomes noise on the
diffs it does not apply to.

**An unfalsifiable item placed early is the worst combination**: high
attention, low yield. If you cannot describe the failure state, the gate is
not a gate.

## What "Coverage ≥ {{fact:quality.coverage-min}} %" means here, exactly

The threshold is meaningless without a statement of **how it is measured**,
because four different numbers all answer "what is your coverage".

| Question | Answer for this project | Why it matters |
|---|---|---|
| Which layers are counted? | {{e.g. domain + orchestration only; view code excluded}} | {{fact:quality.coverage-min}} % on 40 000 lines of view code is not the same gate as 80 % on 3 000 lines of logic |
| Which metric? | `{{statements / branches / lines / functions}}` | Branch coverage is the strictest; lines is the loosest |
| How are multiple reports aggregated? | `{{one merged report, not a per-package average}}` | An average of averages hides the package that is at 0 % |
| What is excluded? | `{{generated code, migrations, type-only files}}` | Exclusions must be named, or they silently grow |

**Averaging per-package coverage is a defect, not a measurement.** A project
at 95 % in ten packages and 0 % in one averages to 86 %, and the package at
0 % is the one that broke. Aggregate over the merged report, or take the
**minimum per package**, never the mean of means.

- **Coverage measures what executed, not what was verified.** A high number
  with assertions-free tests is worse than a lower number with real ones. Do
  not raise the number by writing tests that assert nothing.
- **Coverage is a floor for the layers where a regression is expensive**, not
  a target for the whole codebase. If this project has no opinion on view
  code, say so explicitly rather than letting the number drift.

## What "Duplication ≤ {{fact:quality.duplication-max}} %" means here, exactly

Same discipline. The percentage is only comparable if the detector and its
settings are stated, because a different minimum token count produces a
different number on identical code.

| Question | Answer for this project |
|---|---|
| Which detector? | `{{jscpd 5.x}}` — one binary, 220+ languages, no SonarQube needed |
| Minimum token count / line count? | `{{min-tokens 50, min-lines 5}}` — the defaults; state any change |
| What is excluded from the measurement? | `{{tests, snapshots, generated code}}` — duplication in a test that mirrors a DTO is intentional |
| How is the ratio computed? | `{{duplicated lines / total scanned lines}}` |

**Do not mix detectors between runs.** A number produced by `jscpd` and one
produced by PMD CPD are not comparable, and the threshold applies to the one
this project uses. If the project has a mix of JVM and JS, run each tool in
its own scope and give each its own gate row.

{{#if ratchet}}
**In ratchet mode, the gate is on new duplication, not on the total.** The
total cannot be brought under {{fact:quality.duplication-max}} % without a refactoring project, so gating on
it means the gate is always red and therefore always ignored:

```bash
npx jscpd --baseline-from-ref origin/main --fail-on-new-clones 0 src
```

This scans the base ref's tree with the same settings and fails only for
clones absent from it.

**Coverage, too, is judged on the new code.** The indicator reads the lcov
report and counts only the lines the branch adds: ≥
**{{fact:quality.coverage-min}} %** of them are covered, whatever the total is.
That is the condition a SonarQube quality gate applies to new code, measured
before the push instead of after it. The report must include files no test
loads (`{{all: true / --all}}`), or a new untested file is invisible to it. **A gate that is always red is not a gate**: it trains
the agent to pass with `--no-verify`, which is worse than no gate at all.
{{/if}}

## SonarQube in the pipeline

<!-- Emit this section only where the project is analysed by SonarQube or
     SonarCloud (a sonar-project.properties file, a scanner step in CI, a
     sonar block in the build file). Delete this section otherwise. -->

SonarQube is the **last** judge, not the first. Each dimension its quality gate
reads has a row above that runs on the machine first:

| SonarQube dimension | Row of this file | Local tool |
|---|---|---|
| Reliability (bugs) | Reliability, Typecheck | `{{eslint-plugin-sonarjs, TypeScript strict}}` |
| Maintainability (code smells) | Maintainability, Lint, Dead code | `{{sonarjs/cognitive-complexity, knip}}` |
| Security (vulnerabilities) | Static analysis, Vulnerabilities | `{{semgrep, npm audit}}` |
| Security hotspots | Hotspots reviewed | the `no-bare-suppression` gate |
| Coverage on new code | Coverage | `{{lcov report, new lines only}}` |
| Duplication on new code | Duplication | `{{jscpd}}` |

- **The local numbers are not SonarQube's numbers.** Detectors count
  differently; the local limits are set at or under the pipeline's, so a green
  push is a green pipeline in practice, and a red pipeline after a green push
  is a gap to close in this table, not a one-off.
- **The same rules in the editor:** `{{SonarQube for IDE}}` in connected mode
  loads the server's own quality profile ({{server URL, project key}}).
- **The pipeline's verdict, on demand:** `{{sonar-scanner -Dsonar.qualitygate.wait=true}}`
  exits non-zero when the quality gate fails. It needs a server and a token, so
  it runs before a merge into {{the protected branch}} and after a red pipeline, not on every push.

## What "0 vulnerabilities" means here

Zero is the target, and it is reachable in a way "no new vulnerabilities" is
not — but only if the remediation path is written down. Detection without a
remediation procedure produces a finding nobody acts on
(`dependency-security.md` owns that procedure).

| Question | Answer for this project |
|---|---|
| Which scanner, and on what artifact? | `{{npm audit}}` on the lockfile, `{{osv-scanner scan source -r .}}` for the broader OSV set |
| Is `--omit=dev` used? | {{yes / no — and if no, state why dev dependencies are in scope}} |
| What happens on a major-version fix? | A dedicated PR, never bundled into a feature commit |
| What if a fix is impossible right now? | Recorded with an owner and an expiry — **never silently tolerated** |
| Which finding is fixed first? | One listed in the CISA KEV catalogue, then by EPSS score, then by CVSS. A KEV entry is fixed {{within N days}} |
| Are licences checked? | {{the licence policy and its command, or "not yet: owner D-NNN"}} |

The last row is the one that matters. A rule that says "zero vulnerabilities"
and has no answer for "what if zero is unreachable" produces a gate that gets
disabled the first week.

## Baseline

The measurement this file was built against. **Filled in from the scan, never
from an estimate** — a baseline written by hand is a guess wearing a
measurement's authority.

| Gate | {{SCAN_DATE}} | Target | How the gap is closed |
|---|---|---|---|
| {{GATE}} | {{VALUE}} | {{THRESHOLD}} | {{route}} |

Full scan output: {{the project's recorded quality baseline}}. **Re-run the scan when a tool,
a threshold or a major dependency changes** — a baseline that is older than
the tool it was measured with describes a configuration that no longer exists.

## When a Gate Fails

The failure path is where a gate is really defined. A table of commands with
no stated response degrades into either paralysis or quiet skipping.

- **Fixable inside this change** → fix it. Do not commit past it.
- **Needs a refactor that is out of scope** → **split the change**, or land
  the refactor first. Do not mix them.
- **Cannot be resolved without a decision** → **stop and ask.** Do not
  invent a threshold, and do not weaken the gate to make it pass.
- **The tool is missing or the project is not configured for it** → record it
  as `absent` in {{the project's recorded quality baseline}}, and do not tick the gate.
- **Genuinely not applicable** → say so explicitly in the commit message,
  with the reason. A justified skip is fine. A silent one is the thing that
  costs the next person trust in the entire rule set.

Never: raise a threshold to make a gate pass · add `--no-verify` · delete a
failing test · exclude a file from the scanner to clear its finding ·
regenerate a baseline to make a red gate green.

**A threshold that has been raised is a decision, not a correction.** Record
it in the decision record with the reason and the date. A threshold edited twice in
a quarter without a decision behind it is not a quality gate any more.

## When Blocked

- A gate cannot run because its tool is missing: **report it as `absent`**.
  Never as `passed`.
- A gate cannot run because the project has no code yet: the gate is emitted
  with its status, and the Definition of Done says so in the same breath.
- A gate fails for a reason that looks environmental (config resolution,
  missing global, version mismatch): **check the tool's documentation for this
  exact combination before changing anything**. Rewriting a correct gate to
  work around a configuration problem destroys the gate and hides the problem.
- Never: declare a gate satisfied without running its command · pass a gate by
  weakening the rule it enforces · regenerate a baseline without saying so.