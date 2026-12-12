/**
 * GUARD — coverage must be COUNTED, and orphaned vectors must be ADOPTED.
 *
 * THE OWNER'S SCREENSHOT (2026-12-12) showed both faults at once:
 *
 *     Description · gemini/gemini-embedding-2 — 553
 *     Description · local/local-hash-256      — 362
 *     915 description vectors are stored but the bar reads 0
 *     Text index: 0 / 56954 (0%)
 *
 * The bar read 0 because `indexCoverage()` and the status route both called
 * `getIndex()` — a FULL REBUILD of every vector into Float32Arrays — to answer a
 * question that is a COUNT. Two consequences:
 *
 *   1. MEMORY. Building ~60,000 vectors synchronously is what killed the process
 *      (see memory-bounds.guard.test.ts and the hosting log).
 *   2. THE ZERO. 915 vectors were stored under a subject key derived from an
 *      OLDER product-text format. A rebuild looks each product up by the CURRENT
 *      key, misses every time, and reports "nothing indexed" — truthfully about
 *      its own lookup, falsely about the index.
 *
 * Fixing the count alone would leave the 915 unreachable, and re-embedding 57,000
 * products to replace vectors that already exist would spend the owner's API quota
 * on an answer already paid for. So the backfill ADOPTS them: for a row whose
 * current key misses, it looks for a vector under that row's SLUG — what older
 * writers keyed on — under the SAME model, and rewrites it under the current key.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REPO = path.join(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cov-'));
process.env.DATABASE_PATH = path.join(tmp, 'cov.db');

describe('coverage is counted, never rebuilt', () => {
  it('indexCoverage counts with SQL and builds no index', () => {
    const src = read('src/lib/discovery/vector-index.ts');
    const fn = src.slice(src.indexOf('export function indexCoverage'), src.indexOf('export function', src.indexOf('export function indexCoverage') + 10));
    // Match CALLS, not prose that names them (a guard that trips on a comment
    // loses its authority).
    expect(fn).not.toMatch(/=\s*getIndex\(/);
    expect(fn).not.toMatch(/=\s*getImageIndex\(/);
    expect(fn).toMatch(/COUNT\(\*\) AS n FROM discovery_cache GROUP BY kind, model/);
  });

  it('the count and the writer agree: a stored vector is reported as indexed', () => {
    jest.resetModules();
    require('@/lib/schema').initializeDatabase();
    const { cachePut, providerConfig, subjectId } = require('@/lib/discovery/provider');
    const { indexCoverage } = require('@/lib/discovery/vector-index');
    const cfg = providerConfig();

    const before = indexCoverage().text.indexed;
    expect(cachePut('text', subjectId('a product'), cfg.name, cfg.model, [0.1, 0.2], 'slug-x')).toEqual({ ok: true });
    const after = indexCoverage().text.indexed;

    // The number that was stuck at 0 must move when a vector is written.
    expect(after).toBe(before + 1);
  });

  it('the backfill ADOPTS an orphaned vector instead of re-embedding it', async () => {
    const Database = require('better-sqlite3');
    const db = new Database(process.env.DATABASE_PATH);
    // A product, and a vector stored under its SLUG with an OLD subject key.
    db.prepare(
      "INSERT OR REPLACE INTO products (id, slug, name, status, created_at, updated_at) VALUES ('p1','legacy-slug','Test Product','published',datetime('now'),datetime('now'))",
    ).run();
    const buf = Buffer.alloc(8);
    buf.writeFloatLE(0.5, 0);
    buf.writeFloatLE(0.25, 4);
    db.prepare(
      "INSERT OR REPLACE INTO discovery_cache (kind, subject, provider, model, dim, vector, inputs) VALUES ('text','legacy-slug','gemini','gemini-embedding-2',2,?,'legacy-slug')",
    ).run(buf);
    db.close();

    const { backfillIndex } = require('@/lib/discovery/vector-index');
    let embedded = 0;
    const result = await backfillIndex('gemini', 'gemini-embedding-2', async () => {
      embedded++;
      return { ok: true, vector: [9, 9], provider: 'gemini', model: 'gemini-embedding-2' };
    }, { limit: 50 });

    // The embedder must NOT have been called: the vector already existed.
    expect(embedded).toBe(0);
    expect(result.embedded).toBe(0);
    // And the row must now be findable under the CURRENT subject key, which is what
    // makes the coverage count move. An adopted vector that is not re-keyed is
    // indistinguishable from one that was never stored.
    const d2 = new Database(process.env.DATABASE_PATH, { readonly: true });
    const { subjectId } = require('@/lib/discovery/provider');
    const current = subjectId('Test Product');
    const row = d2.prepare("SELECT 1 AS hit FROM discovery_cache WHERE kind='text' AND subject=? AND model='gemini-embedding-2'").get(current) as any;
    d2.close();
    expect(row).toBeDefined();
  }, 30000);
});
