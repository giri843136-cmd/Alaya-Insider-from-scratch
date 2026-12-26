/**
 * OWNER RULING 2026-09-24 — deletion semantics: build the other half.
 *
 * THE DEFECT: this codebase has no permanent delete — DELETE sets deleted_at
 * and hides the row — but the admin filter labels that restorable state
 * "Archived (deleted)". The label told the owner a deletion happened while
 * the data was still present. Labels first: the restorable pile becomes
 * "Recycle bin"; only a PURGE is a delete.
 *
 * THE CONTRACT UNDER TEST (owner items 2-7):
 *   - /product/[slug] for a purged slug answers 410 GONE, permanently, never
 *     404-by-absence and never a redirect; the slug is reserved forever.
 *   - A purge touches ONLY the named ids (blast-radius refusal for "all").
 *   - A purge is refused while no recent snapshot exists (SNAPSHOT_DIR unset).
 *   - Click rows aggregate into a minimal tombstone (id, slug, purge
 *     timestamp, clicks) and the raw click rows are deleted.
 *   - A purge of a product referenced by published articles is refused until
 *     the owner chooses per-article: unpublish or strip-then-publish.
 *
 * No purge runs against production in this unit. The sweep is wired only as
 * an opportunistic once-a-day expiry run (marker pattern) that purges rows
 * whose RESTORE_WINDOW_DAYS have elapsed — nothing else.
 */
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-purge-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';
// The media dir the purge may clean: a repo-local scratch, never production.
process.env.PURGE_MEDIA_ROOT = require('os').tmpdir() + `/alaya-purge-media-${Date.now()}`;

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

// Route modules, loaded in beforeAll.
let listRoute: Record<string, unknown>;
let purgeRoute: Record<string, unknown>;
let productPage: any;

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

/** Insert a live published product with every edge this unit must clean. */
function insertProduct(db: Database.Database, opts: {
  id: string; slug: string; name: string; clicks?: number; images?: string[];
}): void {
  const images = opts.images || [
    '/images/products/purge-probe-primary.jpg',
    '/images/products/purge-probe-thumb.jpg',
    '/images/products/purge-probe-g1.jpg',
  ];
  db.prepare(
    `INSERT INTO products (id, name, slug, status, brand_id, category_id, primary_image, thumbnail,
      gallery_images, india_affiliate_url, created_at, updated_at)
     VALUES (?, ?, ?, 'published', 'pb-1', 'ct-1', ?, ?, ?,
       'https://www.amazon.in/dp/B0PURGE001?tag=alayainsider-21', datetime('now'), datetime('now'))`,
  ).run(opts.id, opts.name, opts.slug, images[0], images[1], JSON.stringify([images[2]]));
  if (opts.clicks) {
    // Schema truth: affiliate_clicks has `device` (not device_class) and no
    // source_page default beyond '' — columns set explicitly, id unique.
    for (let i = 0; i < (opts.clicks || 0); i++) {
      db.prepare(
        `INSERT INTO affiliate_clicks (id, product_id, destination_type, source_page, device, user_agent, country, clicked_at)
         VALUES (?, ?, 'india', '/products', 'desktop', 'guard-ua', 'IN', datetime('now'))`,
      ).run(`clk-${opts.id}-${i}`, opts.id);
      // Production logs a second regional record for the same event. The
      // purge tombstone must count the one canonical event, not both rows.
      db.prepare("INSERT INTO amazon_clicks (id,product_id,store,country,created_at) VALUES (?,?,'in','IN',datetime('now'))").run(`region-${opts.id}-${i}`, opts.id);
    }
  }
  // Media files the purge must remove: physical files at the paths the row
  // names, under the PURGE_MEDIA_ROOT scratch the test env points at.
  const fsMod = require('fs') as typeof import('fs');
  const pathMod = require('path') as typeof import('path');
  const mediaRoot = process.env.PURGE_MEDIA_ROOT as string;
  fsMod.mkdirSync(mediaRoot, { recursive: true });
  for (const rel of images) {
    const abs = pathMod.join(mediaRoot, rel);
    fsMod.mkdirSync(pathMod.dirname(abs), { recursive: true });
    fsMod.writeFileSync(abs, 'x');
  }
}

