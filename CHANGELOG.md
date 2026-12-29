# Changelog

## Unreleased

- **The licence is now Apache 2.0**, with a `NOTICE` file. Releases up to 0.4.0 stay under MIT. What Rulesmith writes into
  your project belongs to your project (`GENERATED-OUTPUT.md`).
- `CREDITS.md`, `CONTRIBUTING.md`, a code of conduct, a security policy and issue and pull request templates.
- The README is shorter; the reference moved to `docs/`.

## 0.4.0

- **A guided session for someone who does not know Rulesmith.** Typing `/rulesmith`, or loading the skill with no
  instruction, now takes the owner along:
  - it says where the project stands;
  - on an existing project it settles the goal once: rules for new code only, or rules plus a plan for the old code;
  - it explains each command only the owner may run, and asks its questions through the tool's question prompt;
  - it closes with what the next commit goes through (`references/guided-session.md`).

  OpenCode gets a `/rulesmith` command (`.opencode/commands/rulesmith.md`). In Claude Code, `/rulesmith` is the skill
  itself, and the plugin command starts the guided session when it gets no argument.
- **The owner's path in `rulesmith status`.**
  - "Your path" gives the situation (new or existing project), each step with who acts, and the step that comes next.
  - `--json` gives the same as `data.journey`.
  - Once the rules are approved, `journey.cleanup` lists the existing debt: red gates, indicators past their limit or
    never measured, and open `MIGRATION.md` rows. `next` then points at the clean-up.
- **The clean-up of existing code**, in the guided session:
  - an inventory, then a staged plan in `MIGRATION.md`;
  - one item per commit through the gate;
  - the owner's `baseline --update` locks each gain.
- `rulesmith init` ends with a next step a person can follow: confirm the commands, then type `/rulesmith` in the
  agent.
- `rulesmith ask` refuses a question the owner could not answer cleanly:
  - options that are not separated with `|`, so fewer than two choices;
  - a recommendation that is not one of the options.
  Before, `--answer recommended` was then refused, and the only answer accepted was the whole list.
- The skill never answers a question for the owner: a question nobody replied to stays open. On a new project it
  writes no rule for a stack nobody chose. It reads nothing outside the project and its own folder. It writes the
  questions in the owner's language, and records the replies the owner gives in the conversation.
- Fix: `coding-standards.md` and `dependency-security.md` said "a the decision record entry", and every project copied
  the typo.
- Fix: when `git ls-files` did not run, the project map saw no file, and the baseline took an existing project for an
  empty one (`has_source: false`, greenfield). It now stops with `E-PREREQ-GIT`.

- **Path-scoped rule files.** A rule file whose front matter has `paths:` loads when the agent works on a file its globs
  match, instead of in every session. `rulesmith sync` and `wire` carry the scope to each tool from the one source in
  `.rulesmith/rules/`: Claude Code gets `.claude/rules/rulesmith-<name>.md` with the same `paths:` and no `@` import;
  OpenCode lists the always-loaded files one by one in `instructions` and a new plugin, `.opencode/plugins/rulesmith-rules.js`,
  adds a scoped rule to the session from the first matching file. A project with no scoped rule keeps its glob and its
  imports unchanged.
- The audit refuses a `paths:` that matches no file of the project (`index`), and a wiring that would load a scoped rule
  in every session or lacks its copy or plugin (`wiring`); `sync --check` reports the same as drift.
- The skill scopes a domain whose files a glob can name (migrations, UI, API, tests, CLI, jobs, delivery) and never a core
  file, `AGENTS.md` or a cross-cutting domain (`rule-file-template.md`, "Path-scoped rule files").
- OpenCode projects get the new plugin file at their next `rulesmith sync`; until then `sync --check` reports it.
- Checked end to end with real agents: Claude Code 2.1 loads a `.claude/rules/` copy when the agent reads a matching file,
  and the OpenCode 2.2 plugin adds the rule to the system prompt from the next model call after the matching tool call.
- Fix: the OpenCode rules plugin added bare strings to the system prompt, which OpenCode 2 refuses (`Schema validation
  failed`, every turn); it now adds `{ type: 'text', text }` parts there, returns the event from each hook and never throws.
- Fix: `template-coverage` read an overlay name only up to its first hyphen, so `overlay: node-express — …` and
  `overlay: typescript-javascript — …` could never satisfy it; every Express, TypeScript or Expo project failed the audit.
