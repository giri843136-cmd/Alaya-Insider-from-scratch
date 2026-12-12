/**
 * A RUN MUST FINISH THE CATALOGUE IN ONE GO.
 *
 * Three separate bugs made the owner press "Index now" over and over while the bar
 * sat at 1,453 of 56,954. Each one is the same mistake in a different place:
 * treating a fact about ONE SLICE as a verdict on the whole catalogue.
 *
 *  1. `if (r.embedded === 0) break;`  — one empty window ended the sweep.
 *  2. `if (r.remaining === 0 && r.wrapped) break;` — `remaining` counts only rows in
 *     the slice that still lack a vector, so it hits zero as soon as the slice's own
 *     work is written, with tens of thousands of products untouched. The run ended
 *     after ONE round.
 *  3. the skip check asked only for the currently-configured model, so vectors
 *     written by a degraded embedder under `local-hash-256` were invisible: the row
 *     was re-embedded, rewritten under the same key, and re-embedded again forever.
 *     The run reported "thousands indexed" while the stored row count never moved.
 *
 * The owner's own panel showed the fingerprint of (3): gemini 953 + local-hash-256
 * 362 sitting in one cache.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'finish-'));
process.env.DATABASE_PATH = path.join(tmp, 'run.db');

/** The embedder as a degraded run behaves: vectors land under the local model. */
const DEGRADED_MODEL = 'local-hash-256';
const result = () => ({
  ok: true,
  vector: [0.5, 0.6],
  dim: 2,
  provider: 'local' as const,
  model: DEGRADED_MODEL,
  remote: false,
  note: 'guard stub',
  latencyMs: 1,
});

jest.mock('@/lib/discovery/provider', () => {
  const actual = jest.requireActual('@/lib/discovery/provider');
  return {
    ...actual,
    embedTextBatch: async (texts: string[]) => texts.map(() => result()),
    embedText: async () => result(),
  };
});

function seed(count: number) {
  const Database = require('better-sqlite3');
  const db = new Database(process.env.DATABASE_PATH);
  const ins = db.prepare(
    "INSERT OR REPLACE INTO products (id, slug, name, status, created_at, updated_at) VALUES (?,?,?,'published',datetime('now'),datetime('now'))",
  );
  for (let i = 1; i <= count; i++) ins.run(`p${String(i).padStart(7, '0')}`, `slug-${i}`, `Product number ${i}`);
  db.close();
}

/** Store a vector for the first `count` products under the given model. */
function preIndex(count: number, provider: string, model: string, from = 1) {
  const vi = require('@/lib/discovery/vector-index');
  const { cachePut, subjectId } = require('@/lib/discovery/provider');
  for (let i = from; i < from + count; i++) {
    const text = vi.productText({
      name: `Product number ${i}`,
      tags: '[]',
      short_description: '',
      best_for: '',
      why_we_recommend: '',
    });
    cachePut('text', subjectId(text), provider, model, [0.1, 0.2], `slug-${i}`);
  }
}

function storedText(): number {
  const Database = require('better-sqlite3');
  const db = new Database(process.env.DATABASE_PATH);
  const n = (db.prepare("SELECT COUNT(*) AS c FROM discovery_cache WHERE kind = 'text'").get() as { c: number }).c;
  db.close();
  return n;
}

beforeEach(() => {
  require('@/lib/schema').initializeDatabase();
  // `bulk_jobs` is created lazily by its own module, so touch it before clearing.
  require('@/lib/bulk-jobs').getJob('text-index');
  const Database = require('better-sqlite3');
  const db = new Database(process.env.DATABASE_PATH);
  db.exec('DELETE FROM discovery_cache; DELETE FROM products; DELETE FROM bulk_jobs;');
  db.close();
});

describe('one run finishes the catalogue', () => {
  it('does not stop after one slice when the slice reports remaining = 0', async () => {
    seed(600);
    const { backfillEverything } = require('@/lib/discovery/backfill-runner');

    const out = await backfillEverything();

    // The bug: `remaining === 0` held after round 1 and the run broke there,
    // leaving 500 products unindexed while claiming the slice was done.
    expect(out.text.rounds).toBeGreaterThan(1);
    expect(storedText()).toBe(600);
    expect(out.coverage.text.indexed).toBe(600);
  }, 120000);

  it('does NOT re-embed for ever a cache holding two models', async () => {
    // Every product IS indexed, but under two different model names — exactly the
    // owner's cache (gemini 953 + local-hash-256 362).
    seed(400);
    preIndex(100, 'gemini', 'gemini-embedding-001', 1);
    preIndex(300, 'local', DEGRADED_MODEL, 101);

    const before = storedText();
    const { backfillEverything } = require('@/lib/discovery/backfill-runner');
    const out = await backfillEverything();

    // Nothing needs work, so nothing may be bought twice. The old code asked only
    // about the configured model, could not see the gemini rows, and re-embedded
    // them on every slice for ever.
    expect(out.text.embedded).toBe(0);
    expect(storedText()).toBe(before);
    // And coverage must count them all, not just the configured model's slice.
    expect(out.coverage.text.indexed).toBe(400);
  }, 120000);

  it('counts coverage across models instead of one model only', () => {
    seed(50);
    preIndex(20, 'gemini', 'gemini-embedding-001');
    preIndex(20, 'local', DEGRADED_MODEL, 21);
    const { indexCoverage } = require('@/lib/discovery/vector-index');
    // 40 distinct products have a vector; reporting 20 would be the lie.
    expect(indexCoverage().text.indexed).toBe(40);
  }, 60000);
});
