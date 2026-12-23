# Template · Command-Line Interface Design

<!--
GENERATOR NOTES — delete this block in the emitted file.

Owns: how the command-line program this project ships behaves for the person and
the script that run it: commands, flags and arguments, help, the output streams,
colours and symbols, long-running work and its states, errors and exit codes,
prompts and confirmation, configuration and secrets, interruption, the libraries
that do this work, and compatibility of the command surface.

Does not own: the code style (`coding-standards.md`), the shared types and their
single home (`architecture.md` §Centralized Concerns and the language overlay),
the dependency policy (`workflow.md` §Adding a Package), the one-way doors the
agent never runs (`workflow.md` §Side-Effects Rule). It references them. A
full-screen terminal UI (an editor, a dashboard drawn with curses) is out of
scope: write its rules from the library's documentation (R11).

Detection: a `bin` entry in `package.json`, `[project.scripts]` in
`pyproject.toml`, a `[[bin]]` table in `Cargo.toml`, or a command-line library in
a manifest (src/facts/domain-signals.yaml lists them).

Sources, verified December 2026:
- Command Line Interface Guidelines (clig.dev, github.com/cli-guidelines,
  CC BY-SA 4.0): the rules below are written for this kit, not copied; cite
  clig.dev in the rules report when you adapt one.
- no-color.org: `NO_COLOR` set to any non-empty value turns colour off.
  `FORCE_COLOR` turns it on whatever the detection says (the convention the
  Node.js colour libraries and the runtime itself read).
- XDG Base Directory Specification: `$XDG_CONFIG_HOME` (default
  `~/.config`), `$XDG_STATE_HOME`, `$XDG_CACHE_HOME`; on Windows, `%APPDATA%`
  and `%LOCALAPPDATA%`.
- POSIX Utility Conventions: `--` ends the options; `-` names standard input or
  output where a file is expected.

Libraries per stack, for §Libraries. Pick what the project already depends on;
check each name and version against its registry before writing it
(`references/documentation-sources.md`). Arguments / colour / prompts / progress / tables:
- Node.js: commander, yargs or citty / picocolors or chalk / @clack/prompts or
  @inquirer/prompts / ora, listr2 or cli-progress / cli-table3. Symbols with an
  ASCII fallback: log-symbols, figures.
- Python: Typer or Click (argparse in the standard library) / rich / questionary
  / rich.progress / rich.table.
- Go: cobra or urfave/cli / lipgloss or fatih/color / charmbracelet/huh /
  schollz/progressbar or bubbles / lipgloss table.
- Rust: clap / anstream or owo-colors / dialoguer / indicatif / comfy-table.
- .NET: System.CommandLine / Spectre.Console (colour, prompts, progress, tables).
- Kotlin and Java: clikt or picocli / mordant (colour, progress, tables).

Conflicts with other files, and how this file settles them:
- Secrets. `security.md` §Environment Files reads configuration, secrets
  included, from the environment: right for a service the team deploys. A CLI
  runs on a person's machine, where an environment variable leaks to every child
  process and into shell history. §Configuration and Secrets keeps the
  environment variable for the non-interactive run (CI, a scheduled job) and
  gives the person a login, a credential file or standard input.
- Prompts. A prompt is the friendly path for a person, and a hang for a script or
  an agent. §Interactivity and Confirmation asks only in a terminal and otherwise
  fails naming the flag.
- Dependencies. A library per concern is the default (§Libraries), admitted under
  `workflow.md` §Adding a Package. A project bound to no dependency (a tool that
  ships in a single file, an installer) records that as a decision and writes
  the same behaviour itself.
-->

## Definition of Done

A change to the command surface is done when **ALL** of:

1. `{{tool}} --help` and `{{tool}} <command> --help` describe it, with an
   example, and `{{docs/cli.md or man page}}` is regenerated from the same
   source (`{{docs check command}}` passes).
2. Its output is correct with a terminal and without one: run it once piped
   (`{{tool}} <command> | cat`) and the result has no colour codes, no spinner
   frames and no prompt.