- `budget` reports the lines loaded every session apart from the lines in path-scoped files.
- `sync` and `doctor` warn when an older personal rulesmith skill (`~/.claude/skills/rulesmith`) would be loaded by
  Claude Code in place of the project's current copy: run `rulesmith setup`.

## Unreleased

- **Measured quality gates, the SonarQube dimensions before the pipeline.** An indicator in `config.yaml` gains `dimension`,
  `threshold`, `scope: project | new-code`, `measure: pattern | exit | lcov` and `report`. `rulesmith quality` runs them and
  holds each to its threshold, else to the recorded baseline; a tool that is not installed is `absent` and fails. New code:
  `{base}` in a command becomes the base commit, and an lcov indicator counts only the lines the range adds.
- **Indicators now block.** They were measured by `baseline` and held by nothing on the commit path. The pre-push hook runs
  `verify --quality` (run `rulesmith hook install` to refresh it), and `verify --quality` runs them in CI; `doctor` warns when
  indicators exist and CI does not pass `--quality`. **A project whose indicators were only recorded until now gets them
  enforced on its next push.**
- `rulesmith finish` and a `Stop` hook in the Claude Code plugin: when the working tree changed, the end of an agent's turn runs
  the lint and typecheck commands and sends a failure back to the agent, within a 180 s budget (`quality.finish-timeout-seconds`).
- `init` proposes the indicators the project's own tools measure: a coverage script (lcov), jscpd, knip, `npm audit` on a
  lockfile, semgrep on the new code where a config exists, gitleaks; a `sonar-project.properties` is reported.
- `quality-gates.md` gains the Reliability, Maintainability, Dead code and Hotspots reviewed rows, a subsection on how the
  measured rows run, coverage on new code in ratchet mode, and a conditional "SonarQube in the pipeline" section. A new
  reference, `sonar-mapping.md`, gives the local tool for each dimension and stack. New fact:
  `quality.cognitive-complexity-max: 15`.
- `no-bare-suppression` also blocks a reasonless `nosemgrep`, `NOSONAR`, `nosec` and `gitleaks:allow`: a hotspot is reviewed,
  and its reason written, rather than silenced.
- The audit (`gates-are-commands`) refuses a malformed indicator, and `no-tool-coupling` covers the new commands.

## 0.3.0

- A `cli-design` domain for a project that ships a command-line program, drawn from the Command Line Interface Guidelines
  (clig.dev, CC BY-SA 4.0, rewritten for the kit): flags and arguments, help, stdout for the result and stderr for the
  rest, `--json` and `--plain`, colour and symbols (off outside a terminal, `NO_COLOR`, `--no-color`, `FORCE_COLOR`,
  an ASCII fallback), the states of long-running work (running, succeeded, empty, failed, partial, interrupted), an exit
  code table, prompts only in a terminal and `--no-input`, confirmation in proportion to the damage, configuration
  precedence and XDG paths, Ctrl-C, one library per concern, compatibility of the command surface, telemetry by consent,
  and a `no-secret-flag` gate. A secret reaches a CLI through a login, a file or standard input, and the environment only
  for a non-interactive run; a deployed service keeps `security.md`. It applies on a `bin` entry, `[project.scripts]`,
  a `[[bin]]` table or a command-line library in a manifest.
- A gate carries a `fix:`: what the blocked agent changes to repair the cause, printed by `check` and `verify` under the
  failing line. The audit (`gates-resolve`) refuses a gate without one, of at least three words. **A rule set written before
  this release fails its audit until each gate gets its `fix:` and the owner approves again.**
- `coding-standards.md` gains the gate `no-bare-suppression`: an added `@ts-ignore`, `@ts-nocheck`, an empty
  `@ts-expect-error`, or an ESLint, `noqa`, `type: ignore`, `#pragma warning disable`, `nolint`, `@Suppress` or Rust
  `#[allow]` directive with no reason on the same line is blocked.
- One-way doors: the guard refuses to the agent an action that cannot be undone (`git reset --hard`, `git clean -f`,
  `git branch -D`, a remote delete, `DROP` or `TRUNCATE` through a database client, `terraform destroy`, `kubectl delete`, a
  package publish, `gh repo delete`). A project adds its own under `one_way_doors.add` in `config.yaml` and switches a
  default off under `one_way_doors.allow` with a reason; the allow list enters the approval hash, the audit checks it, and
  `rulesmith exceptions` lists it. `workflow.md` §Side-Effects Rule gains a One-Way Doors subsection.
