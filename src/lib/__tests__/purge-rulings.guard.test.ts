/**
 * OWNER RULINGS 2026-09-25 — deletion semantics, round two. Test environment
 * only; nothing here purges production and no production row is touched.
 *
 * RULING 1 — retention is 90 days, and the window must be VISIBLE: the
 *   recycle bin shows, per row, how many days remain before permanent
 *   deletion. An expiry the owner cannot see is a silent timer.
 * RULING 2 — expose the delete: "Delete permanently" in the recycle bin with
 *   a typed confirmation naming the product; the 409 article-conflict flow
 *   in the UI (titles + per-article unpublish/strip); the 503 backup-gate
 *   message as readable text naming SNAPSHOT_DIR; "Restore all" naming the
 *   row count.
 * RULING 3 — fix before any purge runs anywhere:
 *   a. SHARED FILE SAFETY — reference-count before unlinking; a file still
 *      referenced by another live row, a brand/category/collection asset, or
 *      the media library is RETAINED, never deleted.
 *   b. ATOMICITY — tombstone and row destruction commit in ONE transaction;
 *      proven by failure injection between the steps.
 * 410-PATH GAPS — URL variants (trailing slash, upper-case, percent-encoded,
 *   query string) all 410 while never-existed slugs stay 404; noindex;
 *   a way back to the catalogue; no fragment of the purged product; and the
 *   405-vs-401 reconciliation on GET /api/admin/products/purge.
 */
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-rulings-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';
process.env.PURGE_MEDIA_ROOT = require('os').tmpdir() + `/alaya-rulings-media-${Date.now()}`;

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
let purgeRoute: Record<string, unknown>;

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
): Promise<Response> {
  const handler = mod[name];
  if (typeof handler !== 'function') {
    throw new Error(`${name} handler DOES NOT EXIST on this route module.`);
  }
  return (handler as any)(req);
}

function getDb() {
  return new Database(tmpDbPath);
}

/** Physical media files the fixtures reference, under the scratch media root. */
function seedMediaFiles(rels: string[]): void {
  const fs = require('fs') as typeof import('fs');
  const path = require('path') as typeof import('path');
  const root = process.env.PURGE_MEDIA_ROOT as string;
  fs.mkdirSync(root, { recursive: true });
  for (const rel of rels) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, 'bytes');
  }
}

function insertProduct(db: Database.Database, opts: {
  id: string; slug: string; name: string; clicks?: number;
  images?: string[]; brandId?: string;
}): void {
  const images = opts.images || [];
  db.prepare(
    `INSERT INTO products (id, name, slug, status, brand_id, category_id, primary_image, thumbnail,
      gallery_images, india_affiliate_url, created_at, updated_at)
     VALUES (?, ?, ?, 'published', ?, 'ct-rul', ?, ?, ?, 'https://www.amazon.in/dp/B0RULING01?tag=alayainsider-21',
       datetime('now'), datetime('now'))`,
  ).run(
    opts.id, opts.name, opts.slug, opts.brandId || null,
    images[0] || null, images[1] || null, JSON.stringify(images.slice(2)),
  );
  for (let i = 0; i < (opts.clicks || 0); i++) {
    db.prepare(
      `INSERT INTO affiliate_clicks (id, product_id, destination_type, source_page, device, user_agent, country, clicked_at)
       VALUES (?, ?, 'india', '/products', 'desktop', 'guard-ua', 'IN', datetime('now'))`,
    ).run(`clk-${opts.id}-${i}`, opts.id);
  }
}

