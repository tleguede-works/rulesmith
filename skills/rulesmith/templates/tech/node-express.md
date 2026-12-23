# Overlay · Node.js / Express

<!--
GENERATOR NOTES — delete this block in the emitted file.

**Status: documentation-sourced, never applied end-to-end.** No audited project
exists for this stack. Each rule traces to expressjs.com, to nodejs.org or to the
documentation of the tool it names, and carries a `doc:` marker. When this overlay
is applied to a real project for the first time, log what turned out to be wrong
and fix the file here: the file is what the next project copies.

Emit alongside `typescript-javascript.md`, `api-design.md`, `error-codes.md` and
`observability.md`. A NestJS project gets `node-nestjs.md` instead, even when it
runs on the Express adapter.

Detection: `express` in a manifest.

Verified December 2026: Express 5 is the active line and needs Node.js 18 or
later; 4.x is in maintenance (expressjs.com/en/support). Express 5 passes a
rejected promise from a handler to the error handler, and its path syntax comes
from path-to-regexp 8: a wildcard is named (`/*splat`), an optional segment is
written in braces (`/user{/:id}`), and `?`, `+`, `()` and regular expressions in
a path string are gone (expressjs.com/en/guide/migrating-5.html). On a project
still on Express 4, §Errors needs a wrapper or `express-async-errors`, and the
upgrade is a decision (`architecture.md` §Decisions).
-->

# Node.js / Express

## Application Structure

- **The app is built by a function** (`createApp(deps)`) that receives its
  dependencies and returns the Express app; `listen` is called only in the entry
  file, so a test mounts the app without a port.
- **A router per resource**, mounted under its path, and a handler is thin: it
  reads the validated input, calls a service, and writes the response. Business
  rules do not live in a handler (`architecture.md` §Dependency Direction).
- **Middleware order is written once, in one file**: security headers, body
  parsing with limits, request id and logging, authentication, routes, the 404
  handler, then the error handler last.

## Validation — the boundary

- **Every body, query and path parameter is parsed by `{{schema library}}`**
  before a handler uses it, and the handler reads the parsed value, never
  `req.body` directly (`security.md` §Validation Is Not the Security Boundary).
- **A body parser has a size limit** (`express.json({ limit: '{{100kb}}' })`),
  and an endpoint that takes uploads names its own limit.

## Errors

- **One error handler**, a four-argument middleware registered last, turns an
  error into a Problem Details response (`error-codes.md` §Wire Format) and logs
  it with the request id.
- **An async handler returns or throws**; Express 5 forwards a rejected promise
  to the error handler, so no `try`/`catch` exists only to call `next(err)`.
  {{doc: Express 5 migration guide, "Rejected promises handled by middleware".}}
- **A stack trace never reaches a response.** `NODE_ENV=production` is set in
  every deployed environment, and the error handler writes a generic message for
  an unexpected error.

## Security

- **`{{helmet}}` sets the security headers**, and `x-powered-by` is disabled
  (`security.md` §Response Hardening).
- **`trust proxy` is set to the exact proxy hops** the deployment has, never
  `true`, so `req.ip` and the rate limiter see the client. {{doc: Express,
  "Express behind proxies".}}
- **Authentication runs as middleware before the routes**, and an
  authorization check sits in the service for every resource it loads
  (`security.md` §Authorization).
- **A rate limit protects authentication and costly endpoints**
  (`{{express-rate-limit}}`), keyed on the client the proxy setting reveals.
- **A query uses the driver's parameters**; a SQL string built from request data
  is a defect.

## Runtime

- **The process stops on `SIGTERM` without dropping requests**: `server.close()`, then the pools
  and queues, within the platform's grace period.
- **Configuration is read once at start-up** into a validated object; no module
  reads `process.env` after that (`security.md` §Environment Files).
- **One structured logger** (`{{pino}}`) with a request id on every line;
  `console.log` in a request path is a defect (`observability.md`
  §Structured Logs).
- **A server sets its timeouts** (`server.requestTimeout`, `headersTimeout`,
  `keepAliveTimeout`) to values the load balancer agrees with.

## Tests and Gates

- **Routes are tested through HTTP** with `{{supertest}}` against `createApp()`
  with test dependencies, including the error and 404 paths (`testing.md`
  §Mock at the Boundary).

| Gate | Command | Blocks |
|---|---|---|
| Types | `{{tsc --noEmit}}` | a type error |
| Lint | `{{eslint .}}` | a rule violation |
| Tests | `{{npm test}}` | a failing test |
| Advisories | `{{npm audit --omit=dev}}` | a known vulnerability (`dependency-security.md` §Gates) |

## Banned Patterns

| Banned | Use instead | Enforced by |
|---|---|---|
| business logic in a route handler | a service the handler calls | review |
| `req.body` used without parsing | the parsed value from the schema | review |
| `app.set('trust proxy', true)` | the exact hop count | review |
| an error handler that sends `err.stack` | a Problem Details body and a log line | review |
| `try`/`catch` whose only job is `next(err)` (Express 5) | return or throw | review |
| a regular expression or `*` unnamed in a path string (Express 5) | a named wildcard `/*splat` | Express 5 start-up error |