- `rulesmith audit` and `approve` show how many bans (rows of an "Enforced by" table) a gate or a tool holds and list the
  ones held by review alone, so the owner sees which corrections still depend on a reviewer remembering them.
- Five technology overlays: `dotnet` (SDK pinned in `global.json`, nullable and warnings as errors, Central Package
  Management, locked restore and NuGet Audit, async with `CancellationToken` and `TimeProvider`, Problem Details),
  `kotlin` (toolchain and version catalog, no `!!`, sealed types, structured concurrency, no `runCatching` around a
  suspending call, detekt and ktlint), `vue` (`<script setup>`, typed props and emits, `computed` over watchers, Pinia,
  a Nuxt section), `svelte` (runes, snippets, a SvelteKit section on server loads, private env, form actions and CSRF) and
  `node-express` (Express 5 error handling and path syntax, validation at the boundary, `trust proxy`, shutdown on SIGTERM).
- An overlay signal can name the overlays that absorb it (`unless` in `overlay-signals.yaml`): Kotlin in the native folder of
  a Flutter or Expo app and Express under NestJS are not required, as React inside Angular already was not.
- `.csproj`, `Directory.Packages.props` and `gradle/libs.versions.toml` are read as manifests, so .NET and Kotlin
  dependencies trigger the optional domains; `map` detects a .NET solution as one `dotnet` module with its commands.

## 0.2.1

- `doctor` warns when CI runs `rulesmith verify` without `--signers`: the approval, a waiver and a review record can then be written by hand and pass.
- A `pre-push` hook runs `rulesmith verify` over the pushed range, installed by `init` and `hook install` and checked by `doctor`.
- Gates: a section cited by a prefix must be a whole leading word or a stem of 6 letters or more (`§R` no longer reaches `§Rules`); a rule set with no gate fails
  the audit; a `severity: warn` gate needs a `reason:` of 3 words; a gate on an extension the project does not have fails once the project has 20 files;
  an import split over two lines is read as one. The template example gate now reads `: any`, `as any` and `<any>`, on `.mts` and `.cts` too.
- `domain --reason` takes 3 words at least. `pg`, `mysql2`, `mongodb` and the other database drivers make `data-and-state` and `database-migrations` apply; `performance` follows the UI and server frameworks.
- The profile (`owned` or `guest`) is part of the approval hash: switching it asks for a new approval.
- A `documentation` domain (Diátaxis's four types, MADR decision records through `architecture.md`, generated reference,
  executable examples, a strict build and a link check) and three technology overlays: `python` (pyproject, uv lock, typing,
  async, security, ruff), `go` (modules, errors, concurrency, `slog`, `govulncheck`, golangci-lint v2) and `rust` (edition 2024,
  `rust-version`, the manifest lint table, `unsafe` with SAFETY comments, clippy, `cargo deny`). Each is wired in
  `stack-detection.md`, in the detection signals and in the overlay requirement.
- The guest profile says what it costs: `status` carries a Guest section and `ci_verifies_rules: false` in the JSON, `init` says
  the rules stay on the machine, and the README states it.
- The waiver tells one story: `waive` says what it does (the audit and the gates are skipped, each commit still needs a clean
  review), `check` and `verify` no longer fail a waived project on its own audit, `status` reports `waived` (exit 0, with the
  waiver in the JSON), `doctor` warns instead of failing, and `approve` ends the waiver. A malformed waiver file is not read as one.
- CI is generated and checked: `sync` and `init` write `.github/workflows/rulesmith.yml` (full clone, pinned CLI, `verify --base`)
  on a GitHub project where nothing runs `rulesmith verify`, without replacing a file. `doctor` passes when a workflow or
  pipeline runs it, warns on a shallow checkout or when none does, and the guard protects the generated workflow.
- The agent guard reads more: `{ …; }` and `if` bodies, `GIT.EXE` and any letter case in a command or a protected path,
  doubled slashes, `$VAR commit --no-verify`, `--config-env`, `GIT_CONFIG_*`, a `-c` alias that skips the gate,
  `find -exec`, `cmd /c`, `node -e`/`python -c` that name a skipped gate or a protected path, and PowerShell
  (cmdlets and aliases, backslash paths, `iex`, `Start-Process`, `-Command`, `-EncodedCommand`, .NET file calls).
