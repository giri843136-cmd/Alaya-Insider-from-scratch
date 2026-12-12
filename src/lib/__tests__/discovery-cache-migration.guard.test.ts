/**
 * GUARD — a database created by an OLDER release must become writable.
 *
 * THE INCIDENT (owner, 2026-12-12): "its moving but same thing as to update in
 * Index coverage right but its not hapenning" — "Indexing… round 13" beside
 * "0 / 56954 (0%)".
 *
 * Production's `discovery_cache` was created by an older release with only
 * (kind, subject, vector, created_at). `CREATE TABLE IF NOT EXISTS` does nothing
 * to an existing table, so the missing `provider`/`model`/`dim`/`inputs` columns
 * were never added and EVERY vector write failed with
 *
 *     table discovery_cache has no column named provider
 *
 * Two further faults hid it: `cachePut` swallowed the error, and the backfill
 * counted the ATTEMPT rather than a verified write. So the run reported progress
 * on every round while the index it was supposed to fill stayed at zero.
 *
 * This test builds that exact legacy table and proves the whole chain now works:
 * migration runs, the write lands, the read returns the same vector.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'legacy-cache-'));
process.env.DATABASE_PATH = path.join(tmp, 'legacy.db');

beforeAll(() => {
  // EXACTLY the legacy shape that caused the incident: no provider, model, dim.
  const Database = require('better-sqlite3');
  const db = new Database(process.env.DATABASE_PATH);
  db.exec(`
    CREATE TABLE discovery_cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      subject TEXT NOT NULL,
      vector BLOB NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);
  // A legacy row, so the migration is proved against real data and not an empty table.
  db.prepare('INSERT INTO discovery_cache (kind, subject, vector) VALUES (?,?,?)').run(
    'text',
    'a-legacy-row',
    Buffer.from([0, 0, 128, 63]), // 1.0 as a float32
  );
  db.close();
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('legacy discovery_cache', () => {
  it('initialises without throwing, and adds the columns the code writes', () => {
    const { initializeDatabase } = require('@/lib/schema');
    // This THREW before the migration existed ("no such column: provider").
    expect(() => initializeDatabase()).not.toThrow();

    const Database = require('better-sqlite3');
    const db = new Database(process.env.DATABASE_PATH, { readonly: true });
    const cols = (db.prepare('PRAGMA table_info(discovery_cache)').all() as Array<{ name: string }>).map((c) => c.name);
    db.close();
    for (const required of ['provider', 'model', 'dim', 'inputs', 'created_at', 'kind', 'subject']) {
      expect(cols).toContain(required);
    }
  });

  it('a write now LANDS, and reads back identically', () => {
    const { cachePut, cacheGet, subjectId, providerConfig } = require('@/lib/discovery/provider');
    const cfg = providerConfig();
    const subject = subjectId('a product that must become searchable by description');

    const put = cachePut('text', subject, cfg.name, cfg.model, [0.5, -0.25, 1], 'probe-slug');
    expect(put.ok).toBe(true);

    const back = cacheGet('text', subject, cfg.name, cfg.model);
    expect(back).not.toBeNull();
    expect(back![0]).toBeCloseTo(0.5, 5);
    expect(back![1]).toBeCloseTo(-0.25, 5);
  });

  it('the legacy row survives, is not mistaken for a configured-model vector, and keeps its data', () => {
    const Database = require('better-sqlite3');
    const db = new Database(process.env.DATABASE_PATH, { readonly: true });
    const legacy = db.prepare("SELECT * FROM discovery_cache WHERE subject = 'a-legacy-row'").get() as any;
    db.close();
    expect(legacy).toBeDefined();
    // Named as legacy, so it can never be served as a vector from the live model.
    expect(legacy.provider).toBe('legacy');
    expect(legacy.model).toBe('legacy');
    // dim derived from the blob length (4 bytes = 1 float), never guessed.
    expect(legacy.dim).toBe(1);
    expect(legacy.vector).toBeDefined();
  });

  it('running the migration twice is harmless', () => {
    const { initializeDatabase } = require('@/lib/schema');
    expect(() => initializeDatabase()).not.toThrow();
    expect(() => initializeDatabase()).not.toThrow();
  });
});