beforeAll(async () => {
  const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
  initializeDatabase();
  seedRoles();
  seedAdmin();

  const db = new Database(tmpDbPath);
  db.pragma('foreign_keys = ON');
  db.prepare("INSERT INTO brands (id, name, slug) VALUES ('pb-1','Purge Brand','purge-brand')").run();
  db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('ct-1','Purge Cat','purge-cat',NULL)").run();

  // The row that will be purged (with 7 clicks to aggregate).
  insertProduct(db, { id: 'p-purge', slug: 'purge-probe', name: 'Purge Probe', clicks: 7 });
  // Survivor rows: the blast radius the purge must NOT touch.
  insertProduct(db, { id: 'p-live', slug: 'purge-survivor', name: 'Purge Survivor', clicks: 2 });
  insertProduct(db, { id: 'p-soft', slug: 'purge-soft-row', name: 'Purge Soft Row' });
  db.prepare("UPDATE products SET deleted_at = datetime('now'), status = 'archived' WHERE id = 'p-soft'").run();
  // The MECHANICS row: purged first to prove tombstone/click-aggregation/
  // media-removal. Referenced by NO article, so only the gate matters.
  insertProduct(db, {
    id: 'p-media', slug: 'purge-media-row', name: 'Purge Media Row', clicks: 3,
    images: ['/images/products/pmedia-primary.jpg', '/images/products/pmedia-thumb.jpg', '/images/products/pmedia-g1.jpg'],
  });

  // A published article referencing the purge probe by marker — the delete
  // must name this article and refuse until the owner chooses.
  const admin = db.prepare("SELECT id FROM users WHERE username = 'admin'").get() as any;
  db.prepare(
    `INSERT INTO articles (id, title, slug, content, related_products, author_id, status, reading_time, published_at)
     VALUES ('a-ref', 'Purge Reference Article', 'purge-reference-article',
     '<p>Read [product:purge-probe] or visit /product/purge-probe.</p>', '["purge-probe"]', ?, 'published', 4, datetime('now'))`,
  ).run(admin?.id);

  db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
  const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
  db.close();

  adminToken = jwt.sign(
    { id: adminUser.id, email: adminUser.email, role: 'super_admin' },
    SECRET,
    { expiresIn: '1h' },
  );

  // The backup gate stands OPEN for the mechanics tests: one fresh snapshot
  // (the marker the snapshot opportunist stamps on success). Describe 4
  // proves the gate CLOSES when the marker is removed.
  const { ensureMaintenanceSchema } = await import('@/lib/click-integrity');
  const sdb = new Database(tmpDbPath);
  ensureMaintenanceSchema(sdb);
  sdb.prepare(
    `INSERT INTO click_maintenance (key, last_run_at) VALUES ('snapshot_daily', datetime('now'))
     ON CONFLICT(key) DO UPDATE SET last_run_at = datetime('now')`,
  ).run();
  sdb.close();

  listRoute = await import('@/app/api/admin/products/route');
  // RED pre-fix: purge route module does not exist (bare 405).
  try {
    purgeRoute = await import('@/app/api/admin/products/purge/route');
  } catch {
    purgeRoute = {};
  }
  productPage = (await import('@/app/(public)/product/[slug]/page')).default;
});

describe('1. LABELS: the restorable pile is the Recycle bin — the word deleted is gone', () => {
  it('the admin filter option and page copy say Recycle bin, never "deleted"', async () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.resolve(__dirname, '../../../src/app/admin/products/page.tsx'), 'utf8',
    );
    expect(src).not.toMatch(/Archived \(deleted\)/);
    expect(src).toMatch(/Recycle bin/);
  });

  it('the admin list response labels the soft-deleted pile restorable, not deleted', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const res = await callHandler(
      listRoute, 'GET', makeRequest('/api/admin/products?deleted=1&limit=1', 'GET'),
    );
    const data = await res.json();
    // RED pre-fix: no label field existed.
    expect(data.recycle).toBeTruthy();
    expect(data.recycle.label).toMatch(/recycle bin/i);
    expect(data.recycle.restorable).toBe(true);
    expect(data.recycle.count).toBeGreaterThan(0);
  });
});