3. `--json` output, where the command has it, keeps every existing field: a
   removed or renamed field follows §Compatibility.
4. Each failure it adds has a message that says what to do and an exit code
   from §Errors and Exit Codes.

## Commands, Flags and Arguments

- **Arguments are parsed by `{{argument library}}`**, never by hand-reading the
  argument list (§Libraries).
- **A flag over a positional argument** for anything other than the main object
  of the command (`cp <src> <dest>`, `rm <files…>`). Two positional arguments that
  mean different things are only for that main action.
- **Every short flag has a long form** (`-f` and `--force`); a one-letter flag is
  reserved for an option used often.
- **Standard names keep their standard meaning**: `-h`/`--help`, `--version`,
  `-q`/`--quiet`, `--verbose`, `-f`/`--force`, `-n`/`--dry-run`, `--json`,
  `--no-input`, `-o`/`--output`. `-v` is not used: half of the tools read it as
  verbose, the other half as version.
- **`-` stands for standard input or output** where a file is expected, and
  `--` ends the options.
- **Flags and subcommands are accepted in any order** where the library allows
  it (`{{tool}} --json list` and `{{tool}} list --json`).
- **Subcommands follow one grammar**, `{{noun verb | verb noun}}`, with the
  same flag names and the same output shapes across them. Two names that are
  easy to confuse (`update` and `upgrade`) are not both used.
- **The default is the safe and common case**: a destructive or slow variant
  is a flag, never the default.

## Help and Discovery

- **`-h` and `--help` print the full help** of the command they follow,
  whatever other flags are present; `{{tool}} help <command>` does the same where
  the tool has subcommands.
- **The help leads with examples**, the most common first, then the flags, the
  most used first, and ends with where to read more and where to report a bug.
- **Run with no argument when one is required, the tool prints a short usage**:
  one line of description, one or two examples, and the pointer to `--help`.
- **An unknown command or flag gets a suggestion** ("did you mean `status`?"),
  and the suggested command is never run on its own.
- **A command that reads standard input and finds a terminal there** prints its
  usage instead of waiting silently.
- **After a change of state, the tool says what changed and what to run next**,
  and a `status` (or equivalent) command shows the current state.

## Output Streams

- **Standard output carries the result; standard error carries everything
  else**: progress, warnings, errors, prompts. A pipe receives only the result.
- **The terminal is detected per stream** (`isatty` on stdout and on stderr),
  and the human layout is used only where a person reads it.
- **`--json` prints one JSON document** with a stable shape, and nothing else
  on standard output; `--plain` prints one record per line, without alignment
  or decoration, for `grep` and `cut`.
- **Success is brief, never empty**: one line that names what was done.
  `-q` removes it, `--verbose` adds the detail a developer needs; debug output
  is never on by default.
- **Every action outside the arguments is announced**: a file the user did not
  name is written or read, a network call is made, a config file is changed.

## Colours and Symbols

- **Colour carries meaning, and the same meaning everywhere**: `{{red}}` for an
  error, `{{yellow}}` for a warning, `{{green}}` for success, `{{dim}}` for
  secondary text. Colour is never the only carrier: the word (`error`,
  `warning`) is printed too.
- **Colour is off when** the stream is not a terminal, `NO_COLOR` is set to a
  non-empty value, `TERM` is `dumb`, or `--no-color` is passed; `FORCE_COLOR`
  turns it back on for a CI log that renders it. `{{colour library}}` implements
  this; no escape sequence is written by hand.
- **Symbols mark status** (`✔` done, `✖` failed, `⚠` warning, `ℹ` info, `›` next
  step), one per line at most, and each has an ASCII fallback (`[ok]`, `[x]`,
  `[!]`, `[i]`, `>`) used where the terminal cannot render them
  (`{{symbol library}}` chooses).
- **Text that is not output stays out of the result**: no banner, no emoji in a
  `--json` or `--plain` document, no colour in a file the tool writes.

## Long-Running Work

