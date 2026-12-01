/**
 * TASK 26 + RULE 12 — public projection tests for /api/categories and
 * /api/comparisons.
 *
 * Rule 12: filtering to published rows is NOT cleanliness — the FIELD LIST is
 * the check. Anonymous callers must never receive internal ids, parent_id,
 * sort_order, workflow status, product_ids or timestamps; admin shapes are
 * only available through the session-gated /api/admin/* endpoints
 * (owner decision #2, task-35b).
 */
import Database from 'better-sqlite3';
import bcryptjs from 'bcryptjs';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = require('os').tmpdir() + `/alaya-task26-${Date.now()}.db`;

const holder: { auth: string | null } = { auth: null };
jest.mock('next/headers', () => ({
  headers: jest.fn(async () => ({
    get: (k: string) => (k.toLowerCase() === 'authorization' ? holder.auth : null),
  })),
  cookies: jest.fn(async () => ({ get: () => undefined })),
}));
jest.mock('@/lib/init', () => ({
  ensureDbReady: () => {},
  initializeDatabase: () => {},
}));
jest.mock('uuid', () => ({
  v4: () => 't26-' + Math.random().toString(36).slice(2, 10),
}));

const TEST_ADMIN_ID = 't26-admin-0001';

function adminToken(): string {
  return `Bearer ${jwt.sign(
    { id: TEST_ADMIN_ID, email: 'admin@example.com', role: 'super_admin' },
    SECRET,
    { expiresIn: '1h' },
  )}`;
}

function makeReq(url: string) {
  return new Request(`http://localhost${url}`) as never;
}

