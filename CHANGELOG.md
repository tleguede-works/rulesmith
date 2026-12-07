# Changelog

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