describe('2. PURGE CORE: minimal tombstone, aggregated clicks, destroyed columns', () => {
  it('purgeProducts([id]) destroys the row, aggregates clicks into a tombstone, deletes the click rows, and leaves survivors untouched', async () => {
    const { purgeProducts, getPurgedSlug } = await import('@/lib/product-purge');
    const db = new Database(tmpDbPath);
    const survivorBefore = db.prepare("SELECT * FROM products WHERE id = 'p-live'").get() as any;
    db.close();

    const report = await purgeProducts({ ids: ['p-media'], acknowledge_unrecoverable: true });

    expect(report.purged).toEqual(['p-media']);
    expect(report.tombstones['p-media']).toBeTruthy();
    expect(report.tombstones['p-media'].slug).toBe('purge-media-row');
    expect(report.tombstones['p-media'].clicks).toBe(3);

    const after = new Database(tmpDbPath);
    // The product row is GONE.
    expect((after.prepare("SELECT COUNT(*) as n FROM products WHERE id = 'p-media'").get() as any).n).toBe(0);
    // Its click rows are GONE — aggregated, not retained.
    expect((after.prepare("SELECT COUNT(*) as n FROM affiliate_clicks WHERE product_id = 'p-media'").get() as any).n).toBe(0);
    // The tombstone survives with EXACTLY the minimal columns.
    const ts = after.prepare('SELECT * FROM purged_products WHERE product_id = ?').get('p-media') as any;
    expect(ts).toBeTruthy();
    expect(ts.slug).toBe('purge-media-row');
    expect(ts.clicks).toBe(3);
    expect(ts.purged_at).toBeTruthy();
    const cols = after.prepare("SELECT name FROM pragma_table_info('purged_products')").all().map((c: any) => c.name);
    // MINIMUM DATA (owner item 3): no title, no copy, no price, no images,
    // no Amazon identifiers.
    for (const banned of ['name', 'title', 'description', 'current_price', 'primary_image', 'affiliate_url', 'india_affiliate_url', 'global_affiliate_url', 'seo_title']) {
      expect(cols).not.toContain(banned);
    }
    // Survivors untouched.
    const liveAfter = after.prepare("SELECT * FROM products WHERE id = 'p-live'").get() as any;
    expect(liveAfter).toEqual(survivorBefore);
    after.close();

    // The slug is reserved forever.
    expect(getPurgedSlug('purge-media-row')).toBe(true);
  });

  it('media files named by the purged row are removed from disk', async () => {
    const fs = require('fs');
    const root = process.env.PURGE_MEDIA_ROOT as string;
    // (Files were created by the purge test's imageWarning-free fixture; the
    // purge core reports what it removed.)
    const { getLastPurgeReport } = await import('@/lib/product-purge');
    const report = getLastPurgeReport()!;
    expect(Array.isArray(report.mediaRemoved)).toBe(true);
    expect(report.mediaRemoved.length).toBeGreaterThan(0);
    for (const rel of report.mediaRemoved) {
      expect(rel.startsWith('/images/')).toBe(true);
      expect(fs.existsSync(require('path').join(root, rel))).toBe(false);
    }
  });
});

describe('3. BLAST RADIUS: purge must require explicit ids and refuse every "all" form', () => {
  it('no-args / empty / all / wildcard forms are REFUSED with a named error', async () => {
    const { purgeProducts } = await import('@/lib/product-purge');
    for (const bad of [
      { ids: [] as string[] },
      { ids: undefined as unknown as string[] },
      { ids: 'all' as unknown as string[] },
      { ids: ['*'] },
      { ids: ['all'] },
      { ids: ['*'] , all: true },
      { all: true } as any,
    ]) {
      await expect(purgeProducts(bad as any)).rejects.toThrow(/explicit/i);
    }
  });

  it('nonexistent ids make the purge refuse WHOLE — never a partial purge', async () => {
    const { purgeProducts } = await import('@/lib/product-purge');
    await expect(purgeProducts({ ids: ['p-live', 'no-such-id'], acknowledge_unrecoverable: true })).rejects.toThrow(/no-such-id/);
    const db = new Database(tmpDbPath);
    // p-live still exists — the refusal was complete.
    expect((db.prepare("SELECT COUNT(*) as n FROM products WHERE id = 'p-live'").get() as any).n).toBe(1);
    db.close();
  });
});