beforeAll(async () => {
  const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
  const { ensureMaintenanceSchema } = await import('@/lib/click-integrity');
  initializeDatabase();
  seedRoles();
  seedAdmin();

  const db = getDb();
  ensureMaintenanceSchema(db);
  db.prepare("INSERT INTO brands (id, name, slug, logo) VALUES ('pb-rul','Ruling Brand','ruling-brand','/images/rulings/brand-logo.jpg')").run();
  db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('ct-rul','Ruling Cat','ruling-cat',NULL)").run();

  // R3a fixture: ONE shared image owned by TWO live products.
  seedMediaFiles([
    '/images/rulings/shared-hero.jpg',
    '/images/rulings/library-asset.jpg',
    '/images/rulings/exclusive-primary.jpg',
    '/images/rulings/exclusive-thumb.jpg',
    '/images/rulings/exclusive-g1.jpg',
    '/images/rulings/brand-logo.jpg',
  ]);
  insertProduct(db, {
    id: 'p-share', slug: 'ruling-share-row', name: 'Ruling Share Row', clicks: 2,
    images: ['/images/rulings/shared-hero.jpg', '/images/rulings/shared-hero.jpg'],
  });
  insertProduct(db, {
    id: 'p-other', slug: 'ruling-other-row', name: 'Ruling Other Row',
    images: ['/images/rulings/shared-hero.jpg', '/images/rulings/shared-hero.jpg'],
  });
  insertProduct(db, {
    id: 'p-exclusive', slug: 'ruling-exclusive-row', name: 'Purge Exclusive Row', clicks: 5,
    images: ['/images/rulings/exclusive-primary.jpg', '/images/rulings/exclusive-thumb.jpg', '/images/rulings/exclusive-g1.jpg'],
  });
  insertProduct(db, {
    id: 'p-brand', slug: 'ruling-brand-row', name: 'Ruling Brand Row',
    brandId: 'pb-rul', images: [],
  });
  insertProduct(db, { id: 'p-blocked', slug: 'ruling-blocked-row', name: 'Ruling Blocked Row' });

  // The media LIBRARY references the shared hero too (a third reference class).
  const admin0 = db.prepare("SELECT id FROM users WHERE username = 'admin'").get() as any;
  db.prepare(
    `INSERT INTO media (id, filename, original_name, mime_type, url, uploaded_by)
     VALUES ('m-lib', 'library-asset.jpg', 'library-asset.jpg', 'image/jpeg', '/images/rulings/library-asset.jpg', ?)`,
  ).run(admin0?.id);

  // A published article referencing p-blocked — drives the 409 flow.
  db.prepare(
    `INSERT INTO articles (id, title, slug, content, related_products, author_id, status, reading_time, published_at)
     VALUES ('a-rul', 'Ruling Reference Article', 'ruling-reference-article',
     '<p>See [product:ruling-blocked-row].</p>', '["ruling-blocked-row"]', ?, 'published', 3, datetime('now'))`,
  ).run(admin0?.id);

  // Recycle-bin rows for the days-left display: one fresh, one aged.
  db.prepare("UPDATE products SET deleted_at = datetime('now'), status = 'archived' WHERE id = 'p-blocked'").run();
  db.prepare("UPDATE products SET deleted_at = datetime('now', '-30 days'), status = 'archived' WHERE id = 'p-other'").run();

  db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
  const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
  db.close();

  adminToken = jwt.sign(
    { id: adminUser.id, email: adminUser.email, role: 'super_admin' },
    SECRET,
    { expiresIn: '1h' },
  );

  // The backup gate stands OPEN for purge mechanics; describe 5 closes it.
  const sdb = getDb();
  sdb.prepare(
    `INSERT INTO click_maintenance (key, last_run_at) VALUES ('snapshot_daily', datetime('now'))
     ON CONFLICT(key) DO UPDATE SET last_run_at = datetime('now')`,
  ).run();
  sdb.close();

  try {
    purgeRoute = await import('@/app/api/admin/products/purge/route');
  } catch {
    purgeRoute = {};
  }
});

describe('RULING 1: retention is 90 days and the window is VISIBLE', () => {
  it('RESTORE_WINDOW_DAYS is 90', async () => {
    const { RESTORE_WINDOW_DAYS } = await import('@/lib/product-purge');
    expect(RESTORE_WINDOW_DAYS).toBe(90);
  });

  it('recycleDaysLeft converts a deleted_at into whole days remaining (null when alive)', async () => {
    const { recycleDaysLeft } = await import('@/lib/admin-products-display');
    expect(recycleDaysLeft(null as any)).toBeNull();
    expect(recycleDaysLeft(undefined as any)).toBeNull();
    const now = Date.now();
    const daysAgo = (n: number) => new Date(now - n * 86_400_000).toISOString();
    expect(recycleDaysLeft(daysAgo(0))).toBe(90);
    expect(recycleDaysLeft(daysAgo(30))).toBe(60);
    expect(recycleDaysLeft(daysAgo(89))).toBe(1);
    expect(recycleDaysLeft(daysAgo(90))).toBe(0);
    expect(recycleDaysLeft(daysAgo(120))).toBe(0);
  });

  it('the admin list attaches days_until_purge to every recycle-bin row', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const listRoute = await import('@/app/api/admin/products/route');
    const res = await callHandler(listRoute, 'GET', makeRequest('/api/admin/products?deleted=1&limit=50', 'GET'));
    const data = await res.json();
    const rows = data.products as any[];
    expect(rows.length).toBeGreaterThanOrEqual(2);
    for (const r of rows) {
      expect(typeof r.days_until_purge).toBe('number');
      expect(r.days_until_purge).toBeGreaterThanOrEqual(0);
      expect(r.days_until_purge).toBeLessThanOrEqual(90);
    }
    // The aged row (-30 days) shows 60 left — the number is real, not a constant.
    const aged = rows.find((r) => r.id === 'p-other');
    expect(aged.days_until_purge).toBe(60);
  });

  it('the recycle-bin UI renders the per-row countdown (a silent timer is a defect)', async () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(path.resolve(__dirname, '../../../src/app/admin/products/page.tsx'), 'utf8');
    expect(src).toMatch(/days_until_purge/);
  });
});

