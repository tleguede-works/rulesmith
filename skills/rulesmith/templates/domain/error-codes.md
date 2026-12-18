# Template · Error Codes and Incident References

<!--
GENERATOR NOTES — delete this block in the emitted file.

Owns: the error catalogue, the code format, the rule "one failure point, one
code", the wire format of an error response (RFC 9457 Problem Details), and the
incident reference that ties a response a user saw to the log line of the
failure. A failure at a customer site arrives as a screenshot or a phone call;
the code and the reference on that screen are the only way back to the line.

Does not own: how the client normalizes and displays an error
(`errors-and-loading-states.md`), the framework mechanism that produces the
response (the tech overlay, e.g. `java-spring.md` §Error Handling), or what a
log line is allowed to contain (`security.md`). It references them.

Detection: the project serves an HTTP API, or the project's documents hold an
error catalogue (`ERR-…`, a table of error messages). Read that catalogue
first: when it exists, it is the specification, and the code follows it.

Standard: RFC 9457 (July 2023, obsoletes RFC 7807). Verified points the rules
below depend on: `application/problem+json`; `type` is a URI reference and the
primary identifier, default `about:blank`; `status` must equal the HTTP status
of the response; `title` does not change between occurrences except for
localization; consumers do not parse `detail`; unknown extension members are
ignored by clients, and extension names use letters, digits and `_`, three
characters or more; several problems of one type go in an extension array (the
RFC's own example is `errors` with `detail` and `pointer`); problem details are
not a debugging tool, so no stack dump. A project that already returns another
documented envelope keeps it in adoption mode: replace the §Wire Format section
with that envelope, and keep every other section.

Fill every {{…}} from the project: the format the code or the catalogue already
uses wins over the examples. A divergence between the catalogue and the code
(same code, two meanings) is a question for the owner, never a silent choice.
-->

# Error Codes

## The Catalogue

- **One catalogue, one place: `{{path of the error catalogue}}`.** Each row:
  code, problem `type` URI, HTTP status, the title shown to the user, the cause,
  and where it is raised. The code constants (`{{constants module}}`) and the
  client's message table are derived from it; a code absent from the catalogue
  is not used.
- **Format: `{{ERR-<DOMAIN>-<NNN>}}`.** `{{DOMAIN}}` is a business domain of the
  project (`{{list of domain prefixes}}`) or `TEC` for technical failures; `NNN`
  is a number never reused. A retired code stays in the catalogue, marked
  retired.
- **A code means one thing.** The same code in the catalogue and in the code has
  the same cause, the same `type` and the same title. Renumbering a released code
  is forbidden: support and the clients already rely on it.

## Wire Format

- **Every error response is a Problem Details object** (RFC 9457), served as
  `application/problem+json`.
- **`type` identifies the problem**: `{{base URI}}/{{code in lower case}}`, one
  stable URI per catalogue code. Clients branch on `type` (or on `code`), never on
  `title` or `detail`.
- **`status` equals the HTTP status of the response.** A body that says 404 on a
  500 response is a defect.
- **`title` is the catalogue title**, identical for every occurrence of the code
  (translated, never reworded).
- **`detail` explains this occurrence to a human** and holds nothing a client
  parses. Field-level validation failures go in an `errors` array, one entry per
  field, each with `detail` and `pointer` (a JSON Pointer into the request).
- **Extensions carry the project's own fields**: `code` (the catalogue code) and
  `incident` (§Incident Reference). Extension names use letters, digits and `_`,
  three characters or more. Clients ignore extensions they do not know; adding
  one is not a breaking change, removing one is.
- **A 5xx body carries no stack trace, exception class, SQL or internal host
  name.** The log line has them; the response does not (`security.md`).

## One Failure Point, One Code

- **Every business refusal has its own code** (4xx), from the catalogue.
- **Every technical failure point has its own code** (5xx): each external call
  (`{{list of external systems}}`), each scheduled job, each integration that can
  fail. A single generic code for every 5xx is forbidden: it tells support that
  something failed, never what.
- **The unexpected-exception handler is the last resort, not the default.** It
  returns `{{ERR-TEC-000}}`. A failure that reaches it twice in production gets
  its own code and its own handling.

## Incident Reference

- **Every 5xx response carries an incident reference** in the `incident`
  extension: `{{format, e.g. 8 characters from A-Z and 2-9}}`, short enough to be
  read over the phone, generated once per request and placed in the logging
  context (`{{logging context key}}`).
- **The log line of the failure carries the code, the incident reference and the
  full exception.** The response carries the code, the reference and the
  catalogue title, nothing more.
- **The user sees both.** The client displays the title, then
  `{{e.g. Code: ERR-PAY-002 · Reference: 7F3K92QD}}`, and never replaces a server
  code with one of its own.
- **Finding an incident is one search**: the reference in the log tool
  (`{{log query}}`) returns the request, its code and its stack trace.

## Definition of Done

An error change is complete when **ALL** of:

1. Every new code is in the catalogue, with `type`, status, title and cause.
2. Every new failure point (external call, job) has its own code and a test that
   asserts the code and the `type` in the response.
3. A 5xx test asserts the incident reference in the response body and in the log
   line, and asserts that the body holds no stack trace.
4. No catalogue code changed meaning, `type` or status.

## Banned Patterns

| Banned | Use instead | Enforced by |
|---|---|---|
| a code written as a literal outside the constants | the constant derived from the catalogue | review |
| one generic code for every technical failure | one code per failure point | review |
| an error body that is not `application/problem+json` | the Problem Details object | test |
| a `status` member that differs from the HTTP status | the response status | test |
| a client branching on `title` or `detail` text | `type` or `code` | review |
| a stack trace or exception class in a response body | the log line, keyed by the incident reference | test |
| a 5xx without incident reference | the reference in the body and the log | test |
| a code reused with a new meaning | a new number | review |

## When Blocked

- The catalogue and the code disagree on a code: stop, list both meanings, and
  ask the owner which one is released. Do not pick one.
- A failure point has no code in the catalogue: add the row with the next free
  number in the same change; never reuse a retired number.
