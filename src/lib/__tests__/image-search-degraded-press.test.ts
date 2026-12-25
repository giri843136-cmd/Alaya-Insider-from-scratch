/**
 * REGRESSION — the 2026-12-25 photo-search failure, pinned end to end.
 *
 * Live state: a HEALTHY backfill wrote image vectors for every illustrated
 * product under the configured AI model (gemini-embedding-2), the coverage bar
 * read "185 of 185", and the query path — when the AI service refused requests
 * and the query fell back to the local descriptor — compared against the LOCAL
 * index, which was EMPTY. Photo search returned nothing while text search
 * worked fine (text falls back to BM25, which needs no index at all).
 *
 * Two defects, both pinned here:
 *
 *   1. The image press skipped any row that already carried a vector under the
 *      configured model, so a press that was degraded could never fill the local
 *      index — the press reported "nothing to do" and photo search stayed dead.
 *   2. The query returned a bare cold-start-shaped empty list when the catalogue
 *      held image vectors under a model the query cannot read. It now refuses
 *      honestly, naming the problem instead of inventing matches.
 *
 * The fake embedder stands in for the AI service; the real local descriptor is
 * used for the query path, so the test exercises the same code the live path
 * runs.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempDirs: string[] = [];

jest.mock('@/lib/db', () => ({
  __esModule: true,
  default: () => require('better-sqlite3')(process.env.DISCOVERY_DB as string),
}));

const Database = require('better-sqlite3');

const ROOT = path.join(process.cwd(), 'public/images/products');
const PRODUCT_A_IMAGE = '/images/products/muji-humidifier.jpg';
const PRODUCT_B_IMAGE = '/images/products/bo-beosound-a1.jpg';

function buildDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'img-degraded-'));
  tempDirs.push(dir);
  const dbFile = path.join(dir, 'alaya.db');
  process.env.DISCOVERY_DB = dbFile;
  process.env.DATABASE_PATH = dbFile;
  const db = new Database(dbFile);
  db.exec(`
    CREATE TABLE products (
      id TEXT PRIMARY KEY, name TEXT, slug TEXT, status TEXT, deleted_at TEXT,
      primary_image TEXT DEFAULT '', brand_id TEXT, category_id TEXT,
      current_price REAL, price REAL, tags TEXT DEFAULT '[]', short_description TEXT DEFAULT '', gallery_images TEXT DEFAULT '[]', subcategory_id TEXT
    );
    CREATE TABLE discovery_cache (
      kind TEXT, subject TEXT, provider TEXT, model TEXT, dim INTEGER,
      vector BLOB, inputs TEXT, created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (kind, subject, provider, model)
    );
    CREATE TABLE brands (id TEXT PRIMARY KEY, name TEXT, slug TEXT);
    CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, parent_id TEXT, slug TEXT);
  `);
  const insert = db.prepare(
    'INSERT INTO products (id, name, slug, status, primary_image, current_price) VALUES (?,?,?,?,?,?)',
  );
  insert.run('product-a', 'Muji Humidifier', 'muji-humidifier', 'published', PRODUCT_A_IMAGE, 10000);
  insert.run('product-b', 'Bo Beosound A1', 'bo-beosound-a1', 'published', PRODUCT_B_IMAGE, 8000);
  db.close();
}

beforeAll(() => {
  // The query path must resolve to the LOCAL descriptor — same as a live visitor
  // whose key exists but whose provider is refusing.
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;
  jest.resetModules();
  buildDb();
});

afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function healthyEmbed() {
  return async () => ({
    ok: true,
    // A synthetic 63-dim vector; only the producer ID matters to the store.
    vector: Array.from({ length: 63 }, (_, i) => Math.sin(i) * 0.3),
    provider: 'gemini',
    model: 'gemini-embedding-2',
    remote: true,
  });
}

test('a degraded press fills the local index for rows the AI press wrote', async () => {
  const shared = { degraded: false, probed: false };

  // PHASE 1 — the press was healthy: vectors land under the configured AI model.
  const { backfillImageIndex, invalidateImageIndex } = require('@/lib/discovery/vector-index');
  const { cacheGet } = require('@/lib/discovery/provider');
  let report = await backfillImageIndex(
    'gemini', 'gemini-embedding-2', healthyEmbed(), { press: shared },
  );
  expect(report.embedded).toBeGreaterThanOrEqual(1); // the probe row, at minimum
  expect(shared.probed).toBe(true);
  expect(shared.degraded).toBe(false);
  expect(cacheGet('image', 'muji-humidifier', 'gemini', 'gemini-embedding-2')).not.toBeNull();
  expect(cacheGet('image', 'bo-beosound-a1', 'gemini', 'gemini-embedding-2')).not.toBeNull();

  // PHASE 2 — a new press where the provider refuses at the very first row:
  // exactly the live window. The press must re-embed every row whose AI vector
  // cannot be served by a local query.
  jest.resetModules();
  const realEmbed = (await import('@/lib/discovery/provider')).embedImage;
  invalidateImageIndex();
  const second = { degraded: false, probed: false };
  const { backfillImageIndex: reindex } = require('@/lib/discovery/vector-index');
  report = await reindex(
    'gemini', 'gemini-embedding-2',
    (bytes, mime, opts) => realEmbed(bytes, mime, { signal: opts?.signal }),
    { press: second, limit: 100 },
  );

  expect(second.degraded).toBe(true);
  expect(second.probed).toBe(true);
  expect(report.embedded).toBeGreaterThanOrEqual(2);
  expect(cacheGet('image', 'muji-humidifier', 'local', 'local-subject-shape-63')).not.toBeNull();
  expect(cacheGet('image', 'bo-beosound-a1', 'local', 'local-subject-shape-63')).not.toBeNull();
  // The AI vectors written in PHASE 1 must still be there — the press does not
  // destroy rows it cannot use now.
  expect(cacheGet('image', 'muji-humidifier', 'gemini', 'gemini-embedding-2')).not.toBeNull();

  // PHASE 3 — the point of the fix: the photo query now has an index to serve.
  // The same song, the same bytes, and the query falls back to the same local
  // descriptor the press used — the catalogue's product comes back.
  const { discoverByImage } = require('@/lib/discovery/search');
  const imgBytes = fs.readFileSync(path.join(process.cwd(), 'public', PRODUCT_A_IMAGE));
  const result = await discoverByImage(new Uint8Array(imgBytes), 'image/jpeg', { limit: 8 });
  const slugs = result.products.map((p: any) => p.slug);
  expect(slugs).toContain('muji-humidifier');
  expect(result.refusedReason).toBeUndefined();
}, 120000);

test('the photo query refuses honestly when it cannot read the catalogue\'s vectors', async () => {
  // Clean slate: no key, no local vectors — the catalogue holds only AI-model
  // vectors, exactly the state the live panel reported as "185 of 185".
  jest.resetModules();
  buildDb();
  const { cachePut, localImageVector } = require('@/lib/discovery/provider');
  const { discoverByImage } = require('@/lib/discovery/search');
  const db = new Database(process.env.DISCOVERY_DB);
  db.prepare(
    "UPDATE products SET primary_image = ? WHERE slug = 'muji-humidifier'",
  ).run(PRODUCT_A_IMAGE);
  db.close();
  const img = fs.readFileSync(path.join(process.cwd(), 'public', PRODUCT_A_IMAGE));
  const vec = await localImageVector(new Uint8Array(img));
  cachePut('image', 'muji-humidifier', 'gemini', 'gemini-embedding-2', vec);

  const result = await discoverByImage(new Uint8Array(img), 'image/jpeg', { limit: 8 });

  expect(result.products).toEqual([]);
  expect(result.coldStart).toBeUndefined();
  expect(result.refusedReason).toBe('index_model_mismatch');
  // A refusal is a statement, not a silence — the note names the models
  // honestly without inventing a product match.
  expect(String(result.engine.note)).not.toMatch(/not indexed yet/i);
  expect(String(result.engine.note)).toMatch(/different model/i);
}, 120000);
