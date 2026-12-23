# Overlay · .NET / C#

<!--
GENERATOR NOTES — delete this block in the emitted file.

**Status: documentation-sourced, never applied end-to-end.** No audited project
exists for this stack. Each rule traces to learn.microsoft.com or to the
documentation of the tool it names, and carries a `doc:` marker. When this overlay
is applied to a real project for the first time, log what turned out to be wrong
and fix the file here: the file is what the next project copies.

Emit alongside `coding-standards.md` and `testing.md`; for an ASP.NET Core
service also `api-design.md`, `error-codes.md` and `observability.md`. This file
supplies the .NET mechanisms. Layering, boundaries and the rule that a test never
passes for the wrong reason stay in `core/` and `domain/`.

Detection: a `*.csproj`, `*.sln` or `*.slnx` in the module. An F#-only solution
(`*.fsproj`) is not covered: the language rows do not apply, and R11 builds its
technology section.

Verified December 2026: .NET 11 was released on 10 November 2026 as a Standard
Term Support release, with C# 15 as the default language version of `net11.0`;
.NET 10 is the Long Term Support release, and .NET 8 and .NET 9 reached end of
support the same day (learn.microsoft.com/dotnet/core/whats-new/dotnet-11,
dotnet.microsoft.com/platform/support/policy). ASP.NET Core 11 emits OpenAPI 3.2
documents by default. NuGet Audit is on by default in the SDK and reads
transitive packages (`NuGetAuditMode`, learn.microsoft.com/nuget/concepts/auditing-packages).
Central Package Management reads `Directory.Packages.props`
(learn.microsoft.com/nuget/consume-packages/central-package-management).
Pick the target the project already uses; write `net10.0` for a project that
must stay on the LTS line.
-->

# .NET / C#

## SDK and Project Files

- **`global.json` pins the SDK** (`{{10.0.100}}`, `rollForward: latestFeature`),
  so every developer and CI build with one SDK band. {{doc: global.json overview.}}
- **`Directory.Build.props` holds the settings every project shares**:
  `TargetFramework`, `Nullable`, `TreatWarningsAsErrors`, `AnalysisLevel`. A
  project file repeats none of them.
- **`<Nullable>enable</Nullable>` and `<TreatWarningsAsErrors>true</TreatWarningsAsErrors>`**
  are set for every project; a `#nullable disable` or a `#pragma warning disable`
  names the warning and the reason on the same line.
- **The target framework moves in its own commit**, with the SDK in
  `global.json` and the CI image, and the breaking-change list of that release
  read before the change (`architecture.md` §Decisions).

## Packages

- **Versions live in `Directory.Packages.props`** (Central Package Management);
  a `PackageReference` carries no `Version`. {{doc: Central Package Management.}}
- **`packages.lock.json` is committed** (`RestorePackagesWithLockFile`), and CI
  restores with `{{dotnet restore --locked-mode}}`, so a drift fails the build
  (`dependency-security.md` §Lockfile Discipline).
- **NuGet Audit runs on restore and its warnings are errors**
  (`NuGetAuditMode` `all`, `NuGetAuditLevel` `{{moderate}}`); a suppressed
  advisory carries its reason and a review date (`dependency-security.md`
  §When a Fix Is Not Available).
- **Adding a package** follows `coding-standards.md` §Dependencies and
  `dependency-security.md` §Admitting a Package; the command is
  `{{dotnet add package <name>}}`.

## Types and Nullability

- **A nullable warning is fixed, not silenced**: the null-forgiving operator
  `!` carries a comment that says why the value cannot be null.
- **A record type holds a value**, a `required` property marks what a caller
  must set, and an `init` accessor replaces a public setter on data that does not
  change after construction.
