/**
 * INCIDENT 2026-09-24 — production catalogue emptied.
 *
 * OWNER-MEASURED ON PROD (canary a8d8d87): sitemap 14 URLs (was 56); product,
 * brand, category and compare pages 404/empty; /api/products?limit=100 → 0
 * products, pagination.total 0; admin Archived filter lists ALL 20 rows
 * archived with Restore buttons; prices $0.00 on most rows, a dash on one.
 *
 * CAUSE (code-proven): every row was soft-deleted through the app's own admin
 * surface. The ONLY writers of products.deleted_at in the entire tree are
 *   src/app/api/admin/products/[id]/route.ts DELETE
 *     `UPDATE products SET deleted_at = datetime('now'), status = 'archived'`
 *     — called only by the admin products list (single-row confirm, or the
 *     bulk loop in handleBulkDelete), and
 *   src/app/api/admin/products/[id]/restore/route.ts — the undo.
 * No commit in the last 48h (bf2fc2c..77491fc), no script, no seed, no
 * importer, no snapshot path touches products.deleted_at. The operator's bulk
 * panel reading "0 archived, 20 NOT archived — Product not found" is the
 * signature of a SECOND bulk archive attempt over rows that were ALREADY
 * soft-deleted (the per-row DELETE answers 404 "Product not found" for
 * deleted_at IS NOT NULL rows); it is the record of the incident, not the
 * cause.
 *
 * This unit does NOT touch production data. The bulk-restore route it adds is
 * not run, not scheduled, not wired to any automatic action; the operator
 * restores by hand and is told exactly what a run would republish.
 */
import Database from 'better-sqlite3';
import bcryptjs from 'bcryptjs';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-incident-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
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

let adminToken = '';

// Route modules are imported once in the first describe's beforeAll and held
// here so every describe asserts against the same loaded handlers.
let adminListRoute: Record<string, unknown>;
let restoreRoute: Record<string, unknown>;
let bulkRestoreRoute: Record<string, unknown>;

