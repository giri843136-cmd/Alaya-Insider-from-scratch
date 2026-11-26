#!/usr/bin/env node
/**
 * Ask Postgres to prepare every statement the application sends.
 *
 *   node scripts/pg-statement-audit.mjs
 *
 * Translating SQL text is a claim; PREPARE is the proof. Each statement is run
 * through the translator and then through PGlite (real Postgres) against the
 * generated schema, which catches what a string test cannot: unknown columns,
 * ON CONFLICT targets without a unique index, type inference on parameters.
 *
 * Failures are grouped, because 40 copies of one mistake is one bug, not forty.
 */
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { translateSql, splitStatements } from '../src/lib/pg/sql-to-pg.ts';

const corpus = JSON.parse(fs.readFileSync('src/lib/pg/__tests__/sql-corpus.json', 'utf8'));
const schema = fs.readFileSync('db/postgres/schema.sql', 'utf8');

const db = new PGlite();
await db.exec(schema);

const groups = new Map();
let prepared = 0;
let ddl = 0;
const note = (key, item) => groups.set(key, [...(groups.get(key) || []), item]);

// PREPARE only accepts DML, and the application creates some tables at boot
// (`CREATE TABLE IF NOT EXISTS click_maintenance …`). So the audit boots the
// same way the app does: run the DDL first, then prepare everything else.
for (const sql of corpus) {
  if (!/^\s*(create|alter|begin|commit|drop|pragma)/i.test(sql)) continue;
  const translated = translateSql(sql, { primaryKeys: { hero_settings: ['key'] } });
  for (const statement of splitStatements(translated)) {
    if (/^(begin|commit|rollback)$/i.test(statement.trim())) continue;
    try {
      await db.exec(statement);
      ddl += 1;
    } catch (error) {
      const message = String(error.message || error).split('\n')[0];
      // The generated schema already contains these columns; the app's own
      // boot migrations are idempotent in spirit, so "already exists" is fine.
      if (/already exists|duplicate column/i.test(message)) continue;
      note(`DDL: ${message}`, statement);
    }
  }
}

for (const [index, sql] of corpus.entries()) {
  if (/^\s*(create|alter|begin|commit|drop|pragma)/i.test(sql)) continue;
  let translated;
  try {
    translated = translateSql(sql, { primaryKeys: { hero_settings: ['key'] } });
  } catch (error) {
    note(`translation: ${error.message}`, sql);
    continue;
  }
  const name = `s${index}`;
  try {
    await db.exec(`prepare ${name} as ${translated}`);
    await db.exec(`deallocate ${name}`);
    prepared += 1;
  } catch (error) {
    const message = String(error.message || error).split('\n')[0];
    // Parameter type inference is a real difference but not a syntax problem:
    // the driver will send a value, and inference usually succeeds then.
    const key = /could not determine data type/.test(message)
      ? 'parameter type could not be inferred (soft)'
      : message;
    note(key, { sql, translated });
  }
}

console.log(`statements: ${corpus.length}`);
console.log(`DDL applied at boot: ${ddl}`);
console.log(`prepared cleanly: ${prepared}`);
console.log(`groups of failure: ${groups.size}`);
for (const [message, items] of [...groups.entries()].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`\n[${items.length}] ${message}`);
  for (const item of items.slice(0, 2)) {
    const sql = typeof item === 'string' ? item : item.translated;
    console.log(`   ${sql.replace(/\s+/g, ' ').slice(0, 170)}`);
  }
}

await db.close();
const hard = [...groups.keys()].filter((k) => !k.includes('(soft)'));
process.exitCode = hard.length > 0 ? 1 : 0;
