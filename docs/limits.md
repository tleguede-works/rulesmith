# Limits, stated plainly

What the gate and the guard do not do.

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
