# Postgres migration — phase 1 (schema + data), 2026-11-26

The catalogue now has a Postgres shape. **The application still runs on SQLite**;
switching it over is phase 2 (see the end of this file). This page is the honest
state of the migration and the exact commands.

## What is already true

| | |
|---|---|
| Supabase project | `Alayainsider` (`lkxsekhetjlmwqkkuiyt`, ap-south-1) |
| Migration applied | `alaya_catalogue_schema` |
| Tables | 32 |
| Columns | 347 — identical to the SQLite file, verified column by column |
| Primary keys | 32 (all text/uuid; the app supplies ids, so there are no sequences) |
| Foreign keys | 16, enforced |
| Indexes | 52 (20 named + 32 primary-key) |
| Rows | **0** — the data load is the one step that needs your database password |

## Reproducing it

The schema is *generated* from the live SQLite file, not hand-written, so the two
engines cannot drift:

```bash
node scripts/export-pg-schema.mjs > db/postgres/schema.sql   # DDL from SQLite
node scripts/pg-verify.mjs --emit db/postgres                # rehearse + write data.sql
```

`pg-verify.mjs` applies the DDL and copies every row into **PGlite** — real
Postgres 17 compiled to WASM, no server, no credentials. It is the rehearsal for
production: the SQL it emits is byte-for-byte what Supabase would receive. It
fails loudly if any table's row count differs, if a foreign key is not enforced,
or if the write path breaks after the copy.

## Loading the data (one command, needs you)

The management API redacts every secret and the database password is not
readable through it, so this step cannot be done by the agent:

```bash
DATABASE_URL='postgresql://postgres:<password>@db.lkxsekhetjlmwqkkuiyt.supabase.co:5432/postgres' \
  node scripts/push-to-postgres.mjs
```

- Password: Supabase → Project Settings → Database.
- Use the **direct** connection (`:5432` on `db.<ref>.supabase.co`) or the
  **session pooler**. The **transaction** pooler (`:6543`) resets session state
  between statements and will not run this DDL reliably.
- It is idempotent: a second run reports "nothing to do"; `--force` truncates and
  reloads. `--verify` prints counts without writing. `--schema-only` does DDL only.
- Everything runs in one transaction — the catalogue arrives complete or not at all.

Rehearse without a server at any time:

```bash
node scripts/push-to-postgres.mjs --pglite /tmp/pgdata
```

## Two dialect decisions worth knowing

1. **Timestamps stay TEXT.** SQLite stores `2026-11-26 09:18:23` as text, and the
   application compares dates as strings (`where published_at <= ?`). A Postgres
   `timestamptz` would change those comparisons and every response shape, so the
   default is `to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')` — same
   bytes, same ordering, no code changes.
2. **Booleans stay INTEGER.** `is_featured`, `is_active`, `show_in_nav` and
   friends are 0/1 integers in SQLite and were read as truthy numbers throughout.
   Typing them `boolean` would silently break every `if (row.is_active)` and every
   `where is_active = 1`.

Both choices are reversible later; neither blocks phase 2.

## Phase 2 — switching the application over (not done)

Measured, not estimated:

| | |
|---|---|
| Files that touch the database | 97 |
| `prepare()` call sites | 1,508 (`get` 678, `run` 656, `all` 174) |
| Distinct SQL statements | 1,003 |
| `exec()` / `transaction()` / `pragma()` | 52 / 7 / 13 |
| SQLite-only constructs | 77 `INSERT OR …`, 16 `ON CONFLICT`, 41 `PRAGMA` sites, `LIKE` (case-insensitive in SQLite) |

There is exactly one choke point — `src/lib/db.ts` exports `getDb()` — which
makes a strangler migration possible: keep the `prepare().get/all/run` surface,
translate SQLite SQL to Postgres underneath, and move call sites to an async
repository later, file by file. The catch, stated plainly: `better-sqlite3` is
synchronous and `pg` is not, so preserving that surface means either a worker
thread that blocks on each query (works, but every query becomes a network round
trip on the event loop) or rewriting the 1,508 call sites to `await`.

That choice is the next decision, and it is the reason the app has not been
flipped in this phase: a half-migrated data layer is worse than a deliberate one.