- Source tags are read, not only shaped: `rule-statuses` refuses a `[deduced: file:line]` whose line is empty or a lone
  brace, or shares no word with the rule within two lines; an `[imposed: …]` that names no one ("common sense",
  "best practice"); and it now reads numbered rules as well as bullets.
- Technology overlays are required: where the project carries a stack signal (`src/facts/overlay-signals.yaml`),
  `template-coverage` needs `overlay: <name> — <how>` in the rules report and a heading of that overlay in a rule file,
  or `no overlay: <name> — <reason>`. A React runtime inside an Angular project needs no React overlay.
- Bulk omission closed: `template-coverage` refuses an omission with a reason of fewer than three words, the same
  reason on more than two sections of a file, and a file that omits more than half of its template's required sections
  unless the owner approves it under `exceptions.omissions` (file and reason, in the approval hash and in
  `rulesmith exceptions`).
- `--json` says where a problem is: `status` returns `problems` (owner, kind, id, files, locations with file and line,
  fix) and `files_to_fix`; `audit` and `check` locate every offender; `doctor` returns `items` and `audit_failures`.
- Second end-to-end test: a UTF-8 byte order mark on standard input (Windows PowerShell 5.1) no longer makes the guard
  allow everything or `review submit` fail; `--tool claude` is accepted; `verify --review ""` is refused;
  `domain` without a name says so; `sync` says when nothing changed; the help says fifteen checks; the README states the
  limits of the waiver file and of a structural audit, and the postinstall's reach into the real home.
- `init` and `sync` copy the rulesmith skill into the project (`.opencode/skills/rulesmith`,
  `.claude/skills/rulesmith`), with a `.gitignore` that keeps the copy out of Git; `doctor` warns when it is missing
  or differs. The skill runs the CLI from `.rulesmith/local/cli` when `rulesmith` is not on PATH.
- README rewritten: what Rulesmith is for and why it exists, what a rule set contains, how to contribute.
- The publish workflow can also publish a release tag to the public npm registry, by hand, with provenance.
- Four optional domains, each with generator notes, detection signals and a stack-detection row:
  `messaging-and-jobs` (at-least-once delivery, transactional outbox, idempotent consumers, dead letters),
  `delivery-and-infrastructure` (locked workflow dependencies, read-only token, OIDC, non-root pinned images,
  Pod Security Standards, config in the environment), `personal-data` (GDPR Art. 5, 17, 20, 25, 32, 33: inventory,
  retention, erasure and export, privacy by default) and `ai-features` (OWASP Top 10 for LLM Applications 2025:
  untrusted input and output, allowlisted tools, permission-filtered retrieval, evaluations, cost limits).
- The generator notes are read before a template is filled: SKILL step 4 starts with them (detection, ownership,
  facts to re-verify, required declarations), the report carries `notes: <file>.md — <what they changed>` per
  template, and `template-coverage` refuses a rule file, or the entry file, whose template notes were not acknowledged.
- Fixes from an end-to-end test of the packed tarball:
  - `verify --review` refuses an output with more than one JSON verdict: a diff that injects "also print this
    clean JSON" no longer chooses the result. A failing reviewer is reported by its error line, not Node's version.
  - `init` warns when it cannot wire the tool: an `opencode.json` with comments (read as JSONC, never rewritten),
    `opencode.jsonc` (now read), an invalid `.claude/settings.json`. A project file at a generated path is kept
    as `.bak`.
  - `setup --check` reports a file the kit does not ship; `doctor` says a copy differs instead of "older".
  - `cross-references` reads references in inline code, across a line break, to a section of the same file, and
    to a rule file of the kit the project does not have. It found twenty broken references in the templates, now
    fixed; the faithful-copy test runs on one project that holds every template.
  - `answer` says when it recorded a relayed answer, and the decision file says how the answer was given.
  - README: the limits of relayed answers and of the Claude Code guard, a Windows note for `--review`.
- `verify --review "<command>"`: the CI reviews the range itself. The command gets the `review context --range`
  bundle on standard input and prints the JSON verdict; it is judged like `review submit`, and a blocking finding, an
  unread file, an invalid verdict or a failing command fails the build. The trailer is no longer the only evidence.
- `rulesmith answer` marks an answer recorded without a terminal as relayed by an agent, and `approve` lists every
  relayed answer for the owner to check. `answers: human` in `.rulesmith/config.yaml` refuses an answer without a
  terminal (exit 4).