- **A fixed set of cases is an enum or a closed hierarchy**, and a `switch`
  over it has no discard arm that hides a new case (`coding-standards.md`
  §Type Safety). {{doc: C# 15, union types and closed hierarchies.}}
- **`dynamic` and `object` do not appear in a public signature.** Untrusted
  input is bound to a typed request model and validated at the boundary.

## Errors

- **An exception is for a failure, not for control flow.** A method that
  expects a miss returns a `TryGet` result or a nullable value.
- **`catch (Exception)` appears only at a request, message or host boundary**,
  logs the exception, and rethrows with `throw;` or maps it to a response; a
  rethrow never uses `throw ex;`, which loses the stack (`coding-standards.md`
  §Error Handling).
- **An ASP.NET Core service answers errors as Problem Details**:
  `AddProblemDetails()` with an exception handler, and a stack trace is never in
  a response outside Development (`error-codes.md` §Wire Format).

## Async

- **Async all the way**: no `.Result`, `.Wait()` or `GetAwaiter().GetResult()`
  on a task in application code; `async void` only for an event handler.
- **A `CancellationToken` is the last parameter** of every method that does I/O,
  and it is passed to every call that accepts one, down to the database and the
  HTTP client.
- **Time is read from an injected `TimeProvider`**, never from `DateTime.Now`,
  and stored as UTC or `DateTimeOffset`. {{doc: TimeProvider class.}}
- **`HttpClient` comes from `IHttpClientFactory`** (named or typed client) with
  a timeout and a resilience handler; a `new HttpClient()` per call exhausts
  sockets.

## Configuration and Logging

- **Configuration binds to an options class** (`IOptions<T>`) validated on
  start (`ValidateOnStart`), and no class reads `Environment.GetEnvironmentVariable`
  outside the host setup.
- **A secret is never in `appsettings*.json`**: user secrets in development, the
  platform's secret store elsewhere (`security.md` §Environment Files).
- **Logs use message templates**, `logger.LogInformation("Order {OrderId}
  placed", id)`, never string interpolation, so fields stay structured
  (`observability.md` §Structured Logs). {{doc: CA2254.}}

## Security

- **A query uses parameters**: LINQ, `FromSql` with an interpolated
  `FormattableString`, or a `DbParameter`; `FromSqlRaw` with a concatenated
  string is a defect.
- **Every endpoint has an authorization decision**: a fallback policy that
  requires an authenticated user, and `[AllowAnonymous]` written on the few
  endpoints that are public (`security.md` §Authorization).
- **A token or reset code comes from `RandomNumberGenerator`**, not
  `System.Random` (`security.md` §Cryptography). Data protection keys are
  persisted to a shared store when the app runs on more than one instance.

## Tests and Gates

- **`{{xUnit v3 | NUnit | MSTest}}` is the runner**; a test project is
  `<Project>.Tests`, and an integration test of the HTTP surface uses
  `WebApplicationFactory<T>` against a real database in a container
  (`testing.md` §Environment vs Logic).
- **A test owns its time and randomness** through a fake `TimeProvider` and a
  seeded generator.

| Gate | Command | Blocks |
|---|---|---|
| Restore | `{{dotnet restore --locked-mode}}` | a lock that disagrees, an audited advisory |
| Build | `{{dotnet build --no-restore}}` | a compiler or analyzer warning (warnings are errors) |
| Format | `{{dotnet format --verify-no-changes}}` | an unformatted file or a style violation |
| Tests | `{{dotnet test --no-build}}` | a failing test |
| Advisories | `{{dotnet list package --vulnerable --include-transitive}}` | a known vulnerability (`dependency-security.md` §Gates) |

## Banned Patterns

| Banned | Use instead | Enforced by |
|---|---|---|
| `.Result`, `.Wait()` on a task | `await` | `{{CA2012, VSTHRD002}}` |
| `async void` outside an event handler | `async Task` | `{{VSTHRD100}}` |
| `throw ex;` | `throw;` | `{{CA2200}}` |
| string interpolation in a log call | a message template | `{{CA2254}}` |
| `new HttpClient()` per call | `IHttpClientFactory` | review |
| `DateTime.Now` in domain code | an injected `TimeProvider` | `{{banned API analyzer}}` |
| `FromSqlRaw` with a built string | `FromSql` or parameters | `{{EF1002}}` |