**A command that takes more than a moment has states, and each one is shown.**

1. **Running** — something is printed within 100 ms, before the first network
   call. Work of known size shows a progress bar with a count or an estimate;
   work of unknown size shows a spinner with the current step
   (`Resolving dependencies…`). Both go to standard error and only to a
   terminal: in a pipe or a CI log, one line per step replaces the animation.
2. **Succeeded** — the spinner is replaced by one line with the result and the
   time taken when it matters.
3. **Empty** — a run that found nothing says so in its own words
   (`No matching tests.`) and exits 0 unless the command's contract says
   otherwise. It is never a blank output that reads like a hang.
4. **Failed** — the last lines are what failed and what to do; the log the
   progress display hid is printed on failure.
5. **Partial** — a batch that failed for some items lists them, says how many
   succeeded, and exits non-zero. A rerun of the same command retries only what
   is left (§Signals and Interruption).
6. **Interrupted** — see §Signals and Interruption.

- **Parallel work has one display**: `{{progress library}}` with one line or bar
  per task, so the output of two tasks never interleaves.
- **Every network call has a timeout**, with a default the help states and a
  flag or setting that changes it.

## Errors and Exit Codes

- **An expected error is written for the person who hit it**: what happened,
  the cause the tool found, and the command or flag that fixes it, in that order, with
  the most important line last. A stack trace is never the default; it appears
  under `--verbose` or `{{TOOL}}_DEBUG`, together with where to report the bug
  (`coding-standards.md` §Error Handling).
- **Repeated errors are grouped** under one heading with a count, not printed
  a hundred times.
- **Exit codes are a documented table**, the same in every command:

| Code | Meaning |
|---|---|
| 0 | success, including an empty result |
| 1 | the command ran and its check failed (a test, a lint, a validation) |
| 2 | wrong usage: an unknown flag, a missing argument |
| {{3}} | {{a missing prerequisite: a file, a tool, a login}} |
| 130 | interrupted (Ctrl-C) |

- **Input is validated before anything is changed**: a command that will fail
  on its third argument fails before it acts on the first.

## Interactivity and Confirmation

- **A prompt appears only when standard input and standard error are both a
  terminal.** Otherwise the command fails at once with exit 2 and names the flag
  that supplies the value. No prompt is ever the only way to give a value.
- **`--no-input` turns every prompt off**, and a CI run or an agent passes it.
- **A password or token typed at a prompt is not echoed.**
- **A dangerous action asks first, in proportion to the damage**: a small local
  change needs no confirmation; deleting a directory, a remote resource or many
  items asks `y/N` and offers `--dry-run`; deleting a whole environment or
  account asks the person to type its name, or takes `--confirm=<name>` in a
  script. `-f`/`--force` skips the question only where the help says so.
  The commands of the tool that cannot be undone are also listed in
  `workflow.md` §Side-Effects Rule, so the agent never runs them.

## Configuration and Secrets

- **Precedence, highest first**: flags, environment variables, the project file
  (`{{.toolrc / tool.config.*}}`), the user file
  (`$XDG_CONFIG_HOME/{{tool}}/config.{{toml}}`, `%APPDATA%\{{tool}}` on Windows),
  then the system file. `{{tool}} config list` (or `--verbose`) shows each value
  and where it came from.
- **A value that changes per run is a flag; per machine, a flag and an
  environment variable (`{{TOOL}}_*`); per project, a file under version
  control.** A `.env` file is not the tool's configuration file.
