/**
 * PRODUCT IMAGES — every address the row names, and never more than six
 * (owner report, 2026-11-30: "some products as 4 images but its showing only 2
 * images please fix it buddy. keep maximum images per product is 6").
 *
 * The importer split the gallery cell on the pipe character only, so a cell
 * that listed its links one per LINE (or with commas, or semicolons) became one
 * string, and the page showed the primary photograph plus that single broken
 * "path". These tests pin the one list reader both the importer and the page
 * now use.
 */
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import {
  expandImageList,
  galleryForStorage,
  productGalleryImages,
  splitImageCell,
  uniqueImages,
  MAX_GALLERY_IMAGES,
  MAX_PRODUCT_IMAGES,
} from '@/lib/product-gallery';

const A = '/api/uploads/drive-aaa.jpg';
const B = '/api/uploads/drive-bbb.jpg';
const C = '/api/uploads/drive-ccc.jpg';
const D = '/api/uploads/drive-ddd.jpg';

describe('one list of images, whoever wrote the cell', () => {
  it('splits on every separator a spreadsheet puts between links', () => {
    expect(splitImageCell(`${A}|${B}`)).toEqual([A, B]);
    expect(splitImageCell(`${A},${B}`)).toEqual([A, B]);
    expect(splitImageCell(`${A};${B}`)).toEqual([A, B]);
    expect(splitImageCell(`${A}\n${B}\r\n${C}`)).toEqual([A, B, C]);
    expect(splitImageCell(`${A} ${B}`)).toEqual([A, B]);
    expect(splitImageCell(`${A}\u00a0${B}`)).toEqual([A, B]); // non-breaking space from Excel
    expect(splitImageCell(`  ${A} , , ${B} ;  `)).toEqual([A, B]); // empties dropped
    expect(splitImageCell('')).toEqual([]);
    expect(splitImageCell(null)).toEqual([]);
  });

  it('reads an array, a JSON string, a double-encoded string and a bare list', () => {
    expect(expandImageList([A, B])).toEqual([A, B]);
    expect(expandImageList(JSON.stringify([A, B]))).toEqual([A, B]);
    expect(expandImageList(JSON.stringify(JSON.stringify([A, B])))).toEqual([A, B]);
    expect(expandImageList(`${A}\n${B}`)).toEqual([A, B]);
    expect(expandImageList('[]')).toEqual([]);
    expect(expandImageList('')).toEqual([]);
  });

  it('expands a row imported by the OLD splitter: one string holding three links', () => {
    const legacy = JSON.stringify([`${A}\n${B}\n${C}`]);
    expect(productGalleryImages('/api/uploads/drive-primary.jpg', legacy)).toEqual([
      '/api/uploads/drive-primary.jpg',
      A,
      B,
      C,
    ]);
  });

  it('keeps first-occurrence order and never repeats an address', () => {
    expect(uniqueImages([A, B, A, C, B])).toEqual([A, B, C]);
  });

  it('puts the primary photograph first and stops at six — the owner\'s maximum', () => {
    const six = [A, B, C, D, '/api/uploads/drive-eee.jpg'];
    const list = productGalleryImages('/api/uploads/drive-primary.jpg', six);
    expect(list).toHaveLength(MAX_PRODUCT_IMAGES);
    expect(list[0]).toBe('/api/uploads/drive-primary.jpg');
    // A gallery that repeats the primary adds nothing.
    expect(productGalleryImages(A, JSON.stringify([A, B]))).toEqual([A, B]);
  });

  it('stores at most five gallery addresses beside the primary image', () => {
    const many = [A, B, C, D, '/api/uploads/drive-eee.jpg', '/api/uploads/drive-fff.jpg'];
    expect(galleryForStorage('/api/uploads/drive-primary.jpg', many)).toHaveLength(MAX_GALLERY_IMAGES);
    // Five slots are spent on FIVE DIFFERENT views: the primary's repetition no
    // longer consumes one (2026-12-11 — a six-image listing used to store five).
    expect(galleryForStorage(A, [A, B, C])).toEqual([B, C]);
    // What the page RENDERS is unchanged: the primary, then every other view, once.
    expect(productGalleryImages(A, [B, C])).toEqual([A, B, C]);
    // A six-image row now keeps all six: primary + five distinct gallery views.
    expect(galleryForStorage(A, [A, B, C, D, '/api/uploads/drive-eee.jpg', '/api/uploads/drive-fff.jpg']))
      .toHaveLength(MAX_GALLERY_IMAGES);
    expect(productGalleryImages(A, [B, C, D, '/api/uploads/drive-eee.jpg', '/api/uploads/drive-fff.jpg']))
      .toHaveLength(MAX_PRODUCT_IMAGES);
  });
});

/* ── The importer and the page, end to end ─────────────────────────────── */

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-product-gallery-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.IMPORT_MEM_BUDGET_MIB = '4096';
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

const holder: { auth: string | null } = { auth: null };
jest.mock('next/headers', () => ({
  headers: jest.fn(async () => ({
    get: (k: string) => (k.toLowerCase() === 'authorization' ? holder.auth : null),
  })),
  cookies: jest.fn(async () => ({ get: () => undefined })),
}));
jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

async function runImport(csv: string): Promise<any> {
  const mod = await import('@/app/api/admin/products/import/route');
  const req = new Request('http://localhost/api/admin/products/import', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(holder.auth ? { authorization: holder.auth } : {}) },
    body: JSON.stringify({ csv }),
  } as RequestInit);
  const res = await (mod as any).POST(req);
  return res.json();
}

