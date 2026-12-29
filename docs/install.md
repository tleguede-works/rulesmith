# Install

Every way to install Rulesmith, and what `rulesmith setup` writes.

**Claude Code (plugin + marketplace)**

```
/plugin marketplace add tleguede-works/rulesmith
/plugin install rulesmith@rulesmith
```

**Terminal / CI, no token (the release archive)**

```
npm i -g https://github.com/tleguede-works/rulesmith/archive/refs/tags/v0.5.0.tar.gz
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
