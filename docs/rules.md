# Rule files and one-way doors

How rules are loaded, and what an agent is never allowed to run.

## Path-scoped rule files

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
can name its files ([rule file template](../skills/rulesmith/references/rule-file-template.md), "Path-scoped rule files").
A scope changes what the agent reads, never what the gates check. The audit refuses a `paths:` that matches no file of
the project, an import or an instruction that would load a scoped rule every session, and a missing or edited copy.

## One-way doors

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
