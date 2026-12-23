# Stack Detection

The selection table. A project is analysed by running the **detection probe**,
which produces a proposed template set. The probe is a lookup, not a judgement
call — every row below is a file or dependency whose presence is checkable.

**Run the probe before asking the user anything about their stack.** The
interview's job is the gaps the probe can't close, not a re-derivation of what
the repository already says.

## Why a table and not a judgement

The failure this replaces: an agent reads a `package.json`, forms an impression
of the stack, and selects templates from the impression. It picks the React
overlay for a React Native project, or emits the forms template for a project
with no forms, and the error is invisible until someone notices a rule about a
mechanism the project doesn't have.

A lookup produces the same set for the same repository, and the emitted set
carries its own justification — which is what makes "these templates were
omitted" answerable.

## How to run the probe

1. **Read the manifests** — `package.json`, `pubspec.yaml`, `pom.xml`,
   `build.gradle`, `Cargo.toml`, `pyproject.toml`, `go.mod`, `Gemfile`, and the
   framework's own config file if it has one.
2. **Match every row whose signal is present.** A project can match several — a
   React Native project also matches React and TypeScript. That's correct, not
   an over-selection.
3. **Record which signal triggered each inclusion.** The final report lists them
   (§Reporting).
4. **Check the conditional rows** in §Conditional domains. These depend on a
   project's *configuration*, not its framework, and each has a checkable
   signal.
5. **Check the exclusion rows** in §Exclusions before emitting anything.
6. **Anything the probe can't resolve is an interview question** — not a default
   and not a guess.

## Core — always emitted

No detection. A project with no code still gets these, adjusted for being empty.

| Template | Emitted |
|---|---|
| `core/entry-file.md` | always |
| `core/architecture.md` | always |
| `core/workflow.md` | always |
| `core/git-workflow.md` | always |
| `core/quality-gates.md` | always |
| `core/code-review.md` | always |
| `core/coding-standards.md` | always |
| `core/security.md` | always |

**Why these eight and no more.** Two bars; a subject has to clear one:

1. **It holds in any project in any language**, and an agent needs it before it
   can do anything useful — or
2. **It decides whether the other rules can be checked at all.**

The second bar is the one that was missing, and its absence is why a project
could ship a complete-looking rule set in which no rule was verifiable: nothing
in it owned the commands. `quality-gates.md` and `code-review.md` clear it.

A ninth would have to clear one of the two bars. **"It is a good topic" is not a
bar** — and that was the argument used to keep the list at five. It is
circular: a subject is universal because it is core, and core because it is
universal, so the test excludes exactly the subjects nobody thought to argue for.

## Technology overlays

Signals are checked in this order; **the first match wins for the rendering
family**, and a lower row can still add a non-conflicting overlay.

| Signal | Overlay | Also emits |
|---|---|---|
| `pubspec.yaml` with a `flutter:` section | `tech/flutter-dart.md` | — |
| `app.json` / `app.config.*` present, or `expo` in dependencies | `tech/react-native-expo.md` | `tech/react.md` |
| `next.config.*` present, or `next` in dependencies | `tech/nextjs.md` | `tech/react.md` |
| `react` in dependencies, and neither of the above | `tech/react.md` | — |
| `@nestjs/core` in dependencies | `tech/node-nestjs.md` | — |
| `@nestjs/common` in dependencies without `@nestjs/core` | `tech/node-nestjs.md` | — |
| `pom.xml` or `build.gradle` with a Spring Boot parent/plugin | `tech/java-spring.md` | — |
| `@angular/core` in dependencies, or `angular.json` present | `tech/angular.md` | `tech/typescript-javascript.md` |
| `pyproject.toml`, `requirements.txt`, `setup.py` or `Pipfile` | `tech/python.md` | — |
| `go.mod` | `tech/go.md` | — |
| `Cargo.toml` with a `[package]` or `[workspace]` table | `tech/rust.md` | — |
| A `*.sln`, `*.slnx` or `*.csproj` file | `tech/dotnet.md` | — |
| The Kotlin Gradle or Maven plugin, `kotlin-stdlib`, or `.kt` sources, outside the native folders of a Flutter or Expo app | `tech/kotlin.md` | `tech/java-spring.md` when Spring Boot is also present |
| `vue` or `nuxt` in dependencies, or `nuxt.config.*` present | `tech/vue.md` | `tech/typescript-javascript.md` |
| `svelte` or `@sveltejs/kit` in dependencies, or `svelte.config.*` present | `tech/svelte.md` | `tech/typescript-javascript.md` |
| `express` in dependencies, and no NestJS row matched | `tech/node-express.md` | `tech/typescript-javascript.md` |
| `tsconfig.json`, or `typescript` in dev dependencies | `tech/typescript-javascript.md` | — |
| `jsconfig.json`, or a `.js`/`.jsx` source tree with no TypeScript | `tech/typescript-javascript.md`, TypeScript rows omitted | — |
| A JavaScript or TypeScript source tree, no framework row matched | `tech/typescript-javascript.md` | — |