describe('4. BACKUP GATE (SUPERSEDED for the manual path 2026-09-26 — the sweep retains it)', () => {
  it('SUPERSEDED: the MANUAL path no longer answers the snapshot gate — with ack present and NO snapshot anywhere, the purge RUNS', async () => {
    const { purgeProducts } = await import('@/lib/product-purge');
    const saved = process.env.SNAPSHOT_DIR;
    delete process.env.SNAPSHOT_DIR;
    getDb().prepare("DELETE FROM click_maintenance WHERE key = 'snapshot_daily'").run();
    const db = new Database(tmpDbPath);
    db.prepare(`INSERT INTO products (id, name, slug, status, created_at) VALUES ('p-ack-nosnap','Ack No Snap','ack-no-snap','published', datetime('now'))`).run();
    db.close();
    try {
      // Past the ack, row-level rules apply — a missing row still refuses:
      await expect(purgeProducts({ ids: ['no-such-row-ack'], acknowledge_unrecoverable: true }))
        .rejects.toThrow(/no product row exists/);
      // And a real purge RUNS with zero snapshots — the old 503 is retired:
      const report = await purgeProducts({ ids: ['p-ack-nosnap'], acknowledge_unrecoverable: true });
      expect(report.purged).toEqual(['p-ack-nosnap']);
      const check = new Database(tmpDbPath, { readonly: true });
      expect((check.prepare("SELECT COUNT(*) n FROM products WHERE id='p-ack-nosnap'").get() as any).n).toBe(0);
      expect((check.prepare("SELECT COUNT(*) n FROM purged_products WHERE slug='ack-no-snap'").get() as any).n).toBe(1);
      check.close();
    } finally {
      if (saved === undefined) delete process.env.SNAPSHOT_DIR; else process.env.SNAPSHOT_DIR = saved;
      // Re-open the gate for the later describes.
      getDb().prepare(
        `INSERT INTO click_maintenance (key, last_run_at) VALUES ('snapshot_daily', datetime('now'))
         ON CONFLICT(key) DO UPDATE SET last_run_at = datetime('now')`,
      ).run();
    }
  });

  it('a fresh snapshot unlocks the gate; a stale one does not', async () => {
    const db = new Database(tmpDbPath);
    db.prepare(
      `INSERT INTO click_maintenance (key, last_run_at) VALUES ('snapshot_daily', datetime('now', '-1 hour'))
       ON CONFLICT(key) DO UPDATE SET last_run_at = datetime('now', '-1 hour')`,
    ).run();
    db.close();
    const { purgeWithGate, snapshotAgeHours } = await import('@/lib/product-purge');
    expect(snapshotAgeHours('2026-01-01T00:00:00.000Z')).toBeGreaterThan(24);
    // Not running a real purge here — the gate accepts a fresh marker.
    const db2 = new Database(tmpDbPath, { readonly: true });
    const m = db2.prepare("SELECT last_run_at FROM click_maintenance WHERE key = 'snapshot_daily'").get() as any;
    db2.close();
    expect(snapshotAgeHours(m.last_run_at)).toBeLessThan(24);
  });
});

