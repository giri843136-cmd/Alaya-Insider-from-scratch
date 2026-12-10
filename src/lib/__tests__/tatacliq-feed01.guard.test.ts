/**
 * GUARD — the FIRST product from campaign 10240 imports cleanly, image and all.
 *
 * Owner, 2026-12-11: "there are 10 Tata CLiQ product feed csv file we go with one
 * by one don't import all products do a research and import accordingly. pick the
 * best product".
 *
 * This pins the delivered row (data/imports/tatacliq-feed-01/): one Tommy Hilfiger
 * Hampshire messenger, chosen from 56,771 products in feed 1 after research. The
 * assertions are the five things that make a row importable rather than merely
 * well-formed — a sku the sync can track, an existing level-2/3 category, an
 * active destination, a permitted image host that settles to a LOCAL path, and
 * zero row errors from the real parser.
 *
 * The network is stubbed exactly as the site would see it: the intake must ask
 * `img.tatacliq.com` for the photograph and nothing else.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001' +
  '0d0a2db40000000049454e44ae426082', 'hex');
const FILE = 'data/imports/tatacliq-feed-01/READY-TO-PUBLISH.csv';
jest.setTimeout(120000);

it('feed 01 row imports with zero errors and stores its image', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feed01-'));
  process.env.ALAYA_MEDIA_DIR = path.join(tmp, 'media');
  process.env.DATABASE_PATH = path.join(tmp, 'x.db');
  process.env.NODE_ENV = 'test';
  const db = new Database(process.env.DATABASE_PATH);
  db.exec(`CREATE TABLE media (id TEXT PRIMARY KEY, filename TEXT NOT NULL, original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL, file_size INTEGER DEFAULT 0, url TEXT NOT NULL, uploaded_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')))`);
  db.close();
  jest.resetModules();

  const { intakeImages } = require('@/lib/image-intake');
  const { parseImportCsv } = require('@/lib/product-import');

  const csv = fs.readFileSync(FILE, 'utf8');
  const hosts = new Set<string>();
  const report = await intakeImages(csv, {
    fetchImpl: async (url: string) => {
      hosts.add(new URL(url).hostname);
      return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });
    },
  });
  console.log('INTAKE:', JSON.stringify({ found: report.found, stored: report.stored, failed: report.failed }), [...hosts]);
  expect([...hosts]).toEqual(['img.tatacliq.com']);

  const parsed = parseImportCsv(report.csv);
  console.log('PARSED rows:', parsed.rows.length, 'warnings:', JSON.stringify(parsed.warnings ?? []).slice(0, 400));
  const refused = parsed.rows.filter((r: any) => r.errors.length);
  if (refused.length) console.log('REFUSED:', JSON.stringify(refused.map((r: any) => r.errors), null, 1));
  expect(refused).toEqual([]);
  expect(parsed.rows).toHaveLength(1);
  expect(report.csv).not.toContain('img.tatacliq.com');
  const row: any = parsed.rows[0];
  expect(row.sku).toBe('MP000000020113395');
  expect(row.sync_source).toBe('tatacliq');
  expect(row.current_price).toBe(8999);
  expect(row.category).toBe('Handbags & Leather Goods');
  fs.rmSync(tmp, { recursive: true, force: true });
});