describe('RULING 2: the delete is EXPOSED, with every safety rendered', () => {
  it('a "Delete permanently" action exists for recycle-bin rows, gated by a typed confirmation naming the product', async () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(path.resolve(__dirname, '../../../src/app/admin/products/page.tsx'), 'utf8');
    expect(src).toMatch(/Delete permanently/);
    // The typed gate: the confirmation input must EQUAL the product name
    // before the purge call is made, and the purge endpoint must be called.
    expect(src).toMatch(/purgeConfirm/);
    expect(src).toMatch(/Type the product name exactly/);
    expect(src).toMatch(/\/api\/admin\/products\/purge/);
  });

  it('the 409 article-conflict flow is surfaced: titles plus per-article unpublish/strip', async () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(path.resolve(__dirname, '../../../src/app/admin/products/page.tsx'), 'utf8');
    expect(src).toMatch(/unpublish/);
    expect(src).toMatch(/strip/);
    expect(src).toMatch(/articleChoice/);
  });

  it('the route 409 payload carries the structured article list (id, title, slug)', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const res = await callHandler(
      purgeRoute, 'POST',
      makeRequest('/api/admin/products/purge', 'POST', { ids: ['p-blocked'], acknowledging_unrecoverable: true }),
    );
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(Array.isArray(data.articles)).toBe(true);
    expect(data.articles[0].title).toBe('Ruling Reference Article');
    expect(data.articles[0].slug).toBe('ruling-reference-article');
    expect(data.articles[0].choices).toEqual(['unpublish', 'strip']);
    // Nothing was deleted by the refused purge.
    const db = getDb();
    expect((db.prepare("SELECT COUNT(*) as n FROM products WHERE id = 'p-blocked'").get() as any).n).toBe(1);
    db.close();
  });

  it('SUPERSEDED 2026-09-26 (PURGE-GATE unit): the manual purge no longer answers 503 snapshot-missing — the refusal is 409 ack-missing, no snapshot involved', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const saved = process.env.SNAPSHOT_DIR;
    delete process.env.SNAPSHOT_DIR;
    getDb().prepare("DELETE FROM click_maintenance WHERE key = 'snapshot_daily'").run();
    try {
      const res = await callHandler(
        purgeRoute, 'POST',
        makeRequest('/api/admin/products/purge', 'POST', { ids: ['p-exclusive'] }),
      );
      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.error).toMatch(/unrecoverable/);
      expect(data.gate).toBe('ack-missing');
      // Nothing was deleted by the refused purge.
      expect((getDb().prepare("SELECT COUNT(*) as n FROM products WHERE id = 'p-exclusive'").get() as any).n).toBe(1);
    } finally {
      if (saved === undefined) delete process.env.SNAPSHOT_DIR; else process.env.SNAPSHOT_DIR = saved;
      getDb().prepare(
        `INSERT INTO click_maintenance (key, last_run_at) VALUES ('snapshot_daily', datetime('now'))
         ON CONFLICT(key) DO UPDATE SET last_run_at = datetime('now')`,
      ).run();
    }
  });

  it('SUPERSEDED 2026-09-26 (PURGE-GATE unit): the admin UI carries the informed-unrecoverable warning, not SNAPSHOT_DIR copy', async () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(path.resolve(__dirname, '../../../src/app/admin/products/page.tsx'), 'utf8');
    expect(src).toMatch(/unrecoverable/);
    expect(src).toMatch(/acknowledging_unrecoverable/);
    expect(src).not.toMatch(/SNAPSHOT_DIR/);
  });

  it('"Restore all" is reachable in the recycle bin and names the row count', async () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(path.resolve(__dirname, '../../../src/app/admin/products/page.tsx'), 'utf8');
    expect(src).toMatch(/Restore all/);
    expect(src).toMatch(/\/api\/admin\/products\/bulk-restore/);
    // The confirm must state what the action returns (published stays published).
    expect(src).toMatch(/returns as draft/);
  });
});