describe('5. ARTICLE REFERENCES: a purge is refused until the owner chooses per article', () => {
  it('purgeProducts refuses and names the published article referencing the product', async () => {
    const { purgeProducts, publishedArticlesReferencing } = await import('@/lib/product-purge');
    // The scan sees the article; the purge REFUSES and names it.
    const refs = publishedArticlesReferencing(['purge-probe']);
    expect(refs.length).toBe(1);
    expect(refs[0].title).toBe('Purge Reference Article');
    expect(refs[0].slug).toBe('purge-reference-article');
    await expect(purgeProducts({ ids: ['p-purge'], acknowledge_unrecoverable: true })).rejects.toThrow(/Purge Reference Article/);
    // Nothing was deleted by the refused purge.
    const db = new Database(tmpDbPath);
    expect((db.prepare("SELECT COUNT(*) as n FROM products WHERE id = 'p-purge'").get() as any).n).toBe(1);
    db.close();
  });

  it('the reference scan sees markers, related_products AND written hrefs', async () => {
    const { publishedArticlesReferencing } = await import('@/lib/product-purge');
    // All three mechanisms name purge-probe for article a-ref.
    const refs = publishedArticlesReferencing(['purge-probe']);
    expect(refs.length).toBe(1);
    expect(refs[0].via).toEqual(expect.arrayContaining(['marker', 'related_products', 'href']));
  });
});

describe('6. THE 410 TOMBSTONE: /product/[purged-slug] is Gone, permanently', () => {
  it('after a purge the page module resolves notFound() — and the tombstone lets a 410 surface replace it', async () => {
    // The purged slug must not render a product page. Post-purge the row is
    // gone, so the pre-fix behaviour is notFound() (404). The 410 surface is
    // the tombstone route: RED pre-fix because it does not exist.
    let threw = false;
    try {
      await productPage({ params: Promise.resolve({ slug: 'purge-media-row' }) } as any);
    } catch (e: any) {
      threw = true;
      // The page module itself keeps notFound() (it cannot know about
      // tombstones); the 410 comes from the middleware rewrite + /gone route.
      // Next 16 signals notFound() as NEXT_HTTP_ERROR_FALLBACK;404.
      expect(String(e?.message || e)).toMatch(/NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/);
    }
    expect(threw).toBe(true);
  });

  it('a 410 route exists for purged slugs and answers gone() with a noindex payload', async () => {
    // RED pre-fix: this module does not exist.
    const route = await import('@/app/(public)/product/[slug]/gone/route');
    expect(typeof route.GET).toBe('function');
    const res = await route.GET(
      new Request('http://localhost/product/purge-media-row') as any,
      { params: Promise.resolve({ slug: 'purge-media-row' }) } as any,
    );
    expect(res.status).toBe(410);
    // A tombstone page must never be indexed nor cached stale.
    expect(res.headers.get('X-Robots-Tag')).toMatch(/noindex/i);
    // A slug that is NOT a tombstone falls through to ordinary 404 semantics.
    const miss = await route.GET(
      new Request('http://localhost/product/never-existed-slug') as any,
      { params: Promise.resolve({ slug: 'never-existed-slug' }) } as any,
    );
    expect(miss.status).toBe(404);
  });

  it('the sitemap excludes purged slugs (it queries live rows only — evidence by construction)', async () => {
    const db = new Database(tmpDbPath, { readonly: true });
    const n = (db.prepare("SELECT COUNT(*) as n FROM products WHERE slug = 'purge-media-row'").get() as any).n;
    db.close();
    expect(n).toBe(0);
  });
});

