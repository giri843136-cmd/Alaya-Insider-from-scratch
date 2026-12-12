/**
 * GUARD — how an import treats a product the administrator deleted.
 *
 * Owner brief, 2026-11-27 §7: "Imports respect deletion markers." — the rule
 * that matters is the one about the URL: an import may never bring a deleted
 * page back under a DIFFERENT address (`<slug>-2`), which would be a silent
 * override dressed up as a new product.
 *
 * AMENDED 2026-11-30 (owner: "now its imported" → deleted them → re-imported
 * the same workbook and got 51 refusals). A row that names a binned product IS
 * the administrator asking for it again: the importer RESTORES that row (same
 * id, same URL) and says so. Where nothing is left to restore (a purge), it
 * re-creates the product under the SAME url and clears the deletion record.
 * Both are named on the row; neither ever mints a near-duplicate.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-import-tombstone-'));
process.env.DATABASE_PATH = path.join(workDir, 'alaya.db');

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

let db: any;
let insertProduct: any;
let buildIdentityMaps: any;
let categoryName: string;
let userId: string;

beforeAll(async () => {
  const schema = await import('@/lib/schema');
  schema.initializeDatabase();
  db = (await import('@/lib/db')).default();
  ({ insertProduct, buildIdentityMaps } = await import('@/lib/import-apply'));
  categoryName = db.prepare('SELECT name FROM categories ORDER BY name LIMIT 1').get().name;

  // activity_logs.user_id is a foreign key: the "operator" has to be a real row.
  let user = db.prepare('SELECT id FROM users LIMIT 1').get();
  if (!user) {
    let role = db.prepare('SELECT id FROM roles LIMIT 1').get();
    if (!role) {
      role = { id: 'role-guard' };
      db.prepare("INSERT INTO roles (id, name, permissions) VALUES (?, 'guard', '{}')").run(role.id);
    }
    user = { id: 'user-guard' };
    db.prepare(
      "INSERT INTO users (id, email, username, password_hash, first_name, last_name, role_id) VALUES (?, 'guard@example.test', 'guard', 'x', 'G', 'U', ?)",
    ).run(user.id, role.id);
  }
  userId = user.id;
});

afterAll(() => {
  try {
    db?.close?.();
  } catch {
    /* already closed */
  }
  try {
    fs.rmSync(workDir, { recursive: true, force: true });
  } catch {
    /* not there */
  }
});

function row(overrides: Record<string, unknown> = {}) {
  return {
    line: 2,
    name: 'Deleted Thing',
    slug: 'deleted-thing',
    category: categoryName,
    brand: '',
    short_description: '',
    why_we_recommend: '',
    best_for: '',
    pros: [],
    cons: [],
    tags: [],
    buying_advice: '',
    full_description: '',
    benefits: [],
    specifications: {},
    primary_image: '',
    image_source: '',
    india_asin: null,
    us_asin: null,
    current_price: 999,
    currency: 'INR',
    rating: null,
    warnings: [],
    supplied: {},
    errors: [],
    ...overrides,
  };
}

describe('an import never resurrects a deleted product under a DIFFERENT url', () => {
  it('a binned product (still in the panel bin) is RESTORED in place — same id, same slug', () => {
    db.prepare(
      `INSERT INTO products (id, name, slug, status, brand_id, category_id, deleted_at, created_at, updated_at)
       VALUES ('p-binned', 'Deleted Thing', 'deleted-thing', 'archived', NULL, NULL, datetime('now'), datetime('now'), datetime('now'))`,
    ).run();
    db.prepare("INSERT INTO product_deletions (slug, deleted_at, deleted_by) VALUES (?, datetime('now'), 'guard')")
      .run('deleted-thing');

    const outcome = insertProduct(db, row(), userId, buildIdentityMaps(db));

    expect(outcome.ok).toBe(true);
    expect(outcome.warnings.join(' ')).toMatch(/restored "deleted-thing"/);
    const rows = db.prepare("SELECT id, deleted_at FROM products WHERE slug LIKE 'deleted-thing%'").all();
    expect(rows).toHaveLength(1); // the same row — never a `-2`
    expect(rows[0].id).toBe('p-binned');
    expect(rows[0].deleted_at).toBeNull();
    expect(db.prepare('SELECT 1 FROM product_deletions WHERE slug = ?').get('deleted-thing')).toBeUndefined();
  });

  it('a purged slug comes back under the SAME url, and the deletion record is cleared — never `<slug>-2`', () => {
    db.prepare("INSERT INTO purged_products (product_id, slug, clicks) VALUES ('p-1', 'purged-thing', 0)").run();
    const outcome = insertProduct(db, row({ name: 'Purged Thing', slug: 'purged-thing' }), userId, buildIdentityMaps(db));
    expect(outcome.ok).toBe(true);
    expect(outcome.slug).toBe('purged-thing');
    expect(outcome.warnings.join(' ')).toMatch(/permanently purged earlier/);
    expect(db.prepare("SELECT COUNT(*) AS n FROM products WHERE slug LIKE 'purged-thing%'").get().n).toBe(1);
    expect(db.prepare('SELECT 1 FROM purged_products WHERE slug = ?').get('purged-thing')).toBeUndefined();
  });

  it('a tombstone that outlived its row is cleared, and the product is created at the same url', () => {
    db.prepare("INSERT INTO product_deletions (slug, deleted_at, deleted_by) VALUES ('orphan-thing', datetime('now'), 'guard')").run();
    const outcome = insertProduct(db, row({ name: 'Orphan Thing', slug: 'orphan-thing' }), userId, buildIdentityMaps(db));
    expect(outcome.ok).toBe(true);
    expect(outcome.slug).toBe('orphan-thing');
    expect(db.prepare("SELECT COUNT(*) AS n FROM products WHERE slug LIKE 'orphan-thing%'").get().n).toBe(1);
    expect(db.prepare('SELECT 1 FROM product_deletions WHERE slug = ?').get('orphan-thing')).toBeUndefined();
  });

  it('still imports an unrelated row (the guard is surgical, not a blanket refusal)', () => {
    const outcome = insertProduct(db, row({ name: 'Fresh Thing', slug: 'fresh-thing' }), userId, buildIdentityMaps(db));
    expect(outcome.ok).toBe(true);
    expect(db.prepare("SELECT COUNT(*) AS n FROM products WHERE slug = 'fresh-thing'").get().n).toBe(1);
  });
});
