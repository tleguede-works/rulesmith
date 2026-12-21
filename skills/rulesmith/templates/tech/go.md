# Overlay · Go

<!--
GENERATOR NOTES — delete this block in the emitted file.

**Status: documentation-sourced, never applied end-to-end.** No audited project
exists for this stack. Each rule traces to go.dev documentation or to the
documentation of the tool it names, and carries a `doc:` marker. When this overlay
is applied to a real project for the first time, log what turned out to be wrong
and fix the file here: the file is what the next project copies.

Emit alongside `coding-standards.md` and `testing.md`; for a service also
`api-design.md` and `observability.md`. This file supplies the Go mechanisms.
Layering, boundaries and the rule that a test never passes for the wrong reason
stay in `core/` and `domain/`.

Detection: a `go.mod` in the module. A monorepo gets one overlay per module
(`stack-detection.md` §Monorepos).

Verified December 2026: Go 1.27 was released on 19 August 2026 (go.dev/doc/go1.27);
the two latest major releases are supported. golangci-lint v2 reads a
configuration that starts with `version: "2"`; its default group, `standard`,
runs errcheck, govet, ineffassign, staticcheck and unused, and the formatters
(gofmt, goimports, gofumpt, gci) sit under `formatters`, not under `linters`
(golangci-lint.run, migration guide). govulncheck (go.dev/doc/tutorial/govulncheck)
runs as `govulncheck ./...` from the module root.
-->

# Go

## Module and Toolchain

- **`go.mod` states the language version** (`go {{1.26}}`), and CI runs the two
  latest Go releases that the project supports. The `go` line moves with an
  upgrade of the toolchain, in its own commit.
- **`go.sum` is committed**, and `go mod tidy` leaves no diff: CI runs it and
  fails on a change. {{doc: go.dev/ref/mod, "go mod tidy".}}
- **Tools the build needs are declared in `go.mod`** (`tool` directive) and run
  with `go tool <name>`, so every developer and CI use one version.
- **A `replace` directive that points outside the repository is never
  committed.**

## Packages and Layout

- **Code that no other module imports lives under `internal/`**, which the
  compiler enforces. {{doc: go.dev/doc/modules/layout.}}
- **A package is named for what it provides**, in lower case, with no
  underscore, and not `util`, `common` or `helpers`.
- **An interface is declared by the code that uses it**, small, and a function
  accepts an interface and returns a concrete type.
- **`init()` registers nothing and reads nothing**: wiring happens in `main`.

## Errors

- **An error is returned, never ignored**: `{{errcheck}}` fails a dropped error,
  and `_ = f()` carries a comment saying why (`coding-standards.md` §Error
  Handling).
- **An error that crosses a layer is wrapped with context**:
  `fmt.Errorf("load user %s: %w", id, err)`. A caller tests it with `errors.Is`
  or `errors.As`, never by comparing the message.
- **`panic` is for a broken invariant at start-up**, not for an expected failure,
  and `recover` appears only at a goroutine or request boundary that logs the
  panic with its stack.
- **A sentinel or typed error that callers need is exported and documented**;
  the rest stay unexported.

## Concurrency

- **`context.Context` is the first parameter** of a function that blocks or
  calls out, is named `ctx`, and is never stored in a struct.
- **Every goroutine has an owner and a stop**: it ends when its context is
  cancelled, and the code that started it waits for it (`errgroup` or a
  `sync.WaitGroup`). A goroutine with no way to stop is a leak.
- **A channel is closed by its sender**, once. Shared state has one lock or one
  owning goroutine, and `{{go test -race}}` runs in CI.
- **A loop variable is per iteration** from `go 1.22` in `go.mod`; a module on an
  older `go` line is upgraded before it relies on that. {{doc: go.dev/blog/loopvar-preview.}}

## Logging and Configuration

- **One structured logger**, `log/slog`, configured in `main` and passed down;
  a `fmt.Println` or the standard `log` package in service code is a defect
  (`observability.md` §Structured Logs).
- **Configuration is read once at start-up** into a typed struct, validated, and
  passed explicitly; no package reads `os.Getenv` after `main`
  (`security.md` §Environment Files).

## Security

- **`govulncheck ./...` runs in CI** and in the scheduled job that watches the
  default branch (`dependency-security.md` §Scanners).
- **Input is validated at the boundary** into a typed value before it reaches
  business code. A SQL statement uses placeholders, never `fmt.Sprintf`.
- **A random token or id comes from `crypto/rand`**, not `math/rand`
  (`security.md` §Cryptography). An HTTP server sets read, write and idle
  timeouts; `http.ListenAndServe` with the default server is not used.

## Tests and Gates

- **A test is table-driven where cases share a shape**, uses `t.Run` per case,
  `t.Helper()` in helpers and `t.Cleanup` for teardown. Time is injected, never
  read inside the unit under test.
- **A test of a package lives in `<pkg>_test`** and uses only its exported API,
  unless it tests an unexported behaviour that has no other way in.
- **Examples are `Example` functions** with an `// Output:` comment, which
  `go test` runs and compares (`documentation.md` §Examples That Run).

| Gate | Command | Blocks |
|---|---|---|
| Format | `{{gofmt -l .}}` prints nothing | an unformatted file |
| Vet | `{{go vet ./...}}` | a suspicious construct |
| Lint | `{{golangci-lint run}}` | a lint finding (config `version: "2"`) |
| Tests | `{{go test -race ./...}}` | a failing test or a data race |
| Modules | `{{go mod tidy}}` then `{{git diff --exit-code go.mod go.sum}}` | an untidy module |
| Advisories | `{{govulncheck ./...}}` | a reachable vulnerability |

## Banned Patterns

| Banned | Use instead | Enforced by |
|---|---|---|
| `_ = err` with no comment | handle or return the error | `{{errcheck}}` |
| comparing `err.Error()` to a string | `errors.Is`, `errors.As` | review |
| `panic` for an expected failure | return an error | `{{lint rule}}` |
| a goroutine started with no stop | a context and an `errgroup` | review |
| `time.Sleep` to wait for a condition in a test | a channel, a `sync` primitive or a fake clock | review |
| `math/rand` for a secret | `crypto/rand` | `{{gosec G404}}` |
