/**
 * GUARD — a CSV import cannot undo an administrator's deletion.
 *
 * Owner brief, 2026-11-27 §7: "Imports respect deletion markers."
 *
 * The importer already refused to touch a *deleted* product it matched by ASIN.
 * The gap was the create path: `uniqueSlug` would happily mint `<slug>-2` for a
 * row whose own slug had been deleted in the panel, so the "deleted" product
 * reappeared at a different URL with the same content — a silent override dressed
 * up as a new product. An import is an explicit act, but it is not the
 * administrator saying "bring this back"; only Restore in the panel is that.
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

describe('an import cannot resurrect a deleted product', () => {
  it('refuses a row whose slug the administrator deleted, instead of minting a near-duplicate', () => {
    db.prepare("INSERT INTO product_deletions (slug, deleted_at, deleted_by) VALUES (?, datetime('now'), 'guard')")
      .run('deleted-thing');

    const outcome = insertProduct(db, row(), userId, buildIdentityMaps(db));

    expect(outcome.ok).toBe(false);
    expect(outcome.error).toContain('deleted in the admin panel');
    expect(outcome.error).toContain('Restore the product in the admin panel');
    // nothing was created under any slug
    expect(db.prepare("SELECT COUNT(*) AS n FROM products WHERE slug LIKE 'deleted-thing%'").get().n).toBe(0);
  });

  it('refuses a permanently purged slug too', () => {
    db.prepare("INSERT INTO purged_products (product_id, slug, clicks) VALUES ('p-1', 'purged-thing', 0)").run();
    const outcome = insertProduct(db, row({ name: 'Purged Thing', slug: 'purged-thing' }), userId, buildIdentityMaps(db));
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toContain('permanently purged');
  });

  it('still imports an unrelated row (the guard is surgical, not a blanket refusal)', () => {
    const outcome = insertProduct(db, row({ name: 'Fresh Thing', slug: 'fresh-thing' }), userId, buildIdentityMaps(db));
    expect(outcome.ok).toBe(true);
    expect(db.prepare("SELECT COUNT(*) AS n FROM products WHERE slug = 'fresh-thing'").get().n).toBe(1);
  });
});
