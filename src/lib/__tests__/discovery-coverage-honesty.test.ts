/**
 * GUARD — the Discovery panel must report coverage against a set that CAN be
 * covered.
 *
 * The owner's panel showed:
 *
 *     Text index  (search by description)   552 / 56954  (1%)
 *     Image index (search by photo)         131 / 56954  (0%)
 *
 * and told him to "backfill until both bars read 100%". That instruction was
 * impossible to follow, and it was impossible for a reason that had nothing to do
 * with the index:
 *
 *   - the text index is capped by the CATALOGUE (every product has a name);
 *   - the image index is capped by the ILLUSTRATED products. At the time, ~155
 *     products carried a photograph, so a complete image index could never read
 *     more than 155/56954 = 0%, no matter how many times he pressed the button.
 *
 * Measured against the right denominators, the same state read "text 552/56954"
 * and "images 131/155 (85%)". The second is the truth, and it tells him to press
 * once more; the first told him the feature was broken.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coverage-'));
process.env.COVERAGE_DB = path.join(tmp, 'alaya.db');

jest.mock('@/lib/db', () => ({
  __esModule: true,
  default: () => require('better-sqlite3')(process.env.COVERAGE_DB as string),
}));

const Database = require('better-sqlite3');

beforeAll(() => {
  const db = new Database(process.env.COVERAGE_DB);
  db.exec(`
    CREATE TABLE products (
      id TEXT PRIMARY KEY, name TEXT, slug TEXT, status TEXT, deleted_at TEXT,
      primary_image TEXT DEFAULT '', gallery_images TEXT DEFAULT '[]',
      brand_id TEXT, category_id TEXT, subcategory_id TEXT, current_price REAL, price REAL,
      tags TEXT DEFAULT '[]', short_description TEXT DEFAULT '',
      best_for TEXT DEFAULT '', why_we_recommend TEXT DEFAULT '', is_trending INTEGER DEFAULT 0,
      rating REAL, review_count INTEGER
    );
    CREATE TABLE brands (id TEXT PRIMARY KEY, name TEXT, slug TEXT);
    CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, parent_id TEXT, slug TEXT);
    CREATE TABLE discovery_cache (
      kind TEXT, subject TEXT, provider TEXT, model TEXT, dim INTEGER, vector BLOB,
      inputs TEXT, created_at TEXT, PRIMARY KEY (kind, subject, provider, model)
    );
  `);
  const insert = db.prepare(
    'INSERT INTO products (id, name, slug, status, primary_image) VALUES (?,?,?,?,?)',
  );
  // 1,000 published products, of which exactly 10 carry a photograph.
  for (let i = 0; i < 1000; i += 1) {
    insert.run(`p${i}`, `Product ${i}`, `product-${i}`, 'published', i < 10 ? `/images/products/x${i}.jpg` : '');
  }
  // A few vectors so the coverage numbers are non-zero and provable.
  const put = db.prepare(
    'INSERT INTO discovery_cache (kind, subject, provider, model, dim, vector) VALUES (?,?,?,?,?,?)',
  );
  // Seed under BOTH identities: the image and text indexes are read back under
  // whatever the configured embedder is (local when no key, Gemini when one is).
  // Writing under only one model is the "index reads as empty" trap, so the
  // fixture covers both and the assertions stay about the ARITHMETIC.
  // TEXT vectors are keyed on subjectId(productText(row)), not the slug — that is
  // the real cache key, so the fixture must use it or it proves nothing.
  const { subjectId } = require('@/lib/discovery/provider');
  const { productText } = require('@/lib/discovery/vector-index');
  const textModel = `local-hash-${require('@/lib/discovery/provider').LOCAL_DIM}`;
  for (const [provider, model] of [
    ['gemini', 'gemini-embedding-2'],
    ['local', 'local-subject-shape-63'],
    ['local', textModel],
  ]) {
    for (let i = 0; i < 4; i += 1) put.run('image', `product-${i}`, provider, model, 3, Buffer.alloc(12));
    for (let i = 0; i < 6; i += 1) {
      const subject = subjectId(productText({ name: `Product ${i}`, tags: '[]' }));
      put.run('text', subject, provider, model, 3, Buffer.alloc(12));
    }
  }
  db.close();
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('indexCoverage', () => {
  it('measures the image index against illustrated products, not the whole catalogue', () => {
    const { indexCoverage } = require('@/lib/discovery/vector-index');
    const cov = indexCoverage();

    expect(cov.published).toBe(1000);
    // The ceiling is what CAN be covered. 10 products have a photo.
    expect(cov.image.indexable).toBe(10);
    // Four of those ten are indexed: 40%, not 0%.
    expect(cov.image.percent).toBe(40);
  });

  it('measures the text index against the catalogue, because every product has a name', () => {
    const { indexCoverage } = require('@/lib/discovery/vector-index');
    const cov = indexCoverage();
    expect(cov.text.indexable).toBe(1000);
    // Six vectors exist and the index can reach them, so this is 1% — the exact
    // number the owner saw, now read against a denominator that means something.
    expect(cov.text.indexed).toBe(6);
  });

  it('never reports more than 100%', () => {
    const { indexCoverage } = require('@/lib/discovery/vector-index');
    const cov = indexCoverage();
    expect(cov.image.percent).toBeLessThanOrEqual(100);
    expect(cov.text.percent).toBeLessThanOrEqual(100);
  });

  it('the panel copy no longer promises an impossible 100% against the whole catalogue', () => {
    const page = fs.readFileSync(path.join(process.cwd(), 'src/app/admin/discovery/page.tsx'), 'utf8');
    // The old instruction divided both bars by the same number and told the owner
    // to press until both read 100%. That is unfollowable when most products have
    // no photograph, so the sentence must not come back.
    expect(page).not.toMatch(/Backfill below until both bars read 100%/);
  });
});
