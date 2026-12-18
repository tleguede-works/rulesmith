# Template · HTTP API Design

<!--
GENERATOR NOTES — delete this block in the emitted file.

Owns: the shape of the HTTP API this project serves — resources and methods,
status codes, the contract file, pagination, filtering, versioning,
deprecation, idempotency, rate limits, concurrency control on the server side.

Does not own: the error body and its codes (`error-codes.md`), authentication
and authorization (`security.md`), the APIs this project calls
(`external-system-contracts.md`), how a client fetches and caches
(`data-and-state.md`). It references them.

Detection: the project serves an HTTP API (a server framework in a manifest,
route or controller files), or it has an OpenAPI or AsyncAPI document.

Standards, verified December 2026:
- RFC 9110 (HTTP Semantics): PUT, DELETE and the safe methods are idempotent;
  POST is not. `ETag`, `If-Match` and 412 Precondition Failed.
- RFC 6585: 428 Precondition Required, 429 Too Many Requests.
- RFC 8288 (Web Linking): the `Link` header, e.g. `rel="next"`.
- RFC 9745 (March 2025): the `Deprecation` header; RFC 8594: `Sunset`.
- OpenAPI 3.2.1 (September 2026).
- Still Internet-Drafts in December 2026, so their header names belong to the
  project's decision, not to a standard: Idempotency-Key, and RateLimit /
  RateLimit-Policy.
-->

## Definition of Done

A change to the API is done when **ALL** of:

1. The contract `{{path to openapi.yaml}}` describes it, and the contract
   check (`{{lint / diff command}}`) passes.
2. A removed or renamed field, endpoint or status is a breaking change: it
   follows §Versioning and Deprecation, never ships silently.
3. Every error it returns is Problem Details (`error-codes.md`).
4. A list endpoint it adds is paginated (§Collections).

## The Contract

- **The OpenAPI document is the specification** `{{design-first: written
  before the code | code-first: generated from the code and committed}}`. The
  committed file and the running service never disagree; CI checks it.
- **A breaking change is detected by a tool** (`{{oasdiff | openapi-diff}}`)
  comparing the contract with the default branch, not by a reviewer's memory.

## Resources and Methods

- **A URL names a resource, a method names the action**: `POST /orders`,
  `GET /orders/{id}`, `PATCH /orders/{id}`. A verb in a path
  (`/createOrder`) is used only for an action that is not a state change of a
  resource, and is then a `POST`.
- **`GET` never changes state.** `PUT` and `DELETE` are idempotent: calling
  them twice leaves the same state as once.
- **Status codes are exact**: 201 with `Location` on creation, 204 with no
  body, 400 for a malformed request, 422 for a valid request the rules refuse,
  401 unauthenticated, 403 forbidden, 404, 409 for a conflict with the current
  state, 412 when `If-Match` fails, 429 when limited.
- **Field names follow one convention** `{{camelCase | snake_case}}`, dates are
  RFC 3339 strings in UTC, money is an integer of the minor unit plus a
  currency code, identifiers are opaque strings.

## Collections

- **Every list is paginated** with `{{cursor | page + size}}`, a default size
  of `{{20}}` and a maximum of `{{100}}`; the response gives the next cursor
  or a `Link` header with `rel="next"`.
- **Filters and sort keys are an allowlist**, documented in the contract. An
  unknown filter is a 400, never ignored.

## Writes That Can Be Retried

- **A `POST` that creates or pays accepts an idempotency key**
  (`{{Idempotency-Key}}` header): the same key with the same body returns the
  first result; with another body, 422.
- **An update to a shared resource requires `If-Match`** with the `ETag` it
  read; without it, 428.

## Versioning and Deprecation

- **The version is `{{in the path: /v1 | in a header | in the media type}}`**,
  and a new major version exists only for a breaking change.
- **A deprecated endpoint answers with `Deprecation`** and, once a date is set,
  `Sunset`, and its contract entry says what replaces it.
- **Adding an optional field or an endpoint is not breaking; removing,
  renaming, retyping or making a field required is.**

## Limits

- **Every public endpoint has a rate limit** (`{{per key / per IP, values}}`)
  and answers 429 with `Retry-After`.
- **Every body has a size limit and every list a page maximum**, so no single
  request can exhaust the service.

## Banned Patterns

- Returning 200 with an error inside the body.
- An endpoint that returns a database entity whole.
- A list endpoint without a maximum page size.
- A breaking change on an existing version.

## When Blocked

- **Design-first or code-first is undecided** → ask the owner; record it.
- **A consumer depends on an undocumented behaviour** → record it in the
  contract as it is, then decide its future through §Versioning and
  Deprecation.
