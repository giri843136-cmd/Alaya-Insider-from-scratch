/**
 * P4 — importer honesty rulings (owner ruling + amendment, 2026-09-22).
 *
 * AMENDED 2026-11-29 (owner: "it should import all products without an
 * error"). Two of the old refusals are gone:
 *   - an unknown BRAND is CREATED and the row imports (a brand named on a
 *     product row is a property of the product, not a taxonomy decision; every
 *     created name is reported as `brandsCreated`). The "never auto-create"
 *     rule now applies to CATEGORIES only;
 *   - a numeric cell holding TEXT is left out with a per-row warning instead of
 *     refusing the whole product (a RANGE still refuses — see
 *     import-owner-closed-refusals.guard.test.ts).
 *
 * STILL TRUE FROM P4:
 *   - an unknown CATEGORY is refused — a category with zero products ALSO
 *     rewrites the nav tree, so the importer must never invent one;
 *   - a duplicate title is a named refusal, not a silent re-suffix;
 *   - a primary_image path that does not exist on disk is a per-row WARNING
 *     ("the row they wrote is not the row stored").
 *
 * THE FIXTURE (owner amendment): an import whose rows name a category that
 * does not exist must leave ZERO new category rows and ZERO product rows
 * for those lines — proven here against a real scratch DB.
 *
 * Harness: real schema + real auth, in-process — the same pattern as
 * admin-product-flow.test.ts.
 */
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-p4-import-${Date.now()}.db`;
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

const HEADER = 'name,category,brand,primary_image,india_asin,current_price,status';

function csvRow(over: Record<string, string>): string {
  const r = {
    name: '', category: 'Seed Category', brand: 'Seed Brand',
    primary_image: '', india_asin: 'B0CPP3TEST', current_price: '999', status: 'draft',
    ...over,
  };
  return [r.name, r.category, r.brand, r.primary_image, r.india_asin, r.current_price, r.status].join(',');
}

async function runImport(csv: string): Promise<{ status: number; body: any }> {
  const mod = await import('@/app/api/admin/products/import/route');
  const req = new Request('http://localhost/api/admin/products/import', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(holder.auth ? { authorization: holder.auth } : {}) },
    body: JSON.stringify({ csv }),
  } as RequestInit);
  const res = await (mod as any).POST(req);
  return { status: res.status, body: await res.json() };
}

describe('P4: the importer never invents pages and never lies about a row', () => {
  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();

    const db = new Database(tmpDbPath);
    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    db.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-seed', 'Seed Brand', 'seed-brand')").run();
    db.prepare("INSERT INTO categories (id, name, slug) VALUES ('c-seed', 'Seed Category', 'seed-category')").run();
    db.close();

    const adminUser = new Database(tmpDbPath)
      .prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
    const adminToken = jwt.sign(
      { id: adminUser.id, email: adminUser.email, role: 'super_admin' },
      SECRET,
      { expiresIn: '1h' },
    );
    holder.auth = `Bearer ${adminToken}`;
  });

  function counts() {
    const db = new Database(tmpDbPath);
    const c = {
      products: (db.prepare('SELECT COUNT(*) n FROM products').get() as any).n,
      categories: (db.prepare('SELECT COUNT(*) n FROM categories').get() as any).n,
      brands: (db.prepare('SELECT COUNT(*) n FROM brands').get() as any).n,
    };
    db.close();
    return c;
  }

  it('THE FIXTURE: an unknown category is REFUSED — no category row, no product row, message names it', async () => {
    const before = counts();
    const { status, body } = await runImport(
      `${HEADER}\n${csvRow({ name: 'P4 Ghost Category Widget', category: 'Ghost Category' })}`,
    );
    expect(status).toBe(200);
    expect(body.imported).toBe(0);
    expect(body.failed).toBe(1);
    expect(body.rows[0].ok).toBe(false);
    expect(body.rows[0].error).toMatch(/^Unknown category "Ghost Category" — no automatic placement matched/);

    const after = counts();
    expect(after.categories).toBe(before.categories); // no category invented
    expect(after.products).toBe(before.products);     // no half-row stored
  });

  // OWNER RULING 2026-11-29: the brand is created (and named), not refused.
  it('an unknown brand is CREATED and the row imports — the created name is reported', async () => {
    const before = counts();
    const { body } = await runImport(
      `${HEADER}\n${csvRow({ name: 'P4 Ghost Brand Widget', brand: 'Ghost Brand', india_asin: 'B0P4GHOST1' })}`,
    );
    expect(body.imported).toBe(1);
    expect(body.failed).toBe(0);
    expect(body.rows[0].ok).toBe(true);
    expect(body.brandsCreated).toEqual(['Ghost Brand']);
    expect(counts().brands).toBe(before.brands + 1);
  });

  // OWNER RULING 2026-11-29: text where a number belongs is left out with a
  // warning; the product imports. A price RANGE still refuses.
  it('a non-numeric price is LEFT OUT with a warning, and the product imports', async () => {
    const before = counts();
    const { body } = await runImport(
      `${HEADER}\n${csvRow({ name: 'P4 Free Widget', current_price: 'free', india_asin: 'B0P4FREE01' })}`,
    );
    expect(body.imported).toBe(1);
    const row = body.rows[0];
    expect(row.ok).toBe(true);
    expect(row.warnings.join(' ')).toMatch(/current_price "free" holds text, not a number — it was left out/);
    expect(counts().products).toBe(before.products + 1);
  });

  // SUPERSEDED by the INCIDENT 2026-09-24 import-key unit (owner ruling:
  // never silently): the old P4 contract re-suffixed a duplicate title to
  // slug-2 WITH a warning, which still minted a near-duplicate page. The
  // re-suffix is now a named REFUSAL (see incident-import-key.guard.test.ts:
  // "a title match is a NAMED DUPLICATE REFUSAL").
  it('a duplicate title with no key of its own UPDATES the existing row, named (was: silent re-suffix)', async () => {
    const base = 'P4 Dup Slug Widget';
    const first = await runImport(`${HEADER}\n${csvRow({ name: base, india_asin: 'B0P4DUP001' })}`);
    expect(first.body.imported).toBe(1);
    // Second submission WITHOUT the asin (and with no affiliate URL either):
    // the title matches the row the first import created. The row carries no
    // identity, so it is an UPDATE of that product — named on the row, one
    // page, never `-2`.
    const second = await runImport(
      `name,category,brand,primary_image,current_price,status\n${[base, 'Seed Category', 'Seed Brand', '', '999', 'draft'].join(',')}`,
    );
    expect(second.body.imported).toBe(1);
    const row = second.body.rows[0];
    expect(row.ok).toBe(true);
    expect(row.updated).toBe(true);
    expect(row.slug).toBe('p4-dup-slug-widget');
    expect((row.warnings || []).join(' ')).toMatch(/matched the existing product "p4-dup-slug-widget" by title/i);
    const dupes = await runImport(`${HEADER}\n${csvRow({ name: base, india_asin: 'B0P4DUP001' })}`);
    expect(dupes.body.imported).toBe(1);
    // ...and WITH the asin (this fixture's stable key) it UPDATES in place.
    const third = await runImport(
      `${HEADER}\n${csvRow({ name: base, india_asin: 'B0P4DUP001', short_description: undefined })}`,
    );
    expect(third.body.imported).toBe(1);
    expect(third.body.rows[0].slug).toBe('p4-dup-slug-widget');
    expect(third.body.updated || 0).toBe(1);
  });

  it('a nonexistent LOCAL image path warns; the row still imports (warn, not refuse)', async () => {
    const { body } = await runImport(
      `${HEADER}\n${csvRow({ name: 'P4 Missing Image Widget', primary_image: '/images/products/no-such-image.jpg' })}`,
    );
    const row = body.rows.find((r: any) => r.name === 'P4 Missing Image Widget');
    expect(row.ok).toBe(true);
    expect(row.warnings.join(' ')).toMatch(/primary_image "\/images\/products\/no-such-image\.jpg" does not exist/);
  });

  it('an external http image URL is REFUSED (superseded by Unit 2, 2026-09-23: P4 warned, Unit 2 refuses off-site absolute URLs)', async () => {
    const { body } = await runImport(
      `${HEADER}\n${csvRow({ name: 'P4 Http Image Widget', primary_image: 'https://cdn.example.com/widget.jpg' })}`,
    );
    const row = body.rows.find((r: any) => r.name === 'P4 Http Image Widget');
    expect(row.ok).toBe(false);
    expect(row.error).toMatch(/primary_image/);
    expect(row.error).toMatch(/cdn\.example\.com/);
  });

  it('mixed file: the valid row imports, the ghost-category row does not, and no category rows appear', async () => {
    const before = counts();
    // Distinct per-row asins: shared fixture asins would now (correctly)
    // resolve to the SAME row and update it rather than create new ones.
    const { body } = await runImport(
      `${HEADER}\n` +
      `${csvRow({ name: 'P4 Mixed Good Row', india_asin: 'B0MIXEDG03' })}\n` +
      `${csvRow({ name: 'P4 Mixed Ghost Row', category: 'Nav Ghost Category', india_asin: 'B0MIXEDG04' })}`,
    );
    expect(body.imported).toBe(1);
    expect(body.failed).toBe(1);
    const after = counts();
    expect(after.categories).toBe(before.categories);
    expect(after.products).toBe(before.products + 1); // exactly the good row
  });
});
