# Changelog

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
