/**
 * OWNER'S 51-ROW FILE — the last two refusals, closed (owner ruling 2026-11-29:
 * "i dont want to see this message again it should import all products without
 * an error").
 *
 * After the image work (#222/#228) the owner's workbook still refused 51 of 51
 * rows for two reasons:
 *
 *   1. UNKNOWN BRAND (27 rows). The importer treated a brand named in the
 *      owner's own file as an invented catalogue page and told him to go type
 *      the names into another screen. A brand on a product row is a property of
 *      that product, not a taxonomy decision: it is now CREATED on import, and
 *      every created name is reported back (`brandsCreated`) so nothing appears
 *      silently. The "never auto-create" rule stays for CATEGORIES.
 *
 *   2. TEXT IN A NUMBER CELL (24 rows: 17 rating, 5 current_price, 2
 *      previous_price) — e.g. "Rated 4.5 out of 5 stars" pasted as a rating.
 *      A cell with no number in it is now LEFT OUT with a per-row warning
 *      instead of refusing the product. A RANGE still refuses: picking one end
 *      of "₹999 – ₹1,999" would be inventing a price.
 *
 * Harness: real schema + real auth, in-process — the same pattern as
 * product-import-rulings.test.ts and import-preview.guard.test.ts.
 */
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-owner-closed-${Date.now()}.db`;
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

const HEADER = 'name,category,brand,primary_image,india_asin,current_price,rating,status';

function csvRow(over: Record<string, string>): string {
  const r = {
    name: '', category: 'Seed Category', brand: 'Seed Brand',
    primary_image: '', india_asin: 'B0CLOSED01', current_price: '999',
    rating: '', status: 'draft',
    ...over,
  };
  const q = (v: string) => (/[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [r.name, r.category, r.brand, r.primary_image, r.india_asin, r.current_price, r.rating, r.status]
    .map(q)
    .join(',');
}

async function runImport(csv: string, preview = false): Promise<{ status: number; body: any }> {
  const mod = await import('@/app/api/admin/products/import/route');
  const qs = preview ? '?preview=1' : '';
  const req = new Request(`http://localhost/api/admin/products/import${qs}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(holder.auth ? { authorization: holder.auth } : {}) },
    body: JSON.stringify({ csv }),
  } as RequestInit);
  const res = await (mod as any).POST(req);
  return { status: res.status, body: await res.json() };
}

function db() {
  return new Database(tmpDbPath);
}

beforeAll(async () => {
  const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
  initializeDatabase();
  seedRoles();
  seedAdmin();

  const d = db();
  d.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
  d.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-seed', 'Seed Brand', 'seed-brand')").run();
  d.prepare("INSERT INTO categories (id, name, slug) VALUES ('c-seed', 'Seed Category', 'seed-category')").run();
  const admin = d.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
  d.close();

  holder.auth = `Bearer ${jwt.sign(
    { id: admin.id, email: admin.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' },
  )}`;
});