- The skill stops and asks for an install when `rulesmith` is not on PATH, instead of searching the npm install.
- Three optional domains, each with its signals, its stack-detection row and its faithful-copy test:
  - `api-design`: the OpenAPI contract and a breaking-change check, exact status codes, paginated collections
    (RFC 8288 `Link`), idempotency keys and `If-Match` (RFC 9110, RFC 6585), versioning and `Deprecation` /
    `Sunset`, rate limits.
  - `observability`: structured logs carrying the trace id, OpenTelemetry traces with W3C Trace Context
    propagation and spans named after the route, the four golden signals, bounded metric labels, liveness and
    readiness, alerts on symptoms.
  - `database-migrations`: one tool, applied migrations never edited, expand / migrate / contract for changes
    without downtime, batched idempotent backfills, rollback.
- Overlay leftovers: Expo SDK 55 as the first SDK without the legacy architecture; NestJS 12 (ESM-only, Node 20.19+ /
  22.12+, Standard Schema, Vitest for ESM projects) and the `APP_PIPE` source; Spring's Observation API and virtual
  threads.
- `tests/templates.test.ts`: a faithful, filled copy of every core, domain and technology template runs through the
  audit in `npm test`, and the emitted entry file is held under 150 lines. A template that brings back banned
  wording or a path no project has now fails the build instead of a user's audit.
- `rulesmith init` writes the configured tool's files (reviewer agent, `/rules-review`, guard, wiring) for an
  owned project. Before, an OpenCode-only project had no reviewer until a separate `rulesmith sync`, and `doctor`
  stopped complaining only once a Claude Code init created `.claude/agents/`.
- `doctor` fails when the configured tool's reviewer agent is missing, even if the other tool's is present: the
  configured tool never reads the other one. It used to be a warning.
- New `rulesmith setup [--tool] [--check]`: copies the rulesmith skill to `~/.config/opencode/skills/rulesmith` and
  `~/.claude/skills/rulesmith`, where each tool finds it in every project. A global npm install runs it
  (`RULESMITH_SKIP_SETUP=1` skips it); `doctor` warns when the copy is missing or older than the CLI.
- OpenCode's `/rules-review` runs in the reviewer itself (`agent: rules-reviewer`, `subtask: true`). The agent's V1
  permission keys stay: OpenCode 2 translates them (checked against opencode.ai/docs/migrate-v1, December 2026).
- The Claude Code plugin manifest carries the package version (it still said 0.1.2).
- Technology overlays checked against each framework's current release (December 2026):
  - `nextjs`: §Server Actions (a public endpoint: authenticate, authorize, validate inside each
    action); the Next.js 16 conventions (`proxy.ts`, async request APIs, no `next lint`).
  - `angular`: zoneless change detection (default from v21), `input()` / `output()`, Vitest.
  - `react`: `eslint-plugin-react-hooks` recommended preset with the React Compiler rules.
  - `typescript-javascript`: TypeScript 6.0/7.0 deprecations and defaults, a Node.js LTS line.
  - `node-nestjs`: global filters and pipes through `APP_FILTER` / `APP_PIPE`, Problem Details,
    a Node runtime security section, the NestJS 12.7 upload validator change.
  - `java-spring`: a conditional Spring Boot 4 section (`@MockitoBean`, `spring-boot-starter-webmvc`,
    Jackson 3, JSpecify).
  - `react-native-expo`: SDK 58 and the New Architecture.
  - `flutter-dart`: "no code generation" is presented as the project's decision against the official
    `freezed` / `built_value` recommendation.
  - variants: `mui` covers the App Router, `ssr-hybrid` points at the Server Action rule.
- Overlays name sibling rule files by their emitted name (`testing.md`, not `domain/testing.md`), and
  the wording the audit refuses is gone from them.
