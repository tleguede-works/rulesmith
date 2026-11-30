# Target Formats: OpenCode and Claude Code

The rule set has two targets. Every tool-specific detail below comes from the tool's
documentation (versions tested are recorded in the repository's README); the adapters,
not this file, carry a change of format. Do not write a rule set for another tool by
hand.

## What is emitted

| File | Role | Written by |
|---|---|---|
| `AGENTS.md` (project root) | The entry file: commands, Definition of done, priorities, escalation, the index of every rule file | The agent, from `templates/core/entry-file.md` |
| `.rulesmith/rules/<name>.md` | One file per domain; module deltas as `<module>-<domain>.md` | The agent, from the selected templates |
| `.rulesmith/config.yaml` | Modules, commands, indicators | `rulesmith init` |
| `opencode.json` key `instructions` | Loads the rule files (OpenCode) | `rulesmith wire` (merges, never overwrites) |
| `CLAUDE.md` `@` imports | Loads the rule files (Claude Code) | `rulesmith wire` (adds the imports, keeps the rest) |

## How OpenCode loads them

- `AGENTS.md` at the project root is read first and automatically. A project
  `AGENTS.md` takes precedence over a global one.
- Every entry of `instructions` (a path, a glob, or a URL fetched with a 5-second
  timeout) is combined with `AGENTS.md`. **All of them load in every session; there is
  no activation mode.** The enforced limit is therefore per file, and the audit reports
  the total (`principles.md` §6b).
- **A glob that matches nothing is a valid configuration that loads nothing.**
  `rulesmith audit` (check `wiring`) fails on it.
- `opencode.json` carries the user's model, provider and permission configuration. Add
  the key; never replace the file. `opencode.jsonc` (with comments) cannot be merged
  without losing them: `rulesmith wire` refuses and says what to add by hand.

## How Claude Code loads them

- `CLAUDE.md` is read automatically. It loads a rule file only through an `@` import on
  its own line: `@.rulesmith/rules/architecture.md`.
- `rulesmith wire --tool claude-code` appends one `@` import per rule file to
  `CLAUDE.md`, and keeps every other line. It refuses when an import it would add is
  already present with a different path.
- The audit's `wiring` check fails when `CLAUDE.md` is missing, when a rule file is not
  imported, or when an import points at a file that does not exist.

## Guest profile

A guest project never touches a shared file. `rulesmith wire` is refused and the audit
reports `wiring` as `skip`: the rules are not loaded automatically. The owner adds
`.rulesmith/rules/*.md` to their own local configuration.

## The entry-file index

A table with one row per rule file and nothing else: the file name in the first cell,
what it governs, and when to load it. A file not listed is never read; a listed file
that does not exist is a broken reference (`index` check).

## Tool-managed block

The end of `AGENTS.md` carries a block delimited by `<!-- rulesmith:start -->` and
`<!-- rulesmith:end -->`. It is written and replaced by the CLI. Leave it as it is, and
keep every other line of the entry file free of the tool's name: rule text stays valid
when the file moves to another project.
