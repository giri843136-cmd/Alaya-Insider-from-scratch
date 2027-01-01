/**
 * Turn a SQLite catalogue into Postgres SQL text.
 *
 * The same output is (a) replayed against PGlite to prove it, and (b) sent to
 * Supabase. One code path, so "it worked locally" cannot mean "it differs in
 * production".
 *
 * Two things it gets right that a naive dump does not:
 *
 *  - ORDER. Postgres enforces foreign keys immediately; SQLite only does so when
 *    `foreign_keys` is on, and a fresh connection has it off. Copying tables
 *    alphabetically therefore fails at `affiliate_clicks` → `products`. Tables
 *    are emitted parents-first.
 *  - IDENTITY. Explicit ids are copied, so every sequence must be moved past
 *    them afterwards or the next application insert collides.
 */

const quote = (name) => `"${String(name).replace(/"/g, '""')}"`;

/** Postgres literal for a JS value, with no surprises from escapes. */
export function literal(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`non-finite number in data: ${value}`);
    return String(value);
  }
  if (typeof value === 'bigint') return value.toString();
  if (Buffer.isBuffer(value)) return `'\\x${value.toString('hex')}'::bytea`;
  const s = String(value);
  // standard_conforming_strings=on is the default in every modern Postgres, so
  // doubling quotes is sufficient and backslashes stay literal.
  return `'${s.replace(/'/g, "''")}'`;
}

export function tableNames(sqlite) {
  return sqlite
    .prepare("select name from sqlite_master where type='table' and name not like 'sqlite_%' order by name")
    .all()
    .map((r) => r.name);
}

/**
 * Parents before children. Cycles (there are none today, but a self-reference
 * would create one) are broken by emitting the remaining table in name order
 * and letting the caller report it — better than an infinite loop.
 */
export function tableOrder(sqlite) {
  const tables = tableNames(sqlite);
  const deps = new Map();
  for (const t of tables) {
    const fks = sqlite.prepare(`pragma foreign_key_list(${quote(t)})`).all();
    const parents = new Set(fks.map((f) => f.table).filter((p) => p !== t && tables.includes(p)));
    deps.set(t, parents);
  }

  const ordered = [];
  const done = new Set();
  const cyclic = [];
  while (done.size < tables.length) {
    const ready = tables.filter((t) => !done.has(t) && [...deps.get(t)].every((p) => done.has(p)));
    if (ready.length === 0) {
      // Break the cycle deterministically and record it.
      const remaining = tables.filter((t) => !done.has(t)).sort();
      cyclic.push(...remaining);
      ordered.push(...remaining);
      break;
    }
    for (const t of ready) {
      ordered.push(t);
      done.add(t);
    }
  }
  return { order: ordered, cyclic };
}

/** All rows of a table as bulk INSERT statements, batched to stay under bind limits. */
export function insertStatements(sqlite, table, { rowsPerStatement = 200 } = {}) {
  const rows = sqlite.prepare(`select * from ${quote(table)}`).all();
  if (rows.length === 0) return [];
  if (table === 'cj_us_source_evidence') throw new Error('Private CJ programme evidence cannot be exported into a portable Postgres data script. Use the verified private database recovery workflow.');
  const cols = Object.keys(rows[0]);
  const colList = cols.map(quote).join(', ');
  const statements = [];
  for (let i = 0; i < rows.length; i += rowsPerStatement) {
    const batch = rows.slice(i, i + rowsPerStatement);
    const values = batch
      .map((row) => `(${cols.map((c) => literal(row[c])).join(', ')})`)
      .join(',\n  ');
    statements.push(`insert into ${quote(table)} (${colList}) values\n  ${values};`);
  }
  return statements;
}

/** Move every identity sequence past the ids that were just copied. */
export function sequenceStatements(sqlite, tables) {
  const statements = [];
  for (const table of tables) {
    const info = sqlite.prepare(`pragma table_info(${quote(table)})`).all();
    const pk = info.filter((c) => c.pk > 0);
    if (pk.length !== 1 || !/INT/i.test(pk[0].type)) continue;
    const col = pk[0].name;
    statements.push(
      `select setval(pg_get_serial_sequence(${literal(table)}, ${literal(col)}), ` +
        `greatest(coalesce((select max(${quote(col)}) from ${quote(table)}), 0), 1));`,
    );
  }
  return statements;
}

/** Every statement needed to fill an empty Postgres database from this SQLite file. */
export function copyPlan(sqlite) {
  const { order, cyclic } = tableOrder(sqlite);
  const statements = [];
  const counts = {};
  for (const table of order) {
    const rows = insertStatements(sqlite, table);
    const n = sqlite.prepare(`select count(*) c from ${quote(table)}`).get().c;
    if (n > 0) counts[table] = n;
    statements.push(...rows);
  }
  statements.push(...sequenceStatements(sqlite, order));
  return { statements, counts, cyclic };
}