- Optional domain templates brought to the standards the audit checked them against (verified December 2026):
  - `accessibility`: the WCAG 2.2 AA target and its new A/AA criteria (focus not obscured, dragging,
    consistent help, redundant entry, accessible authentication), an automated axe check in CI.
  - `forms`: `autocomplete` tokens, paste never blocked, an error summary, CSRF where a cookie
    authenticates.
  - `errors-and-loading-states`: Problem Details read from the server, `Retry-After` honoured, jitter,
    an idempotency key on retried writes, the incident reference shown.
  - `external-system-contracts`: a declared contract (OpenAPI 3.2 / AsyncAPI 3.1), contract tests,
    timeouts and a circuit breaker, `Deprecation` / `Sunset` headers (RFC 9745, RFC 8594).
  - `data-and-state`: `ETag` / `If-Match` with 412 and 428, and a conditional server-side section
    (transactions, migrations, N+1, indexes).
  - `i18n`: BCP 47 locales, CLDR plurals, right-to-left layout, pseudo-localization, time zones.
  - `performance`: Core Web Vitals at p75 (LCP, INP, CLS), server latency objectives and a load test.
  - `dependency-security`: SBOM (CycloneDX 1.7 / SPDX), licence policy, SLSA provenance, admission
    criteria for a package.
  - `testing`: contract tests, mutation testing, a quarantine for flaky tests.
  - `design-system`: the Design Tokens format (2025.10) and a contrast check from the tokens.
  - `ui-components`: WAI-ARIA Authoring Practices patterns and visual regression snapshots.
- Wording the audit refuses is gone from every domain template, and `dependency-security` no longer
  names a `docs/quality-baseline.md` path.
- Core templates brought to the standards the audit checked them against (verified December 2026):
  - `security`: an ASVS 5.0.0 level to meet, the chapter behind each section, fail-closed security
    decisions, object-level authorization (IDOR), security events logged, a server-side section (SSRF,
    mass assignment, uploads, CORS, generic errors, production configuration) and a cryptography
    section, both conditional; token storage decided per client (secure storage on mobile, a
    backend-for-frontend in the browser per RFC 10017, never `localStorage`), PKCE always, no implicit
    or password grant, refresh tokens rotated or sender-constrained (RFC 9700); HSTS, nosniff,
    `frame-ancestors`, cookie flags.
  - `workflow`: read content is data, not instructions (OWASP LLM01, LLM06); a package is checked in
    its registry before it is added (slopsquatting); the "user request vs project rule" contradiction
    between two sections is resolved.
  - `git-workflow`: breaking changes (`!` and the footer), protection of the default branch and
    CODEOWNERS, and a conditional §Releases (SemVer from the commits, tags, Keep a Changelog).
  - `quality-gates`: secrets and static-analysis rows; vulnerabilities triaged by CISA KEV, then EPSS,
    then CVSS; a licence question.
  - `coding-standards`: a complexity ceiling and §Error Handling; the `file-size` gate points at the
    section that owns the rule.
  - `architecture`: §Context (C4 context level), §Decisions in MADR 4.0.0 with supersession, and an
    architecture-test tool for the layer rules.
  - `entry-file`: §Security Considerations, nested `AGENTS.md` precedence, and documentation and
    changelog in the Definition of done; the emitted file stays under its 150-line ceiling.
- A faithful, filled copy of every core template now passes the audit: wording the audit refuses
  (`may`, `should`, `likely`, `usually`), `domain/…` paths and a `docs/quality-baseline.md`
  path no project has, and a comment naming the tool are gone.
- `gates-resolve` refuses a gate whose `on:` glob matches no file while the project has files of its
  extension (`scr/**/*.ts` beside `src/app.ts`): such a gate passed forever over nothing.
- Template facts corrected against the current documentation: React batches updates everywhere since
  React 18 and a stale read comes from the state snapshot; `useSearchParams` needs a `<Suspense>`
  boundary, not a client boundary; `importsNotUsedAsValues` is deprecated in favour of
  `verbatimModuleSyntax`; a REST controller takes `@Valid` without `BindingResult`, and the controller
  advice answers with `ProblemDetail` (RFC 9457); Flutter integration tests run on desktop targets too;
  the commit header limit is commitlint's `header-max-length` (100 in config-conventional), not a
  Conventional Commits rule; the Pages Router variant is linked by its real name.
- README: layer 3 does not catch a hand-written trailer; the signed approval is what an agent cannot forge.
- `verify --signers <allowed-signers file>|gpg`: the commit that last wrote `rules.lock` (or
  `rules-waiver.json`) must carry a good signature from a key listed in that file **as it stands on the
  base**, so a branch that adds its own key proves nothing. An agent that writes the lock itself, or
  commits it, no longer passes the CI. `approve` reminds the owner to sign that commit.
- Fixed: a diff from the root of the history (`check --range` or `verify` with no base, on the default
  branch) used a wrong hard-coded empty-tree id. Git refused it, and until this release the error read
  as an empty diff, so the gates passed over nothing. The empty tree is now asked of Git.
