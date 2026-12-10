/**
 * EVERY IMAGE IN A GALLERY CELL ARRIVES (owner, 2026-11-30).
 *
 * "still i cant see 3 to 4 images since only one primary image is reflecting"
 *
 * His sheet's `gallery_images` cell names four Google Drive images separated by
 * `|` — the exact shape the CODE wrote into the template. The intake scanner
 * read from `https://` to the next space as ONE url:
 *
 *   https://drive.google.com/…id=A|https://drive.google.com/…id=B|…
 *
 * so it counted one "link" per cell, took the first file id out of that blob and
 * rewrote the WHOLE cell to that single local path. The row imported cleanly,
 * the gallery became a single entry repeating the primary, and the page showed
 * one photograph while the sheet held four. Nothing was refused, nothing warned:
 * the images were simply thrown away one cell at a time.
 *
 * The guard pins the whole route, because the defect was visible only where the
 * three layers meet — scanner, rewrite, storage:
 *   1. the scanner finds every link whatever the separator (| ; , newline space);
 *   2. the rewrite replaces each link with its own local path;
 *   3. the product stores all of them, and the page renders all of them — up to
 *      six, primary included, as the owner ruled.
 */
import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = path.join(os.tmpdir(), `alaya-gallery-cell-${Date.now()}.db`);
const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-gallery-cell-media-'));

process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ALAYA_MEDIA_DIR = mediaDir;
process.env.IMPORT_MEM_BUDGET_MIB = '4096';
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(48, 3)]);
// The owner's real gallery for "Barcelonetta Faux Fur Fabric" plus two more.
const IDS = [
  '1yapI4J2AokhWnsq8X4nrTM2hGDRnAjuD',
  '1b6p0VrWWAlMAvtEYKt1FvPCRnXIKsp2b',
  '1_zclP7wt1zH7r3-1CbzzPuMhHQOxqcRV',
  '1r1IxxHxUxBv_oABJvlq46soayKSYvgLk',
];
const link = (id: string) => `https://drive.google.com/uc?export=view&id=${id}`;
const local = (id: string) => `/api/uploads/drive-${id}.jpg`;

const holder: { auth: string | null } = { auth: null };
jest.mock('next/headers', () => ({
  headers: jest.fn(async () => ({
    get: (k: string) => (k.toLowerCase() === 'authorization' ? holder.auth : null),
  })),
  cookies: jest.fn(async () => ({ get: () => undefined })),
}));
jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

beforeAll(async () => {
  const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
  initializeDatabase();
  seedRoles();
  seedAdmin();
  const setup = new Database(tmpDbPath);
  setup.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
  const admin = setup.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
  setup.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-fc','Craft Brand','craft-brand')").run();
  setup.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('c-fc','Fabric','fabric',NULL)").run();
  setup.close();
  holder.auth = `Bearer ${jwt.sign({ id: admin.id, email: admin.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' })}`;
});

afterAll(() => {
  fs.rmSync(mediaDir, { recursive: true, force: true });
  fs.rmSync(tmpDbPath, { force: true });
});