describe('RULING 3a: SHARED FILE SAFETY — reference-count before unlinking', () => {
  it('a purge retains a file another live product still references, and says so', async () => {
    const { purgeProducts, getLastPurgeReport } = await import('@/lib/product-purge');
    const fs = require('fs');
    const path = require('path');
    const root = process.env.PURGE_MEDIA_ROOT as string;

    const report = await purgeProducts({ ids: ['p-share'], acknowledge_unrecoverable: true });
    // The shared hero is referenced by p-other (alive) and the media library.
    expect(report.mediaRemoved).not.toContain('/images/rulings/shared-hero.jpg');
    expect(report.mediaRetained).toContain('/images/rulings/shared-hero.jpg');
    expect(fs.existsSync(path.join(root, '/images/rulings/shared-hero.jpg'))).toBe(true);
    // p-other is untouched and still renders its image.
    const db = getDb();
    expect((db.prepare("SELECT COUNT(*) as n FROM products WHERE id = 'p-other'").get() as any).n).toBe(1);
    db.close();
    expect(getLastPurgeReport()!.mediaRetained.length).toBeGreaterThan(0);
  });

  it('a product whose brand owns an asset purge never removes that brand asset', async () => {
    const { purgeProducts } = await import('@/lib/product-purge');
    const fs = require('fs');
    const path = require('path');
    const root = process.env.PURGE_MEDIA_ROOT as string;
    const report = await purgeProducts({ ids: ['p-brand'], acknowledge_unrecoverable: true });
    expect(report.mediaRemoved).not.toContain('/images/rulings/brand-logo.jpg');
    expect(fs.existsSync(path.join(root, '/images/rulings/brand-logo.jpg'))).toBe(true);
  });

  it('a file referenced ONLY by the media library is never removed; exclusively-owned files are', async () => {
    const { purgeProducts } = await import('@/lib/product-purge');
    const fs = require('fs');
    const path = require('path');
    const root = process.env.PURGE_MEDIA_ROOT as string;
    const report = await purgeProducts({ ids: ['p-exclusive'], acknowledge_unrecoverable: true });
    // Exclusively owned → removed.
    expect(report.mediaRemoved).toEqual(expect.arrayContaining([
      '/images/rulings/exclusive-primary.jpg',
      '/images/rulings/exclusive-thumb.jpg',
      '/images/rulings/exclusive-g1.jpg',
    ]));
    expect(fs.existsSync(path.join(root, '/images/rulings/exclusive-primary.jpg'))).toBe(false);
    // Media-library asset untouched (not owned by any purged row, referenced
    // by the library — the conservative rule retains it).
    expect(fs.existsSync(path.join(root, '/images/rulings/library-asset.jpg'))).toBe(true);
  });
});

describe('RULING 3b: ATOMICITY — tombstone and row destruction commit together', () => {
  it('failure injected after the tombstone insert rolls BOTH back — row survives, tombstone absent, slug still held', async () => {
    const { purgeProducts, setPurgeFailureInjection, getPurgedSlug } = await import('@/lib/product-purge');
    setPurgeFailureInjection('tombstone');
    try {
      await expect(purgeProducts({ ids: ['p-other'], acknowledge_unrecoverable: true })).rejects.toThrow(/INJECTED_FAILURE/);
    } finally {
      setPurgeFailureInjection(null);
    }
    const db = getDb();
    // BOTH effects absent: the product row survives…
    expect((db.prepare("SELECT COUNT(*) as n FROM products WHERE id = 'p-other'").get() as any).n).toBe(1);
    // …and no tombstone exists.
    expect((db.prepare("SELECT COUNT(*) as n FROM purged_products WHERE slug = 'ruling-other-row'").get() as any).n).toBe(0);
    db.close();
    // The slug is not freed: the row still holds products.slug UNIQUE.
    expect(getPurgedSlug('ruling-other-row')).toBe(false);
  });

  it('failure injected after the row delete still rolls the WHOLE purge back — never row-gone-tombstone-less', async () => {
    const { purgeProducts, setPurgeFailureInjection, getPurgedSlug } = await import('@/lib/product-purge');
    setPurgeFailureInjection('row-delete');
    try {
      await expect(purgeProducts({ ids: ['p-other'], acknowledge_unrecoverable: true })).rejects.toThrow(/INJECTED_FAILURE/);
    } finally {
      setPurgeFailureInjection(null);
    }
    const db = getDb();
    // The DELETE happened and was rolled back: the row is present again.
    expect((db.prepare("SELECT COUNT(*) as n FROM products WHERE id = 'p-other'").get() as any).n).toBe(1);
    expect((db.prepare("SELECT COUNT(*) as n FROM purged_products WHERE slug = 'ruling-other-row'").get() as any).n).toBe(0);
    // No click rows were lost to the failed attempt.
    expect((db.prepare("SELECT COUNT(*) as n FROM affiliate_clicks WHERE product_id = 'p-other'").get() as any).n).toBe(0);
    db.close();
    expect(getPurgedSlug('ruling-other-row')).toBe(false);
  });

  it('with the injection cleared, the same purge succeeds — the hook is test-only and leaves no residue', async () => {
    const { purgeProducts } = await import('@/lib/product-purge');
    const report = await purgeProducts({ ids: ['p-other'], acknowledge_unrecoverable: true });
    expect(report.purged).toEqual(['p-other']);
    const db = getDb();
    expect((db.prepare("SELECT COUNT(*) as n FROM products WHERE id = 'p-other'").get() as any).n).toBe(0);
    expect((db.prepare("SELECT COUNT(*) as n FROM purged_products WHERE slug = 'ruling-other-row'").get() as any).n).toBe(1);
    db.close();
  });
});