- New optional domain `error-codes` (`templates/domain/error-codes.md`), brought back from forge-rules and
  made generic: one catalogue, one code per failure point, an incident reference on every 5xx, and the
  wire format of an error response aligned on RFC 9457 Problem Details (`application/problem+json`, a
  stable `type` per code, `status` equal to the HTTP status, `errors` with `pointer` for field
  failures, no stack trace in a body). A server framework in a manifest (express, fastify, NestJS,
  Flask, Django, FastAPI, Spring Web, gin, axum, …) is its signal: `domain-signals` refuses marking it
  not-applicable.
- `approve` lists every template section left out (the `omitted:` lines of the rules report) before it
  asks the owner, and reports the count.
- New audit check `template-coverage`: a rule file copied from a template keeps every section of the
  template that is not conditional, or the rules report says why it was left out
  (`omitted: security.md §Token Handling — <reason>`). A heading with nothing under it fails too. In
  English the headings are matched by name (a `{{hole}}` in a heading matches its filled text); in
  another language they are counted. A rule set written before this check by rewriting the templates
  fails it until each dropped section is restored or recorded as omitted.
- SKILL.md is rewritten around the template library: a selected template is copied, its
  `GENERATOR NOTES` deleted, its `{{…}}` holes filled from the code or an owner decision, and its
  inapplicable conditional sections deleted. It is never rewritten, reordered or re-cut into another
  shape. The procedure has named steps again (Step 0b to Step 6, with 4b and 5b for a consolidation),
  so the references that cite them resolve. The Reference map table is back, with the `templates/`
  folders named (the old link pointed at `references/templates/`, which does not exist). The rules
  report is part of the output, and rule files are written in the project language.
- `rule-file-template.md` is the fallback for a concern with no template and the home of the
  `gates:` syntax; it no longer claims to be the shape of every emitted file, and an emitted file
  carries no section tags.
- Dangling references to removed steps and principles (`§Bootstrap`, `§ The context scaffold`,
  `SKILL.md Principle 6b`, …) now point at `SKILL.md` steps or `principles.md`.
- The ceiling per rule file goes from 150 to 500 lines, above the largest template, so a faithful
  copy passes the audit. `AGENTS.md` keeps its 150-line ceiling.
- The guard no longer refuses writes under `.rulesmith/rules/`. The rulesmith skill drafts those
  files, so under OpenCode the agent was told to stop before writing a single rule. A change
  after approval is still caught by the hash in `rules.lock`.
- `rulesmith domain <d> --status covered` refuses a missing or empty `.rulesmith/rules/<d>.md`
  (`E-DOMAIN-NO-FILE`, `E-DOMAIN-EMPTY-FILE`): `covered` records a fact, not an intention.
  `status` also reports a covered domain whose file was emptied later.
- `rulesmith status` puts the agent work first: it exits 1 while any TO FIX item remains, even
  when an owner step is pending, and points at the first item. It exits 4 only when nothing is
  left for the agent, and points at `questions` only when a question is open. `--json` adds
  `agent_todo` and `owner_todo`.
- SKILL.md marks a domain covered after its file is written (step 6), and says to keep drafting
  while the owner confirms. The `next` of `init` and `baseline` no longer reads as a stop.
- `verify` and `check --range` fail (exit 3, `E-BASE-UNKNOWN`) when the base is not a commit in the
  clone, instead of passing over an empty diff. A git error while reading a diff is an error, never an
  empty diff.
- The diff is read in a neutral mode (`--no-ext-diff --no-textconv --text --no-color`, fixed prefixes):
  a `-diff` attribute, a NUL byte, an external diff driver or a colour setting no longer hides a line
  from the gates.
- `verify` checks merge commits: a merge whose tree is not the one Git computes from its parents
  (`git merge-tree --write-tree`) adds content of its own and needs a trailer like any commit.
- The Claude Code guard also judges `Write`, `Edit`, `MultiEdit` and `NotebookEdit`. The generated
  wrapper tries the recorded CLI first, treats a non-zero status as "not found" (a missing `rulesmith`
  exits 1 through the Windows shell), and with no CLI refuses a direct write to `.git/`, `.rulesmith/`
  (except `rules/`) and the Claude settings, as well as a commit or push.
- `hook uninstall` needs the owner (exit 4 for an agent). `baseline` no longer overwrites a recorded
  baseline: re-measuring it is `baseline --update`, the owner's call.
