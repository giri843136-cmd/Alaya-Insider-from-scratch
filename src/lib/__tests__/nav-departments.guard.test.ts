/**
 * JOB A (owner, 2026-11-20): "in filter option only 3 departments is showing
 * it should show all departments".
 *
 * THE LAW THIS PINS:
 *   1. getNavDepartments() returns EVERY parentless category the owner has
 *      published — an empty department is included, with is_live=false. The
 *      promotable predicate decides ordering/badging only; it may never hide
 *      a department from the nav.
 *   2. The parked subtree (__parked-legacy__ and its descendants) is the ONE
 *      exclusion — those are retired slugs with 301s, not departments.
 *   3. Order follows categories.sort_order, then name.
 *   4. The owner's show_in_nav switch (Job B) removes a department; the
 *      admin read keeps it.
 *   5. The header rail, the department panel and the search scope are fed by
 *      that same array — no second hardcoded list.
 */
import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-nav-depts-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `x-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

afterAll(() => {
  try { fs.unlinkSync(tmpDbPath); } catch {}
});

describe('JOB A: every department is a navigation department', () => {
  let db: Database.Database;
  let getNavDepartments: () => Array<{ slug: string; name: string; is_live: boolean }>;
  let getDepartmentsWithVisibility: () => Array<{ slug: string; name: string; is_live: boolean; show_in_nav: number; sort_order: number }>;

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase();

    db = new Database(tmpDbPath);
    // Two departments the owner created: one holding a live product, one empty.
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order) VALUES ('zz-a', 'ZZ Dept Alpha', 'zz-dept-alpha', NULL, 900)").run();
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order) VALUES ('zz-b', 'ZZ Dept Beta', 'zz-dept-beta', NULL, 901)").run();
    // The parked subtree: the level-0 anchor (created by the taxonomy
    // converge on a fresh DB) plus a retired child under it.
    db.prepare("INSERT OR IGNORE INTO categories (id, name, slug, parent_id, sort_order) VALUES ('zz-parked', 'Parked', '__parked-legacy__', NULL, 0)").run();
    const parked = db.prepare("SELECT id FROM categories WHERE slug = '__parked-legacy__'").get() as { id: string };
    db.prepare("INSERT OR IGNORE INTO categories (id, name, slug, parent_id, sort_order) VALUES ('zz-parked-child', 'Retired Slug', 'zz-retired-slug', ?, 1)").run(parked.id);
    // Only alpha carries a published product.
    db.prepare(
      `INSERT INTO products (id, name, slug, category_id, status, created_at)
       VALUES ('zz-p1', 'ZZ Probe', 'zz-probe', 'zz-a', 'published', datetime('now'))`,
    ).run();
    db.close();

    const promotion = await import('@/lib/category-promotion');
    getNavDepartments = promotion.getNavDepartments;
    getDepartmentsWithVisibility = promotion.getDepartmentsWithVisibility;
  });

  it('includes a department with NO products, marked not live', () => {
    const rows = getNavDepartments();
    const empty = rows.find((d) => d.slug === 'zz-dept-beta');
    expect(empty).toBeTruthy();
    expect(empty!.is_live).toBe(false);
    // …and the populated one is still there and live.
    expect(rows.find((d) => d.slug === 'zz-dept-alpha')!.is_live).toBe(true);
  });

  it('excludes the parked anchor and every descendant of it', () => {
    const slugs = getNavDepartments().map((d) => d.slug);
    expect(slugs).not.toContain('__parked-legacy__');
    expect(slugs).not.toContain('zz-retired-slug');
  });

  it('is ordered by sort_order, then name', () => {
    const rows = getDepartmentsWithVisibility();
    expect(rows.length).toBeGreaterThan(1);
    const orders = rows.map((r) => r.sort_order);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    expect(rows.findIndex((r) => r.slug === 'zz-dept-alpha')).toBeLessThan(
      rows.findIndex((r) => r.slug === 'zz-dept-beta'),
    );
  });

  it("the owner's show_in_nav switch removes a department from nav but not from the admin list", () => {
    const conn = new Database(tmpDbPath);
    conn.prepare("UPDATE categories SET show_in_nav = 0 WHERE slug = 'zz-dept-beta'").run();
    conn.close();

    expect(getNavDepartments().map((d) => d.slug)).not.toContain('zz-dept-beta');
    const adminRow = getDepartmentsWithVisibility().find((d) => d.slug === 'zz-dept-beta');
    expect(adminRow).toBeTruthy();
    expect(adminRow!.show_in_nav).toBe(0);

    // Restore for any later assertion in this file.
    const restore = new Database(tmpDbPath);
    restore.prepare("UPDATE categories SET show_in_nav = 1 WHERE slug = 'zz-dept-beta'").run();
    restore.close();
  });
});

describe('JOB A: the four surfaces read the SAME array (source pins)', () => {
  const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

  it('the header rail renders every department — no is_live filter remains on a nav map', () => {
    const header = read('src/components/public/Header.tsx');
    expect(header).toContain('{navDepartments.map((category) => (');
    expect(header).not.toContain('navDepartments.filter((c) => c.is_live).map');
    expect(header).not.toContain('inlineCategories');
  });

  // OWNER RULING (2026-11-26): one search box, and it is the header bar. The
  // scope list therefore lives in the header's select, fed by the same
  // getNavDepartments() array the layout hands to every surface — the invariant
  // is unchanged, only the box that renders it moved.
  it('the header search scope renders every department from the shared array', () => {
    const header = read('src/components/public/Header.tsx');
    expect(header).toContain('navDepartments.map((c) => (');
    expect(header).toContain("option value=\"\"");
    expect(header).toContain('name="dept"');
    const layout = read('src/app/(public)/layout.tsx');
    expect(layout).toContain('getNavDepartments');
    // And the results page consumes the scope the header sends, so a scoped
    // search is a real filter rather than a cosmetic label.
    const client = read('src/app/(public)/search/SearchClient.tsx');
    expect(client).toContain("searchParams.get('dept')");
    expect(client).toContain('&dept=');
  });

  it('the footer slices the same array and links to /categories for the rest', () => {
    const footer = read('src/components/public/Footer.tsx');
    expect(footer).toContain('navDepartments.slice(0, discoverLimit)');
    expect(footer).toContain("href: '/categories', label: 'All departments'");
  });
});