**Rows are additive where they don't conflict.** A Next.js project emits
`typescript-javascript` + `nextjs` + `react`. An Expo project emits
`typescript-javascript` + `react-native-expo` + `react`. An Angular project emits
`angular` + `typescript-javascript`.

**A React signal does not imply a React overlay if a more specific row matched.**
`react` in dependencies inside an Expo or Angular project means "there is a React
runtime", not "this project's component model is React's" — emitting
`tech/react.md` there produces rules about hook boundaries and re-renders on a
codebase whose components are Angular classes. The row order is what prevents it.
The same holds for Kotlin in the `android/` folder of a Flutter or Expo app (the
framework generates it) and for `express` under NestJS (the platform adapter):
`kotlin` and `node-express` are not emitted there, and the audit does not require
them (`src/facts/overlay-signals.yaml`, `unless`).

**Where two overlays would conflict on the same mechanism** — the rendering
family, the state-management rows — the more specific overlay wins and the
general one is not emitted. This is why the table is ordered.

### Variants

Variants are applied on top of an overlay, and more than one can apply. **Each
variant must be confirmed, not inferred** — a variant reverses or replaces a
decision, so the probe proposes it and the user confirms it.

| Ask | Variant | Applies to |
|---|---|---|
| App Router or Pages Router? | `variants/nextjs-pages-router.md` | `nextjs` |
| Which component library? | `variants/mui.md` | `nextjs`, `react` |
| Client-side or server-first data fetching? | `variants/ssr-hybrid.md` | `nextjs` |
| Is there a client-owned state store beyond local state? | `variants/client-state-library.md` | any JS/TS or Dart project |

**An installed library settles a component-library axis with no question** — if
`@mui/material` is a dependency, apply the MUI variant; don't ask. A data-access
or router axis is a *decision*, so it is asked.

**Do not write a combined variant file.** Two axes applied at once means applying
two delta files. A "Pages Router + MUI" file is the combinatorial explosion this
structure exists to prevent: 2×2×2 axes produce 8 near-identical overlays, and
they drift.

## Conditional domains

Each has a checkable signal. **No signal, no template** — and the omission is
reported with its reason, so "why is there no forms rule?" has an answer.