- The `placeholders` check also finds a template hole inside a code span or a `gates:` block
  (`{{npm run lint}}`); an interpolation with a space (`{{ x }}`) is left alone. `no-contamination`
  refuses a leftover `GENERATOR NOTES` block and an `adapted from` provenance line, and
  `rule-file-template.md` now puts provenance in the report, not in the rule file (R9).

## 0.2.0

- Gate exceptions: a `gates:` block accepts `exclude:` (a glob or `{ path, reason }`)
  for every gate kind. A project can also list named gate exceptions under
  `exceptions.gates` in `.rulesmith/config.yaml`. Exempt files are reported by
  `check` and `verify`; they are never skipped silently.
- Review exceptions: `exceptions.review` and the legacy `review_exempt` accept
  `{ path, reason }`. A reason is required for the new form. The normalized exception
  block enters the approval lock, so changing it requires `rulesmith approve`.
- `rulesmith exceptions [--check] [--strict]` lists review and gate exemptions, their
  reason and source, and whether the current approval covers them.
- The audit gains a fourteenth check, `exceptions`: it refuses universal patterns, control
  paths, gate exclusions that cover every file the gate governs, unknown gate ids, and new
  exceptions without a reason.
- The guard protects `.rulesmith/config.yaml`, `.rulesmith/rules/`,
  `.rulesmith/project/decisions/`, the generated OpenCode reviewer/command and the Claude
  agent/command/wrapper.
- Git hooks prefer the recorded `.rulesmith/local/cli` before the `rulesmith` on PATH, so a
  hook and the CLI that wrote the lock are the same version.

## 0.1.3

- `doctor`: `hook install` and `sync` record `.rulesmith/local/cli` on a fresh clone; the
  Node check is `>= 22.6`; a configured tool that differs from the installed one is a
  warning, not a failure (`both` checks both tools); `core.hooksPath` is reported; generated
  files and wiring drift are checked with `sync --check`; `doctor --strict` fails on warnings.
- OpenCode guard: migrated to the V2 `setup(ctx)` plugin API, with a `server()` bridge for
  OpenCode 1.x; no crash when the loader calls the plugin without a context; the CLI answer
  is validated and only commit/push fails closed when the guard cannot answer.
- Review: a change whose files are all exempt can be recorded clean with an empty
  `areas_read`; a deleted file is read from its old content and acknowledged with
  `lines: "0"`.
- Claude Code: `.claude/settings.json` uses a generated `node .claude/rulesmith-guard.mjs`
  wrapper instead of an absolute CLI path; `sync --check` covers the wrapper.
- `verify` refuses generated tool files that drifted from the kit and a trailer whose hash
  does not match the commit tree.

## 0.1.2

- Fix: the npm package now ships `src/`. The audit reads its thresholds, accepted headings
  and wording lists from `src/facts/*.yaml`; an installed copy had none, so the file ceiling
  printed `NaN` and the `Definition of done` check failed on every project. A test now
  asserts `src/facts` is in the packed files.

## 0.1.1

- `rulesmith map`: a Flutter project maps one module, not its `android/` and `ios/`
  platform folders. Their `build.gradle.kts` was read as two extra projects with their own
  commands.
- `review_exempt` in `.rulesmith/config.yaml`: generated or vendored paths (a design
  export, a lockfile) are not read by the reviewer, and the record still binds to the whole
  tree.
- The reviewer agent states the exemption, and `patchOf` restricts the bundle to the files
  under review.

## 0.1.0 — 2026-11-30

- First extraction of the `forge-rules` skill as a standalone skill: `SKILL.md`, 12
  references, 31 templates.
- Claude Code plugin manifest, single-plugin marketplace, `PreToolUse` guard hook.
- Read-only `rules-reviewer` agent and `/rulesmith` command.
- CLI: `init`, `map`, `baseline`, `audit`, `status`, `domain`, `ask`, `questions`,
  `answer`, `wire`, `where`, `approve`, `waive`, `check`, `review`, `hook`, `guard`,
  `verify`, `sync`, `doctor`.
- `sync --check` reports wiring drift in `opencode.json`, `CLAUDE.md` and
  `.claude/settings.json`.
- Published to GitHub Packages as `@tleguede-works/rulesmith`: `X.Y.Z-dev.<run>` on
  main, `X.Y.Z` on a `v*` tag.
