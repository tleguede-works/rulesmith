# CI, approval and trust

The [three layers](../README.md#how-it-works-three-layers) do not give the same guarantee.
Layer 1 is deterministic. Layer 2 is the only part that needs a model. Layer 3 catches
`--no-verify`, a deleted hook, and a clone that never installed them, as long as nobody writes
the trailer by hand: a trailer is text, and an agent with a terminal can type one with the right
tree hash. Layer 3 proves the hooks' format, not that a reviewer read the diff, unless it runs the
review itself (`--review`, below). What an agent cannot forge is the owner's signature on the
approval (below).

## The CI workflow and the gates

`rulesmith sync` (and `init`) write `.github/workflows/rulesmith.yml` on a GitHub project where nothing runs `rulesmith verify` yet:
a full clone (`fetch-depth: 0`), Node 22, the pinned CLI. It never replaces a file. `doctor` warns when no workflow or pipeline
runs `verify`, or when its checkout is shallow, and the guard refuses a write to the generated file. A guest profile touches
no shared file, so it gets no workflow and no warning.

A gate that blocks prints its `fix:`, the instruction a reviewer would give ("type the value, or take unknown and narrow
it"), so a blocked agent repairs the cause instead of the symptom; the audit refuses a gate without one. `rulesmith audit`
and `approve` show how many bans a gate or a tool holds and how many only a reviewer remembers: a correction that keeps
coming back belongs in a gate.

## A signed approval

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

## A review in CI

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

## Answers relayed by an agent

An agent records the owner's chat replies with `rulesmith answer`; each one is marked as
relayed, and `approve` lists them for the owner to check before approving. Set
`answers: human` in `.rulesmith/config.yaml` to require the owner's own terminal for every
answer. This is a record, not a lock: answers have no signed layer like the approval, and an
agent with a terminal can still edit `rules.json` or drive the CLI as if it were a terminal.
The approval signature (above) is what the owner vouches for.

## Reading the results in a script

In `--json`, a failure says where it is: `status` lists `problems` (who acts, the check or domain, the files and lines, the
command that fixes it) and `files_to_fix`; `audit` and `check` give each check its `files` and `locations` (`file`, `line`,
`message`); `doctor` gives `items` (status, message, files, fix) and `audit_failures`. The exit codes are in the
[CLI reference](cli.md#output-and-exit-codes).
