/**
 * GUARD — the committed Tata CLiQ deliverable actually works end to end.
 *
 * The supplier permission (img.tatacliq.com, granted 2026-12-11) is only worth
 * anything if the file that ships with it turns into stored images. This runs
 * the REAL intake over the REAL 83-row deliverable in data/imports/tatacliq-83/
 * with the network stubbed: every image must be fetched from the permitted CDN,
 * validated, stored, and its cell rewritten to a site-local path — and the
 * result must then parse with ZERO row errors, which is the thing the owner
 * needs: a file that imports, not a file that is merely well-formed.
 *
 * The 5-images-per-row shape is what makes this file interesting: 83 rows ×
 * 5 = 408 distinct images, over the 400-downloads-per-run ceiling. That is a
 * supported case, not a failure — the ceiling exists so one run cannot burn an
 * unbounded amount of bandwidth, and a second run reuses what is already on
 * disk. This pins that the split actually finishes.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001' +
  '0d0a2db40000000049454e44ae426082', 'hex');

const DELIVERABLE = 'data/imports/tatacliq-83/READY-TO-PUBLISH.csv';

jest.setTimeout(180000);

function scratch() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tatacliq-e2e-'));
  const media = path.join(tmp, 'media');
  process.env.ALAYA_MEDIA_DIR = media;
  process.env.DATABASE_PATH = path.join(tmp, 'x.db');
  process.env.NODE_ENV = 'test';
  const db = new Database(process.env.DATABASE_PATH);
  db.exec(`CREATE TABLE media (id TEXT PRIMARY KEY, filename TEXT NOT NULL, original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL, file_size INTEGER DEFAULT 0, url TEXT NOT NULL, uploaded_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')))`);
  db.close();
  jest.resetModules();
  return { tmp, media };
}

it('intake stores the real Tata CLiQ images, then the file imports with no row errors', async () => {
  const { tmp, media } = scratch();
  const { intakeImages } = require('@/lib/image-intake');
  const { parseImportCsv } = require('@/lib/product-import');

  const csv = fs.readFileSync(DELIVERABLE, 'utf8');
  const fetchedHosts = new Set<string>();
  const report = await intakeImages(csv, {
    fetchImpl: async (url: string) => {
      fetchedHosts.add(new URL(url).hostname);
      return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });
    },
  });

  // One host only, and it is the granted one.
  expect([...fetchedHosts]).toEqual(['img.tatacliq.com']);
  expect(report.found).toBe(408);
  // 400 is the per-run ceiling; the rest is reported, not silently dropped.
  expect(report.stored).toBe(400);

  // A second run reuses what is on disk and finishes the remainder.
  const second = await intakeImages(csv, {
    fetchImpl: async () => new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } }),
  });
  expect(second.reused + second.stored).toBe(408);
  expect(second.reused).toBeGreaterThanOrEqual(400);

  // No cell may still point at the supplier CDN once the intake has finished.
  const settled = second.csv;
  expect(settled).not.toContain('img.tatacliq.com');
  expect(settled).toContain('supplier-permissioned');

  // THE POINT: the settled file imports. No refused rows, no external images.
  const parsed = parseImportCsv(settled);
  expect(parsed.rows).toHaveLength(83);
  const refused = parsed.rows.filter((r: any) => r.errors.length);
  expect(refused.map((r: any) => ({ line: r.line, errors: r.errors }))).toEqual([]);

  fs.rmSync(tmp, { recursive: true, force: true });
});

it('the deliverable carries the fields sync and the buy panel need', () => {
  const { parseImportCsv } = require('@/lib/product-import');
  const csv = fs.readFileSync(DELIVERABLE, 'utf8');
  const rows = parseImportCsv(csv, { resolveImageUrl: (u: string) => `/api/uploads/${u.slice(-12)}` }).rows;

  // 83 products, each with a unique key the hourly sync can match on. Without a
  // sku a price change can never be traced back to the row it belongs to.
  const skus = rows.map((r: any) => r.sku);
  expect(new Set(skus).size).toBe(83);
  expect(skus.every((s: string) => /^MP\d{10,}$/.test(s))).toBe(true);
  expect(rows.every((r: any) => r.sync_source === 'tatacliq')).toBe(true);

  // Every row has a working destination, or it can never be published.
  expect(rows.every((r: any) => r.global_active && r.global_affiliate_url)).toBe(true);
  expect(rows.every((r: any) => r.global_affiliate_url.startsWith('https://linksredirect.com/'))).toBe(true);
  // The panel names the shop, not the network.
  expect(new Set(rows.map((r: any) => r.global_store_label))).toEqual(new Set(['Tata CLiQ']));
  // Nobody switched on a region the retailer does not trade in.
  expect(rows.every((r: any) => r.india_active === false)).toBe(true);
});