describe('import → store → page', () => {
  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();
    const d = new Database(tmpDbPath);
    d.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    d.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-g', 'Gallery Brand', 'gallery-brand')").run();
    d.prepare("INSERT INTO categories (id, name, slug) VALUES ('c-g', 'Gallery Category', 'gallery-category')").run();
    const admin = d.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
    d.close();
    holder.auth = `Bearer ${jwt.sign(
      { id: admin.id, email: admin.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' },
    )}`;
  });

  function stored(name: string): { primary: string; gallery: string[] } {
    const d = new Database(tmpDbPath);
    const row = d.prepare('SELECT primary_image, gallery_images FROM products WHERE name = ?').get(name) as any;
    d.close();
    return { primary: row.primary_image, gallery: JSON.parse(row.gallery_images || '[]') };
  }

  it('a gallery cell written one link per LINE stores every link, and the page shows all of them', async () => {
    const csv = [
      'name,category,brand,asin,primary_image,gallery_images,status',
      `Line separated Tee,Gallery Category,Gallery Brand,B0GALLERY1,/api/uploads/drive-p1.jpg,"${A}`,
      `${B}`,
      `${C}",draft`,
    ].join('\n');
    const body = await runImport(csv);
    expect(body.failed).toBe(0);
    expect(body.imported).toBe(1);

    const row = stored('Line separated Tee');
    expect(row.gallery).toEqual([A, B, C]); // three links stored, not one blob

    // What the product page renders: the photograph and all three gallery shots.
    expect(productGalleryImages(row.primary, row.gallery)).toEqual(['/api/uploads/drive-p1.jpg', A, B, C]);
  });

  it('imports numbered gallery columns alongside the gallery cell without duplicates', async () => {
    const csv = [
      'name,category,brand,asin,primary_image,gallery_images,gallery_image_1,gallery_image_2,gallery_image_3,status',
      `Numbered Tee,Gallery Category,Gallery Brand,B0GALLERY4,/api/uploads/drive-p4.jpg,${A},${A},${B},${C},draft`,
    ].join('\n');
    const body = await runImport(csv);
    expect(body.failed).toBe(0);
    expect(body.unknownColumns).toEqual([]);
    const row = stored('Numbered Tee');
    expect(row.gallery).toEqual([A, B, C]);
    expect(productGalleryImages(row.primary, row.gallery)).toEqual(['/api/uploads/drive-p4.jpg', A, B, C]);
  });

  it('numbered-only gallery columns update an existing product', async () => {
    const first = [
      'name,category,brand,asin,primary_image,gallery_images,status',
      `Numbered Update,Gallery Category,Gallery Brand,B0GALLERY5,/api/uploads/drive-p5.jpg,${A},draft`,
    ].join('\n');
    expect((await runImport(first)).failed).toBe(0);
    const second = [
      'name,category,brand,asin,gallery_image_1,gallery_image_2',
      `Numbered Update,Gallery Category,Gallery Brand,B0GALLERY5,${A},${B}`,
    ].join('\n');
    expect((await runImport(second)).failed).toBe(0);
    expect(stored('Numbered Update').gallery).toEqual([A, B]);
  });

  it('commas and semicolons separate links just as well', async () => {
    const csv = [
      'name,category,brand,asin,primary_image,gallery_images,status',
      `Comma separated Tee,Gallery Category,Gallery Brand,B0GALLERY2,/api/uploads/drive-p2.jpg,"${A},${B};${C}",draft`,
    ].join('\n');
    const body = await runImport(csv);
    expect(body.failed).toBe(0);
    expect(stored('Comma separated Tee').gallery).toEqual([A, B, C]);
  });

  it('drops images whose MP id disagrees with the slug (another product\'s photo)', async () => {
    const { productGalleryImages } = await import('../product-gallery');
    const own = 'https://rukimniproduct.images-amazon.com/images/I/MP000000030237645_437Wx649H_2.jpg';
    const foreign = 'https://rukimniproduct.images-amazon.com/images/I/MP000000030237652_437Wx649H_2.jpg';
    expect(productGalleryImages(foreign, [own], 'oh-rare-dress-mp000000030237645')).toEqual([own]);
    expect(productGalleryImages(own, [foreign], 'oh-rare-dress-mp000000030237645')).toEqual([own]);
    expect(productGalleryImages('/api/uploads/local.jpg', [], 'oh-rare-dress-mp000000030237645')).toEqual(['/api/uploads/local.jpg']);
  });

  it('keeps the owner\'s maximum of six — five gallery images, and the rest are NAMED', async () => {
    const extra = ['/api/uploads/drive-e1.jpg', '/api/uploads/drive-e2.jpg', '/api/uploads/drive-e3.jpg'];
    const csv = [
      'name,category,brand,asin,primary_image,gallery_images,status',
      `Too many Tee,Gallery Category,Gallery Brand,B0GALLERY3,/api/uploads/drive-p3.jpg,"${[A, B, C, ...extra].join('|')}",draft`,
    ].join('\n');
    const body = await runImport(csv);
    expect(body.failed).toBe(0);
    expect(stored('Too many Tee').gallery).toHaveLength(MAX_GALLERY_IMAGES);
    expect(body.rows[0].warnings.join(' ')).toMatch(
      /gallery_images names 6 images — a product shows at most 6 \(primary \+ 5 gallery\); the extra ones were left out/,
    );
  });
});
