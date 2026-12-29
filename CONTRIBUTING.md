# Contributing to Rulesmith

Thank you for helping. A wrong rule reported from a real project is as valuable as a patch.

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to contribute

| You found | Do this |
|---|---|
| A rule that is wrong or outdated | Open a *Wrong rule* issue with the template file, the section and the source that says otherwise |
| A missing stack or domain | Open a *Missing stack* issue, or send the overlay (see below) |
| A bug in the CLI, a hook or the guard | Open a *Bug report* |
| A way around the gate or the guard | Read [SECURITY.md](SECURITY.md) first |
| An idea that changes how Rulesmith behaves | Open an issue before writing code, so we agree on the direction |

Small fixes (a typo, a broken link, an outdated version number) can go straight to a pull request.

## Set up

You need Git, Node.js 22.18 or later (the tests run TypeScript directly), and Python 3 for the CLI audit.

```sh
git clone https://github.com/tleguede-works/rulesmith.git
cd rulesmith
npm ci
npm test
```

`npm test` runs from the TypeScript sources; no build is needed for it.

## Where things are

| Path | Content |
|---|---|
| `cli/`, `bin/` | the CLI, in TypeScript |
| `dist/` | the built CLI, **committed** because the plugin and the release archive run it |
| `skills/rulesmith/` | the skill, its references and the rule templates |
| `src/facts/` | the data the CLI reads: detection signals, audit wording, guard rules |
| `src/adapters/` | what is specific to a target tool |
| `agents/`, `commands/`, `hooks/`, `.claude-plugin/` | the Claude Code plugin |
| `docs/` | user documentation, and the decisions under `docs/adr/` |
| `tests/` | the test suite (`node --test`) |

## Before you open a pull request

Run what CI runs:

```sh
npm run typecheck
npm run build
npm test
node scripts/validate-plugin.mjs .
npm run audit:cli
```

`npm run audit:cli` calls `python`; CI runs it on Linux only.

- **Commit `dist/`** after changing the sources: CI fails when the built files differ.
- **Regenerate [docs/cli.md](docs/cli.md)** after changing a command or its help. It is generated,
  do not edit it. Run this in a POSIX shell (Git Bash on Windows; PowerShell 5.1 would write UTF-16):

  ```sh
  node dist/bin/rulesmith.js help --json > docs/cli.md
  ```

- Add a test for a bug you fix or a behaviour you add.
- Add a line to [CHANGELOG.md](CHANGELOG.md) under *Unreleased* when a user would notice the change.

## Writing rules and templates

A rule earns its place when an agent can check it.

- State a command, a threshold or a ban. A sentence that only expresses a wish is cut.
- Trace every claim about a technology to its official documentation, and record the source and
  the date you checked it in the template's generator notes. See
  [documentation sources](skills/rulesmith/references/documentation-sources.md).
- Write the rule in your own words. Do not paste text from another project; when you adapt an
  idea, credit it in [CREDITS.md](CREDITS.md) and check that its licence allows it.
- Say in the notes when an overlay has never been applied to a real project.

A new stack needs:

1. an overlay under `skills/rulesmith/templates/tech/` (read the
   [rule file template](skills/rulesmith/references/rule-file-template.md) first);
2. its signal in `src/facts/overlay-signals.yaml`;
3. its detection row in [stack detection](skills/rulesmith/references/stack-detection.md).

A faithful copy of every template must pass the audit, so a template change is tested like code.

## Commits and pull requests

- Branch from `main`, one subject per pull request.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org):
  `type(scope): description`, for example `fix(guard): read a quoted path`.
  Types in use: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`.
- Fill in the pull request template: what changes, why, and how you checked it.
- CI must pass. The maintainer reviews and merges.

## Sign your commits off (DCO)

Every commit carries a `Signed-off-by` line, which certifies the
[Developer Certificate of Origin 1.1](https://developercertificate.org): you wrote the change, or
you have the right to submit it under the licence of the project.

```sh
git commit -s -m "fix(guard): read a quoted path"
```

You keep the copyright on your contribution. It is licensed under the
[Apache License 2.0](LICENSE), as section 5 of the licence states.

## Releases (maintainers)

1. Set the version in `package.json`, `package-lock.json` and `.claude-plugin/plugin.json`, rename
   *Unreleased* in the changelog, update the version in the install commands, rebuild and
   regenerate `docs/cli.md`.
2. Merge as `chore(release): X.Y.Z`.
3. Push the tag `vX.Y.Z`. The `publish` workflow checks that it matches `package.json` and publishes.
