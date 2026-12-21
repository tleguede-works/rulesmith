# Template · Documentation

<!--
GENERATOR NOTES — delete this block in the emitted file.

Owns: the documentation a reader uses instead of asking a person — the README,
the guides, the reference, the explanations — how it is organised, how it stays
true to the code (generated reference, executable examples, a strict build), and
where the project's decision records live.

Does not own: what a decision record contains and when one is required
(`architecture.md` §Decisions), the HTTP contract (`api-design.md` §The
Contract), the changelog and release notes (`git-workflow.md` §Releases),
comments inside code (`coding-standards.md`). It references them.

Detection: a `docs/` folder, a documentation generator (MkDocs, Sphinx,
Docusaurus, VitePress, Starlight, mdBook, Hugo, TypeDoc, rustdoc, pkgsite), a
`README` that is more than a title, `CONTRIBUTING.md`, or a decision-record
folder. A repository with none of them still has a README: the file is emitted
with §Definition of Done and §The Four Types only.

Standards, verified December 2026. Diátaxis (diataxis.fr) names four kinds of
documentation, each serving one need of the reader: tutorials (learning by
doing), how-to guides (a task to finish), reference (facts to look up) and
explanation (understanding); a page belongs to one kind, and mixing kinds is the
usual cause of a page nobody can use. MADR 4.0.0 (September 2024,
adr.github.io/madr) is the decision-record template that `architecture.md` names.
Executable examples exist in each ecosystem: Python `doctest` and pytest's
`--doctest-modules`, Go `Example` functions (run and compared by `go test`), Rust
documentation tests (`cargo test --doc`). Read the generator's own configuration
for the strict-build flag before writing the gate: Sphinx `-W`, MkDocs
`--strict`, Docusaurus `onBrokenLinks: 'throw'`; a generator with no such flag
gets a link checker.
-->

## Definition of Done

A change is documented when **ALL** of:

1. A change a user or a caller can see updates the page that describes it, in the
   same pull request. A new feature adds its how-to; a changed option updates the
   reference.
2. Every code block and command it adds runs: it is generated, executed by a
   test, or copied from a run (§Examples That Run).
3. `{{docs build command}}` exits 0 with warnings treated as errors, and
   `{{link check command}}` finds no broken link.
4. A removed or renamed thing is removed or renamed in the docs, and the old URL
   redirects or the page says where it went.

## The Four Types

- **A page is exactly one type**, and the folder says which: `{{docs/tutorials/}}`
  teaches by a guided task that always works, `{{docs/how-to/}}` solves one task
  for a reader who knows the basics, `{{docs/reference/}}` lists facts in the
  order of the code, `{{docs/explanation/}}` gives the reasons and the history.
- **A how-to is titled with the task** ("Rotate an API key"), starts from a
  precondition and ends when the task is done. It does not teach the concept
  (link to the explanation) and it does not list every option (link to the
  reference).
- **Reference is neutral**: it states what is, with no opinion and no tutorial
  voice. Its structure follows the structure of the code.
- **The README is the entry, not the manual**: what the project is, how to
  install it, the shortest working example, where the docs are, how to
  contribute (`{{CONTRIBUTING.md}}`), the license.

## Examples That Run

- **Every example is tested** by `{{command}}`: a documentation test, an example
  function, or a snippet extracted and executed in CI. An example that failed
  last month is a defect, and nobody notices without the test.
- **A command is copy-pasteable as written**: no prompt character, no output
  mixed into the line, a placeholder written `<like-this>` and explained once.
- **No secret, token, internal host or real person's data in an example**
  (`security.md` §Secret Scoping). Use a documented fake.

## Reference Is Generated

- **The reference for code is generated from the code** by `{{generator}}`, from
  docstrings or doc comments, and is never copied by hand. A signature written in
  two places differs in one of them within a month.
- **The reference for an HTTP API is generated from the OpenAPI or AsyncAPI
  document** (`api-design.md` §The Contract), not written beside it.
- **A public symbol has a doc comment** stating what it does, what it returns and
  what it raises or returns on failure. `{{lint rule}}` fails a public symbol
  without one.

## Decision Records

- **Decision records live in `{{docs/adr/}}`** and follow `architecture.md`
  §Decisions. The documentation site links to them and does not copy them.
- **A page that depends on a decision links to its record**, so a reader who
  asks why finds the answer.

## Keeping It True

- **Documentation is versioned with the code**: the docs of a release describe
  that release, and the site keeps `{{the supported versions}}`.
- **A deprecated feature is marked in the docs with the version that removes it**
  (`api-design.md` §Versioning and Deprecation), and its page stays until then.
- **A page with no owner and no reader is deleted**: a stale page is worse than a
  missing one. `{{owner file / CODEOWNERS}}` assigns each folder.

## Gates

| Gate | Command | Blocks |
|---|---|---|
| Strict build | `{{docs build command}}` | a broken reference, a missing page, a warning |
| Links | `{{link check command}}` | a dead internal or external link |
| Examples | `{{example test command}}` | an example that no longer runs |
| Markdown | `{{markdown lint command}}` | a heading skipped, a code block with no language |

## Banned Patterns

- A screenshot of text or of a terminal where the text can be copied.
- A page that only says "coming soon" or "see the code", pushed to the main branch.
- A tutorial that sends the reader to the reference in the middle of a step.
- An example that needs an account, a secret or a state the page does not create.
- A copy of a generated reference committed to the repository.

## When Blocked

- **Two pages disagree** → the code and its tests decide; fix both pages and say
  which one was wrong in the pull request.
- **The behaviour is not documented anywhere and the code is unclear** → ask the
  owner what is intended before writing it down; a wrong page is read as a
  promise.
- **The documentation tool cannot express a page** → write the page in plain
  Markdown and record the limit in `{{docs/README.md}}`.
