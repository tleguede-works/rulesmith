# Template · Observability

<!--
GENERATOR NOTES — delete this block in the emitted file.

Owns: what a running service emits so a failure can be found from the outside —
structured logs, traces and their propagation, metrics, health endpoints, and
alerts tied to user-visible symptoms.

Does not own: what a log line is allowed to contain (`security.md` §Logging),
the error codes and the incident reference shown to a user (`error-codes.md`),
performance budgets (`performance.md`). It references them.

Detection: the project runs as a service (a server framework, a worker, a
queue consumer, a scheduled job), or it already has a logging, tracing or
metrics dependency (OpenTelemetry, Micrometer, pino, winston, structlog,
Serilog, a Prometheus client, Sentry).

Standards, verified December 2026:
- W3C Trace Context (Level 1, W3C Recommendation, 23 November 2021): the
  `traceparent` and `tracestate` headers. Level 2 is still a Candidate
  Recommendation Draft: do not depend on it.
- OpenTelemetry: traces, metrics and logs are supported signals; the logs data
  model is Stable (TraceId, SpanId, SeverityNumber on each record); the HTTP span
  attributes `http.request.method`, `http.response.status_code`,
  `server.address` and `error.type` are Stable, and a server span is named
  `{method} {http.route}`, never after the raw path.
- Google SRE book: the four golden signals are latency, traffic, errors and
  saturation.
-->

## Definition of Done

A change to a request path, a job or a consumer is observable when **ALL** of:

1. Every log line it adds is structured (one JSON object, or the logger's
   key-value form), carries the trace id, and passes `security.md` §Logging.
2. A failure it can produce is logged once, at the boundary that handles it,
   with its error code (`error-codes.md`), and not again on the way up.
3. An outgoing call it adds propagates the trace context.
4. A new endpoint or job appears in the metrics without extra code, or the
   change adds its metric.

## Structured Logs

- **One logger, configured once** (`{{logger}}`), writing JSON to standard
  output in production. A `console.log` / `print` in service code is a defect.
- **Every line carries**: timestamp, level, message, service name, environment,
  trace id and span id, and the request or job identifier.
- **Levels mean something**: `error` = a request or a job failed and someone
  acts on it; `warn` = degraded but served; `info` = a business event or a
  lifecycle event; `debug` = off in production.
- **A message is a constant string; the variable parts are fields**:
  `log.info("order paid", { orderId })`, never an interpolated sentence. A
  search for the event then finds every occurrence.

## Traces

- **Instrumentation is OpenTelemetry** ({{the SDK or agent for the stack}}),
  exported over OTLP to `{{collector or backend}}`.
- **The incoming `traceparent` header is honoured**, and every outgoing HTTP
  call, message and job carries it. A trace that stops at a queue hides the
  half of the failure that happened after it.
- **A server span is named after the route template** (`GET /orders/{id}`),
  never after the concrete path: one name per route keeps the cardinality
  bounded.
- **A failed span records `error.type`** and its status; the exception is
  recorded once, on the span that handled it.

## Metrics

- **Each service exposes the four golden signals**: latency (as a histogram,
  not an average), traffic, errors, and saturation (queue depth, pool usage).
- **A label never holds an unbounded value**: no user id, no raw path, no
  free text. Each distinct label value is a new time series.
- **Metric names follow the stack's convention** ({{OpenTelemetry semantic
  conventions | Prometheus naming}}), with the unit in the name or the metadata.

## Health and Alerts

- **A liveness endpoint answers whether the process runs; a readiness endpoint
  answers whether it can serve** (its database, its required dependencies).
  Neither returns internal detail to an unauthenticated caller.
- **An alert fires on a symptom the user sees** (error rate, latency objective
  burning, a queue that grows), never on a single cause like CPU. Each alert
  links to its runbook `{{runbook location}}`.

## Banned Patterns

- Logging a request or response body whole.
- Catching an exception only to log it and rethrow it (it is then logged twice).
- A metric label built from user input.
- A health check that calls every downstream system on each probe.

## When Blocked

- **No logging or tracing library is chosen** → ask the owner; record it as an
  open question, never add a second logger next to the first.
- **The backend that receives the telemetry is unknown** → emit to standard
  output and OTLP defaults, and record the question.
