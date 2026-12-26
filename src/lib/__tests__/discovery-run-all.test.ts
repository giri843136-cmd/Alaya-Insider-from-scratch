/**
 * GUARD — "index everything" must FINISH, and must not report success it does not
 * have.
 *
 * The owner's panel asked him to press a batch button repeatedly and told him to
 * keep going until two bars read 100% — bars that were divided by the whole
 * catalogue, so one of them could never read 100% at all. Two defects, both
 * reproduced here as the properties that must now hold:
 *
 *   1. A single call indexes EVERYTHING indexable, not one batch.
 *   2. Already-indexed products are skipped BEFORE the expensive work, so a
 *      second call does nothing and returns fast.
 *   3. `complete` is only true when both indexes are at 100% of the set they can
 *      cover — and the ceiling (products with no photograph) is stated, not hidden.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'runall-'));
process.env.RUNALL_DB = path.join(tmp, 'alaya.db');

jest.mock('@/lib/init', () => ({ ensureDbReady: jest.fn(() => {}) }));
jest.mock('@/lib/auth', () => ({ getAuthUser: jest.fn(async () => ({ permissions: { all: true } })) }));
jest.mock('@/lib/revalidate', () => ({ invalidateContent: jest.fn(() => {}) }));
jest.mock('@/lib/db', () => ({
  __esModule: true,
  default: () => require('better-sqlite3')(process.env.RUNALL_DB as string),
}));

const Database = require('better-sqlite3');

beforeAll(() => {
  const db = new Database(process.env.RUNALL_DB);
  db.exec(`
    CREATE TABLE products (
      id TEXT PRIMARY KEY, name TEXT, slug TEXT, status TEXT, deleted_at TEXT,
      primary_image TEXT DEFAULT '', gallery_images TEXT DEFAULT '[]',
      brand_id TEXT, category_id TEXT, subcategory_id TEXT, current_price REAL, price REAL,
      tags TEXT DEFAULT '[]', short_description TEXT DEFAULT '', best_for TEXT DEFAULT '',
      why_we_recommend TEXT DEFAULT ''
    );
    CREATE TABLE brands (id TEXT PRIMARY KEY, name TEXT, slug TEXT);
    CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, parent_id TEXT, slug TEXT);
    CREATE TABLE site_settings (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE discovery_cache (
      kind TEXT, subject TEXT, provider TEXT, model TEXT, dim INTEGER, vector BLOB,
      inputs TEXT, created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (kind, subject, provider, model)
    );
    CREATE TABLE catalogue_revision (revision INTEGER);
  `);
  const insert = db.prepare('INSERT INTO products (id,name,slug,status,primary_image) VALUES (?,?,?,?,?)');
  // 25 products, 5 of them illustrated. Small enough to finish in a test, large
  // enough that a single 100-row batch cannot fake completion.
  for (let i = 0; i < 25; i += 1) {
    insert.run(`p${i}`, `Product ${i}`, `product-${i}`, 'published',
      i < 5 ? `/images/products/${SAMPLE_IMAGES[i % SAMPLE_IMAGES.length]}` : '');
  }
  db.close();
});

const ROOT = path.join(process.cwd(), 'public/images/products');
const SAMPLE_IMAGES = fs.readdirSync(ROOT).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).slice(0, 5);

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('the run is gated', () => {
  let authed: unknown;
  beforeAll(() => {
    authed = require('@/lib/auth').getAuthUser;
  });
  it('refuses an unauthenticated caller', async () => {
    // Restore after, so this cannot make the tests below pass for the wrong reason.
    require('@/lib/auth').getAuthUser.mockImplementationOnce(async () => null);
    const { POST } = require('@/app/api/admin/discovery/run-all/route');
    const res = await POST({ headers: { get: () => null }, json: async () => ({}) });
    expect(res.status).toBe(401);
    expect(authed).toBeDefined();
  });
});

const call = () => {
  const { POST } = require('@/app/api/admin/discovery/run-all/route');
  return POST({ headers: { get: () => null }, json: async () => ({}) });
};

describe('one call indexes everything indexable', () => {

  it('finishes the image index in ONE call, without asking to be pressed again', async () => {
    const res = await call();
    const body = await res.json();
    expect(res.status).toBe(200);
    // All 5 illustrated products are embedded by this single call.
    expect(body.coverage.image.indexed).toBe(5);
    expect(body.coverage.image.percent).toBe(100);
    expect(body.coverage.text.percent).toBe(100);
    expect(body.complete).toBe(true);
  }, 120000);

  it('states the ceiling instead of promising an impossible 100%', async () => {
    const body = await (await call()).json();
    // 20 of 25 products have no photograph; that is why the catalogue can never
    // be fully illustrated, and it is reported rather than left to confuse.
    expect(body.ceiling.imageIndexable).toBe(5);
    expect(body.ceiling.productsWithoutImages).toBe(20);
    expect(body.ceiling.note).toContain('no photograph');
  }, 60000);

  it('a second call does no per-row work (already-indexed rows are skipped early)', async () => {
    const body = await (await call()).json();
    expect(body.text.embedded).toBe(0);
    /**
     * One probe embed per press is EXPECTED — the first row of a fresh press is
     * always attempted so the press can learn whether the provider is still
     * answering. Without it a press would report "Nothing to do" while the
     * local image index (the one a degraded query can read) stood empty. What
     * must NOT happen is re-embedding the catalogue: the skip check must still
     * be per-row cheap.
     */
    expect(body.image.embedded).toBeLessThanOrEqual(1);
    expect(body.message).not.toContain('Nothing to do');
  }, 60000);
});

it('acknowledges a concurrent batch without stealing its lease', async () => {
  const { saveJob, getJob } = require('@/lib/bulk-jobs');
  const busyUntil = Date.now() + 60000;
  saveJob('text-index', { state: { busyUntil } });
  try {
    const response = await call();
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({ busy: true, complete: false });
    expect(getJob('text-index').state.busyUntil).toBe(busyUntil);
  } finally {
    saveJob('text-index', { state: { busyUntil: 0 } });
  }
});