- **A secret is never a flag value**: it would sit in shell history and in the
  process list. For a person, the tool takes it from `{{tool}} login` (stored in
  the operating system's keychain or a file readable only by the user), from a
  file (`--token-file`) or from standard input (`--token-stdin`). For a
  non-interactive run, the environment variable `{{TOOL}}_TOKEN` is accepted,
  is never printed, and is not passed on to the commands the tool starts.
  A service this project deploys keeps `security.md` §Environment Files.
- **A file the tool does not own is changed only with consent**: the tool says
  what it adds and where, prefers a file of its own to appending to a shared one,
  and marks what it writes in a shared file.

## Signals and Interruption

- **Ctrl-C stops the tool at once**: it prints that it is stopping, cleans up
  within `{{2}}` seconds, and exits 130. A second Ctrl-C skips the cleanup, and
  the first message says so when skipping it can leave something behind.
- **A rerun after an interruption or a crash works**: the tool assumes the last
  cleanup did not run, resumes or redoes the work, and never leaves a half-written
  file in place of a good one (write to a temporary file, then rename).
- **Ctrl-C works during a network call**, and a long call is cancellable from
  the keyboard.

## Libraries

**Each concern has one library, chosen once and recorded** (`architecture.md`
§Decisions), admitted under `workflow.md` §Adding a Package:

| Concern | Library | Not |
|---|---|---|
| Arguments, help, completion | `{{argument library}}` | a hand-written parser |
| Colour and terminal detection | `{{colour library}}` | escape sequences in strings |
| Prompts | `{{prompt library}}` | `readline` calls scattered in commands |
| Spinners and progress | `{{progress library}}` | a hand-written animation loop |
| Tables | `{{table library}}` | columns padded by hand |

- **One module wraps the terminal** (`{{src/cli/ui}}`): colours, symbols,
  spinners and prompts are called from there, so the terminal rules above live in
  one place and a command never decides colour on its own.
- **A project bound to no dependency** says so in the decision record, and
  that module implements the same rules: detection per stream, `NO_COLOR`,
  `--no-color`, ASCII fallback.

## Compatibility

- **Flags, subcommands, exit codes, environment variables, configuration keys
  and `--json` fields are a public contract.** A change adds; a removal or a
  change of meaning is announced by a warning in the tool for at least
  `{{one minor release}}`, with the new form, before it ships.
- **Human output can change; scripts are pointed at `--json` or `--plain`.**
- **No catch-all subcommand** that runs an unknown word as a default action, and
  no abbreviation the tool guesses; a short alias is declared and kept.
- **`--version` prints the version on one line**, and a bug report template
  asks for it.

## Telemetry

- **Nothing is sent about usage or crashes without consent.** Where the tool
  collects, the help and the documentation say what, why, for how long, and the
  setting that turns it off; a send never blocks or slows a command.

## Gates

<!-- The gate below catches the most damaging mistake mechanically: a secret read
     from a flag. Keep the glob on the command definitions. -->

```yaml
gates:
  - id: no-secret-flag
    rule: cli-design.md §Configuration and Secrets
    on: "{{cli source glob}}"
    forbid: '[''"]--(password|passwd|token|secret|api-key|apikey|access-key)(?![\w-])'
    fix: take the secret from a --token-file, --token-stdin or the login keychain, and the environment for CI
```

## Banned Patterns

| Banned | Use instead | Enforced by |
|---|---|---|
| a secret passed as a flag value | a token file, standard input or the keychain | `no-secret-flag` gate |
| progress or log lines on standard output | standard error | `{{pipe test: tool cmd \| cat}}` |
| a colour escape written by hand | `{{colour library}}` | review |
| a prompt with no flag that answers it | the flag, and `--no-input` | `{{test without a terminal}}` |
| a spinner or a bar in a pipe or a CI log | one line per step | `{{pipe test}}` |
| a stack trace in the default error output | a message, and the trace under `--verbose` | review |
| `-v` | `--verbose` or `--version` | review |
| exit 0 after a failed item | the exit code table | `{{test}}` |

## When Blocked

- If the argument library cannot express a rule here (an order-independent flag,
  a `-` for standard input), keep the library and record the gap in the rules
  report; do not write a second parser beside it.
- If a command needs a secret and no non-interactive path exists yet, stop and
  ask the owner which one the tool offers; do not add a `--token` flag "for now".
- If a change breaks `--json` output that a script reads, it follows
  §Compatibility even when the change looks small.
- Never: print to standard output what a script does not ask for; prompt in a
  pipe; exit 0 on a failure.
