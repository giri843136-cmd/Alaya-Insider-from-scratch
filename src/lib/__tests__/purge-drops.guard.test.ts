/**
 * GUARD — "delete products permanently which are in drop decision including
 * images" (owner, 2026-12-04).
 *
 * Two things had to be true for that sentence to be honoured:
 *
 *   1. the PHOTOS go too. Supplier galleries live in the media library as
 *      `/api/uploads/supplier-<hash>.jpg`, and the purge only collected
 *      `/images/…` — so every deleted product left ~4 orphaned files and library
 *      rows behind. Both trees count now, and the library row for a removed file
 *      is removed with it.
 *   2. nothing SHARED is taken. A photo another surviving product names is kept,
 *      and the owner is told how many were kept BEFORE the delete, not after.
 *
 * The delete itself stays the one gated endpoint: explicit ids, the owner's
 * acknowledgement, tombstones, one transaction.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';

let tmp: string;
let mediaDir: string;

function freshDb() {
  const db = new Database(process.env.DATABASE_PATH as string);
  db.exec(`
    CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT UNIQUE, name TEXT, status TEXT DEFAULT 'draft',
      primary_image TEXT, thumbnail TEXT, gallery_images TEXT, click_count INTEGER DEFAULT 0,
      deleted_at TEXT, updated_at TEXT);
    CREATE TABLE media (id TEXT PRIMARY KEY, filename TEXT NOT NULL, original_name TEXT, mime_type TEXT,
      file_size INTEGER DEFAULT 0, url TEXT NOT NULL, thumbnail_url TEXT, uploaded_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE affiliate_clicks (id TEXT PRIMARY KEY, product_id TEXT, clicked_at TEXT);
    CREATE TABLE amazon_clicks (id TEXT PRIMARY KEY, product_id TEXT, clicked_at TEXT);
    CREATE TABLE affiliate_links (id TEXT PRIMARY KEY, product_id TEXT);
    CREATE TABLE product_images (id TEXT PRIMARY KEY, product_id TEXT);
    CREATE TABLE collection_products (collection_id TEXT, product_id TEXT);
    CREATE TABLE comparisons (id TEXT PRIMARY KEY, product_ids TEXT DEFAULT '[]', updated_at TEXT);
    CREATE TABLE articles (id TEXT PRIMARY KEY, slug TEXT, title TEXT, status TEXT DEFAULT 'published',
      related_products TEXT DEFAULT '[]', content TEXT DEFAULT '', updated_at TEXT, deleted_at TEXT);
    CREATE TABLE brands (id TEXT PRIMARY KEY, logo TEXT);
    CREATE TABLE categories (id TEXT PRIMARY KEY, image TEXT);
    CREATE TABLE collections (id TEXT PRIMARY KEY, cover_image TEXT);
    CREATE TABLE purged_products (product_id TEXT PRIMARY KEY, slug TEXT UNIQUE, purged_at TEXT, clicks INTEGER DEFAULT 0);
    CREATE TABLE activity_logs (id TEXT PRIMARY KEY, user_id TEXT, action TEXT, entity_type TEXT, entity_id TEXT, details TEXT, created_at TEXT DEFAULT (datetime('now')));
  `);
  return db;
}

function writeFile(name: string) {
  fs.mkdirSync(mediaDir, { recursive: true });
  fs.writeFileSync(path.join(mediaDir, name), Buffer.alloc(2048, 7));
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'purge-drops-'));
  mediaDir = path.join(tmp, 'media');
  process.env.DATABASE_PATH = path.join(tmp, 'purge.db');
  process.env.PURGE_MEDIA_ROOT = mediaDir;
  process.env.NODE_ENV = 'test';
  const db = freshDb();
  const img = (n: string) => `/api/uploads/${n}`;
  // Two products, one exclusive photo each, plus one photo they share.
  writeFile('a1.jpg');
  writeFile('a2.jpg');
  writeFile('shared.jpg');
  db.prepare(
    'INSERT INTO products (id, slug, name, primary_image, gallery_images) VALUES (?,?,?,?,?)',
  ).run('p1', 'drop-me', 'Drop Me', img('a1.jpg'), JSON.stringify([img('a2.jpg'), img('shared.jpg')]));
  db.prepare('INSERT INTO products (id, slug, name, primary_image, gallery_images) VALUES (?,?,?,?,?)').run(
    'p2',
    'keep-me',
    'Keep Me',
    img('shared.jpg'),
    '[]',
  );
  for (const n of ['a1.jpg', 'a2.jpg', 'shared.jpg']) {
    db.prepare('INSERT INTO media (id, filename, url) VALUES (?,?,?)').run(`m-${n}`, n, img(n));
  }
  db.prepare('INSERT INTO affiliate_clicks (id, product_id) VALUES (?,?)').run('c1', 'p1');
  db.close();
  jest.resetModules();
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
  delete process.env.DATABASE_PATH;
  delete process.env.PURGE_MEDIA_ROOT;
});

describe('a permanent delete takes its own photos and nothing shared', () => {
  it('previews the numbers before anything is deleted', () => {
    const { previewPurgeBySlugs } = require('@/lib/product-purge');
    const preview = previewPurgeBySlugs(['drop-me', 'not-a-product']);
    expect(preview).toMatchObject({ found: 1, published: 0, sharedFiles: 1 });
    expect(preview.ids).toEqual(['p1']);
    expect(preview.mediaFiles).toBe(2); // a1, a2 — shared.jpg is excluded
    expect(preview.mediaBytes).toBe(4096);
    expect(preview.missing).toEqual(['not-a-product']);

    // Nothing was touched by looking.
    const db = new Database(process.env.DATABASE_PATH as string, { readonly: true });
    expect((db.prepare('SELECT COUNT(*) c FROM products').get() as any).c).toBe(2);
    db.close();
    expect(fs.existsSync(path.join(mediaDir, 'a1.jpg'))).toBe(true);
  });

  it('deletes the product, its clicks, its library rows and its files', () => {
    const { purgeProducts } = require('@/lib/product-purge');
    return purgeProducts({ ids: ['p1'], acknowledge_unrecoverable: true }).then((report: any) => {
      expect(report.purged).toEqual(['p1']);
      expect(report.tombstones.p1.slug).toBe('drop-me');
      expect(report.tombstones.p1.clicks).toBe(1);

      const db = new Database(process.env.DATABASE_PATH as string, { readonly: true });
      expect(db.prepare('SELECT COUNT(*) c FROM products WHERE id = ?').get('p1')).toEqual({ c: 0 });
      expect(db.prepare('SELECT COUNT(*) c FROM media WHERE filename IN (?,?)').get('a1.jpg', 'a2.jpg')).toEqual({ c: 0 });
      expect(db.prepare('SELECT COUNT(*) c FROM media WHERE filename = ?').get('shared.jpg')).toEqual({ c: 1 });
      db.close();

      expect(fs.existsSync(path.join(mediaDir, 'a1.jpg'))).toBe(false);
      expect(fs.existsSync(path.join(mediaDir, 'a2.jpg'))).toBe(false);
      expect(fs.existsSync(path.join(mediaDir, 'shared.jpg'))).toBe(true); // the kept product still uses it
    });
  });

  it('refuses the whole purge when one id does not exist — never a half-delete', async () => {
    const { purgeProducts } = require('@/lib/product-purge');
    await expect(
      purgeProducts({ ids: ['p1', 'ghost'], acknowledge_unrecoverable: true }),
    ).rejects.toThrow(/nothing was deleted/i);
    const db = new Database(process.env.DATABASE_PATH as string, { readonly: true });
    expect(db.prepare('SELECT COUNT(*) c FROM products').get()).toEqual({ c: 2 });
    db.close();
  });

  it('refuses without the owner\u2019s acknowledgement', async () => {
    const { purgeProducts } = require('@/lib/product-purge');
    await expect(purgeProducts({ ids: ['p1'] })).rejects.toThrow(/PERMANENT and unrecoverable/i);
  });
});

describe('the CSV reader cannot shift a column', () => {
  const { dropSlugsFromCsv, parseCsvLine } = require('@/lib/drop-list');

  it('reads quoted commas and doubled quotes', () => {
    expect(parseCsvLine('a,"Dress, Floral","say ""hi"""')).toEqual(['a', 'Dress, Floral', 'say "hi"']);
  });

  it('finds the slug after a name with a comma, under a byte-order mark', () => {
    const csv = [
      'decision,score,name,slug,reason',
      'drop,12,"Dress, Floral",dress-floral,"no evidence of demand, yet"',
      'keep,61,"Top, Ribbed",top-ribbed,"ranked #3 in womens-tops (92 pct)"',
    ].join('\r\n');
    const r = dropSlugsFromCsv('\uFEFF' + csv);
    expect(r).toEqual({ drop: ['dress-floral'], keep: 1, dropRows: 1, rows: 2 });
  });

  it('says why a file is unusable instead of returning nothing quietly', () => {
    expect(dropSlugsFromCsv('a,b,c\n1,2,3').error).toMatch(/decision/);
    expect(dropSlugsFromCsv('').error).toMatch(/empty/);
  });

  it('counts a repeated slug once', () => {
    const r = dropSlugsFromCsv('decision,slug\ndrop,one\ndrop,one\ndrop,two');
    expect(r.drop).toEqual(['one', 'two']);
    expect(r.dropRows).toBe(3);
  });
});

describe('the delete screen reads the owner\u2019s own file', () => {
  const panel = fs.readFileSync(path.join(process.cwd(), 'src/components/admin/PurgeDropsPanel.tsx'), 'utf8');
  const page = fs.readFileSync(path.join(process.cwd(), 'src/app/admin/products/page.tsx'), 'utf8');
  const previewRoute = fs.readFileSync(
    path.join(process.cwd(), 'src/app/api/admin/products/purge/preview/route.ts'),
    'utf8',
  );

  it('is on Admin → Products', () => {
    expect(page).toContain('<PurgeDropsPanel />');
  });

  it('takes the list from the CSV\u2019s drop rows, not from a re-run rule', () => {
    expect(panel).toContain('dropSlugsFromCsv(await file.text())');
    expect(panel).not.toMatch(/buildCuration|curation\/route/);
  });

  it('cannot be clicked by accident: a typed phrase with the exact count', () => {
    expect(panel).toContain('DELETE ${preview.found}');
    expect(panel).toContain('disabled={!armed || busy}');
  });

  it('the preview route only reads', () => {
    expect(previewRoute).toContain('getAuthUser');
    expect(previewRoute).toContain('previewPurgeBySlugs');
    expect(previewRoute).not.toMatch(/purgeProducts|DELETE FROM|UPDATE products/);
  });
});
