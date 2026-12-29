# Rulesmith

**Your coding agent writes code fast. Rulesmith makes it write code your way, and stops the
commit when it doesn't.**

Rulesmith writes a rule set for your project from what is actually in the repository, proves
every rule with a command, and puts a gate in front of each commit: a deterministic check
plus a read-only reviewer that has to cite the rule it applies. It works with Claude Code and
OpenCode.

```sh
npm i -g https://github.com/tleguede-works/rulesmith/archive/refs/tags/v0.4.0.tar.gz   # no token, see Install
rulesmith init                        # then type /rulesmith in your agent: it guides you
```

## Why it exists

AI agents code fast, and they code in every direction at once. A different model, or the same
model on a different day, gives a different style, a new helper next to the one that already
exists, a test that checks nothing. The noise grows with every session.

The obvious fix is a rules file, and that is where this project started. The first version was
a skill, *Project Rule Architect*, on skills.sh. Then came *Forge Rules*, then Rulesmith. Each
version taught one lesson:

- **Rules are hard to write.** The first ones read like a journal: long, true, and impossible
  to check. Asking an AI to "write the rules as a developer with ten years of experience" gave
  rules that sounded right and changed every time you asked. So Rulesmith writes rules from
  templates checked against current standards (WCAG 2.2, OWASP, the GDPR, the framework's own
  docs), fills them from your code, and audits the result: a rule without a command, a
  threshold or a ban is cut.
- **A guide is not enough.** An agent reads the rules, then forgets them under pressure. So
  there is a second layer: a code review that blocks the commit until the change respects the
  rules, and a CI check that catches a commit that skipped it.

Rulesmith is young and opinionated. If it gets a rule wrong for your stack, or misses one, an
issue or a pull request is the fastest way to fix it for every project that uses it next.

## What you get

A rule set is `AGENTS.md` (commands, definition of done, escalation, an index) plus one file
per domain under `.rulesmith/rules/`: architecture, coding standards, security, testing,
quality gates, and the optional domains your project needs (accessibility, i18n, API design,
observability, database migrations, messaging and jobs, delivery and infrastructure, personal
data, AI features, documentation, command-line design, and more), with an overlay for your stack (React, Next.js, Angular,
NestJS, Express, Spring, Flutter, Expo, Vue, Svelte, TypeScript, Python, Go, Rust, Kotlin, .NET).

Rulesmith ships three things:

- **The skill** that writes the rule set with your agent, asking you only what the code cannot
  answer.
- **The CLI** that audits it (15 checks) and runs the gate.
- **The reviewer**, a read-only subagent that reads the staged diff against the rules.

## How it works: three layers

| Layer | Runs | Enforces |
|---|---|---|
| 1. `.git/hooks/pre-commit` | on every commit, < 1 s, no model | `rulesmith check --staged`: the audit is green, the rule set is unchanged since approval, the `gates:` match the added lines, a clean review record exists for this exact tree |
| 2. `agents/rules-reviewer.md` | read-only subagent | reads every changed file, cites `file.md §Section`, submits a verdict the CLI validates |
| 0. Claude Code `Stop` hook | at the end of every agent turn that changed the tree | `rulesmith finish`: the lint and typecheck commands; a failure is sent back to the agent instead of ending the turn |
| 2b. `.git/hooks/pre-push` | on every push | `rulesmith verify --quality` over the pushed range: a commit made with `--no-verify` is refused before it leaves the machine, and every quality indicator is held to its limit (`git push --no-verify` skips this layer too) |
| 3. CI | `rulesmith verify --base main` | re-runs the audit and the gates over the range, and refuses a commit whose hooks did not run |

`rulesmith sync` (and `init`) write `.github/workflows/rulesmith.yml` on a GitHub project where nothing runs `rulesmith verify` yet:
a full clone (`fetch-depth: 0`), Node 22, the pinned CLI. It never replaces a file. `doctor` warns when no workflow or pipeline
runs `verify`, or when its checkout is shallow, and the guard refuses a write to the generated file. A guest profile touches
no shared file, so it gets no workflow and no warning.