function makeRequest(url: string, method: string, body?: unknown) {
  return new Request(`http://localhost${url}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(holder.auth ? { authorization: holder.auth } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  } as RequestInit);
}

async function callHandler(
  mod: Record<string, unknown>,
  name: string,
  req: Request,
  routeParams?: { params: Promise<Record<string, string>> },
): Promise<Response> {
  const handler = mod[name];
  if (typeof handler !== 'function') {
    throw new Error(`${name} handler DOES NOT EXIST on this route module (would be a bare 405 in production).`);
  }
  return (handler as any)(req, routeParams);
}

/** Authenticated admin list read (the list page's own data source). */
async function adminList(query: string): Promise<{ rows: any[]; total: number; data: any }> {
  const res = await callHandler(
    adminListRoute, 'GET', makeRequest(`/api/admin/products${query}`, 'GET'),
  );
  expect(res.status).toBe(200);
  const data = await res.json();
  return { rows: data.products || [], total: (data.pagination && data.pagination.total) || 0, data };
}

/** The PUBLIC catalogue: ONE query implementation, /products page and /api/products share it. */
async function publicCatalogue() {
  const { getProductsPageData } = await import('@/lib/products-page-data');
  return getProductsPageData({ limit: 100 });
}

const INCIDENT_SLUGS = [
  'muji-aroma-diffuser',
  'le-creuset-dutch-oven',
  'away-carry-on',
];

describe('INCIDENT: public catalogue visibility contract (the evidence)', () => {
  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();

    const db = new Database(tmpDbPath);
    db.pragma('foreign_keys = ON');

    // The three owner-probed products, live exactly as the catalogue had them.
    for (const slug of INCIDENT_SLUGS) {
      db.prepare(
        `INSERT INTO products (id, name, slug, status, primary_image, short_description, created_at, updated_at)
         VALUES (?, ?, ?, 'published', '/images/x.jpg', 'probe', datetime('now'), datetime('now'))`,
      ).run(`probe-${slug}`, slug.replace(/-/g, ' '), slug);
    }
    // A non-archived hidden state, so hidden-by-status is distinguishable
    // from hidden-by-soft-delete in the census below.
    db.prepare(
      `INSERT INTO products (id, name, slug, status, created_at, updated_at)
       VALUES ('probe-oos', 'Probe OOS', 'probe-oos', 'out_of_stock', datetime('now'), datetime('now'))`,
    ).run();

    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
    db.close();

    adminToken = jwt.sign(
      { id: adminUser.id, email: adminUser.email, role: 'super_admin' },
      SECRET,
      { expiresIn: '1h' },
    );

    adminListRoute = await import('@/app/api/admin/products/route');
    restoreRoute = await import('@/app/api/admin/products/[id]/restore/route');
    // RED on the pre-fix tree: this module does not exist yet (bare 405).
    // Caught so the evidence-table tests above still run and prove the
    // visibility contract against the pre-fix tree; the bulk-restore guards
    // below fail on the missing handler itself.
    try {
      bulkRestoreRoute = await import('@/app/api/admin/products/bulk-restore/route');
    } catch {
      bulkRestoreRoute = {};
    }
  });

  it('VISIBILITY TABLE: the public payload equals, slug for slug, the published+alive set computed independently in SQL', async () => {
    const data = await publicCatalogue();
    const db = new Database(tmpDbPath);
    const expected = (db.prepare("SELECT slug FROM products WHERE status = 'published' AND deleted_at IS NULL").all() as any[]).map((r) => r.slug);
    db.close();
    expect(new Set(data.products.map((p: any) => p.slug))).toEqual(new Set(expected));
    // The allow-list projection strips status itself — the payload carries no
    // field by which a hidden row could leak.
    expect(data.products.length).toBe(expected.length);
  });

  it('VISIBILITY TABLE: every non-published status is hidden by the SAME query the page renders', async () => {
    const statuses = ['draft', 'in_review', 'ready', 'out_of_stock', 'expired', 'archived'];
    const db = new Database(tmpDbPath);
    const ins = db.prepare(
      `INSERT INTO products (id, name, slug, status, created_at, updated_at)
       VALUES (?, ?, ?, 'published', datetime('now'), datetime('now'))`,
    );
    // One row per hidden status, plus its published twin, all inserted live.
    ins.run('vis-published', 'Vis published', 'vis-published');
    for (const s of statuses) ins.run(`vis-${s}`, `Vis ${s}`, `vis-${s}`);
    db.close();

    const before = await publicCatalogue();
    expect(before.products.filter((p: any) => p.slug === 'vis-published').length).toBe(1);

    const db2 = new Database(tmpDbPath);
    const up = db2.prepare('UPDATE products SET status = ? WHERE slug = ?');
    for (const s of statuses) up.run(s, `vis-${s}`);
    db2.close();

    const after = await publicCatalogue();
    const slugs = new Set(after.products.map((p: any) => p.slug));
    expect(slugs.has('vis-published')).toBe(true);
    for (const s of statuses) expect(slugs.has(`vis-${s}`)).toBe(false);
  });

  it('VISIBILITY TABLE: the two hidden dimensions are independent — archived-status-but-alive is hidden, published-but-soft-deleted is hidden', async () => {
    const db = new Database(tmpDbPath);
    db.prepare(
      `INSERT INTO products (id, name, slug, status, created_at, updated_at)
       VALUES ('vis-arch-alive', 'Vis Arch Alive', 'vis-arch-alive', 'archived', datetime('now'), datetime('now'))`,
    ).run();
    db.prepare(
      `INSERT INTO products (id, name, slug, status, created_at, updated_at)
       VALUES ('vis-pub-dead', 'Vis Pub Dead', 'vis-pub-dead', 'published', datetime('now'), datetime('now'))`,
    ).run();
    db.prepare("UPDATE products SET deleted_at = datetime('now') WHERE slug = 'vis-pub-dead'").run();
    db.close();

    const data = await publicCatalogue();
    const slugs = new Set(data.products.map((p: any) => p.slug));
    expect(slugs.has('vis-arch-alive')).toBe(false);
    expect(slugs.has('vis-pub-dead')).toBe(false);
  });

  it('the operator-probed products vanish from the public catalogue once soft-deleted (the incident replay) — and the Archived filter still lists them with restore available', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const db = new Database(tmpDbPath);
    const del = db.prepare("UPDATE products SET deleted_at = datetime('now'), status = 'archived' WHERE slug = ?");
    for (const slug of INCIDENT_SLUGS) del.run(slug);
    db.close();

    const data = await publicCatalogue();
    const slugs = new Set(data.products.map((p: any) => p.slug));
    for (const slug of INCIDENT_SLUGS) expect(slugs.has(slug)).toBe(false);

    const archived = await adminList('?deleted=1&limit=100');
    const archivedSlugs = new Set(archived.rows.map((r: any) => r.slug));
    for (const slug of INCIDENT_SLUGS) expect(archivedSlugs.has(slug)).toBe(true);
    // sanity on the restore surface the owner used by hand:
    expect(typeof restoreRoute.POST).toBe('function');
  });
});

describe('INCIDENT guard: admin list carries catalogue-health counts (zero-published can never be quiet again)', () => {
  it('the admin list response carries counts incl. published, total and the soft-deleted pile — RED pre-fix: counts does not exist', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const { data } = await adminList('?limit=1');
    expect(data.counts).toBeTruthy();
    expect(typeof data.counts.published).toBe('number');
    expect(typeof data.counts.total).toBe('number');
    expect(typeof data.counts.archivedDeleted).toBe('number');
  });

  it('counts count ALIVE rows per status plus the soft-deleted pile, computed server-side from the same DB', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const { data } = await adminList('?limit=1');
    const c = data.counts;
    const db = new Database(tmpDbPath);
    const alive = (s: string) =>
      (db.prepare('SELECT COUNT(*) as n FROM products WHERE status = ? AND deleted_at IS NULL').get(s) as any).n;
    const expected = {
      published: alive('published'),
      draft: alive('draft'),
      in_review: alive('in_review'),
      ready: alive('ready'),
      archived: alive('archived'),
      out_of_stock: alive('out_of_stock'),
      expired: alive('expired'),
    };
    const dead = (db.prepare('SELECT COUNT(*) as n FROM products WHERE deleted_at IS NOT NULL').get() as any).n;
    db.close();
    expect(c.published).toBe(expected.published);
    expect(c.draft).toBe(expected.draft);
    expect(c.in_review).toBe(expected.in_review);
    expect(c.ready).toBe(expected.ready);
    expect(c.archived).toBe(expected.archived);
    expect(c.out_of_stock).toBe(expected.out_of_stock);
    expect(c.expired).toBe(expected.expired);
    expect(c.archivedDeleted).toBe(dead);
    expect(c.total).toBe(
      (new Database(tmpDbPath).prepare('SELECT COUNT(*) as n FROM products WHERE deleted_at IS NULL').get() as any).n,
    );
  });

  it('THE INCIDENT INVARIANT: zero published alive is representable and REPORTED, not swallowed', async () => {
    holder.auth = `Bearer ${adminToken}`;
    // Take the last alive published row out the way the incident did.
    const db = new Database(tmpDbPath);
    db.prepare("UPDATE products SET deleted_at = datetime('now'), status = 'archived' WHERE slug = 'vis-published'").run();
    db.close();

    const { data } = await adminList('?limit=1');
    expect(data.counts.published).toBe(0);
    expect(data.counts.published).not.toBeUndefined();
    expect(data.counts.archivedDeleted).toBeGreaterThan(0);
  });

  it('counts are independent of the list filters — the same truth on every filtered view', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const a = (await adminList('?status=draft&limit=1')).data;
    const b = (await adminList('?deleted=1&limit=1')).data;
    const c = (await adminList('?search=Probe&limit=1')).data;
    expect(a.counts.published).toBe(b.counts.published);
    expect(b.counts.published).toBe(c.counts.published);
    expect(a.counts.archivedDeleted).toBe(c.counts.archivedDeleted);
  });
});

describe('INCIDENT guard: bulk archive demands a confirmation naming the affected row count (client contract)', () => {
  it('confirmBulkArchiveMessage names the exact row count and never a vague warning', async () => {
    // RED pre-fix: this module does not exist.
    const { confirmBulkArchiveMessage } = await import('@/lib/admin-products-display');
    expect(confirmBulkArchiveMessage(20)).toContain('20');
    expect(confirmBulkArchiveMessage(1)).toContain('1 product');
    expect(confirmBulkArchiveMessage(0)).toContain('0 products');
  });

  it('bulkConfirmState forbids a confirm for zero rows and reports the full width of the pile', async () => {
    const { bulkConfirmState } = await import('@/lib/admin-products-display');
    const zero = bulkConfirmState([], 3);
    expect(zero.allowed).toBe(false);
    expect(zero.reason).toMatch(/no products/i);
    const full = bulkConfirmState(['a', 'b', 'c'], 3);
    expect(full.allowed).toBe(true);
    expect(full.message).toContain('3');
    expect(full.message).toMatch(/3 of 3/);
  });
});

describe('INCIDENT: BULK RESTORE — one action, reported, never auto-run', () => {
  it('POST /api/admin/products/bulk-restore returns every soft-deleted row to its pre-archive status and reports the count', async () => {
    holder.auth = `Bearer ${adminToken}`;

    const db = new Database(tmpDbPath);
    const deadBefore = db.prepare(
      'SELECT id, slug, status FROM products WHERE deleted_at IS NOT NULL ORDER BY slug',
    ).all() as any[];
    expect(deadBefore.length).toBeGreaterThan(0);
    const archAliveBefore = db.prepare(
      "SELECT id, status, deleted_at FROM products WHERE slug = 'vis-arch-alive'",
    ).get() as any;
    db.close();

    const res = await callHandler(
      bulkRestoreRoute, 'POST',
      makeRequest('/api/admin/products/bulk-restore', 'POST'),
      { params: Promise.resolve({}) },
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.restored).toBe(deadBefore.length);
    expect(Array.isArray(data.rows)).toBe(true);
    expect(data.rows.length).toBe(data.restored);
    // Stated up front, in the response the operator reads BEFORE running
    // anything against prod: what a run would bring back, to which statuses.
    expect(typeof data.statuses).toBe('object');
    expect(data.statuses.published).toBe(deadBefore.filter((r) => r.status === 'published').length);
    expect(data.statuses.draft).toBe(deadBefore.filter((r) => r.status !== 'published').length);
    expect(data.note).toMatch(/restore|operator|run/i);

    const after = new Database(tmpDbPath);
    expect((after.prepare('SELECT COUNT(*) as n FROM products WHERE deleted_at IS NOT NULL').get() as any).n).toBe(0);
    // A row that was published when archived returns PUBLISHED (its own status).
    const pubRow = after.prepare("SELECT status FROM products WHERE slug = 'vis-pub-dead'").get() as any;
    expect(pubRow.status).toBe('published');
    // A row that was archived-and-deleted returns as draft — never silently live.
    const probeRow = after.prepare("SELECT status FROM products WHERE slug = 'muji-aroma-diffuser'").get() as any;
    expect(probeRow.status).toBe('draft');
    // An editor-archived row that was NEVER soft-deleted is untouched.
    const archAlive = after.prepare("SELECT status, deleted_at FROM products WHERE slug = 'vis-arch-alive'").get() as any;
    expect(archAlive.status).toBe('archived');
    expect(archAlive.deleted_at).toBeNull();
    after.close();

    // The catalogue is no longer empty.
    const cat = await publicCatalogue();
    expect(cat.total).toBeGreaterThan(0);
  });

  it('a second bulk-restore on a healed DB restores 0 rows and says so — idempotent, never fabricated', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const res = await callHandler(
      bulkRestoreRoute, 'POST',
      makeRequest('/api/admin/products/bulk-restore', 'POST'),
      { params: Promise.resolve({}) },
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.restored).toBe(0);
    expect(data.rows).toEqual([]);
  });

  it('unauthenticated bulk-restore is a 401 at the route itself, not only at the middleware', async () => {
    holder.auth = null;
    const res = await callHandler(
      bulkRestoreRoute, 'POST',
      makeRequest('/api/admin/products/bulk-restore', 'POST'),
      { params: Promise.resolve({}) },
    );
    expect(res.status).toBe(401);
    holder.auth = `Bearer ${adminToken}`;
  });
});

describe('INCIDENT: the admin price column never presents an absent value as an Amazon price', () => {
  it('stored 0 renders as a NOT-PRICE marker, distinct from NULL (absent), and never a $0.00 figure', async () => {
    // RED pre-fix: this module does not exist.
    const { formatPriceCell } = await import('@/lib/admin-products-display');
    expect(formatPriceCell(0)).toMatch(/no price|not priced|—/i);
    expect(formatPriceCell(0)).not.toMatch(/\$\s*0\.00/);
    expect(formatPriceCell(null)).toBe('—');
    expect(formatPriceCell(undefined)).toBe('—');
    expect(formatPriceCell(12.5)).toBe('$12.50');
    expect(formatPriceCell(1299)).toBe('$1299.00');
    expect(formatPriceCell(1499,'INR')).toBe('₹1499.00');
    expect(formatPriceCell(1499,'')).toBe('1499.00 (currency unknown)');
    expect(formatPriceCell(1499,'EUR')).toBe('EUR 1499.00');
    expect(formatPriceCell(0,'INR')).toMatch(/no price|not priced|—/i);
    expect(formatPriceCell(-3)).toBe('—');
  });
});
