# Changelog

## 0.1.0 — unreleased

- First extraction of the `forge-rules` skill as a standalone skill: `SKILL.md`, 12
  references, 31 templates.
- Claude Code plugin manifest, single-plugin marketplace, `PreToolUse` guard hook.
- Read-only `rules-reviewer` agent and `/rulesmith` command.
- CLI: `init`, `map`, `baseline`, `audit`, `status`, `domain`, `ask`, `questions`,
  `answer`, `wire`, `where`, `approve`, `waive`, `check`, `review`, `hook`, `guard`,
  `verify`, `sync`, `doctor`.
- `sync --check` reports wiring drift in `opencode.json`, `CLAUDE.md` and
  `.claude/settings.json`.
- `review_exempt` in `.rulesmith/config.yaml`: generated or vendored paths are not read by
  the reviewer, and the record still binds to the whole tree.
- Published to GitHub Packages as `@tleguede-works/rulesmith`: `X.Y.Z-dev.<run>` on
  main, `X.Y.Z` on a `v*` tag.