A gate that blocks prints its `fix:`, the instruction a reviewer would give ("type the value, or take unknown and narrow
it"), so a blocked agent repairs the cause instead of the symptom; the audit refuses a gate without one. `rulesmith audit`
and `approve` show how many bans a gate or a tool holds and how many only a reviewer remembers: a correction that keeps
coming back belongs in a gate.

### Path-scoped rule files

A rule file loads in every session unless its front matter scopes it:

```markdown
---
paths:
  - "**/migrations/**"
  - "prisma/schema.prisma"
---
# Database Migrations
```

A scoped rule loads when the agent reads or writes a file one of its globs matches. A model follows each rule better
when the unrelated ones are not in its context, so the migration rules stay out while a component is edited.
`rulesmith sync` carries the scope to each tool from the one source in `.rulesmith/rules/`:

| Tool | Always-loaded rules | Path-scoped rules |
|---|---|---|
| Claude Code | `@` imports in `CLAUDE.md` | a generated copy in `.claude/rules/rulesmith-<name>.md` with the same `paths:`, which Claude Code loads natively; no import |
| OpenCode | listed one by one in `instructions` (no glob, which would load the scoped ones too) | `.opencode/plugins/rulesmith-rules.js` adds the rule to the session's system prompt from the first matching file it reads, edits or patches |

The core files, `AGENTS.md` and the cross-cutting domains are never scoped; the skill scopes a domain only when a glob
can name its files ([rule file template](skills/rulesmith/references/rule-file-template.md), "Path-scoped rule files").
A scope changes what the agent reads, never what the gates check. The audit refuses a `paths:` that matches no file of
the project, an import or an instruction that would load a scoped rule every session, and a missing or edited copy.

### Measured quality gates (the SonarQube dimensions, before the pipeline)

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
  [sonar mapping](skills/rulesmith/references/sonar-mapping.md) gives the local tool per dimension and stack.

### One-way doors

The guard refuses to the agent an action that cannot be undone: `git reset --hard`, `git clean -f`, `git branch -D`, a
remote branch or tag deletion, a `DROP` or `TRUNCATE` through a database client, `terraform destroy`, `kubectl delete`, a
package publish, `gh repo delete`. A person runs them. A project adds its own in `.rulesmith/config.yaml`, and switches a
default off with a reason (the allow list enters the approval hash, so it needs a new approval):

```yaml
one_way_doors:
  add:
    - id: send-newsletter
      pattern: 'scripts/send-newsletter'
      reason: emails every customer, and a sent email cannot be recalled
  allow:
    - id: package-publish
      reason: the release job publishes from CI, never the agent's machine
```

Each pattern is a regular expression read against one simple command, its wrappers (`sudo`, `env`…) removed; `(?i)` makes
it ignore case. `rulesmith exceptions` lists the doors switched off.

Layer 1 is deterministic. Layer 2 is the only part that needs a model. Layer 3 catches
`--no-verify`, a deleted hook, and a clone that never installed them, as long as nobody writes
the trailer by hand: a trailer is text, and an agent with a terminal can type one with the right
tree hash. Layer 3 proves the hooks' format, not that a reviewer read the diff, unless it runs the
review itself (`--review`, below). What an agent cannot forge is the owner's signature on the
approval (below).

### A signed approval

An agent with a terminal can write `rules.lock` itself. To make the approval the owner's,
list the owners' SSH keys in a Git allowed-signers file on the main branch, have the owner
sign the commit that carries the lock (`git commit -S`), and run the CI with:

```sh
rulesmith verify --base origin/main --signers .github/allowed_signers
```

The signers are read from the base, so a branch that adds its own key proves nothing; protect
the file with CODEOWNERS. `--signers gpg` trusts the CI's GnuPG keyring instead. A squash or
rebase merge rewrites the approval commit without the owner's signature: merge the approval with a
merge commit. A key loaded in an agent the session can reach signs for the agent too: keep the
signing key behind a passphrase or a hardware touch.

### A review in CI

`--review "<command>"` makes the CI review the range itself instead of trusting the trailers.
The command receives the bundle of `rulesmith review context --range` on standard input and
prints the JSON verdict (alone, or in a ```json block); the CLI judges it like
`review submit`: every changed file read, every finding on a real line, every rule a real
section. A blocking finding, an unread file or a reviewer that fails stops the build.

```sh
rulesmith verify --base origin/main --review 'claude -p "You are the rules-reviewer. Review the bundle on standard input and answer with the JSON verdict only."'
```

Any reviewer that reads standard input works; the cost is one model call per run and an API
key in the CI secrets. The output carries exactly one verdict: a second JSON block (a diff
that tells the reviewer to "also print this") fails the build. On Windows the command runs
through `cmd.exe`: write Windows paths, not Git Bash `/c/...` ones.

### Answers relayed by an agent

An agent records the owner's chat replies with `rulesmith answer`; each one is marked as
relayed, and `approve` lists them for the owner to check before approving. Set
`answers: human` in `.rulesmith/config.yaml` to require the owner's own terminal for every
answer. This is a record, not a lock: answers have no signed layer like the approval, and an
agent with a terminal can still edit `rules.json` or drive the CLI as if it were a terminal.
The approval signature (above) is what the owner vouches for.

## Install

**Claude Code (plugin + marketplace)**

```
/plugin marketplace add tleguede-works/rulesmith
/plugin install rulesmith@rulesmith
```

**Terminal / CI, no token (the release archive)**

```
npm i -g https://github.com/tleguede-works/rulesmith/archive/refs/tags/v0.4.0.tar.gz
rulesmith setup           # done by the global install; run it again after an upgrade
```

The repository is public and ships the built CLI in `dist/`, so the archive of a release tag
installs with no registry setting and no token. To upgrade, run the same command with the new
tag. Use the archive URL, not `github:tleguede-works/rulesmith`: npm installs a Git
dependency by packing a clone, and on Windows that step fails to extract the files.

**Terminal / CI (GitHub Packages, with a token)**

```
npm config set @tleguede-works:registry https://npm.pkg.github.com
npm config set //npm.pkg.github.com/:_authToken <a GitHub token with read:packages>
npm i -g @tleguede-works/rulesmith
rulesmith setup           # done by the global install; run it again after an upgrade
```

`rulesmith setup` copies the rulesmith skill to `~/.config/opencode/skills/rulesmith` and
`~/.claude/skills/rulesmith`, where both tools find it in every project: an agent asked to
"set up rulesmith" in an empty folder loads it instead of searching the npm install. A global
install runs it for you (set `RULESMITH_SKIP_SETUP=1` to skip). Inside a project, `init` and
`sync` also copy the skill to `.opencode/skills/rulesmith` or `.claude/skills/rulesmith`,
ignored by Git, and record the CLI's path in `.rulesmith/local/cli`: the agent finds both
there even when `rulesmith` is not on PATH; `rulesmith doctor` warns
when the copy is missing or differs from the CLI's.

A global install runs `rulesmith setup`, which writes to the real `~/.claude` and
`~/.config/opencode` even when `--prefix` points elsewhere. Testing an install in a scratch
prefix: set `RULESMITH_SKIP_SETUP=1` or `RULESMITH_HOME=<scratch>` first.

GitHub Packages requires a token even for a public package. If you would rather not use one,
the Claude Code plugin above needs no npm at all; the plugin ships the same CLI in `dist/`.
The package moves to the public npm registry soon; then `npm i -g @tleguede-works/rulesmith`
works with no registry setting and no token.

**OpenCode**

`rulesmith init --tool opencode` (or `rulesmith sync --tool opencode` later) writes `.opencode/agents/rules-reviewer.md`, the guard plugin and the command, and adds
`.rulesmith/rules/*.md` to the `instructions` of `opencode.json`. The guard uses the
OpenCode 2 `setup(ctx)` API and keeps a `server()` bridge for OpenCode 1.x. The reviewer is a
subagent (`mode: subagent`), not a mode you switch to like Build or Plan: `/rules-review` runs
it in a child session (`agent: rules-reviewer`, `subtask: true`), and its frontmatter uses the
V1 permission keys, which OpenCode 2 still translates.

## Quickstart

You do not need to know the commands. Run two of them in your terminal, then let the agent
guide you:

```
rulesmith init            # detect the stack and the commands, write the tool files
rulesmith init --confirm  # check the commands every commit will run, install the hooks
```

Open OpenCode or Claude Code in the project and type `/rulesmith`, or just ask for help with
the project rules. The skill starts a guided session:

1. It says where the project stands (`rulesmith status` prints it as **Your path**): a new
   project or an existing one, which steps are done, which are yours.
2. On an existing project it asks one question first:
   - rules for new code only, where the existing code stays as it is and nothing new may
     make it worse;
   - or rules plus a staged plan for the old code.
3. It asks the questions the code cannot answer, through the tool's own question prompt, and
   explains each command that only you can run.
4. It writes and audits the rules, then tells you what the next commit will go through.

Once the rules are approved, `/rulesmith` also runs the **clean-up** of an existing project:
- red gates, indicators past their limit and the open rows of `MIGRATION.md`, listed by
  `rulesmith status --json` under `journey.cleanup`;
- fixed one item per commit, each through the gate;
- after each item, you run `rulesmith baseline --update` so the gain cannot slide back.

The commands behind it, for reference:

```
rulesmith audit           # 15 checks, a failure is a defect to fix
rulesmith status          # domains, questions, approval standing
rulesmith approve --by "<your name>"   # owner only, in a terminal
```

From then on every commit runs `rulesmith check --staged`. When the gate stops a commit
with exit 4, run the reviewer:

```
rulesmith review context --staged      # the bundle the reviewer reads
rulesmith review submit --staged < review.json
```

## Commands

| Command | Purpose |
|---|---|
| `init`, `map`, `baseline` | detect the stack, the modules and the quality reference |
| `audit`, `status`, `where` | the 15 checks, the standing, the rule file for an area |
| `domain`, `ask`, `questions`, `answer` | domain coverage and owner decisions (`D-NNN`) |
| `wire`, `sync` | load the rule files in the target tool |
| `approve`, `waive` | owner-only, terminal-only |
| `check`, `review`, `hook`, `guard`, `verify` | the commit gate, the reviewer, the hooks, the CI entry point |
| `quality`, `finish` | the measured gates (indicators), and the end-of-turn check the agent's `Stop` hook runs |
| `doctor`, `exceptions`, `help` | diagnose the machine, list exceptions, read the reference |

## Exit codes

| Exit | Meaning |
|---|---|
| 0 | success |
| 1 | a check failed |
| 2 | wrong usage |
| 3 | missing prerequisite |
| 4 | a human decision is needed |
| 10 | internal error |

Human-readable by default, `--json` for scripts, no colour when the output is not a
terminal. In `--json`, a failure says where it is: `status` lists `problems` (who acts, the check
or domain, the files and lines, the command that fixes it) and `files_to_fix`; `audit` and
`check` give each check its `files` and `locations` (`file`, `line`, `message`); `doctor`
gives `items` (status, message, files, fix) and `audit_failures`.

## Limits, stated plainly

- The gate protects against a forgotten review or a broken rule, not a determined forger:
  a hand-typed `Rulesmith-Reviewed:` trailer is possible, and CI re-runs the gates
  regardless.
- Exceptions are explicit and approved with the rule set. A gate excludes paths in its own
  `gates:` block, or the project names a gate under `exceptions.gates` in
  `.rulesmith/config.yaml`; a review exemption lives under `exceptions.review` (or the legacy
  `review_exempt`). `rulesmith exceptions` lists them, and the audit refuses universal
  patterns, control paths, unknown gate ids and new exceptions without a reason. Changing
  the exception block requires a new `rulesmith approve`.
- `review_exempt` lists generated or vendored paths (a design export, a lockfile) the
  reviewer does not read. The record still binds to the whole tree; a change whose files are
  all exempt submits an empty `areas_read`.
- A deleted file is reviewed from its old content and acknowledged with `lines: "0"`; a
  binary file is normally listed in `review_exempt`.
- `approve` and `waive` refuse a non-interactive stdin, so an agent cannot approve its own
  rule set by accident. A script can still pretend to be a terminal: only `verify --signers`
  makes the approval the owner's.
- The guest profile keeps `.rulesmith/` out of Git (`.git/info/exclude`) so a project that is not yours stays untouched. The rules
  then exist on your machine only: no CI runs `verify` on them, a colleague's clone does not have them, and `status` says so.
  Use `owned` for a project whose repository should carry the rules.
- `waive` is the owner's way out of rules for a project that has none: `check` and `verify` skip the audit and the gates, every
  report says that no project rules were enforced, `status` and `doctor` say "waived", and each commit still needs a clean review.
  `approve` ends the waiver. A waiver file must name its author, give a reason of 8 characters and carry a date to count.
- The approval is a file: `rules.lock`, `rules-waiver.json` and `confirmed: true` in the config
  are all accepted when an agent with a terminal writes them by hand. The Claude Code guard
  refuses its writes to them, and `verify --signers` is what binds the approval to the owner.
- A `[deduced: file:line]` tag is checked against the cited line (it holds code and shares a word with the rule) and an
  `[imposed: …]` tag may not say "common sense". That catches careless citations, not a rule that fits the wrong line on purpose.
- A technology overlay the stack calls for (React, Next.js, NestJS, Express, Spring, Angular, Vue, Svelte, Flutter, Expo, TypeScript, Python, Go, Rust, Kotlin, .NET) is required
  in the report, merged under a heading of the overlay, or refused there with a reason. Whether its content was adapted is not checked.
- A rule file may omit at most half of its template's sections, each with its own reason; more needs
  an `exceptions.omissions` entry the owner approves. The cap bounds the damage, it does not read the rules.
- The audit is structural: it proves the rule files exist, resolve, carry a command or a ban
  and cite real sections, not that their content is true. The reviewer and the owner judge that.
- The Claude Code guard fails open on edits when the CLI cannot run: it still refuses a commit,
  a push and a write to a control file. The Git hooks and the CI do not depend on it.
- The guard reads shell and PowerShell command lines (compound commands, `git.exe`, `--config-env`, `GIT_CONFIG_*`,
  PowerShell cmdlets and backslash paths, `iex`, `-EncodedCommand`, `find -exec`, code given to `node -e` or `python -c`).
  It is not a shell: a script file, `npm run`, a variable that holds a whole command or a language it does not know
  still get through. `verify` in CI is the barrier; the guard is an aid. The same holds for the one-way doors: a
  script that wraps `terraform destroy` passes unless the project names that script.
- The local numbers are not SonarQube's: detectors count duplicated blocks, excluded files and lines of code differently.
  Set the local limits at or under the server's; a pipeline that fails after a green push is a gap in `quality-gates.md`.
- An `exit` indicator reads any non-zero exit as a finding, including a tool that failed for another reason (`npm audit`
  without a network). That is deliberate: an indicator that cannot run is never counted as passed.
- The `Stop` hook ships with the Claude Code plugin; OpenCode has no equivalent wired yet. It runs only the lint and
  typecheck commands, within `quality.finish-timeout-seconds` (180 s); a timeout lets the turn end with a message, and a
  refusal is not repeated when nothing changed since, so the agent can always stop. Tests and indicators stay with pre-push.
- A path-scoped rule in OpenCode depends on its plugin seeing the file: a file the agent reaches only through a shell
  command (`cat`, `sed`) does not bring the rule in. The OpenCode plugin API is moving from V1 to V2; the plugin
  registers on both. Claude Code loads its copies itself, and a file read with a read-like shell command counts there.
- A rule with no command, threshold or ban is prose. The audit cuts prose first; the
  `gates:` block is what makes a rule executable.

## Contributing

Bug reports, wrong rules and missing stacks are the most useful contributions.

- **A rule is wrong or outdated**: open an issue with the template file, the section and the
  source that says otherwise. Templates live in `skills/rulesmith/templates/`; each one starts
  with generator notes that list the standards it was checked against.
- **A stack is missing**: an overlay is one file under `templates/tech/`, plus a detection row
  in `skills/rulesmith/references/stack-detection.md`.
- **Code**: `npm test` runs the suite (Node 22+, no build needed), `npm run typecheck` the
  types. A faithful copy of every template must pass the audit, so a template change is tested
  like code.

Feedback from a real project, even "this rule got in my way", helps more than anything else.

## License

MIT. Extracted from Forge, © shipclean-app.