describe('a gallery cell naming four images', () => {
  it('the scanner sees four links, not one pipe-joined blob', async () => {
    const { findDriveImageUrls } = await import('@/lib/image-intake');
    const cell = IDS.map(link).join('|');
    expect(findDriveImageUrls(`a,b\n1,${cell}\n`)).toHaveLength(4);
    expect(findDriveImageUrls(`a,b\n1,${IDS.map(link).join(';')}\n`)).toHaveLength(4);
    expect(findDriveImageUrls(`a,b\n1,"${IDS.map(link).join('\n')}"\n`)).toHaveLength(4);
    expect(findDriveImageUrls(`a,b\n1,${IDS.map(link).join(', ')}\n`)).toHaveLength(4);
  });

  it('reads the HTML-escaped spelling the spreadsheet actually writes (&amp;id=)', async () => {
    const { findDriveImageUrls, intakeImages } = await import('@/lib/image-intake');
    // Google Sheets escapes every `&` as `&amp;`, so a pipe-joined gallery cell
    // arrives as `…view&amp;id=A|…view&amp;id=B|…`. Cutting a link at the `;` of
    // `&amp;` hides the file id entirely — the link is then never fetched and the
    // row is refused for an "external" image that was the owner's own file.
    const escaped = IDS.map((id) => link(id).replace(/&/g, '&amp;')).join('|');
    expect(findDriveImageUrls(`name,gallery_images\nFur,"${escaped}"\n`)).toHaveLength(4);

    const report = await intakeImages(`name,gallery_images\nFur,"${escaped}"\n`, {
      fetchImpl: async () =>
        new Response(new Uint8Array(JPEG), { status: 200, headers: { 'content-length': String(JPEG.length) } }),
    });
    expect(report.failed).toBe(0);
    for (const id of IDS) expect(report.csv).toContain(local(id));
    expect(report.csv).not.toContain('drive.google.com');
  });

  it('the rewrite gives each link its own local path — the cell is never collapsed', async () => {
    const { intakeImages } = await import('@/lib/image-intake');
    const csv = `name,gallery_images\nFur,${IDS.map(link).join('|')}\n`;
    const report = await intakeImages(csv, {
      fetchImpl: async () =>
        new Response(new Uint8Array(JPEG), { status: 200, headers: { 'content-length': String(JPEG.length) } }),
    });
    expect(report.found).toBe(4);
    expect(report.failed).toBe(0);
    for (const id of IDS) {
      expect(report.csv).toContain(local(id));
      expect(report.csv).not.toContain(link(id));
    }
  });

  it('intakes numbered Drive columns and includes them in the rendered gallery', async () => {
    const csv = [
      'name,category,brand,asin,status,primary_image,gallery_images,gallery_image_1,gallery_image_2,gallery_image_3',
      `Numbered Fabric,Fabric,Craft Brand,B0FUR00002,draft,${link(IDS[0])},${link(IDS[1])},${link(IDS[1])},${link(IDS[2])},${link(IDS[3])}`,
    ].join('\n');
    const originalFetch = global.fetch;
    (global as any).fetch = async () =>
      new Response(new Uint8Array(JPEG), { status: 200, headers: { 'content-length': String(JPEG.length) } });
    try {
      const route = await import('@/app/api/products/import/route');
      const req = new Request('http://localhost/api/products/import', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: holder.auth! },
        body: JSON.stringify({ csv }),
      });
      const result = await (await (route as any).POST(req)).json();
      expect(result.imported).toBe(1);
      expect(result.unknownColumns).toEqual([]);
      const db = new Database(tmpDbPath);
      const row = db.prepare("SELECT primary_image, gallery_images FROM products WHERE name = 'Numbered Fabric'").get() as any;
      db.close();
      const { productGalleryImages } = await import('@/lib/product-gallery');
      expect(productGalleryImages(row.primary_image, row.gallery_images)).toEqual(IDS.map(local));
    } finally {
      global.fetch = originalFetch;
    }
  }, 60000);

  it('end to end: the product stores all four and the page renders all four', async () => {
    const csv = [
      'name,category,brand,asin,status,primary_image,image_source,gallery_images,image_alt',
      `Faux Fur Fabric,Fabric,Craft Brand,B0FUR00001,draft,${link(IDS[0])},AI render,${IDS.map(link).join('|')},"Faux fur square"`,
    ].join('\n');

    const originalFetch = global.fetch;
    (global as any).fetch = async () =>
      new Response(new Uint8Array(JPEG), { status: 200, headers: { 'content-length': String(JPEG.length) } });
    try {
      const route = await import('@/app/api/products/import/route');
      const send = async () => {
        const req = new Request('http://localhost/api/products/import', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: holder.auth! },
          body: JSON.stringify({ csv }),
        });
        return (await (route as any).POST(req)).json();
      };
      const applied = await send();
      expect(applied.imported).toBe(1);
      // A stored upload is NOT reported as a missing file.
      expect((applied.rows[0].warnings || []).join(' ')).not.toMatch(/does not exist/);

      const db = new Database(tmpDbPath);
      const row = db.prepare("SELECT primary_image, gallery_images FROM products WHERE name = 'Faux Fur Fabric'").get() as any;
      db.close();
      expect(row.primary_image).toBe(local(IDS[0]));
      // The cell lists the primary first, so the stored gallery holds the OTHER
      // three views — five slots are never spent repeating the primary.
      // (2026-12-11: this used to store all four, wasting a slot on a duplicate
      // the page already renders, and dropping a real 6th view when there was one.)
      expect(JSON.parse(row.gallery_images)).toEqual(IDS.slice(1).map(local));

      const { productGalleryImages } = await import('@/lib/product-gallery');
      const shown = productGalleryImages(row.primary_image, row.gallery_images);
      // THE PRODUCT PAGE IS UNCHANGED: all four views, primary first, each once.
      expect(shown).toEqual(IDS.map(local));

      // A row damaged BEFORE this fix (gallery collapsed to the primary alone)
      // is repaired by importing the same file again.
      const repair = new Database(tmpDbPath);
      repair.prepare('UPDATE products SET gallery_images = ? WHERE name = ?').run(JSON.stringify([local(IDS[0])]), 'Faux Fur Fabric');
      repair.close();
      const again = await send();
      expect(again.imported).toBe(1);
      const after = new Database(tmpDbPath);
      const fixed = after.prepare("SELECT gallery_images FROM products WHERE name = 'Faux Fur Fabric'").get() as any;
      const count = (after.prepare('SELECT COUNT(*) AS n FROM products WHERE name = ?').get('Faux Fur Fabric') as any).n;
      after.close();
      expect(JSON.parse(fixed.gallery_images)).toHaveLength(3); // every view back (primary excluded), no duplicate row
      expect(count).toBe(1);
    } finally {
      global.fetch = originalFetch;
    }
  }, 60000);
});