| Signal | Template | Reported omission reason |
|---|---|---|
| A form exists, or a validation library is a dependency, or a dependency handles form state | `domain/forms.md` | "no form in the project" |
| A test runner is configured, **or** test files exist, **or** the project's manifest has a test script | `domain/testing.md` | "no test runner configured" — emit with the aspirational status block, because that gap is itself a finding |
| A localisation layer: a locale directory, translation source files, a locale config, or more than one locale in configuration | `domain/i18n.md` | "single-locale project" |
| A design contract: a design/brand document, a token module, a theme file, or a design-token configuration | `domain/design-system.md` | "no design contract" |
| The project serves an HTTP API (a server framework in a manifest), or its documents hold an error catalogue (`ERR-…`, a table of error messages) | `domain/error-codes.md` | "no API served and no error catalogue" |
| The project ships a command-line program: a `bin` entry in `package.json`, `[project.scripts]` in `pyproject.toml`, a `[[bin]]` table in `Cargo.toml`, or a command-line library in a manifest (commander, yargs, oclif, Click, Typer, cobra, clap, System.CommandLine, clikt, picocli…) | `domain/cli-design.md` | "no command-line program shipped" |
| The project serves an HTTP API: a server framework in a manifest, route or controller files, or an OpenAPI / AsyncAPI document | `domain/api-design.md` | "no API served" |
| The project runs as a service, a worker, a consumer or a scheduled job, or already has a logging, tracing or metrics dependency | `domain/observability.md` | "no running service" — e.g. a library or a static site |
| A migration tool or folder, or an ORM that owns a schema (Flyway, Liquibase, Prisma, Alembic, Django or Rails migrations, Knex, TypeORM, Drizzle Kit, EF Core) | `domain/database-migrations.md` | "no database schema owned by the project" |
| A broker, job-queue or scheduler client in a manifest (BullMQ, Kafka, RabbitMQ, SQS, Pub/Sub, Celery, Sidekiq, Quartz, `@nestjs/schedule`), or an AsyncAPI document | `domain/messaging-and-jobs.md` | "no work outside the request" |
| A `Dockerfile` or compose file, CI workflow files, Terraform / OpenTofu / Pulumi / CloudFormation, Kubernetes manifests or a Helm chart | `domain/delivery-and-infrastructure.md` | "no pipeline, container or infrastructure in the repository" |
| The project stores or processes data about people: user or customer entities, email / phone / address fields, an auth system, an analytics library | `domain/personal-data.md` | "no personal data" |
| A model provider SDK, an LLM framework or a vector store client in a manifest | `domain/ai-features.md` | "the product calls no language model" |
| A `docs/` folder, a documentation generator (MkDocs, Sphinx, Docusaurus, VitePress, Starlight, mdBook, TypeDoc), a README with more than a title, or a decision-record folder | `domain/documentation.md` | "no documentation beyond a README" — the README rules still apply |
| The project calls an external system whose documentation doesn't fully specify its behaviour: a third-party API, a legacy backend, a payment or auth provider, a vendor platform | `domain/external-system-contracts.md` | "no external system" |
| The project has network data access at all | `domain/data-and-state.md` | "no data layer" — still emitted for a project with a data layer, even a simple one |
| A UI layer exists | `domain/ui-components.md`, `domain/accessibility.md` | "no UI layer" — e.g. a pure API service |
| The project has any executable artifact whose performance is observable | `domain/performance.md` | "not applicable" — rare |

**On the testing row specifically.** No test runner is a real and common state,
and it is the state where a testing template does the most good, because the
status block is what stops a Definition of Done line from quietly becoming
fiction. Emit `testing.md` with the aspirational block rather than skipping it.

**On the data-and-state row specifically.** Emit it whenever there is a data
layer, even a trivial one. Its decision rules — search, mutations,
invalidation — are the ones a project gets wrong first, and a project with one
API call still has a client instance and a normalized error type to get right.

## Exclusions

Checked before emitting. Each prevents a template whose rules the project cannot
act on.

| Condition | Excluded | Reason |
|---|---|---|
| A pure library or package with no UI and no server | `ui-components`, `accessibility`, `design-system` | Rules about screens, roles, and tokens have nothing to bind to |
| A pure API service with no UI | `ui-components`, `accessibility`, `design-system`, `i18n` | Same |
| A project whose only consumer is another project in the same monorepo | `i18n` unless the consumer needs it | The API's error messages are not end-user copy |
| An existing project that has already standardised on a different approach for a domain | the corresponding template, in **adoption mode** | See `existing-project-protocol.md` — the project's convention wins over the template's |
| A monorepo | per-service overlays, not one for the whole repo | A React service and a NestJS service need different overlays; see §Monorepos |

## Monorepos

> **Layout and tooling live in `monorepo-strategy.md`** — the package map and the
> per-package commands (`rulesmith map` writes both). This section states only what
> belongs in which file.

```
/AGENTS.md                          <- universal rules, the index of every rule file
/.rulesmith/rules/quality-gates.md      <- the gate commands of every module
/.rulesmith/rules/api-testing.md        <- <module>-<domain>.md: a module's delta
/.rulesmith/rules/web-ui-components.md
```

