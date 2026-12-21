# Template · Messaging and Background Jobs

<!--
GENERATOR NOTES — delete this block in the emitted file.

Owns: work that runs outside the request — queue producers and consumers,
event publication, background and scheduled jobs: delivery guarantees,
idempotency, retries, dead letters, ordering, and the transactional outbox.

Does not own: the HTTP API (`api-design.md`), what the logs and traces carry
(`observability.md`), the database schema (`database-migrations.md`). It
references them.

Detection: a queue or broker client, a job library or a scheduler in a
manifest (BullMQ, Bee-Queue, Agenda, kafkajs, amqplib, @aws-sdk/client-sqs,
Google Pub/Sub, Celery, RQ, Sidekiq, Hangfire, Quartz, Spring Kafka / AMQP,
@nestjs/bull, @nestjs/schedule, node-cron), or an AsyncAPI document.

Standards and patterns, verified December 2026:
- microservices.io, Transactional Outbox: store the message in the database in
  the same transaction as the state change; a relay publishes it, and can
  publish it more than once.
- microservices.io, Idempotent Consumer: a consumer records the ids of the
  messages it processed and skips a duplicate.
- AsyncAPI 3.1 for the message contract; CloudEvents 1.0.2 when the project
  uses it as its event envelope.
-->

## Definition of Done

A change to a producer, a consumer or a job is done when **ALL** of:

1. A consumer or job it adds is idempotent (§Idempotency), and a test runs it
   twice on the same message.
2. Its failure path is defined: retries with a limit, then a dead-letter queue
   or a failed-jobs table that someone watches.
3. A message it publishes after a database change goes through the outbox
   (§Publishing).
4. The message format is in the contract `{{asyncapi file | schema registry}}`.

## Delivery

- **Delivery is at least once.** Every consumer is written for a message that
  arrives twice, late, or out of order; "exactly once" is not assumed from any
  broker setting.
- **A message carries an id, a type, a source, a time and a schema version**
  ({{CloudEvents attributes | the project's envelope}}); the payload holds ids
  and the facts of the event, never a whole entity.

## Publishing

- **A state change and the message announcing it are committed together**:
  the message is written to the outbox table in the same transaction, and
  `{{relay}}` publishes it. Publishing to the broker inside the transaction, or
  after it without an outbox, loses or invents events.

## Idempotency

- **Each consumer records the message ids it has processed** (or uses a
  natural key with a unique constraint) in the same transaction as its effect,
  and skips a message it has already seen.
- **A job that sends an email, charges or calls a third party carries an
  idempotency key** to that system, so a retried job does not repeat the effect.

## Retries and Failures

- **Retries back off exponentially, with jitter, up to {{N}} attempts**; a
  validation error is not retried.
- **A message that still fails goes to the dead-letter queue**
  `{{name}}` with its error, and an alert fires when that queue is not empty.
- **A consumer never acknowledges before its effect is committed.**

## Ordering and Concurrency

- **Ordering is guaranteed only per key** ({{partition key | message group}});
  a consumer that needs order for an entity uses that entity's id as the key.
- **A scheduled job runs once per schedule across all instances**: a lock or
  the scheduler's own guarantee (`{{mechanism}}`), never "we only run one
  replica".
- **A job is resumable**: it processes in batches and records its progress, so
  a restart continues instead of starting over.

## Banned Patterns

- Publishing to the broker inside a database transaction.
- A consumer that catches every error and acknowledges anyway.
- A retry loop without a limit.
- A payload that contains secrets or a full personal record.

## When Blocked

- **The broker's delivery guarantee is unclear** → record it as a fact to verify
  in `external-system-contracts.md`, and write the consumer for at-least-once.
- **No dead-letter mechanism exists** → ask the owner; never drop a failed
  message silently.
