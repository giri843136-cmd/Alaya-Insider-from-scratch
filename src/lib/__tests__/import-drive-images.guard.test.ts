/**
 * GUARD — end to end: a workbook with Google Drive images IMPORTS, and the
 * product ends up pointing at a file on this site.
 *
 * This is the owner's actual situation (2026-11-29): 51 products, every image a
 * Drive link, and the importer refusing all 51 rows for it. He chose to have the
 * images copied in rather than upload them by hand, so the criterion is: the
 * sheet he already has imports, and every image it references exists as a local
 * file — never a hot-link.
 */
import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import jwt from 'jsonwebtoken';
import { makeXlsx } from '~/testing/xlsx-writer';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = path.join(os.tmpdir(), `alaya-drive-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-drive-media-'));

process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ALAYA_MEDIA_DIR = mediaDir;
process.env.IMPORT_MEM_BUDGET_MIB = '4096';
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(48, 3)]);
const IDS = ['16jyC2qkuFjbjfaOSpA_aeRQtLARtxGEk', '1AbCdEfGhIjKlMnOpQrStUvWxYz01234'];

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

describe('the parser resolves an image at the moment it judges it', () => {
  // THE GUARANTEE THAT MATTERS: it must be impossible for a row to be refused
  // for an external image link whose file is already on this site. The parser is
  // given the resolver, so the decision is made on the exact text it validates —
  // no earlier rewriting step can silently disagree with it (that is exactly how
  // 51 rows were refused twice with the images already stored).
  it('a Drive link with a stored file is accepted, and the row keeps the local path', async () => {
    const { parseImportCsv } = await import('@/lib/product-import');
    const url = `https://drive.google.com/uc?export=view&amp;id=${IDS[0]}`;
    const csv = `name,category,brand,asin,primary_image,gallery_images\nGuard Lamp,Shape Home,Shape Brand,B07K2SWBB6,${url},"${url}, ${url}"\n`;

    const refused = parseImportCsv(csv);
    expect(refused.rows[0].errors.join(' ')).toMatch(/external absolute URL/);

    const stored = new Map([[IDS[0], `/api/uploads/drive-${IDS[0]}.jpg`]]);
    const accepted = parseImportCsv(csv, {
      resolveImageUrl: (u: string) => {
        const m = /id=([\w-]+)/.exec(u.replace(/&amp;/g, '&'));
        return (m && stored.get(m[1])) || null;
      },
    });
    expect(accepted.rows[0].errors).toEqual([]);
    expect(accepted.rows[0].primary_image).toBe(`/api/uploads/drive-${IDS[0]}.jpg`);
    // The row stores each image once (a repeated link is not a repeated image).
    expect(accepted.rows[0].gallery_images).toEqual([`/api/uploads/drive-${IDS[0]}.jpg`]);
  });

  it('an unresolved link is still refused, with its URL — the rule is intact', async () => {
    const { parseImportCsv } = await import('@/lib/product-import');
    const csv = `name,category,brand,asin,primary_image\nGuard Lamp,Shape Home,Shape Brand,B07K2SWBB6,https://example.com/a.jpg\n`;
    const r = parseImportCsv(csv, { resolveImageUrl: () => null });
    expect(r.rows[0].errors.join(' ')).toMatch(/https:\/\/example\.com\/a\.jpg/);
  });
});

