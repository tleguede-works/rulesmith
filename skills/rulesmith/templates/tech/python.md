# Overlay · Python

<!--
GENERATOR NOTES — delete this block in the emitted file.

**Status: documentation-sourced, never applied end-to-end.** No audited project
exists for this stack. Each rule traces to the Python documentation, to the
packaging specifications (packaging.python.org) or to the documentation of the
tool it names, and carries a `doc:` marker. When this overlay is applied to a real
project for the first time, log what turned out to be wrong and fix the file
here: the file is what the next project copies.

Emit alongside `coding-standards.md` and `testing.md`; for a web service also
`api-design.md`. This file supplies the Python mechanisms. Rules that belong to no
language (layering, boundaries, never greenwashing a test) stay in `core/` and
`domain/`.

Detection: `pyproject.toml`, `requirements.txt`, `setup.py` or `Pipfile` in the
module. Pick the tool the project already uses (uv, Poetry, pip-tools, Hatch,
PDM) and write its command; this file names uv where a command is needed because
the project's own choice decides.

Verified December 2026: Python 3.15 was released on 9 October 2026
(docs.python.org/3/whatsnew/3.15.html). Each minor release is supported for five
years; the status of every line is on devguide.python.org/versions. uv
(docs.astral.sh/uv): `uv.lock` is the lockfile, `uv sync --locked` and `uv run
--locked` fail when the lockfile does not match `pyproject.toml`, `--frozen` uses
the lockfile without checking it. Ruff (docs.astral.sh/ruff): `ruff check` lints,
`ruff format` formats, `extend-select` adds rules to the defaults while `select`
replaces them.
-->

# Python

## Interpreter and Project

- **`pyproject.toml` is the single description of the project**: name, version,
  `requires-python`, dependencies, tool settings. {{doc: PEP 621 and the
  packaging guide; `setup.py` and `setup.cfg` carry no new configuration.}}
- **`requires-python` names the lines the project supports**
  (`{{>=3.12}}`), CI runs every one of them, and an end-of-life line is dropped
  at the next minor release of the project.
- **Dependency groups hold the tools**: test, lint and docs dependencies live in
  `[dependency-groups]`, not in the runtime dependencies. {{doc: PEP 735.}}
- **One environment per project**, created by `{{uv sync}}` in `{{.venv}}`.
  A package is never installed into the system interpreter.

## Dependencies

- **`{{uv.lock}}` is committed**, and CI installs with `{{uv sync --locked}}`, so
  a drift between `pyproject.toml` and the lock fails the build instead of
  resolving again. {{doc: uv, "Locking and syncing".}}
- **A version range states a floor that the code needs**, with an upper bound
  only where a release is known to break (`{{reason in a comment}}`).
- **Adding a package** follows `coding-standards.md` §Dependencies and
  `dependency-security.md` §Admitting a Package; the command is
  `{{uv add <name>}}`, which edits the manifest and the lock together.
- **A requirement installed from a Git URL or a local path** is a decision
  (`architecture.md` §Decisions), not a shortcut.

## Typing

- **`{{mypy | pyright | ty}}` runs in strict mode on `{{src/}}`** and fails the
  build; the exclusions are listed in the configuration with a reason each.
- **Public functions, methods and module constants are annotated**, and a
  `# type: ignore` names the error code and the reason on the same line.
- **`Any` and an unparametrised container (`dict`, `list`) do not appear in a
  signature.** Untrusted input enters as `object` and is narrowed or validated at
  the boundary (`coding-standards.md` §Type Safety).
- **A value with a fixed set of strings is a `Literal` or an `enum.Enum`**, and a
  record is a dataclass, a `TypedDict` or a model class, never a bare `dict`.

## Errors

- **A specific exception is raised and caught.** `except Exception` appears only
  at a process or task boundary, logs the error with its traceback, and does not
  continue as if nothing happened (`coding-standards.md` §Error Handling).
- **A re-raised error keeps its cause**: `raise NewError(...) from err`.
- **`assert` checks a programmer's assumption, never user input**, because the
  interpreter removes assertions under `-O`. {{doc: Python language reference,
  `assert` statement.}}
- **Resources are opened with `with`** (files, locks, connections, temporary
  directories), and a context manager releases them on the error path.

## Async

- **No blocking call inside `async def`**: file and network I/O, `time.sleep`
  and a CPU loop go to an async API or to `asyncio.to_thread`.
- **Concurrent tasks start in an `asyncio.TaskGroup`**, so an error cancels its
  siblings and no task is left running unobserved. {{doc: asyncio, "Task
  Groups".}}
- **Every outgoing await has a timeout** (`asyncio.timeout`), and a cancellation
  is never swallowed.

## Security

- **No `eval`, `exec` or `pickle.loads` on data that crosses a trust boundary.**
  `yaml.safe_load` replaces `yaml.load`; `subprocess` runs a list of arguments
  with `shell=False` (`security.md` §Validation Is Not the Security Boundary).
- **Tokens, session ids and reset codes come from the `secrets` module**, not
  from `random` (`security.md` §Cryptography).
- **A SQL statement uses the driver's parameters**, never string formatting.
- **`{{ruff}}` runs the `S` (security) rules**, and a `# noqa: S...` carries its
  reason.

## Tests and Gates

- **`{{pytest}}` is the runner**; a test file is `test_*.py` under `{{tests/}}`,
  and fixtures that need a database or the network are marked and run in their own
  job (`testing.md` §Environment vs Logic).
- **Time and randomness are injected**; a test never calls `datetime.now()` or
  `random` directly. Datetimes carry a time zone, in UTC internally.
- **Docstring examples run** under `{{pytest --doctest-modules}}`
  (`documentation.md` §Examples That Run).

| Gate | Command | Blocks |
|---|---|---|
| Lint | `{{ruff check .}}` | a rule violation |
| Format | `{{ruff format --check .}}` | an unformatted file |
| Types | `{{mypy src}}` | a type error |
| Tests | `{{pytest}}` | a failing test |
| Lock | `{{uv sync --locked}}` | a manifest and a lock that disagree |
| Advisories | `{{pip-audit}}` | a known vulnerability (`dependency-security.md` §Gates) |

## Banned Patterns

| Banned | Use instead | Enforced by |
|---|---|---|
| a mutable default argument (`def f(x=[])`) | `None` and create the value inside | `{{ruff B006}}` |
| `print` in service code | the `logging` module, structured (`observability.md` §Structured Logs) | `{{ruff T20}}` |
| a bare `except:` or `except Exception: pass` | the specific exception, handled or re-raised | `{{ruff E722, BLE001}}` |
| `from module import *` | named imports | `{{ruff F403}}` |
| a naive `datetime.now()` or `utcnow()` | `datetime.now(UTC)` | `{{ruff DTZ}}` |
| `os.system`, `shell=True` | `subprocess.run([...], check=True)` | `{{ruff S}}` |
| a dependency installed with a bare `pip install` in the project | `{{uv add}}` | review |