describe('TASK 26 / RULE 12 projections', () => {
  let categoriesRoute: Record<string, unknown>;
  let comparisonsRoute: Record<string, unknown>;
  let adminComparisonsRoute: Record<string, unknown>;

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase();
    schema.seedRoles();
    const db = require('better-sqlite3')(process.env.DATABASE_PATH);
    const roleId = (db.prepare("SELECT id FROM roles WHERE name = 'super_admin'").get() as any).id;
    db.prepare(
      `INSERT OR REPLACE INTO users
         (id, email, username, password_hash, first_name, last_name, role_id, is_active, updated_at)
       VALUES (?, 'admin@example.com', 'admin', ?, 'T', 'A', ?, 1, datetime('now', '-1 hour'))`,
    ).run(TEST_ADMIN_ID, bcryptjs.hashSync('irrelevant', 4), roleId);

    // Categories: parent + child
    db.prepare(
      `INSERT INTO categories (id, name, slug, description, parent_id, sort_order, is_featured)
       VALUES ('t26-cat-parent', 'Root Cat', 'root-cat', 'Root description', NULL, 1, 1)`,
    ).run();
    db.prepare(
      `INSERT INTO categories (id, name, slug, description, parent_id, sort_order, is_featured)
       VALUES ('t26-cat-child', 'Child Cat', 'child-cat', 'Child description', 't26-cat-parent', 2, 0)`,
    ).run();
    // One published + one draft product under the parent (product_count uses published only)
    db.prepare(
      `INSERT INTO products (id, name, slug, category_id, status) VALUES
         ('t26-p1', 'Published Probe', 'published-probe', 't26-cat-parent', 'published')`,
    ).run();
    db.prepare(
      `INSERT INTO products (id, name, slug, category_id, status) VALUES
         ('t26-p2', 'Draft Probe', 'draft-probe', 't26-cat-parent', 'draft')`,
    ).run();
    // Comparison: one published, one draft
    db.prepare(
      `INSERT INTO comparisons (id, title, slug, description, product_ids, comparison_fields, status)
       VALUES ('t26-cmp1', 'Compare A vs B', 'compare-a-vs-b', 'Editorial',
               '["t26-p1","t26-p2"]', '["weight","price_history"]', 'published')`,
    ).run();
    db.prepare(
      `INSERT INTO comparisons (id, title, slug, description, product_ids, comparison_fields, status)
       VALUES ('t26-cmp2', 'Draft Compare', 'draft-compare', 'x', '[]', '[]', 'draft')`,
    ).run();
    db.close();

    categoriesRoute = await import('@/app/api/categories/route');
    comparisonsRoute = await import('@/app/api/comparisons/route');
    adminComparisonsRoute = await import('@/app/api/admin/comparisons/route');
  });

  // ── categories ──────────────────────────────────────────────────────────
  it('anonymous flat categories carry NO id / parent_id / sort_order / timestamps', async () => {
    holder.auth = null;
    const res = await categoriesRoute.GET(makeReq('/api/categories?flat=true'));
    expect(res.status).toBe(200);
    const body = await res.json();
    // UNIT W (2026-09-28): the fixture DB carries the owner's 15 target mains
    // PLUS this fixture's two rows — count against the live table instead of
    // pinning a taxonomy count.
    //
    // 2026-12-01 (logical audit): the public projection now DROPS the parked
    // anchor and its legacy subtree — internal storage is not a department. So
    // "every row" means every row a shopper may see: the table count minus the
    // anchor and its descendants.
    const dbCount = new Database(process.env.DATABASE_PATH);
    const expectedTotal = (dbCount.prepare('SELECT COUNT(*) c FROM categories').get() as any).c;
    const parkedRows = (dbCount.prepare(
      `SELECT COUNT(*) c FROM categories WHERE slug = '__parked-legacy__' OR parent_id = (SELECT id FROM categories WHERE slug = '__parked-legacy__')`,
    ).get() as any).c;
    dbCount.close();
    expect(body.categories.length).toBe(expectedTotal - parkedRows);
    expect(body.categories.some((c: any) => c.slug === '__parked-legacy__')).toBe(false);
    for (const c of body.categories) {
      expect(c).not.toHaveProperty('id');
      expect(c).not.toHaveProperty('parent_id');
      expect(c).not.toHaveProperty('sort_order');
      expect(c).not.toHaveProperty('status');
      expect(c).not.toHaveProperty('created_at');
      expect(c).not.toHaveProperty('updated_at');
      expect(c).toHaveProperty('name');
      expect(c).toHaveProperty('slug');
      expect(c).toHaveProperty('product_count');
      expect(c).toHaveProperty('parent_name');
    }
    const child = body.categories.find((c: any) => c.slug === 'child-cat');
    expect(child.parent_name).toBe('Root Cat');
    expect(child.product_count).toBe(0);
    const parent = body.categories.find((c: any) => c.slug === 'root-cat');
    expect(parent.product_count).toBe(1); // published only — draft excluded
  });

  it('anonymous tree keeps the hierarchy WITHOUT internal ids', async () => {
    holder.auth = null;
    const res = await categoriesRoute.GET(makeReq('/api/categories'));
    const body = await res.json();
    // UNIT W: top-level length tracks the live table's parentless count — the
    // projection must mirror the tree shape whatever the taxonomy. The parked
    // anchor is a parentless row that is NOT a department (2026-12-01), so it is
    // excluded from the expectation exactly as the API excludes it.
    const dbCount = new Database(process.env.DATABASE_PATH);
    const expectedRoots = (dbCount.prepare("SELECT COUNT(*) c FROM categories WHERE parent_id IS NULL AND slug <> '__parked-legacy__'").get() as any).c;
    dbCount.close();
    expect(body.categories).toHaveLength(expectedRoots);
    const root = body.categories.find((c: any) => c.slug === 'root-cat');
    expect(root).toBeTruthy();
    expect(root.children).toHaveLength(1);
    expect(root.children[0].slug).toBe('child-cat');
    expect(root).not.toHaveProperty('id');
    expect(root.children[0]).not.toHaveProperty('parent_id');
  });

  it('anonymous ?admin=true is 401 — the full-row shape is session-only', async () => {
    holder.auth = null;
    const res = await categoriesRoute.GET(makeReq('/api/categories?flat=true&admin=true'));
    expect(res.status).toBe(401);
  });

  it('authenticated ?admin=true serves id/parent_id/sort_order for the admin tree', async () => {
    holder.auth = adminToken();
    const res = await categoriesRoute.GET(makeReq('/api/categories?flat=true&admin=true'));
    expect(res.status).toBe(200);
    const body = await res.json();
    for (const c of body.categories) {
      expect(c).toHaveProperty('id');
      expect(c).toHaveProperty('parent_id');
      expect(c).toHaveProperty('sort_order');
    }
  });

  // ── comparisons (RULE 12) ───────────────────────────────────────────────
  it('anonymous comparisons: published-only AND the field list is exactly the public allow-list', async () => {
    holder.auth = null;
    const res = await comparisonsRoute.GET(makeReq('/api/comparisons'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.comparisons).toHaveLength(1); // published only
    const c = body.comparisons[0];
    // RULE 12: check the FIELD LIST, not the row count.
    const allowed = ['title', 'slug', 'description', 'seo_title', 'seo_description', 'comparison_fields'];
    for (const key of Object.keys(c)) {
      expect(allowed).toContain(key);
    }
    expect(c).not.toHaveProperty('id');
    expect(c).not.toHaveProperty('product_ids');
    expect(c).not.toHaveProperty('status');
    expect(c).not.toHaveProperty('created_at');
    expect(c).not.toHaveProperty('updated_at');
    expect(c.slug).toBe('compare-a-vs-b');
    expect(c.comparison_fields).toEqual(['weight', 'price_history']);
  });

  it('public comparisons route ignores ?admin=true — admin shapes live ONLY under /api/admin/*', async () => {
    holder.auth = null;
    const res = await comparisonsRoute.GET(makeReq('/api/comparisons?admin=true'));
    expect(res.status).toBe(200);
    const body = await res.json();
    const c = body.comparisons[0];
    // Even with the flag, the field list stays the public allow-list.
    for (const key of Object.keys(c)) {
      expect(['title', 'slug', 'description', 'seo_title', 'seo_description', 'comparison_fields']).toContain(key);
    }
  });

  it('authenticated /api/admin/comparisons serves the full admin row (id, status, product_ids, drafts)', async () => {
    holder.auth = adminToken();
    const res = await adminComparisonsRoute.GET(makeReq('/api/admin/comparisons'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.comparisons).toHaveLength(2); // drafts included
    const c = body.comparisons.find((x: any) => x.slug === 'compare-a-vs-b');
    expect(c).toHaveProperty('id');
    expect(c).toHaveProperty('status');
    expect(c).toHaveProperty('product_ids');
    expect(c.product_ids).toEqual(['t26-p1', 't26-p2']);
  });
});
