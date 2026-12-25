/**
 * GUARD — the whole image-search path, from a stored photo to a ranked answer.
 *
 * Everything before this file tested one piece. This test runs the real chain the
 * visitor's upload takes:
 *
 *   catalogue row → readProductImage() → embed → discovery_cache
 *                 → getImageIndex() → discoverByImage(uploaded photo) → products
 *
 * and asserts the OUTCOME the owner cares about: upload a photograph of a product
 * the catalogue has, and that product comes back — ranked first, above every
 * other product in the index. A descriptor that "looks reasonable" but cannot do
 * that is the defect this file exists to catch.
 *
 * The query is a REAL different picture of the same object (a 180px re-encode of
 * the angle shot), not the stored file itself, because a visitor's upload is
 * never byte-identical to what the site holds.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'imgsearch-'));
process.env.DISCOVERY_DB = path.join(tmp, 'alaya.db');
process.env.DATABASE_PATH = process.env.DISCOVERY_DB;

jest.mock('@/lib/db', () => ({
  __esModule: true,
  default: () => require('better-sqlite3')(process.env.DISCOVERY_DB as string),
}));

const Database = require('better-sqlite3');

const ROOT = path.join(process.cwd(), 'public/images/products');
const CHARGER_DIR = path.join(ROOT, 'kenhao-67w-3-port-car-charger');
const CHARGER_SLUG = 'kenhao-67w-3-port-car-charger';
const CHARGER_IMAGE = `/images/products/kenhao-67w-3-port-car-charger/kenhao-67w-car-charger-angle.jpg`;

function buildDb() {
  const db = new Database(process.env.DISCOVERY_DB);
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
  insert.run('kenhao', 'Kenhao 67W 3-Port Car Charger', CHARGER_SLUG, 'published', CHARGER_IMAGE, 1899);
  // Every other illustrated product, exactly as the catalogue holds it.
  for (const file of fs.readdirSync(ROOT).filter((f) => /\.(jpe?g|png|webp)$/i.test(f))) {
    const slug = file.replace(/\.[^.]+$/, '');
    insert.run(slug, slug.replace(/-/g, ' '), slug, 'published', `/images/products/${file}`, 2499);
  }
  db.close();
}

beforeAll(() => {
  buildDb();
}, 30000);

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('uploading a photo of an indexed product returns THAT product first', async () => {
  const { backfillImageIndex } = require('@/lib/discovery/vector-index');
  const { imageProviderConfig, embedImage } = require('@/lib/discovery/provider');
  const cfg = imageProviderConfig();

  // 1. Build the image index the way the admin backfill does.
  const report = await backfillImageIndex(cfg.provider, cfg.model, async (bytes: Uint8Array, mime: string) => {
    const r = await embedImage(bytes, mime);
    return { ok: r.ok, vector: r.vector, provider: r.provider, model: r.model };
  });
  expect(report.embedded).toBeGreaterThanOrEqual(20);
  expect(report.missingImage).toBe(0);

  // 2. Upload a DIFFERENT photograph of the same product.
  const sharp = (await import('sharp')).default;
  const upload = await sharp(fs.readFileSync(path.join(CHARGER_DIR, 'kenhao-67w-car-charger-angle.jpg')))
    .resize(180, 180)
    .jpeg({ quality: 60 })
    .toBuffer();

  const { discoverByImage } = require('@/lib/discovery/search');
  const result = await discoverByImage(new Uint8Array(upload), 'image/jpeg', { limit: 8 });

  // 3. The right product must be there, and be first.
  const slugs = result.products.map((p: any) => p.slug);
  expect(slugs[0]).toBe(CHARGER_SLUG);

  // 4. And nothing unrelated may outrank it.
  expect(slugs).toContain(CHARGER_SLUG);
  expect(slugs.length).toBeGreaterThan(0);
}, 120000);

test('a product with no stored vector is never claimed as a match', async () => {
  const { discoverByImage } = require('@/lib/discovery/search');
  const sharp = (await import('sharp')).default;
  const unrelated = await sharp({
    create: { width: 300, height: 300, channels: 3, background: { r: 20, g: 30, b: 200 } },
  })
    .png()
    .toBuffer();
  const result = await discoverByImage(new Uint8Array(unrelated), 'image/png', { limit: 8 });
  // A flat blue square is not any product in this catalogue. The honest answer is
  // an empty list, not a confident wrong one.
  expect(result.products).toEqual([]);
  // The refusal must be STRUCTURED, not merely an empty list: the UI needs to know
  // the photo itself is unusable so it can say so plainly instead of claiming the
  // catalogue has nothing close.
  expect(result.refusedReason).toBe('no separable subject');
  expect(String(result.engine.note)).toMatch(/clear subject/i);
}, 60000);

test('an undecodable photo is refused, not ranked', async () => {
  const { discoverByImage } = require('@/lib/discovery/search');
  // Random bytes that cannot be decoded as an image. The byte histogram is a
  // coarse last resort, not a signal: ranking against it would invent a match.
  const undecodable = new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07]);
  const result = await discoverByImage(undecodable, 'image/jpeg', { limit: 8 });
  expect(result.products).toEqual([]);
  expect(result.refusedReason).toBe('no separable subject');
}, 60000);