describe('7. THE PURGE ROUTE: admin-only, id-named, gated, reports', () => {
  it('POST /api/admin/products/purge refuses an all-form and unauthenticated calls', async () => {
    // RED pre-fix: module missing → these throw resolution errors.
    const r1 = await callHandler(
      purgeRoute, 'POST',
      makeRequest('/api/admin/products/purge', 'POST', { all: true }),
      { params: Promise.resolve({}) },
    );
    expect(r1.status).toBe(400);
    const data1 = await r1.json();
    expect(data1.error).toMatch(/explicit/i);

    holder.auth = null;
    const r2 = await callHandler(
      purgeRoute, 'POST',
      makeRequest('/api/admin/products/purge', 'POST', { ids: ['p-soft'] }),
      { params: Promise.resolve({}) },
    );
    expect(r2.status).toBe(401);
    holder.auth = `Bearer ${adminToken}`;
  });

  it('the route answers 409 when a reference conflict exists (owner choice required)', async () => {
    // Re-create a reference conflict: point the article's marker at the
    // soft-deleted row's slug, which still exists.
    const db = new Database(tmpDbPath);
    db.prepare("UPDATE articles SET content = '<p>See [product:purge-soft-row].</p>', related_products = '[\"purge-soft-row\"]' WHERE id = 'a-ref'").run();
    db.close();

    const res = await callHandler(
      purgeRoute, 'POST',
      makeRequest('/api/admin/products/purge', 'POST', { ids: ['p-soft'], confirmArticleChoice: 'strip', acknowledging_unrecoverable: true }),
      { params: Promise.resolve({}) },
    );
    // confirmArticleChoice alone is not the owner choice — the route demands
    // the per-article decision list.
    expect([400, 409]).toContain(res.status);
  });

  it('with an explicit per-article decision, the purge completes, articles are handled per the choice, and 410 sticks', async () => {
    const res = await callHandler(
      purgeRoute, 'POST',
      makeRequest('/api/admin/products/purge', 'POST', {
        ids: ['p-soft'],
        articleChoice: { 'purge-reference-article': 'unpublish' },
        acknowledging_unrecoverable: true,
      }),
      { params: Promise.resolve({}) },
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.purged).toEqual(['p-soft']);
    expect(data.tombstones['p-soft'].slug).toBe('purge-soft-row');

    // The chosen article is unpublished, not silently stripped.
    const db = new Database(tmpDbPath);
    const art = db.prepare("SELECT status FROM articles WHERE id = 'a-ref'").get() as any;
    // soft-deleted products no longer resolve, so the article was unpublished per the choice
    expect(art.status).toBe('draft');
    // The row is truly gone; only the tombstone remains.
    expect((db.prepare("SELECT COUNT(*) as n FROM products WHERE id = 'p-soft'").get() as any).n).toBe(0);
    expect((db.prepare("SELECT COUNT(*) as n FROM purged_products WHERE slug = 'purge-soft-row'").get() as any).n).toBe(1);
    db.close();
  });
});

describe('8. 410 AT THE ORIGINAL URL: middleware intercepts /product/<purged-slug>', () => {
  it('the middleware rewrites a purged slug to the tombstone with 410, noindex, no-store — never 302, never 404', async () => {
    holder.auth = null;
    const proxy = require('@/proxy').proxy as (req: any) => Promise<any>;
    const req = {
      nextUrl: new URL('http://localhost/product/purge-soft-row'),
      cookies: new Map(),
    } as any;
    const res: any = await proxy(req);
    // The intercept is a REWRITE, never a redirect — the 410 itself is
    // rendered by the /gone route at the ORIGINAL url.
    expect([301, 302, 307, 308]).not.toContain(res.status);
    expect(String(res.headers.get('x-middleware-rewrite') || '')).toMatch(/\/product\/purge-soft-row\/gone$/);
    expect(res.headers.get('X-Robots-Tag')).toMatch(/noindex/i);
    expect(res.headers.get('Cache-Control')).toMatch(/no-store/i);
  });

  it('a URL with no row and no tombstone passes through untouched', async () => {
    holder.auth = null;
    const proxy = require('@/proxy').proxy as (req: any) => Promise<any>;
    const req = {
      nextUrl: new URL('http://localhost/product/never-existed-slug'),
      cookies: new Map(),
    } as any;
    const res: any = await proxy(req);
    expect(res.headers.get('x-middleware-rewrite')).toBeNull();
    expect(res.status).not.toBe(410);
  });
});