- **One rules directory, at the root.** OpenCode loads the `instructions` glob in
  every session and reads `AGENTS.md` from the project root, so a per-service
  rules folder would load nothing.
- **A module's rules go in `<module>-<domain>.md`**, named after the module in
  the project map. They state deltas only.
- **The root file states only what is universal**: git conventions, the shape of
  the Definition of done, the escalation ladder, the priority ranking. Not a
  service's commands or stack.
- **A rule is not repeated between root and module.** The root states it, the
  module file references it by file and section.
- **Tech overlays are chosen per module, never per repository.** A React module
  and a NestJS module need different overlays.

**Run the probe in each module directory.** One overlay for the repository is
wrong for at least one module, and the module that gets the wrong overlay is the
one nobody notices.

## A stack with no template

A detected stack with no tech overlay is not an error and not a reason to stop.

1. Emit the **core** tier and the **domain** templates the signals select. They
   are language-neutral.
2. Build the technology section from what the project itself declares: the
   build, test and lint commands in the project map, the manifest's pinned
   versions, and the framework's own documentation for those exact versions
   (`documentation-sources.md`, rungs 1 to 5). Every claim names its rung.
3. State plainly in the report that no overlay exists for this stack, record it
   in `.rulesmith/project/rules-report.md`, and open an issue against the skill.
   The next project on this stack gets the overlay.
4. Never borrow a neighbouring overlay "in spirit": a section that names another
   stack's mechanism is contamination (`postmortems.md` Case 2).

## On a project with no code yet

**The probe will find almost nothing, and that is expected, not a failure.**

Every conditional-domain signal in §Conditional domains requires existing code:
a form exists, a test runner is configured, a localisation layer is present, a
design contract has been written, an external system is being called. On day one
none of them are true, so the probe returns the core tier plus whatever the
manifest names — and the domain selection becomes a **question, not a lookup**.

Handle it honestly:

- **Say so.** "The project has no code yet, so the domain rules are a choice
  rather than a detection — here are the ones a {{stack}} project usually needs."
  Presenting the table and then finding nothing to match reads as a broken tool.
- **Propose the domains the stack implies, label each as an assumption, and ask
  for confirmation.** A React Native project almost always wants `forms` and
  `testing`; a project that genuinely has neither should say so, and that is
  worth knowing before the first feature is written.

  **Record which ones were confirmed, and which were declined.** A declined
  proposal is a decision, so the next run does not re-propose it. A proposal
  that is *neither confirmed nor declined* is the defect this section produced:
  the agent offered a set, nobody objected, and nobody chose either — and two
  runs of the same task then emitted 6 files and 17. **An unratified proposal
  is an arbitrary one**, so treat silence as declining and say which.
- **Do not report day-one omissions as findings.** "No test runner configured" is
  true and worthless before any code exists. Reserve the omission report for
  omissions that mean something — a project with 200 files and no tests, a design
  contract that exists but no rule file that references it.
- **Re-run the probe later.** The detection table is cheap, and a project that
  gains its first form or its first test is exactly the moment the domain
  selection becomes a lookup.

### The baseline scan answers most of this, so the proposal is small

`baseline-scan.md` runs before this step and resolves the stack, the test
script, the linter and the dependency health **from the manifest**. So on day
one the domain selection is mostly a detection against the manifest rather than
against the source tree — what is left genuinely undetectable is a short list,
and it should be emitted as **assumptions**, not offered as a menu.

The rule to keep: **an assumption you do not get ratified is a decision you
made silently.** Write it down as one, and the variance disappears with it.

## Reporting

The run's final report states, for each template, one of:

- **emitted**, with the signal that triggered it
- **emitted with a variant applied**, naming the variant
- **omitted**, with the row from §Conditional domains or §Exclusions that
  explains it
- **omitted by the user's choice**, when the probe proposed it and they declined

**A template emitted without a recorded signal is a defect.** It means the
selection was a judgement call where a lookup was available, and the next run
will make a different judgement.

**A template omitted without a recorded reason is also a defect** — it looks like
an oversight, and someone will ask. "No test runner configured" is a finding
worth surfacing, not a reason to stay silent.
