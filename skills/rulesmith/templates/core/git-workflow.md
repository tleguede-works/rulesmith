# Template · Git & Delivery Workflow

<!--
GENERATOR NOTES — delete this block in the emitted file.

The single owner of git discipline: commits, branches, integration, hooks. The
entry file keeps only a pointer.

**Why this was in `entry-file.md`, and why it no longer is.** The entry file is
loaded **in full, every session**, unconditionally. Git discipline is detailed,
rarely needed, and shares much of its content with the gates. Leaving it in the
entry file meant paying 60 lines every session for content consulted only when
committing. That is the exact inversion of principle 6: floor content (detailed
prose never loaded conditionally) sitting inside the budgeted tier.

What stays in the entry file: **the name of the chosen strategy** and the
one-line message format. Not the detail; the detail is here, referenced.

Do NOT put here: the gates themselves (`quality-gates.md`), hooks as a
validation tool (`quality-gates.md` owns them; here we describe what is
**wired when**), the commit format as PR text.

Standards, verified December 2026: Conventional Commits 1.0.0 (a breaking change
is `!` before the `:` or a `BREAKING CHANGE:` footer; fix → PATCH, feat →
MINOR, breaking → MAJOR), Semantic Versioning 2.0.0, Keep a Changelog 1.1.0.
§Releases applies to a project that publishes versions (a library, an API, an
app in a store); a project deployed continuously with no version deletes it.
-->

# Git & Delivery Workflow

## Strategy

**This project uses: `{{trunk-based | git-flow | release-train | project-specific}}`.**

<!--
DECIDE, do not guess. This is a `SKILL.md` Step 1 question, because it is the only git
decision the repository cannot answer, and because the two branches of the
decision have opposite costs:

  - **trunk-based**: `main` always green, short branches, frequent integration.
    Fewer conflicts, a readable history, but the test suite must be fast and
    feature flagging must be under control.
  - **git-flow**: `develop`, `feature/*`, `release/*`, `hotfix/*` branches, tags.
    Fits a shipped version with support, at the price of a heavier history and
    painful release merges.
  - **release-train**: everyone boards the same train. For a team that cannot
    ship continuously.

If the answer is "I don't know" or "no preference", **choose trunk-based** and
record why as a decision. It is the reversible choice, and the default "no
strategy" is the only option nobody can reverse.
-->

