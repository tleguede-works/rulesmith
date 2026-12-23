# Overlay · Kotlin

<!--
GENERATOR NOTES — delete this block in the emitted file.

**Status: documentation-sourced, never applied end-to-end.** No audited project
exists for this stack. Each rule traces to kotlinlang.org, to the kotlinx.coroutines
documentation or to the documentation of the tool it names, and carries a `doc:`
marker. When this overlay is applied to a real project for the first time, log
what turned out to be wrong and fix the file here: the file is what the next
project copies.

Emit alongside `coding-standards.md` and `testing.md`. On a Spring Boot service
this overlay is merged with `java-spring.md`: Spring's rules stay, this file adds
the Kotlin language rows (the `kotlin-spring` compiler plugin, `jackson-module-kotlin`).
An Android app keeps its platform rules in its own section (R11); this file covers
the language, coroutines and the build.

Detection: the Kotlin Gradle or Maven plugin, or `kotlin-stdlib`, in a build
file, or `.kt` sources. The native folders of a Flutter or Expo project carry
Kotlin that the framework generates: the overlay does not apply there.

Verified December 2026: Kotlin 2.4.0 was released in June 2026 and 2.4.20 on
7 September 2026 (kotlinlang.org/docs/whatsnew24.html, whatsnew2420.html); 2.4
makes context parameters stable and drops `-language-version=1.9`, so the K1
compiler is gone. Detekt (detekt.dev) and ktlint (pinterest.github.io/ktlint)
are the usual linters. Gradle version catalogs live in `gradle/libs.versions.toml`
(docs.gradle.org, "Version catalogs").
-->

# Kotlin

## Build and Toolchain

- **The Kotlin version is declared once**, in `{{gradle/libs.versions.toml}}`,
  and the JVM target through a toolchain (`kotlin { jvmToolchain({{21}}) }`), so
  the build does not depend on the JDK of the machine. {{doc: Gradle, "Toolchains
  for JVM projects".}}
- **The Gradle wrapper is committed** and every command runs through
  `./gradlew`; the wrapper's checksum is verified (`distributionSha256Sum`).
- **Dependencies are locked**: Gradle dependency locking or dependency
  verification (`{{gradle/verification-metadata.xml}}`) is on, and CI fails on a
  drift (`dependency-security.md` §Lockfile Discipline).
- **Compiler warnings are errors** (`allWarningsAsErrors = true`), and a
  `@Suppress` names the warning and the reason.
- **A library module uses explicit API mode** (`explicitApi()`), so every public
  declaration states its visibility and its type. {{doc: Kotlin, "Explicit API
  mode".}}

## Null Safety and Types

- **`!!` does not appear in application code.** A value that can be absent is
  handled with `?.`, `?:` or an early return, and an invariant that the type
  cannot express is checked with `requireNotNull` or `checkNotNull` and a message.
- **A Java API's return value is a platform type**: it is given an explicit
  Kotlin type at the call site, nullable unless the Java side is annotated
  (JSpecify or `@NonNull`).
- **`val` over `var`**, and read-only collection types (`List`, `Map`) in a
  signature; a mutable collection stays private.
- **A closed set of cases is a `sealed interface` or an `enum class`**, and a
  `when` over it is an expression with no `else` branch, so a new case fails
  the compile (`coding-standards.md` §Type Safety).
- **A value with a meaning is a value class** (`@JvmInline value class OrderId`),
  not a bare `String` or `Long`.

## Errors

- **An expected failure is a return value** (a sealed result type or a
  nullable), and an exception is for what the caller cannot handle.
- **`runCatching` is not used around a suspending call**: it catches
  `CancellationException` and breaks cancellation. A `catch` of `Exception` in
  suspending code rethrows `CancellationException` first (`coding-standards.md`
  §Error Handling).
- **`require` checks an argument, `check` checks state**, and `error()` marks
  an unreachable branch, each with a message.

## Coroutines

- **Every coroutine has a scope that owns it**: no `GlobalScope`; a class that
  launches work receives a `CoroutineScope` tied to its lifecycle.
  {{doc: kotlinx.coroutines, "Coroutine scope and structured concurrency".}}
- **Dispatchers are injected**, never hard-coded, so a test replaces them; a
  blocking call runs in `withContext(Dispatchers.IO)`.
- **`runBlocking` appears only in `main` and in a bridge to blocking code**,
  never inside a coroutine.
- **Every outgoing call has a timeout** (`withTimeout`), and a `Flow` is
  collected in a scope that is cancelled with its owner.

## Security

- **A query uses bound parameters** (the driver's, Exposed's or JPA's); a
  string template that builds SQL is a defect.
- **A token or reset code comes from `SecureRandom`**, not `kotlin.random.Random`
  (`security.md` §Cryptography).
- **A secret is read from the environment or the platform's store at start-up**,
  into a typed configuration class, never from a committed properties file
  (`security.md` §Environment Files).

## Tests and Gates

- **Coroutines are tested with `runTest`** from `kotlinx-coroutines-test`, which
  skips delays and fails on a coroutine left running; time comes from the test
  scheduler or an injected `Clock`. {{doc: kotlinx-coroutines-test.}}
- **A test name says the behaviour**, in backticks
  (`` fun `rejects an expired token`() ``), on the JVM where backticks are allowed.

| Gate | Command | Blocks |
|---|---|---|
| Build | `{{./gradlew build}}` | a compile error or warning (warnings are errors) |
| Lint | `{{./gradlew detekt}}` | a static-analysis finding |
| Format | `{{./gradlew ktlintCheck}}` | an unformatted file |
| Tests | `{{./gradlew test}}` | a failing test |
| Advisories | `{{dependency scanner}}` | a known vulnerability (`dependency-security.md` §Gates) |

## Banned Patterns

| Banned | Use instead | Enforced by |
|---|---|---|
| `!!` | `?.`, `?:`, `requireNotNull` | `{{detekt UnsafeCallOnNullableType}}` |
| `GlobalScope.launch` | a scope owned by the caller | `{{detekt GlobalCoroutineUsage}}` |
| `runBlocking` inside a coroutine | `suspend` all the way | review |
| `runCatching` around a suspending call | `try`/`catch` that rethrows `CancellationException` | `{{detekt SuspendFunSwallowedCancellation}}` |
| `Thread.sleep` in a coroutine | `delay` | `{{detekt SleepInsteadOfDelay}}` |
| a `when` over a sealed type with `else` | one branch per case | review |
