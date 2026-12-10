/**
 * GUARD — THE AJIO BATCH ACTUALLY PUBLISHES.
 *
 * Owner: "just make it ready to publish." The honest reading is not "flip the
 * status column": it is that every row must survive the SAME gate the admin's
 * Publish button goes through — the one that refuses a product with no image,
 * no description, no Why We Recommend, no SEO title, no meta description, no
 * destination, or a claim it cannot back with evidence.
 *
 * So this test runs the COMMITTED deliverable through the real pipeline, end to
 * end, and fails if a single row is refused:
 *
 *   data/imports/ajio-10364/READY-TO-PUBLISH.csv
 *     → image-intake (supplier-permissioned, network stubbed)
 *     → parseImportCsv
 *     → applyRowLoop at status=published (runs validateProductPublish per row)
 *     → 89 published products
 *
 * It is the difference between "the file looks fine" and "the catalogue takes
 * it". Regenerate the CSV with the commands in data/imports/ajio-10364/README.md.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

const CSV = 'data/imports/ajio-10364/READY-TO-PUBLISH.csv';
const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001' +
  '0d0a2db40000000049454e44ae426082',
  'hex',
);

it('every committed row passes the admin publish gate and lands as published', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ajio-ready-'));
  process.env.NODE_ENV = 'production';
  process.env.DATABASE_PATH = path.join(tmp, 'catalogue.db');
  process.env.ALAYA_MEDIA_DIR = path.join(tmp, 'media');
  jest.resetModules();

  const { initializeDatabase } = require('@/lib/schema');
  initializeDatabase();
  const setup = new Database(process.env.DATABASE_PATH);
  setup.prepare(`INSERT INTO roles (id, name) VALUES ('r1','admin')`).run();
  setup
    .prepare(`INSERT INTO users (id, email, username, password_hash, role_id) VALUES ('u-1','a@b.c','admin','x','r1')`)
    .run();
  setup.close();

  // 1. Images: the row carries a SOURCE; the importer stores the file locally.
  const { intakeImages } = require('@/lib/image-intake');
  const raw = fs.readFileSync(CSV, 'utf8');
  const intake = await intakeImages(raw, { fetchImpl: async () => new Response(PNG, { status: 200 }) });
  expect(intake.found).toBe(89);
  expect(intake.failed).toBe(0);
  expect(intake.csv).not.toContain('assets.ajio.com');
  expect(intake.csv).toContain('supplier-permissioned');

  // 2. Parse: no row may carry a parse error.
  const { parseImportCsv } = require('@/lib/product-import');
  const parsed = parseImportCsv(intake.csv);
  expect(parsed.rows).toHaveLength(89);
  const parseErrors = parsed.rows.filter((r: any) => r.errors.length);
  if (parseErrors.length) throw new Error(JSON.stringify(parseErrors.slice(0, 3).map((r: any) => [r.name, r.errors])));

  // 3. Apply at status=published: the publish gate judges every row.
  const db = new Database(process.env.DATABASE_PATH);
  const { buildIdentityMaps, applyRowLoop } = require('@/lib/import-apply');
  const identity = buildIdentityMaps(db);
  const results: any[] = [];
  applyRowLoop(db, parsed.rows, 'u-1', identity, results);
  const refused = results.filter((r) => !r.ok);
  if (refused.length) throw new Error(JSON.stringify(refused.slice(0, 3).map((r) => [r.name, r.error])));

  const published = db.prepare("SELECT COUNT(*) AS c FROM products WHERE status = 'published'").get() as any;
  expect(published.c).toBe(89);

  // 4. The row a shopper would land on is complete: image, description, reason,
  //    meta, destination, and a link that pays.
  const sample = db
    .prepare(
      `SELECT name, primary_image, image_source, short_description, full_description,
              why_we_recommend, seo_title, seo_description, global_affiliate_url,
              global_store_label, category_id, subcategory_id
         FROM products ORDER BY name LIMIT 1`,
    )
    .get() as any;
  expect(sample.primary_image).toMatch(/^\/api\/uploads\//);
  expect(sample.image_source).toBe('supplier-permissioned');
  expect(sample.why_we_recommend.length).toBeGreaterThan(20);
  expect(sample.full_description.length).toBeGreaterThan(60);
  expect(sample.seo_title.length).toBeGreaterThan(10);
  expect(sample.seo_description.length).toBeGreaterThan(30);
  expect(sample.global_affiliate_url).toContain('track.vcommission.com');
  expect(sample.global_store_label).toBe('Ajio');
  expect(sample.category_id).toBeTruthy();
  expect(sample.subcategory_id).toBeTruthy();

  // 5. Every row is TRACKED (owner, 2026-12-10): a row that is not attached to
  //    a marketplace source can never receive a price or stock update, which is
  //    the drift this whole feature exists to end. All 89 carry the supplier's
  //    own product id and the source slug, and no id is shared between rows.
  const tracked = db
    .prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN COALESCE(sync_source,'') = 'ajio' THEN 1 ELSE 0 END) AS sourced,
              SUM(CASE WHEN TRIM(COALESCE(sku,'')) <> '' THEN 1 ELSE 0 END) AS with_id,
              COUNT(DISTINCT sku) AS distinct_ids
         FROM products WHERE status = 'published'`,
    )
    .get() as any;
  expect(tracked).toEqual({ total: 89, sourced: 89, with_id: 89, distinct_ids: 89 });
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

/**
 * The supplier's template is not printed to a shopper. These clauses were on
 * every row of the feed and are the reason a "complete" page still read like a
 * spreadsheet.
 */
it('no committed description or meta carries the supplier template', async () => {
  // Only what a SHOPPER is shown: short_description, full_description and
  // seo_description. (row.description keeps the supplier's words verbatim —
  // that is the record of what it said, and it is never rendered.)
  const { parseImportCsv } = require('@/lib/product-import');
  const parsed = parseImportCsv(fs.readFileSync(CSV, 'utf8'));
  const shown = parsed.rows.flatMap((r: any) => [r.short_description, r.full_description, r.seo_description]);
  expect(shown).toHaveLength(89 * 3);
  const template = /perfect for [A-Za-z]+ occasion|suggested care is to|Use instruction:|available in \w+ size available/i;
  const offenders = shown.filter((t: string) => template.test(t || ''));
  if (offenders.length) throw new Error(JSON.stringify(offenders.slice(0, 3)));
  expect(offenders).toEqual([]);
});
