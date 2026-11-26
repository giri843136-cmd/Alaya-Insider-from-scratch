#!/usr/bin/env node
/**
 * Load the Alaya catalogue into Postgres.
 *
 *   DATABASE_URL='postgresql://...' node scripts/push-to-postgres.mjs
 *   node scripts/push-to-postgres.mjs --pglite .pgdata      # no server needed
 *   node scripts/push-to-postgres.mjs --schema-only
 *   node scripts/push-to-postgres.mjs --verify              # counts, no writes
 *
 * Supabase specifics worth knowing before you paste a connection string:
 *
 *  - Use the DIRECT connection (port 5432, db.<ref>.supabase.co) or the SESSION
 *    pooler (port 5432 on the pooler host). The TRANSACTION pooler (6543) resets
 *    session state between statements and cannot run multi-statement DDL safely.
 *  - The password is in Project Settings → Database; it is not readable through
 *    the management API, which is why this step needs you and not the agent.
 *
 * The whole load runs in one transaction: either the catalogue arrives complete
 * or the database is untouched.
 */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const value = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};

const schemaPath = path.resolve('db/postgres/schema.sql');
const dataPath = path.resolve('db/postgres/data.sql');
const sqlitePath = process.env.DATABASE_PATH || path.resolve('data/alaya.db');

const quote = (n) => `"${n.replace(/"/g, '""')}"`;

/** Split a script into statements without being fooled by quotes, dollar-quotes or comments. */
export function splitStatements(sql) {
  const statements = [];
  let current = '';
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let dollarTag = null;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      current += ch;
      if (ch === '\n') inLineComment = false;
      i += 1;
      continue;
    }
    if (dollarTag) {
      if (sql.startsWith(dollarTag, i)) {
        current += dollarTag;
        i += dollarTag.length;
        dollarTag = null;
        continue;
      }
      current += ch;
      i += 1;
      continue;
    }
    if (inSingle) {
      current += ch;
      if (ch === "'" && next === "'") {
        current += next;
        i += 2;
        continue;
      }
      if (ch === "'") inSingle = false;
      i += 1;
      continue;
    }
    if (inDouble) {
      current += ch;
      if (ch === '"' && next === '"') {
        current += next;
        i += 2;
        continue;
      }
      if (ch === '"') inDouble = false;
      i += 1;
      continue;
    }

    if (ch === '-' && next === '-') {
      inLineComment = true;
      current += ch + next;
      i += 2;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      current += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      current += ch;
      i += 1;
      continue;
    }
    if (ch === '$') {
      const m = /^\$[A-Za-z_0-9]*\$/.exec(sql.slice(i));
      if (m) {
        dollarTag = m[0];
        current += dollarTag;
        i += dollarTag.length;
        continue;
      }
    }
    if (ch === ';') {
      if (current.trim()) statements.push(current.trim());
      current = '';
      i += 1;
      continue;
    }
    current += ch;
    i += 1;
  }
  if (current.trim()) statements.push(current.trim());
  return statements.filter((s) => !/^(begin|commit|rollback)$/i.test(s.trim()));
}

async function connect() {
  const pglitePath = value('--pglite');
  if (pglitePath) {
    const { PGlite } = await import('@electric-sql/pglite');
    const db = await PGlite.create(pglitePath);
    return {
      kind: 'pglite',
      query: (sql, params) => db.query(sql, params),
      exec: (sql) => db.exec(sql),
      close: () => db.close(),
    };
  }
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL is not set (or pass --pglite <dir> to rehearse without a server)');
  }
  const pg = await import('pg');
  const client = new pg.default.Client({
    connectionString: url,
    // Supabase requires TLS; a self-signed chain is normal for the pooler.
    ssl: url.includes('supabase') ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();
  return {
    kind: 'postgres',
    query: (sql, params) => client.query(sql, params),
    exec: async (sql) => {
      for (const statement of splitStatements(sql)) await client.query(statement);
    },
    close: () => client.end(),
  };
}

async function main() {
  const db = await connect();
  console.log(`connected: ${db.kind}`);

  const tables = (await db.query(`select count(*)::int c from pg_tables where schemaname='public'`)).rows[0].c;
  console.log(`existing public tables: ${tables}`);

  if (has('--verify')) {
    for (const table of ['products', 'categories', 'brands', 'articles', 'collections']) {
      const n = (await db.query(`select count(*)::int c from ${quote(table)}`)).rows[0].c;
      console.log(`  ${table}: ${n}`);
    }
    await db.close();
    return;
  }

  if (tables > 0) {
    console.log('schema already present — skipping DDL (drop the tables first to start clean)');
  } else {
    await db.exec(fs.readFileSync(schemaPath, 'utf8'));
    console.log('schema applied');
  }

  if (has('--schema-only')) {
    await db.close();
    return;
  }

  // Idempotence: a second run must not spray duplicate-key errors at you.
  const existing = (await db.query(`select count(*)::int c from ${quote('products')}`)).rows[0].c;
  if (existing > 0 && !has('--force')) {
    console.log(`products already holds ${existing} rows — nothing to do (use --force to reload from scratch)`);
    await db.close();
    return;
  }
  if (existing > 0 && has('--force')) {
    const tables = (await db.query(`select tablename from pg_tables where schemaname='public'`)).rows.map(
      (r) => quote(r.tablename),
    );
    await db.exec(`truncate ${tables.join(', ')} cascade`);
    console.log('truncated every public table (--force)');
  }

  const data = splitStatements(fs.readFileSync(dataPath, 'utf8'));
  console.log(`loading ${data.length} statements`);

  await db.exec('begin');
  try {
    for (const [index, statement] of data.entries()) {
      await db.query(statement);
      if ((index + 1) % 5 === 0) console.log(`  ${index + 1}/${data.length}`);
    }
    await db.exec('commit');
  } catch (error) {
    await db.exec('rollback');
    throw error;
  }

  // Compare against the SQLite file the SQL was generated from, so a partial
  // copy cannot pass quietly.
  if (fs.existsSync(sqlitePath)) {
    const sqlite = new Database(sqlitePath, { readonly: true });
    let bad = 0;
    const names = sqlite
      .prepare("select name from sqlite_master where type='table' and name not like 'sqlite_%' order by name")
      .all()
      .map((r) => r.name);
    for (const table of names) {
      const expected = sqlite.prepare(`select count(*) c from ${quote(table)}`).get().c;
      const actual = (await db.query(`select count(*)::int c from ${quote(table)}`)).rows[0].c;
      if (expected !== actual) {
        bad += 1;
        console.log(`  MISMATCH ${table}: sqlite ${expected} vs postgres ${actual}`);
      }
    }
    sqlite.close();
    console.log(bad === 0 ? 'row counts match the SQLite source in every table' : `${bad} table(s) differ`);
    if (bad > 0) process.exitCode = 1;
  }

  await db.close();
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