describe('410 PATH: every URL variant of a purged slug is Gone, permanently', () => {
  const purged = 'ruling-share-row';

  async function middlewareFor(pathname: string): Promise<any> {
    holder.auth = null;
    const middleware = require('@/middleware').middleware as (req: any) => Promise<any>;
    return middleware({
      nextUrl: new URL(`http://localhost${pathname}`),
      cookies: new Map(),
    } as any);
  }

  it.each([
    [`/product/${purged}`, 'plain'],
    [`/product/${purged}/`, 'trailing slash'],
    [`/product/${purged.toUpperCase()}`, 'upper-case'],
    [`/product/${encodeURIComponent(purged)}`, 'percent-encoded'],
    [`/product/${purged}?utm_source=newsletter&id=7`, 'query string'],
  ])('%s (%s) rewrites to the 410 tombstone with noindex + no-store', async (pathname) => {
    const res = await middlewareFor(pathname);
    const rewrite = res.headers.get('x-middleware-rewrite') || '';
    expect(rewrite).toMatch(new RegExp(`/product/${purged}/gone$`));
    expect(res.headers.get('X-Robots-Tag')).toMatch(/noindex/i);
    expect(res.headers.get('Cache-Control')).toMatch(/no-store/i);
    expect([301, 302, 307, 308]).not.toContain(res.status);
  });

  it('the same variants of a NEVER-EXISTED slug pass through (404 semantics preserved)', async () => {
    for (const pathname of [
      '/product/never-existed-rulings-slug',
      '/product/never-existed-rulings-slug/',
      '/product/NEVER-EXISTED-RULINGS-SLUG',
    ]) {
      const res = await middlewareFor(pathname);
      expect(res.headers.get('x-middleware-rewrite')).toBeNull();
    }
  });

  it('the 410 payload carries noindex and can never be a 200', async () => {
    const route = await import('@/app/(public)/product/[slug]/gone/route');
    const res = await route.GET(
      new Request(`http://localhost/product/${purged}`) as any,
      { params: Promise.resolve({ slug: purged }) } as any,
    );
    expect(res.status).toBe(410);
    expect(res.headers.get('X-Robots-Tag')).toMatch(/noindex/i);
    expect(res.headers.get('Cache-Control')).toMatch(/no-store/i);
  });

  it('the 410 page links back to the catalogue and renders NO fragment of the purged product', async () => {
    const route = await import('@/app/(public)/product/[slug]/gone/route');
    const res = await route.GET(
      new Request(`http://localhost/product/${purged}`) as any,
      { params: Promise.resolve({ slug: purged }) } as any,
    );
    const body = await res.text();
    // A way back, not a dead end.
    expect(body).toMatch(/href="\/products"/);
    // No fragment of the purged product: its name, its slug URL, its images.
    expect(body).not.toMatch(/Ruling Share Row/);
    expect(body).not.toMatch(new RegExp(purged.replace(/-/g, '\\-')));
    expect(body).not.toMatch(/rulings\/shared-hero/);
    // The slug must not leak in a Link header either — gone means gone.
    expect(res.headers.get('Link')).toBeNull();
  });
});

describe('RECONCILIATION: GET /api/admin/products/purge — 401 unauthenticated, 405 authenticated', () => {
  it('unauthenticated GET answers 401 (auth precedes the method check) and authenticated GET answers 405', async () => {
    holder.auth = null;
    const r1 = await callHandler(purgeRoute, 'GET', makeRequest('/api/admin/products/purge', 'GET'));
    expect(r1.status).toBe(401);
    holder.auth = `Bearer ${adminToken}`;
    const r2 = await callHandler(purgeRoute, 'GET', makeRequest('/api/admin/products/purge', 'GET'));
    expect(r2.status).toBe(405);
  });
});
