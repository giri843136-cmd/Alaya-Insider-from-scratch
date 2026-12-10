/**
 * MARKETPLACE SYNC — the whole loop, end to end, against the real Ajio file.
 *
 * The owner's requirement (2026-12-10) is not "a sync exists", it is "if the
 * price changes at the marketplace, my website changes". The only honest way to
 * prove that is to run the two halves together:
 *
 *   import READY-TO-PUBLISH.csv  →  run a LATER feed through the sync  →
 *   read the rows a shopper's page would read.
 *
 * If this test passes, the loop is closed: the row carries the supplier's id, the
 * sync matches on it, and the price and stock on the site follow.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const CSV = 'data/imports/ajio-10364/READY-TO-PUBLISH.csv';

// A 1×1 PNG: image intake is exercised elsewhere; here it only has to succeed.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

jest.setTimeout(60_000);

it('a later feed updates the imported catalogue — price, drops, and stock', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-sync-e2e-'));
  process.env.DATABASE_PATH = path.join(tmp, 'e2e.db');
  process.env.ALAYA_MEDIA_DIR = path.join(tmp, 'media');
  jest.resetModules();

  const { initializeDatabase } = require('@/lib/schema');
  initializeDatabase();
  const setup = new Database(process.env.DATABASE_PATH);
  setup.prepare(`INSERT INTO roles (id, name) VALUES ('r1','admin')`).run();
  setup.prepare(`INSERT INTO users (id, email, username, password_hash, role_id) VALUES ('u-1','a@b.c','admin','x','r1')`).run();
  setup.close();

  // ── 1. Import the committed file exactly as the admin would ──────────────
  const { intakeImages } = require('@/lib/image-intake');
  const intake = await intakeImages(fs.readFileSync(CSV, 'utf8'), {
    fetchImpl: async () => new Response(PNG, { status: 200 }),
  });
  expect(intake.failed).toBe(0);

  const { parseImportCsv } = require('@/lib/product-import');
  const parsed = parseImportCsv(intake.csv);
  expect(parsed.rows).toHaveLength(89);

  const db = new Database(process.env.DATABASE_PATH);
  const { buildIdentityMaps, applyRowLoop } = require('@/lib/import-apply');
  const results: any[] = [];
  applyRowLoop(db, parsed.rows, 'u-1', buildIdentityMaps(db), results);
  expect(results.filter((r: any) => !r.ok)).toHaveLength(0);

  // The source is recorded on every row — nothing was imported untracked.
  const untracked = db.prepare("SELECT COUNT(*) AS c FROM products WHERE COALESCE(sync_source,'') <> 'ajio'").get() as any;
  expect(untracked.c).toBe(0);

  // ── 2. A LATER feed: one product goes on sale, one sells out, one is
  //      unchanged, one is absent from the feed entirely ────────────────────
  const rows = db
    .prepare("SELECT id, slug, name, sku, current_price FROM products ORDER BY sku LIMIT 4")
    .all() as Array<{ id: string; slug: string; name: string; sku: string; current_price: number }>;
  expect(rows).toHaveLength(4);
  const [sale, soldOut, same, missing] = rows;

  const feed = [
    { product_id: sale.sku, name: sale.name, price: String(sale.current_price), sale_price: String(Math.max(1, Math.round(sale.current_price * 0.6))), availability: 'in stock' },
    { product_id: soldOut.sku, name: soldOut.name, price: String(soldOut.current_price), sale_price: String(soldOut.current_price), availability: 'out of stock' },
    { product_id: same.sku, name: same.name, price: String(same.current_price), sale_price: String(same.current_price), availability: 'in stock' },
    // `missing` is deliberately not mentioned at all.
  ];

  // The writer opens its own connection through @/lib/db; point it at the same
  // file and let the imported rows be visible to it.
  db.close();
  const getDb = require('@/lib/db').default;
  const writerDb = getDb();
  const { reconcileFeed, promotableDrops } = require('@/lib/marketplace-sync/writer');

  const report = reconcileFeed(feed, { source: 'ajio', idColumn: 'sku' });

  expect(report.matched).toBe(3);
  expect(report.priceDown).toBe(1);
  expect(report.outOfStock).toBe(1);
  expect(report.unchanged).toBe(1);
  expect(report.untouched).toBeGreaterThanOrEqual(1); // the 85 without a fact

  // ── 3. What the shopper's page now reads ────────────────────────────────
  const read = (id: string) => writerDb.prepare(
    "SELECT status, current_price, previous_price, availability FROM products WHERE id = ?",
  ).get(id) as any;

  const onSale = read(sale.id);
  expect(onSale.current_price).toBe(Math.max(1, Math.round(sale.current_price * 0.6)));
  expect(onSale.previous_price).toBe(sale.current_price); // provable "was"
  expect(onSale.status).toBe('published');                // never unpublished by a sync
  expect(onSale.availability).toBe('in_stock');

  const out = read(soldOut.id);
  expect(out.availability).toBe('out_of_stock'); // the page says so
  expect(out.status).toBe('published');          // …and the page still exists

  const unchanged = read(same.id);
  expect(unchanged.current_price).toBe(same.current_price);
  expect(unchanged.previous_price).toBeNull();   // no invented reference price

  const absent = read(missing.id);
  expect(absent.current_price).toBe(missing.current_price); // untouched, never zeroed
  expect(absent.availability).toBe('');                     // nothing claimed

  // ── 4. The promotion queue picks up the real drop, and only that ────────
  const drops = promotableDrops(writerDb, 'ajio', 15, 14);
  expect(drops.map((d: any) => d.slug)).toEqual([sale.slug]);
  expect(drops[0].pct).toBeGreaterThanOrEqual(15);

  fs.rmSync(tmp, { recursive: true, force: true });
});
