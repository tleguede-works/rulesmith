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

A blocked gate says how to fix the cause. CI matters because it catches a skipped or deleted hook.

## Install

**Claude Code (plugin and marketplace)**

```
/plugin marketplace add tleguede-works/rulesmith
/plugin install rulesmith@rulesmith
```

**Terminal and CI (Node 22.6 or later, no token)**

```
npm i -g https://github.com/tleguede-works/rulesmith/archive/refs/tags/v0.4.0.tar.gz
```

For OpenCode, GitHub Packages, upgrades and what the install writes on your machine, see
[docs/install.md](docs/install.md).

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

## Limits

The gate protects against a forgotten review or a broken rule, not a determined forger, and the
audit checks the structure of the rules, not their truth. Read [the limits](docs/limits.md) before
you rely on it.

## Documentation

| Page | Content |
|---|---|
| [Install](docs/install.md) | every install method, upgrades, OpenCode |
| [Rule files and one-way doors](docs/rules.md) | path-scoped rules, actions the agent never runs |
| [Quality gates](docs/quality-gates.md) | indicators, coverage on new code, SonarQube mapping |
| [CI, approval and trust](docs/ci-and-approval.md) | the workflow, signed approval, review in CI |
| [CLI reference](docs/cli.md) | every command and exit code |
| [Limits](docs/limits.md) | what is not protected |
| [Decisions](docs/adr/) | why Rulesmith is built this way |
| [Changelog](CHANGELOG.md) | what changed in each release |

## Contributing

Bug reports, wrong rules and missing stacks are the most useful contributions. Feedback from a real
project, even "this rule got in my way", helps more than anything else. See
[CONTRIBUTING.md](CONTRIBUTING.md), and [SECURITY.md](SECURITY.md) for vulnerabilities.

## Credits

Rulesmith stands on the work of others: clig.dev, AGENTS.md, Conventional Commits, OWASP, WCAG and
more. See [CREDITS.md](CREDITS.md).

## License

[Apache License 2.0](LICENSE), copyright 2026 LEGUEDE Komlagan Thibaut Legrand. Releases up to 0.4.0 were published
under MIT.

- **You redistribute Rulesmith or build on it:** keep the [NOTICE](NOTICE) file, which names its author.
- **You use it on your project:** the rules it writes are [yours](GENERATED-OUTPUT.md). A mention of
  Rulesmith is appreciated, not required.
