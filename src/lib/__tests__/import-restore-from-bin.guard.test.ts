/**
 * A DELETED PRODUCT COMES BACK WHEN THE FILE ASKS FOR IT (owner, 2026-11-30).
 *
 * He imported his workbook, deleted the products in the panel (the images were
 * not right), fixed the sheet and imported again — every row was refused with
 * "slug … was deleted in the admin panel — refusing to import it under a
 * different slug". The rule behind that sentence exists so the IMPORTER cannot
 * mint `<slug>-2` and resurrect a deleted page under a new URL. It was never
 * meant to stop the administrator asking for the same product again in the same
 * panel.
 *
 * The contract now:
 *   - the panel's delete is a SOFT delete, so the row is still there (its id,
 *     its media, its history), and a row naming it RESTORES it in place — the
 *     same URL, the same id, updated with the row's data, named on the row;
 *   - a PURGED slug has no row left to restore, so the row creates the product
 *     again under the SAME url (never `<slug>-2`) and clears the purge record;
 *   - preview still writes nothing: the bin is untouched until Apply.
 */
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-restore-bin-${Date.now()}.db`;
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

const HEADER = 'name,category,brand,asin,status';

async function runImport(csv: string, preview = false): Promise<any> {
  const mod = await import('@/app/api/admin/products/import/route');
  const req = new Request(`http://localhost/api/admin/products/import${preview ? '?preview=1' : ''}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(holder.auth ? { authorization: holder.auth } : {}) },
    body: JSON.stringify({ csv }),
  } as RequestInit);
  const res = await (mod as any).POST(req);
  return res.json();
}

function db() {
  return new Database(tmpDbPath);
}

const BINNED_SLUG = 'binned-tee';
const PURGED_SLUG = 'purged-tee';

function row(name: string, asin: string): string {
  return [name, 'Bin Category', 'Bin Brand', asin, 'draft'].join(',');
}

beforeAll(async () => {
  const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
  initializeDatabase();
  seedRoles();
  seedAdmin();

  const d = db();
  d.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
  d.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-bin', 'Bin Brand', 'bin-brand')").run();
  d.prepare("INSERT INTO categories (id, name, slug) VALUES ('c-bin', 'Bin Category', 'bin-category')").run();

  // A product the owner deleted in the panel: soft-deleted + tombstoned.
  d.prepare(
    `INSERT INTO products (id, name, slug, status, brand_id, category_id, deleted_at, india_affiliate_url, created_at, updated_at)
     VALUES ('p-binned', 'Binned Tee', ?, 'archived', 'b-bin', 'c-bin', datetime('now'),
             'https://www.amazon.in/dp/B0BINNED01?tag=alayainsider-21', datetime('now'), datetime('now'))`,
  ).run(BINNED_SLUG);
  d.prepare("INSERT INTO product_deletions (slug, deleted_at) VALUES (?, datetime('now'))").run(BINNED_SLUG);

  // A product the owner purged: the row is gone, the tombstone stays.
  d.prepare(
    "INSERT INTO purged_products (product_id, slug, purged_at) VALUES ('p-gone', ?, datetime('now'))",
  ).run(PURGED_SLUG);
  const admin = d.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
  d.close();

  holder.auth = `Bearer ${jwt.sign(
    { id: admin.id, email: admin.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' },
  )}`;
});

const CSV = [
  HEADER,
  row('Binned Tee', 'B0BINNED01'), // soft-deleted product, same slug + asin
  row('Purged Tee', 'B0PURGED01'), // purged slug, nothing left to restore
  row('Brand New Tee', 'B0BRANDNEW'), // ordinary new row
].join('\n');

describe('the file names a product the panel deleted', () => {
  it('PREVIEW shows them importing and writes nothing — the bin is untouched', async () => {
    const body = await runImport(CSV, true);
    expect(body.preview).toBe(true);
    expect(body.rows.filter((r: any) => !r.ok)).toEqual([]);
    expect(body.counts['would-update']).toBe(1); // the binned row, restored
    expect(body.counts['would-insert']).toBe(2); // purged + new
    expect(body.counts['refused-archived']).toBe(0);

    const d = db();
    const binned = d.prepare('SELECT deleted_at FROM products WHERE slug = ?').get(BINNED_SLUG) as any;
    const tomb = d.prepare('SELECT 1 FROM product_deletions WHERE slug = ?').get(BINNED_SLUG);
    const purged = d.prepare('SELECT 1 FROM purged_products WHERE slug = ?').get(PURGED_SLUG);
    d.close();
    expect(binned.deleted_at).not.toBeNull(); // still in the bin
    expect(tomb).toBeTruthy();
    expect(purged).toBeTruthy();
  });

  it('APPLY restores the binned row in place and re-creates the purged one under the SAME url', async () => {
    const body = await runImport(CSV, false);
    expect(body.failed).toBe(0);
    expect(body.imported).toBe(3);

    const d = db();
    const binned = d.prepare('SELECT id, slug, deleted_at, status FROM products WHERE slug = ?').get(BINNED_SLUG) as any;
    expect(binned.id).toBe('p-binned'); // the same row, not a copy
    expect(binned.deleted_at).toBeNull(); // out of the bin
    expect(binned.status).toBe('draft');
    expect(d.prepare('SELECT 1 FROM product_deletions WHERE slug = ?').get(BINNED_SLUG)).toBeUndefined();

    const purgedRows = d.prepare('SELECT slug FROM products WHERE slug LIKE ?').all('purged-tee%') as any[];
    expect(purgedRows).toEqual([{ slug: PURGED_SLUG }]); // the same URL, never `-2`
    expect(d.prepare('SELECT 1 FROM purged_products WHERE slug = ?').get(PURGED_SLUG)).toBeUndefined();

    const log = d
      .prepare("SELECT COUNT(*) AS n FROM activity_logs WHERE action = 'restored' AND entity_id = 'p-binned'")
      .get() as any;
    d.close();
    expect(log.n).toBe(1); // a restore is an admin action and is logged as one

    const binnedRow = body.rows.find((r: any) => r.name === 'Binned Tee');
    expect(binnedRow.warnings.join(' ')).toMatch(/restored "binned-tee".*deleted bin/);
    const purgedRow = body.rows.find((r: any) => r.name === 'Purged Tee');
    expect(purgedRow.warnings.join(' ')).toMatch(/was permanently purged earlier.*same URL/);
  });

  it('a binned row still counts as a RESTORE when the file uses a different case for the asin', async () => {
    const d = db();
    d.prepare("UPDATE products SET deleted_at = datetime('now'), status = 'archived' WHERE slug = ?").run(BINNED_SLUG);
    d.prepare("INSERT INTO product_deletions (slug, deleted_at) VALUES (?, datetime('now')) ON CONFLICT(slug) DO NOTHING").run(BINNED_SLUG);
    d.close();

    const body = await runImport([HEADER, row('Binned Tee', 'b0binned01')].join('\n'), false);
    expect(body.failed).toBe(0);
    const d2 = db();
    const after = d2.prepare('SELECT deleted_at FROM products WHERE slug = ?').get(BINNED_SLUG) as any;
    const count = (d2.prepare('SELECT COUNT(*) AS n FROM products').get() as any).n;
    d2.close();
    expect(after.deleted_at).toBeNull();
    expect(count).toBe(3); // two restored/created earlier + nothing duplicated
  });
});