{{#if trunk-based}}
- `{{main}}` is always releasable. A red `main` is an incident.
- A branch lives **hours, not weeks**. If it is still open after a day, the
  change is too big or the branch is doing two things.
- Feature flags, not long-lived branches, carry unfinished work.
{{/if}}

{{#if git-flow}}
- Long-lived `{{develop}}`; short `{{feature/*}}` branches merge into it.
- `{{release/*}}` branches off `develop` and produce a tag; only
  release-branch fixes are allowed on them.
- `{{hotfix/*}}` branches from `main`, merge to `main` **and** `develop`.
- A branch merged into `develop` is never reworked: a mistake goes forward
  as a new commit, never as a rewrite of shared history.
{{/if}}

## Commits

### The unit

**One commit = one intent, independently revertible.** That is the property,
and it is the test — not the line count.

> **The test:** if reverting this commit alone would break the commits after
> it, the split is wrong.

- A large change that does one thing is correct. Twelve small commits that each
  half-finish one thing are a mess, because nothing in the history can be
  undone on its own.
- **Never mix a refactor with a behaviour change.** They revert differently,
  and reviewing them together means reviewing both at once.
- **Never bundle drive-by changes.** A typo fixed in this file, a reformatted
  block "while I was there" — these belong to their own commit, or they are
  invisible in a review of the real change.
- **Commit at the last point where the tree is coherent and verified** — not
  before, not much after. A commit that leaves the tree broken is not a safety
  net; three days of accumulated work is not a history.

### Message

```
<type>(<scope>): <description>

<optional body — why, not what>

<optional footer — refs, breaking changes>
```

| Part | Rule |
|---|---|
| `type` | `feat`, `fix`, `chore`, `refactor`, `test`, `docs`, `style`, `perf`, `build`, `ci` |
| `scope` | Lowercase, the feature or package — `{{feat(checkout): add cart screen}}` |
| `description` | Imperative mood, lowercase, **no trailing period**; the whole header (type, scope, description) at most {{72}} characters, the value of commitlint's `header-max-length` (`@commitlint/config-conventional` sets 100; the Conventional Commits spec sets none) |
| `body` | **Why**, not what. The diff already says what. If the body restates the diff, delete it |
| `footer` | Issue refs, `BREAKING CHANGE: <what breaks and how to migrate>` |
| breaking | `!` before the `:` (`{{feat(api)!: drop the v1 endpoints}}`) **and** the `BREAKING CHANGE:` footer that says how to migrate |

- **`fix` names the bug, not the symptom**: "fix cart total ignoring promo
  code", not "fix cart".
- **A revert gets its own commit** with `revert:` in the message, naming the
  commit reverted. Silently rewriting shared history is forbidden
  (`When Blocked`).

**This format is enforced, not requested.** {{`commitlint` on a `commit-msg`
hook — see §Hooks}}, so an agent cannot ship "fix stuff" and neither can a
tired human at 18h.

## Branches

- Naming: `{{feature/<name> | fix/<name> | chore/<name>}}`, branched from
  `{{main}}`.
- **A branch isolates a change that would not be clean on the default branch**
  — a feature, a fix, a refactor, an experiment. A typo fix does not need one.
- **One branch, one intent.** Three unrelated changes on one branch merge badly
  and review badly.
- Bring the branch up to date with the default branch **before** starting work
  that touches shared ground, not after.
- **Delete the branch after merge.** A branch that survives its merge is a
  branch someone will start new work on.

## Integration

**Before opening a pull request:**

- The worktree is green — every `quality-gates.md` gate exits 0.
- The Definition of Done is satisfied, **including the process items**, which
  `git status` cannot detect.
- The branch has no unrelated commits. If it does, rebase or split — a review
  of mixed work is a review nobody does well.
- The PR description states **what** changed, **why**, and **how it was
  verified** — with the command output, not the summary of it.

**The review itself**: `code-review.md`. Two rules that belong here because
they are about the merge, not the code:

- **A conflict resolved by reading both sides, or not resolved.** Taking the
  nearest version, or deleting one side, defers the decision to runtime, where
  it fails without anyone knowing which change caused it.
- **Re-verified after conflicts are resolved**, not before.

## Protection of the Default Branch

- **`{{main}}` takes changes only through a reviewed pull request**: no direct
  push, no force-push, no deletion, and the CI checks required before merge.
  {{e.g. the branch protection or ruleset that enforces it, and who is allowed to bypass it.}}
- **`{{CODEOWNERS path}}` names an owner for `{{the rule files, .github/**, the
  hook and CI files}}`**, so a change to the rules or to the gates themselves
  needs that owner's approval.
- {{e.g. commits on the default branch are signed; the approval commit always is
  (the CI's `verify --signers`).}}

## Releases

<!-- Only where the project publishes versions. Delete this section otherwise. -->

- **The version follows SemVer from the commits**: a `fix` bumps PATCH, a
  `feat` bumps MINOR, a breaking change bumps MAJOR. Below 1.0.0 the public
  interface is not yet stable, and the changelog says so.
- **A release is a tag `{{v<major>.<minor>.<patch>}}` on a commit of
  `{{main}}`**, made by {{the release command or job}}, never by hand on a
  developer's machine.
- **`CHANGELOG.md` has an `Unreleased` section** that every user-visible
  change updates in the same pull request, grouped as Added, Changed,
  Deprecated, Removed, Fixed, Security. The release moves it under the version
  and the date.
- **A published version is never changed.** A mistake ships as the next version.

## Hooks

<!--
What a hook is and why it exists: it is the only thing that makes a gate
non-bypassable **locally**. An agent can decide a gate "looks green"; it cannot
get past a `pre-commit` that exits non-zero without `--no-verify`, and a
`--no-verify` is **visible in the history**, so it has a social cost.

The rule that decides whether a hook survives: **it must be fast**. A pre-commit
over about 10 seconds is bypassed within a week, and a bypassed hook is worse
than no hook: it gives the illusion of a guarantee.
-->

**This project uses `{{lefthook | husky + lint-staged | none}}`**, configured in
`{{lefthook.yml | .husky/}}`.

| Hook | Runs | Budget |
|---|---|---|
| `pre-commit` | Lint + format on **staged files only**, secrets | < 10 s |
| `commit-msg` | Commit message format | < 1 s |
| `pre-push` | Typecheck, fast unit tests, duplication | < 60 s |

**What is deliberately not in `pre-commit`:** the full test suite, the
vulnerability scan, the build. Not because they do not matter — because they
are slow, and a hook that is slow gets bypassed, and a bypassed hook is a lie.
Those run in `pre-push` and in CI.

{{#if lefthook}}
```yaml
# lefthook.yml — {{delete if this project does not use lefthook}}
pre-commit:
  parallel: true
  commands:
    lint-staged:
      glob: "*.{ts,tsx,js,jsx}"
      run: npx eslint --fix --max-warnings=0 {staged_files}
    format-staged:
      glob: "*.{json,md,yaml,yml}"
      run: npx prettier --write {staged_files}
    secrets:
      run: gitleaks detect --staged --no-banner

commit-msg:
  commands:
    commitlint:
      run: npx commitlint --edit {1}

pre-push:
  commands:
    typecheck:
      run: npx tsc --noEmit
    duplication:
      run: npx jscpd --threshold {{THRESHOLD}} src
```
{{/if}}

- **Lefthook over husky** for a polyglot repository: one binary, parallel by
  default, no Node runtime for the hook runner itself. Husky is the better
  choice for a pure-Node repository, where `npm install` already provides the
  runtime.
- **`lint-staged` is not optional** for the JS/TS path. `eslint .` on a large
  repo takes 15–30 s and gets bypassed; `eslint <staged files>` takes ~1 s
  and does not.
- **`core.hooksPath`** must point at the committed directory. `.git/hooks` is
  not versioned, so hooks written there are hooks only one developer has.

## When Blocked

- A conflict cannot be resolved with both sides understood: **stop and ask.**
  Do not take the nearest version.
- A hook blocks a change you believe is correct: **do not `--no-verify` to find
  out.** Fix it, or state in the PR that the hook was bypassed and why.
- A revert is needed on shared history: **revert forward** with a `revert:`
  commit. Rewriting shared history is forbidden.
- The branch is behind and the merge looks scary: **merge the default branch
  in early and often.** A 200-line conflict is the consequence of a 3-week-old
  branch, not of the merge tool.
- Never: force-push a shared branch · amend or rebase a commit already pushed
  to one · `reset --hard`, `checkout .`, `restore .` to "get back to clean" ·
  merge with a red tree · resolve a conflict without reading both sides ·
  commit a credential, on the assumption it can be revoked afterwards ·
  disable a hook to get work moving.