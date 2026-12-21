# Template · Database Migrations

<!--
GENERATOR NOTES — delete this block in the emitted file.

Owns: how the database schema changes — the migration tool, the file naming,
review, the order of deployment, changes made without downtime, data
backfills, rollback.

Does not own: the queries, transactions and indexes of everyday code
(`data-and-state.md` §Server-Side Persistence), secrets for database access
(`security.md`). It references them.

Detection: a migration tool or folder is present (Flyway, Liquibase, Prisma
Migrate, Alembic, Django migrations, Rails migrations, Knex, TypeORM,
Sequelize, Drizzle Kit, golang-migrate, EF Core migrations), or an ORM with a
schema file.

Standard, verified December 2026: the expand and contract pattern (Martin
Fowler's bliki, "Parallel Change": expand, migrate, contract).
-->

## Definition of Done

A schema change is done when **ALL** of:

1. It is a new migration file created by `{{migration tool create command}}`,
   committed with the code that needs it.
2. It runs on an empty database and on a copy of the current one in CI
   (`{{migrate command}}`).
3. The version of the code that is running now still works after it has run
   (§Changes Without Downtime).
4. Its rollback is written, or the PR says why it cannot be undone.

## The Tool and the Files

- **Every schema change goes through `{{Flyway | Liquibase | Prisma Migrate |
  Alembic | …}}`**, in `{{migrations folder}}`. A change made by hand on a
  database is a defect, even in staging.
- **An applied migration is never edited.** A mistake is fixed by a new
  migration. The tool's checksum check stays on.
- **One migration does one thing**, and its name says it:
  `{{V2026_12_18_1__add_order_status}}`.

## Changes Without Downtime

The running code and the new schema overlap during every deploy. Each change is
split so that both versions work:

- **Add (expand)**: a new column is nullable or has a default; a new table is
  unused. Deploy.
- **Migrate**: the code writes both, then reads the new; existing rows are
  backfilled (§Backfills). Deploy.
- **Remove (contract)**: the old column or table is dropped in a later
  release, once no running code reads it.
- **A rename is an add, a copy and a later drop**, never a `RENAME` the
  running code does not know.
- **An index on a large table is built without locking writes**
  (`{{CREATE INDEX CONCURRENTLY | ONLINE = ON | the engine's form}}`).

## Backfills

- **A backfill runs in batches** of `{{1000}}` rows with a pause, resumable from
  where it stopped, outside the migration transaction.
- **It is idempotent**: run twice, it changes nothing the second time.

## Rollback

- **Each migration has its down step** `{{or: rollback is a new forward
  migration}}`, tested in CI.
- **A destructive change (drop, truncate, type narrowing) is preceded by a
  backup or an export**, and the PR names it.

## Banned Patterns

- Dropping or renaming a column in the same release as the code change.
- A migration that depends on application code that will change later.
- Data fixes in a migration without a `WHERE` that limits them.
- `synchronize: true` / auto schema update in any shared environment.

## When Blocked

- **The tool is unknown or two tools coexist** → ask the owner which one
  owns the schema; record it.
- **A change cannot be split for zero downtime** → write the maintenance
  window into the PR and ask the owner.