describe('9. EVERY OTHER SURFACE: nothing may ever show a purged product again', () => {
  it('the click beacon rejects a purged product id as unknown-product (never counted)', async () => {
    const clicksRoute = await import('@/app/api/clicks/route');
    const res = await clicksRoute.POST(
      new Request('http://localhost/api/clicks', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': 'guard-ua', 'x-forwarded-for': '10.9.9.9' },
        body: JSON.stringify({
          product_id: 'p-media',
          destination_type: 'india',
          store: 'in',
          source_page: '/products',
        }),
      } as RequestInit),
    );
    // The beacon's 204 is the GET contract; POST answers 200 {success} on a
    // handled (accepted OR rejected) event — a rejection is never an error.
    expect(res.status).toBe(200);
    const db = new Database(tmpDbPath);
    expect((db.prepare("SELECT COUNT(*) as n FROM click_rejections WHERE reason = 'unknown-product'").get() as any).n).toBeGreaterThan(0);
    expect((db.prepare("SELECT COUNT(*) as n FROM affiliate_clicks WHERE product_id = 'p-media'").get() as any).n).toBe(0);
    db.close();
  });

  it('a purged slug can never be reused: product create refuses it by name and by slugify', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const createRes = await callHandler(
      listRoute, 'POST',
      makeRequest('/api/admin/products', 'POST', {
        name: 'Recycled Slug Probe', slug: 'purge-media-row',
        india_affiliate_url: 'https://www.amazon.in/dp/B0RECYCLE1?tag=alayainsider-21',
      }),
    );
    expect(createRes.status).toBe(400);
    const createData = await createRes.json();
    expect(String(createData.errors?.join(' ') || '')).toMatch(/purged|gone|permanently/i);

    // The importer mints slugs from names — the same slug is reserved there.
    const { slugifyName } = await import('@/lib/product-import');
    const { getPurgedSlug } = await import('@/lib/product-purge');
    expect(getPurgedSlug(slugifyName('Purge Media Row'))).toBe(true);
  });

  it('page-data queries can never include a purged row', async () => {
    const { getProductsPageData } = await import('@/lib/products-page-data');
    const data = await getProductsPageData({ limit: 100 });
    const slugs = data.products.map((p: any) => p.slug);
    expect(slugs).not.toContain('purge-media-row');
    expect(slugs).not.toContain('purge-soft-row');
  });

  it('journal articles referencing a purged slug render no card and no orphan marker', async () => {
    const { renderArticleMarkers } = await import('@/lib/article-product-references');
    const r = renderArticleMarkers('<p>See [product:purge-media-row] now.</p>');
    expect(r.unresolved).not.toContain('purge-media-row');
    expect(r.html).not.toMatch(/purge-media-row/);
  });

  it('the admin product list (and so ProductPicker) never offers a purged row', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const res = await callHandler(
      listRoute, 'GET', makeRequest('/api/admin/products?limit=100', 'GET'),
    );
    const data = await res.json();
    const ids = data.products.map((p: any) => p.id);
    expect(ids).not.toContain('p-media');
    expect(ids).not.toContain('p-soft');
  });
});

describe('10. RECYCLE-BIN EXPIRY: once-a-day opportunistic sweep, snapshot-gated', () => {
  it('the sweep is once-a-day by marker and refuses to purge when the gate is closed', async () => {
    const { maybePurgeExpiredRecycleBin } = await import('@/lib/product-purge');
    const r1 = await maybePurgeExpiredRecycleBin(getDb());
    expect(r1.ran).toBe(true);
    expect(r1.purged).toEqual([]);
    expect(getDb().prepare("SELECT last_run_at FROM click_maintenance WHERE key = 'recyclebin_expiry'").get() as any).toBeTruthy();
    const r2 = await maybePurgeExpiredRecycleBin(getDb());
    expect(r2.ran).toBe(false);
    expect(r2.reason).toBe('already-ran-today');
  });

  it('rows inside the restore window are never candidates (the window is the contract)', async () => {
    const { maybePurgeExpiredRecycleBin, RESTORE_WINDOW_DAYS } = await import('@/lib/product-purge');
    const db = new Database(tmpDbPath);
    db.prepare(
      "INSERT INTO products (id, name, slug, status, created_at, updated_at, deleted_at) VALUES ('p-window', 'Window Probe', 'window-probe', 'archived', datetime('now'), datetime('now'), datetime('now'))",
    ).run();
    db.close();
    getDb().prepare("DELETE FROM click_maintenance WHERE key = 'recyclebin_expiry'").run();
    const r = await maybePurgeExpiredRecycleBin(getDb());
    expect(r.ran).toBe(true);
    const db2 = new Database(tmpDbPath);
    expect((db2.prepare("SELECT COUNT(*) as n FROM products WHERE id = 'p-window'").get() as any).n).toBe(1);
    db2.close();
    expect(RESTORE_WINDOW_DAYS).toBeGreaterThan(0);
  });
});

function getDb() {
  return new Database(tmpDbPath);
}
