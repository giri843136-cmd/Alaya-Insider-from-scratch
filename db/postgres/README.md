# Postgres migration — phase 1 (schema + data), 2026-11-26

The catalogue has a Postgres shape **and its data**: all 668 rows are live in
Supabase, verified against the source database. The application still runs on
SQLite by default — `DB_BACKEND=postgres` switches it over (see the end of this
file). This page is the honest state of the migration and the exact commands.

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
| Rows | **668**, loaded 2026-11-26 and verified table by table (see below) |

## Reproducing it

The schema is *generated* from the live SQLite file, not hand-written, so the two
engines cannot drift:

```bash
node scripts/export-pg-schema.mjs > db/postgres/schema.sql   # DDL from SQLite
node scripts/pg-verify.mjs --emit db/postgres                # rehearse + write data.sql
```

Regenerate the pair with `npm run pg:export-schema` and `npm run pg:migration`.

`pg-verify.mjs` applies the DDL and copies every row into **PGlite** — real
Postgres 17 compiled to WASM, no server, no credentials. It is the rehearsal for
production: the SQL it emits is byte-for-byte what Supabase would receive. It
fails loudly if any table's row count differs, if a foreign key is not enforced,
or if the write path breaks after the copy.

## Loading the data

**Two routes. The first needs nothing from you.**

### What actually happened (2026-11-26, recorded so nobody re-guesses)

The GitHub integration **never fired for this project**, and the repository is
private, so the raw-URL workaround was not available either. The owner loaded
the data by pasting `20261126120000_alaya_catalogue_data.sql` into the Supabase
SQL Editor — it answered "Success. No rows returned", which is what a data
migration says.

Verified afterwards against the source database: **all 18 populated tables match
row for row** (668 rows; products 20, categories 491, affiliate_links 40,
site_settings 28), and content fingerprints — `md5(string_agg(... order by id))`
over products.name, categories.name, categories.slug, brands.name and
comparisons.title — are **identical**.

Two consequences worth knowing:

- `supabase_migrations.schema_migrations` still lists **only**
  `20261126095231`. The SQL Editor does not write the ledger, so the data
  version `20261126120000` is not recorded there. If the integration is ever
  wired up, it will re-apply the data migration — harmless, because every
  statement is `ON CONFLICT DO NOTHING`, but expected rather than surprising.
- The sandbox could not reach the database host directly (ENETUNREACH), so the
  parity work above was done **against the live project through the management
  API**, not against a local copy.

### A. Supabase's GitHub integration (preferred, once it is wired up)

The repository carries both migrations in `supabase/migrations/`:

| File | What it is |
|---|---|
| `20261126095231_alaya_catalogue_schema.sql` | 32 tables, 16 FKs, 52 indexes. Timestamped to match the row already in `supabase_migrations.schema_migrations`, so a runner that applies pending migrations skips it rather than colliding with it. |
| `20261126120000_alaya_catalogue_data.sql` | 668 rows, 20 bulk inserts, every one ending in `ON CONFLICT DO NOTHING`. |

Both are **idempotent**: applied to an empty database they build the catalogue;
applied again they change nothing. Verified by replaying schema → data → schema
→ data and comparing counts (20 products, 491 categories, 32 tables, 16 FKs
before and after).

`supabase/config.toml` names the project the migrations belong to. Point the
integration at this repository and the branch it deploys from; a push or a merge
applies the data migration. Confirm with:

```bash
node scripts/push-to-postgres.mjs --verify   # needs DATABASE_URL
```

or in the Supabase SQL editor: `select count(*) from products;`

### B. Direct push (needs the database password)

The management API redacts every secret and the database password is not
readable through it, so this route needs you:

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

## Phase 2 — the application runs on Postgres (done, opt-in)

```bash
DB_BACKEND=postgres DATABASE_URL='postgresql://…' npm start
```

One environment variable. SQLite stays the default, so a fresh checkout, the
test-suite and the current host are untouched, and rolling back is unsetting a
variable rather than reverting a commit.

### How it works

`src/lib/db.ts` has a single choke point — `getDb()`. In postgres mode it returns
a shim (`src/lib/pg/db-shim.ts`) that offers the slice of better-sqlite3 the code
actually uses: `prepare().get|all|run`, `exec`, `transaction`, `pragma`. All 97
files and 1,508 call sites are unchanged.

Three pieces make that possible:

| Piece | What it does |
|---|---|
| `src/lib/pg/sql-to-pg.ts` | Translates the SQLite dialect to Postgres. Literals are lifted out first, so a rewrite can never touch a string. 24 unit tests plus the whole 373-statement corpus. |
| `src/lib/pg/sync-bridge.ts` | Runs the driver in a worker thread and blocks the caller on a SharedArrayBuffer, because better-sqlite3 is synchronous and `pg` is not. |
| `src/lib/pg/db-shim.ts` | The better-sqlite3 surface: `get()` → row or undefined, `run()` → `{changes, lastInsertRowid}`, named/positional parameters, transactions. |

### What was measured, not assumed

`node scripts/audit-sql-dialect.mjs --json` extracts every SQL string the app
sends (394 distinct; 373 static) and `node scripts/pg-statement-audit.mjs` asks
Postgres to prepare all of them against the generated schema.

- **331/373 prepared cleanly on the first run. The 42 failures were 8 real bugs**, none of which reading the code would have found:
  - `IS ?` / `IS NOT ?` with a value — SQLite's null-safe equality; Postgres reserves `IS` for NULL/TRUE/FALSE → `IS [NOT] DISTINCT FROM`.
  - `= ""` — SQLite reads an empty quoted string, Postgres reads an empty identifier → syntax error.
  - `ORDER BY … rowid` — SQLite's implicit rowid → `ctid`.
  - Two tables created lazily at boot (`click_maintenance`, `login_lockouts`) that the generated schema did not contain.
  - `datetime('now', ?)` — a bind parameter as the modifier → `now() + ($1)::interval`.
- **Now 373/373 prepare cleanly**, with 62 boot-time DDL statements applied first.

### Parity, proved by diffing the running servers

Two Next servers on the same build — one SQLite (`:3114`), one Postgres
(`:3115`) — serving the same catalogue:

| Page | Result |
|---|---|
| `/products` (every sort), `/brand/muji`, `/brands`, `/collections`, `/journal`, `/category/*`, `/compare/*`, `/about`, `/contact` | **byte-identical** |
| `/` | identical once each database's own `updated_at` write timestamp is normalised |

Getting there required one real fix that had nothing to do with Postgres: every
listing ended with `ORDER BY … created_at DESC` and no tiebreaker, so a catalogue
seeded in one transaction had a **pure tie**. SQLite resolved it by insertion
order; Postgres by physical order — the same 20 products in a different order,
and a comparison table whose two columns could swap between requests. Orderings
now end with `p.id ASC` (a tiebreaker, not a new sort). The existing M2 pin in
`trending-subtitle.guard.test.ts`, which asserted the old unspecified order, was
re-measured and updated — its own failure message asked for exactly that.

### The cost, stated plainly

The bridge blocks: one query in flight per process, and the event loop waits for
the round trip — the same concurrency model better-sqlite3 had, except the "disk"
is now a network hop. For a catalogue of this size that is fine. It is a
migration strategy, not an end state: the next step is replacing the shim with an
async repository layer, file by file, which the 373-statement corpus and the
executable schema make mechanical rather than risky.