describe('the owner\'s two remaining refusals: both rows now import', () => {
  it('an unknown brand is CREATED, the product imports, and the brand is named in the report', async () => {
    const { status, body } = await runImport(
      `${HEADER}\n${csvRow({ name: 'Phantom Brand Lamp', brand: 'Phantom Brand', india_asin: 'B0PHANTOM1' })}`,
    );
    expect(status).toBe(200);
    expect(body.imported).toBe(1);
    expect(body.failed).toBe(0);
    expect(body.rows[0].ok).toBe(true);
    // Never silent: the created name is reported.
    expect(body.brandsCreated).toEqual(['Phantom Brand']);

    const d = db();
    const brand = d.prepare("SELECT id, name, slug FROM brands WHERE name = 'Phantom Brand'").get() as any;
    expect(brand).toBeTruthy();
    expect(brand.slug).toBe('phantom-brand');
    const product = d.prepare("SELECT brand_id FROM products WHERE name = 'Phantom Brand Lamp'").get() as any;
    d.close();
    expect(product.brand_id).toBe(brand.id);
  });

  it('a second row naming the SAME new brand reuses it — one brand row, not two', async () => {
    const { body } = await runImport(
      `${HEADER}\n${csvRow({ name: 'Phantom Brand Kettle', brand: 'Phantom Brand', india_asin: 'B0PHANTOM2' })}`,
    );
    expect(body.imported).toBe(1);
    expect(body.brandsCreated).toBeUndefined(); // already exists now — nothing created
    const d = db();
    const n = (d.prepare("SELECT COUNT(*) n FROM brands WHERE name = 'Phantom Brand'").get() as any).n;
    d.close();
    expect(n).toBe(1);
  });

  it('PREVIEW of a new brand reports it but writes no brand row (preview still sees the future without doing it)', async () => {
    const before = (() => {
      const d = db();
      const n = (d.prepare('SELECT COUNT(*) n FROM brands').get() as any).n;
      d.close();
      return n;
    })();
    const { body } = await runImport(
      `${HEADER}\n${csvRow({ name: 'Preview Brand Mixer', brand: 'Preview Only Brand', india_asin: 'B0PREVIEW1' })}`,
      true,
    );
    expect(body.preview).toBe(true);
    expect(body.counts['would-insert']).toBe(1); // preview predicts the insert…
    expect(body.brandsCreated).toEqual(['Preview Only Brand']); // …and names the brand it would create
    const d = db();
    const after = (d.prepare('SELECT COUNT(*) n FROM brands').get() as any).n;
    const product = d.prepare("SELECT id FROM products WHERE name = 'Preview Brand Mixer'").get();
    d.close();
    expect(after).toBe(before);      // no brand invented by a preview
    expect(product).toBeUndefined(); // no product either
  });

  it('a rating cell holding a sentence imports with a warning, not a refusal — the value is not truncated into a fake number', async () => {
    const { body } = await runImport(
      `${HEADER}\n${csvRow({
        name: 'Sentence Rating Mixer', india_asin: 'B0TEXTRAT1',
        rating: 'Rated four and a half out of five by our testers',
      })}`,
    );
    expect(body.imported).toBe(1);
    expect(body.failed).toBe(0);
    const row = body.rows[0];
    expect(row.ok).toBe(true);
    expect(row.warnings.join(' ')).toMatch(
      /rating "Rated four and a half out of five by our testers" holds text, not a number — it was left out so the product could still import/,
    );

    const d = db();
    const p = d.prepare("SELECT rating, current_price FROM products WHERE name = 'Sentence Rating Mixer'").get() as any;
    d.close();
    expect(p.current_price).toBe(999);       // the good cell is untouched
    expect(p.rating === null || p.rating === '').toBe(true); // nothing invented
  });

  it('a price RANGE still refuses — two prices are two prices', async () => {
    const { body } = await runImport(
      `${HEADER}\n${csvRow({ name: 'Range Price Mixer', india_asin: 'B0RANGEPR1', current_price: '₹999 – ₹1,999' })}`,
    );
    expect(body.imported).toBe(0);
    expect(body.rows[0].ok).toBe(false);
    expect(body.rows[0].error).toMatch(/current_price "₹999 – ₹1,999" is a range/);
  });

  it('the owner\'s whole shape in one file: every row imports', async () => {
    const csv = [
      HEADER,
      csvRow({ name: 'Mixed A', brand: 'Brand A', india_asin: 'B0MIXED001', rating: 'Rated 4.5 out of 5 stars' }),
      csvRow({ name: 'Mixed B', brand: 'Brand B', india_asin: 'B0MIXED002', current_price: 'free' }),
      csvRow({ name: 'Mixed C', brand: 'Seed Brand', india_asin: 'B0MIXED003', previous_price: 'n/a' }),
      csvRow({ name: 'Mixed D', brand: 'Brand A', india_asin: 'B0MIXED004', current_price: '$1,299.00 (approx.)' }),
    ].join('\n');
    const { body } = await runImport(csv);
    expect(body.rows.filter((r: any) => !r.ok)).toEqual([]);
    expect(body.imported).toBe(4);
    expect(body.brandsCreated).toEqual(['Brand A', 'Brand B']);
  });
});
