/**
 * GUARD — THE OWNER'S OWN FILE, AS HE EXPORTS IT, IMPORTS.
 *
 * This is the acceptance criterion, written as a test instead of a promise. It
 * reproduces the shape of `sample-products (3).csv.xlsx` — the workbook that was
 * refused 51/51 on three consecutive deploys — and asserts that it imports:
 *
 *   - `asin` AND `india_asin` columns together;
 *   - every image a Google Drive link, in the spellings a spreadsheet produces:
 *     `&amp;`, plain `&`, `http://`, a link wrapped across a line;
 *   - prices and ratings written the way a person writes them
 *     (`Rated 4.5 out of 5`, `$1,299.00 (approx.)`);
 *   - a `us_affiliate_url` that is an Amazon.in link (wrong marketplace);
 *   - a `why_we_recommend` of 1,897 characters (limit 1,000).
 *
 * The owner's ruling: the product imports; what cannot be stored lawfully is
 * left out and NAMED. What must never happen is a row refused for a cell the
 * importer could have handled — which is exactly what happened three times.
 */
import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import jwt from 'jsonwebtoken';
import { makeXlsx } from '~/testing/xlsx-writer';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = path.join(os.tmpdir(), `alaya-real-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-real-media-'));

process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ALAYA_MEDIA_DIR = mediaDir;
process.env.IMPORT_MEM_BUDGET_MIB = '4096';
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(48, 5)]);

/** Four ids per row, all distinct, in four different spellings. */
const rowIds = (n: number) => [0, 1, 2, 3].map((k) => `1AbCdEfGhIjKlMnOpQr${n}${k}wxyz01234`);

const HERO = rowIds(1)[0];
const WRAPPED = rowIds(1)[1];
const PLAIN = rowIds(1)[2];
const HTTP = rowIds(1)[3];

const holder: { auth: string | null } = { auth: null };
jest.mock('next/headers', () => ({
  headers: jest.fn(async () => ({
    get: (k: string) => (k.toLowerCase() === 'authorization' ? holder.auth : null),
  })),
  cookies: jest.fn(async () => ({ get: () => undefined })),
}));
jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

afterAll(() => {
  try {
    fs.unlinkSync(tmpDbPath);
  } catch {
    /* already gone */
  }
  fs.rmSync(mediaDir, { recursive: true, force: true });
});

describe('a workbook in the owner\'s shape imports', () => {
  let route: any;

  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();
    const db = new Database(tmpDbPath);
    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    const admin = db.prepare('SELECT id, email FROM users WHERE username = ?').get('admin') as any;
    db.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-rw', 'Shape Brand', 'shape-brand')").run();
    db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('c-rw', 'Shape Home', 'shape-home', NULL)").run();
    db.close();
    holder.auth = `Bearer ${jwt.sign({ id: admin.id, email: admin.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' })}`;
    route = await import('@/app/api/products/import/route');
  });

  const workbook = () => {
    const header = [
      'name', 'category', 'brand', 'asin', 'india_asin', 'current_price', 'previous_price',
      'rating', 'review_count', 'us_affiliate_url', 'why_we_recommend', 'primary_image',
      'gallery_images', 'short_description',
    ];
    const row = (n: number) => {
      const [a, b, c, d] = rowIds(n);
      const gallery = [
        // html-escaped ampersands
        `https://drive.google.com/uc?export=view&amp;id=${a}`,
        // wrapped across a line inside the cell
        `https://drive.google.com/uc?export=view\n&id=${b}`,
        // plain
        `https://drive.google.com/uc?id=${c}`,
        // http, as a spreadsheet may have stored it
        `http://drive.google.com/uc?export=view&id=${d}`,
      ].join(', ');
      return [
        `Product ${n}`,
        'Shape Home',
        'Shape Brand',
        `B07K2SWBB${n}`,
        `B07K2SWBB${n}`, // the second column the file carries — ignored, named once
        'Rated 4.5 out of 5', // a rating in the price column, deliberately hostile
        '$1,299.00 (approx.)',
        '4.5 out of 5 stars',
        '2,481',
        'https://www.amazon.in/dp/B07K2SWBB0', // wrong marketplace for the US slot
        'w'.repeat(1897), // over the 1,000 cap
        `https://drive.google.com/uc?export=view&amp;id=${a}`,
        gallery,
        'A short description.',
      ];
    };
    return makeXlsx({ rows: [header, row(1), row(2), row(3)] });
  };

  const upload = async (bytes: Uint8Array, query = '?preview=1') => {
    const form = new FormData();
    form.set('file', new File([bytes as unknown as BlobPart], 'sample-products (3).csv.xlsx', { type: 'application/octet-stream' }));
    const res = await route.POST(new Request(`http://localhost/api/products/import${query}`, { method: 'POST', body: form }) as any);
    return { status: res.status, body: await res.json() };
  };

  it('imports every row, with the images copied in and every drop named', async () => {
    const originalFetch = global.fetch;
    (global as any).fetch = async () =>
      new Response(new Uint8Array(JPEG), { status: 200, headers: { 'content-length': String(JPEG.length) } });
    try {
      const { status, body } = await upload(new Uint8Array(workbook()));
      expect(status).toBe(200);

      // NOTHING is refused.
      expect(body.counts.total).toBe(3);
      expect(body.counts['would-insert']).toBe(3);
      expect(body.counts['malformed-row']).toBe(0);
      expect(body.blockers).toEqual([]);

      // Every image link in the file was found and stored — every spelling.
      expect(body.images.found).toBeGreaterThanOrEqual(12);
      expect(body.images.failed).toBe(0);
      expect(body.images.leftover).toBe(0);

      // The prose columns were read, not refused.
      const warn = (body.rows[0].warnings || []).join(' | ');
      expect(warn).toMatch(/rating read as 4\.5/);
      expect(warn).toMatch(/previous_price read as 1299\.00/);
      expect(warn).toMatch(/us_affiliate_url .* is not an Amazon\.com URL/);
      expect(warn).toMatch(/why_we_recommend is 1897 characters .* left out/);

      for (const id of [HERO, WRAPPED, PLAIN, HTTP]) {
        expect(fs.existsSync(path.join(mediaDir, `drive-${id}.jpg`))).toBe(true);
      }
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('on Apply the products land, each pointing at a local file', async () => {
    const originalFetch = global.fetch;
    (global as any).fetch = async () => new Response(new Uint8Array(JPEG), { status: 200 });
    try {
      const { body } = await upload(new Uint8Array(workbook()), '');
      expect(body.imported).toBe(3);
      const db = new Database(tmpDbPath);
      const rows = db.prepare("SELECT name, primary_image, gallery_images, why_we_recommend, us_affiliate_url FROM products WHERE name LIKE 'Product %'").all() as any[];
      db.close();
      expect(rows).toHaveLength(3);
      for (const r of rows) {
        expect(r.primary_image).toMatch(/^\/api\/uploads\/drive-[\w-]+\.jpg$/);
        expect(r.gallery_images).toMatch(/\/api\/uploads\/drive-/);
        expect(r.why_we_recommend ?? '').toBe(''); // left out, never truncated
        expect(r.us_affiliate_url ?? '').toBe('');
      }
    } finally {
      global.fetch = originalFetch;
    }
  });
});
