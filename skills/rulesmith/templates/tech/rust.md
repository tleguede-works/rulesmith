# Overlay · Rust

<!--
GENERATOR NOTES — delete this block in the emitted file.

**Status: documentation-sourced, never applied end-to-end.** No audited project
exists for this stack. Each rule traces to The Cargo Book, the Rust reference or
the documentation of the tool it names, and carries a `doc:` marker. When this
overlay is applied to a real project for the first time, log what turned out to be
wrong and fix the file here: the file is what the next project copies.

Emit alongside `coding-standards.md` and `testing.md`; for a service also
`api-design.md` and `observability.md`. This file supplies the Rust mechanisms.
Layering, boundaries and the rule that a test never passes for the wrong reason
stay in `core/` and `domain/`.

Detection: a `Cargo.toml` with a `[package]` or a `[workspace]` table. A workspace
gets one overlay; its members share the lint table (§Lints).

Verified December 2026: the Rust 2024 edition has been stable since Rust 1.85
(February 2025). Cargo (doc.rust-lang.org/cargo): `rust-version` in `[package]`
declares the minimum supported Rust version; resolver "3", the default for edition
2024 and available from Rust 1.84, prefers dependency versions compatible with that
`rust-version`; `[workspace.lints]` is inherited by a member that sets
`[lints] workspace = true` (Rust 1.74). The stable release moves every six weeks:
read the installed `rustc --version` and the release blog before writing a version
into the emitted file.
-->

# Rust

## Package and Toolchain

- **The edition is 2024** (`edition = "2024"`) for new code; an older edition is
  migrated with `cargo fix --edition` in its own commit.
- **`rust-version` is declared** (`{{1.85}}`), CI builds with exactly that
  toolchain and with the latest stable, and raising it is a note in the
  changelog (`git-workflow.md` §Releases). {{doc: Cargo Book, "rust-version".}}
- **`rust-toolchain.toml` pins the channel** the project develops on, so a
  developer and CI use the same compiler and the same `clippy`.
- **`Cargo.lock` is committed** for a binary and for a workspace that ships one,
  and CI builds with `{{cargo build --locked}}`, so a manifest and a lock that
  disagree fail the build.

## Lints

- **Lints are configured in the manifest, not in the source**:
  `[workspace.lints.rust]` and `[workspace.lints.clippy]` at the root, and
  `[lints] workspace = true` in each member. {{doc: Cargo Book, "The lints
  table".}}
- **`unsafe_code = "forbid"`** in the lint table of every crate that has no
  `unsafe` block; a crate that needs `unsafe` is named in §Unsafe.
- **`clippy` runs with warnings as errors** (`-D warnings`) over all targets and
  features, and an `#[allow(...)]` names the lint and carries a reason in
  `reason = "..."`.

## Errors

- **A fallible function returns `Result`**; it never panics on an expected
  failure (`coding-standards.md` §Error Handling).
- **A library defines an error type per module** (`{{thiserror}}` or a hand
  written enum) that callers can match; an application uses `{{anyhow}}` at
  its top level to add context. The two are not mixed in a public signature.
- **`unwrap()` and `expect()` appear in tests and where an invariant has been
  established on the line above; `expect` states that invariant.** In other code
  `{{clippy::unwrap_used}}` fails the build.
- **`?` propagates, and a conversion keeps the source** (`#[from]` or
  `source()`), so the chain reaches the log.
- **A value that must be used is marked `#[must_use]`**, and a `Result` is never
  discarded with `let _ =` without a comment.

## Unsafe

- **Every `unsafe` block has a `// SAFETY:` comment** stating the condition that
  makes it sound and why it holds here; `{{clippy::undocumented_unsafe_blocks}}`
  fails a block without one.
- **An `unsafe fn` body uses explicit `unsafe` blocks.** Edition 2024 warns on a
  call inside an `unsafe fn` that has none (`unsafe_op_in_unsafe_fn`).
  {{doc: the Rust edition guide, "Unsafe functions".}}
- **`unsafe` stays in a small module** with a safe public interface, and the
  crates that contain it are listed here: `{{crates with unsafe}}`. A new
  `unsafe` block is a decision (`architecture.md` §Decisions).

## Ownership and Async

- **A function borrows (`&T`) unless it needs to own**; a `clone()` that exists
  to satisfy the borrow checker carries a comment saying what it avoids.
- **No blocking call inside an `async fn`**: file, network and CPU-heavy work go
  to the runtime's async API or to its blocking pool (`{{tokio::task::spawn_blocking}}`).
- **A spawned task has an owner**: its handle is awaited or its cancellation is
  tied to a shutdown signal. A lock guard is never held across an `.await`.
- **A public async function names the runtime** it needs in its documentation,
  and a library does not start a runtime of its own.

## Dependencies and Features

- **A feature is additive**: enabling it never removes an item or changes a
  behaviour another crate relies on. A pair of mutually exclusive features is
  a defect.
- **`cargo deny check` and `cargo audit` run in CI** (licences, bans, duplicate
  versions, RustSec advisories), and `deny.toml` is committed
  (`dependency-security.md` §Gates).
- **A public library runs `cargo semver-checks` before a release**
  (`api-design.md` §Versioning and Deprecation).

## Tests and Gates

- **Unit tests sit in the module** (`#[cfg(test)] mod tests`), integration tests
  in `tests/`, and examples that document the public API are documentation tests
  (`documentation.md` §Examples That Run).
- **A test never sleeps to wait for a condition**: it awaits an event or uses a
  paused clock.

| Gate | Command | Blocks |
|---|---|---|
| Format | `{{cargo fmt --all --check}}` | an unformatted file |
| Lint | `{{cargo clippy --all-targets --all-features --locked -- -D warnings}}` | a lint finding |
| Tests | `{{cargo test --workspace --locked}}` | a failing test |
| Documentation tests | `{{cargo test --doc --locked}}` | an example that no longer compiles |
| Dependencies | `{{cargo deny check}}` | a banned licence, source or advisory |
| Docs | `{{cargo doc --no-deps}}` with `RUSTDOCFLAGS="-D warnings"` | a broken intra-doc link |

## Banned Patterns

| Banned | Use instead | Enforced by |
|---|---|---|
| `unwrap()` or `expect("")` outside tests | `?` or an `expect` that states the invariant | `{{clippy::unwrap_used}}` |
| `panic!`, `todo!` or `unimplemented!` on a reachable path | return an error | `{{clippy::panic, clippy::todo}}` |
| an `unsafe` block with no `// SAFETY:` | the comment, or a safe API | `{{clippy::undocumented_unsafe_blocks}}` |
| `#[allow(...)]` with no reason | `#[allow(..., reason = "...")]` or fix the lint | `{{clippy::allow_attributes_without_reason}}` |
| `std::mem::transmute` where a conversion exists | `from`, `try_from`, `to_ne_bytes` | review |
| holding a `MutexGuard` across `.await` | scope the guard before the await | `{{clippy::await_holding_lock}}` |
| a `*` version requirement in `Cargo.toml` | a caret requirement on a released version | `{{cargo deny}}` |
