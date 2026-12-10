/**
 * GUARD — the committed Ajio import file actually works end to end.
 *
 * The supplier permission (assets.ajio.com, granted 2026-12-10) is only worth
 * anything if the file that ships with it converts into stored images. This
 * runs the REAL intake over the REAL 89-row deliverable in
 * data/imports/ajio-10364/ with the network stubbed: every one of the 89 rows
 * must be fetched, validated, stored under supplier-<hash>, and have its cell
 * rewritten to a site-local path. A second run must download nothing.
 *
 * If someone edits the deliverable, changes a host, or tightens the allowlist
 * by accident, this fails here rather than after an upload to production.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001' +
  '0d0a2db40000000049454e44ae426082', 'hex');

jest.setTimeout(120000);

it('intake downloads the 89 real Ajio images and rewrites every cell', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ajio-e2e-'));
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

  const { intakeImages } = require('@/lib/image-intake');
  const csv = fs.readFileSync('data/imports/ajio-10364/alaya-import-89-with-images.csv', 'utf8');
  let calls = 0;
  const report = await intakeImages(csv, {
    fetchImpl: async (url: string) => {
      calls++;
      expect(url.startsWith('https://assets.ajio.com/')).toBe(true);
      return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });
    },
  });

  expect(calls).toBe(89);
  expect(report.found).toBe(89);
  expect(report.stored).toBe(89);
  expect(report.failed).toBe(0);
  expect(report.csv).not.toContain('assets.ajio.com');
  expect(report.csv).toContain('supplier-permissioned');
  expect(report.csv.match(/\/api\/uploads\/supplier-/g)?.length).toBe(89);
  expect(fs.readdirSync(media).filter((f) => f.startsWith('supplier-'))).toHaveLength(89);

  // Second run: everything reused, nothing downloaded twice.
  const again = await intakeImages(csv, { fetchImpl: async () => { throw new Error('should not fetch'); } });
  expect(again.reused).toBe(89);
  expect(again.stored).toBe(0);
  fs.rmSync(tmp, { recursive: true, force: true });
});

/**
 * A 200 is not an image. Ajio's CDN can answer with an HTML page (a challenge, a
 * dead path, a rate limit) while the status stays 200 and the content-type is
 * whatever it likes. The validator reads MAGIC BYTES, so such a body is refused
 * rather than stored as a product photograph.
 */
it('refuses an HTML body served with a 200, and reports the row', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ajio-html-'));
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
  const csv = fs
    .readFileSync('data/imports/ajio-10364/alaya-import-89-with-images.csv', 'utf8')
    .split('\n')
    .slice(0, 2)
    .join('\n');
  const report = await intakeImages(`${csv}\n`, {
    fetchImpl: async () => new Response('<html>Access denied</html>', { status: 200, headers: { 'content-type': 'image/jpeg' } }),
  });
  expect(report.found).toBe(1);
  expect(report.stored).toBe(0);
  expect(report.failed).toBe(1);
  // The link stays in the cell, so the import still names the row that needs a
  // real photograph instead of shipping a product with a broken image.
  expect(report.csv).toContain('assets.ajio.com');
  fs.rmSync(tmp, { recursive: true, force: true });
});