describe('POST /api/products/import — Drive images are copied into the media library', () => {
  let route: any;

  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();
    const db = new Database(tmpDbPath);
    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    const adminUser = db.prepare('SELECT id, email FROM users WHERE username = ?').get('admin') as any;
    db.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-dv','Shape Brand','shape-brand')").run();
    db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('c-dv','Shape Home','shape-home',NULL)").run();
    db.close();
    holder.auth = `Bearer ${jwt.sign({ id: adminUser.id, email: adminUser.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' })}`;
    route = await import('@/app/api/products/import/route');
  });

  // Stored images persist by design (deterministic filenames), so each test
  // starts from an empty media library — otherwise a later run reuses the file
  // an earlier run stored and the outcome being asserted never happens.
  beforeEach(() => {
    if (!fs.existsSync(mediaDir)) return;
    for (const f of fs.readdirSync(mediaDir)) {
      if (f.startsWith('drive-')) fs.unlinkSync(path.join(mediaDir, f));
    }
    const db = new Database(tmpDbPath);
    db.prepare("DELETE FROM media WHERE filename LIKE 'drive-%'").run();
    db.close();
  });

  const upload = async (bytes: Uint8Array, query = '') => {
    const form = new FormData();
    form.set('file', new File([bytes as unknown as BlobPart], 'products.xlsx', { type: 'application/octet-stream' }));
    const req = new Request(`http://localhost/api/products/import${query}`, { method: 'POST', body: form });
    const res = await route.POST(req as any);
    return { status: res.status, body: await res.json() };
  };

  const book = () =>
    makeXlsx({
      rows: [
        ['name', 'category', 'brand', 'asin', 'current_price', 'rating', 'primary_image'],
        ['Drive Lamp', 'Shape Home', 'Shape Brand', 'B07K2SWBB6', '$1,299.00', '4.5 out of 5 stars', `https://drive.google.com/uc?export=view&id=${IDS[0]}`],
        ['Drive Chair', 'Shape Home', 'Shape Brand', 'B07K2SWBB7', '899', '4.2 stars', `https://drive.google.com/thumbnail?id=${IDS[1]}&sz=w600`],
      ],
    });

  it('fetches each image once, stores it, and links the product to the local file', async () => {
    const originalFetch = global.fetch;
    const requested: string[] = [];
    (global as any).fetch = async (url: string) => {
      requested.push(String(url));
      return new Response(new Uint8Array(JPEG), { status: 200, headers: { 'content-length': String(JPEG.length) } });
    };
    try {
      const { status, body } = await upload(new Uint8Array(book()), '?preview=1');
      expect(status).toBe(200);
      // Prose prices and ratings were read, not refused.
      expect(body.counts.total).toBe(2);
      expect(body.counts['would-insert']).toBe(2);
      // The prose cells were READ, and the read is stated on the row.
      const warn = (body.rows[0].warnings || []).join(' ');
      expect(warn).toMatch(/current_price read as 1299\.00/);
      expect(warn).toMatch(/rating read as 4\.5/);
      // Two images, two local files, reported.
      expect(body.images.stored).toBe(2);
      expect(body.images.failed).toBe(0);
      expect(requested).toHaveLength(2);
      expect(requested[0]).toContain('export=download');
      for (const id of IDS) {
        expect(fs.existsSync(path.join(mediaDir, `drive-${id}.jpg`))).toBe(true);
      }
      expect(body.rows[0].ok).toBe(true);
      expect(body.rows[0].error).toBeUndefined();
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('a link Google will not serve is reported against its row, and nothing is invented', async () => {
    const originalFetch = global.fetch;
    (global as any).fetch = async () => new Response(new Uint8Array(Buffer.from('<!DOCTYPE html><html>Sign in</html>')), { status: 200 });
    try {
      const { body } = await upload(new Uint8Array(book()), '?preview=1');
      expect(body.images.stored).toBe(0);
      expect(body.images.failed).toBe(2);
      expect(body.images.failures[0].reason).toMatch(/not shared as/i);
      // The cell is untouched, so the refusal still names the field and the URL.
      expect(String(body.rows[0].error)).toMatch(/primary_image/);
      expect(String(body.rows[0].error)).toMatch(/external absolute URL/);
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('on Apply the product is stored pointing at the local file, not at Drive', async () => {
    const originalFetch = global.fetch;
    (global as any).fetch = async () => new Response(new Uint8Array(JPEG), { status: 200, headers: { 'content-length': String(JPEG.length) } });
    try {
      const { status, body } = await upload(new Uint8Array(book()));
      expect(status).toBe(200);
      expect(body.imported).toBe(2);
      const db = new Database(tmpDbPath);
      const rows = db.prepare("SELECT name, primary_image FROM products WHERE name LIKE 'Drive %' ORDER BY name").all() as any[];
      db.close();
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        expect(row.primary_image).toMatch(/^\/api\/uploads\/drive-[\w-]+\.jpg$/);
      }
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('?fetchImages=0 leaves links alone (the old, strict behaviour on demand)', async () => {
    const originalFetch = global.fetch;
    let called = 0;
    (global as any).fetch = async () => {
      called++;
      return new Response(new Uint8Array(JPEG), { status: 200 });
    };
    try {
      const { body } = await upload(new Uint8Array(book()), '?preview=1&fetchImages=0');
      expect(called).toBe(0);
      expect(body.images).toBeUndefined();
      expect(String(body.rows[0].error)).toMatch(/external absolute URL/);
    } finally {
      global.fetch = originalFetch;
    }
  });
});
