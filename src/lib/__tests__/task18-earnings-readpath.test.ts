/**
 * TASK 18 unit 2 — the READ path (owner ruling 2026-09-23: "give me the read
 * path: the exact admin screen where I see what is earning, usable by a
 * person, not a log file").
 *
 * Unit 1 made the click land (commit bf2fc2c). This unit makes it ANSWER the
 * owner's four decision questions, which today are answered NOWHERE:
 *   1. which PRODUCT earns            → 30-day clicks per product, store split
 *   2. which PAGE earns               → clicks per source_page
 *   3. which TIME OF DAY earns        → clicks per hour (UTC — SQLite
 *                                       datetime('now') stores UTC)
 *   4. which STORE/DEVICE earns       → per-store + per-device splits
 * (which REFERRER earns is NOT implemented and NOT faked: the referrer
 * column is never populated — a proposed payload change waits on the
 * owner's privacy-policy ruling.)
 *
 * Guarded on BOTH ends: the analytics API must return an `earning` block
 * (allow-listed: no price/rating/review fields anywhere in it), and the
 * admin analytics SCREEN must render it for a human — asserted on the page
 * source the same way other render guards work.
 */
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/task18-earnings-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';
process.env.DATABASE_PATH = tmpDbPath;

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

jest.mock('@/lib/geo', () => ({
  resolveVisitorStore: () => ({ store: 'in', country: 'IN', method: 'test-header' }),
}));

require('@/lib/schema').initializeDatabase();

function db() {
  return (require('@/lib/db')).default();
}

// Fixture: two products, clicks spread over pages/hours/devices/stores.
// Inserted BEFORE the clicks route is required (seedDemoData early-returns
// on a non-empty products table).
db().prepare(`INSERT OR IGNORE INTO products (id, name, slug, status) VALUES ('ep-1', 'Earns A Lot', 'earns-a-lot', 'published')`).run();
db().prepare(`INSERT OR IGNORE INTO products (id, name, slug, status) VALUES ('ep-2', 'Earns A Little', 'earns-a-little', 'published')`).run();

const route = require('@/app/api/clicks/route');

function stubReq(json: any, ua = 'jest-agent/1.0') {
  return { headers: { get: (_k: string) => ua }, json: async () => json };
}

async function seedClicks() {
  // 7 clicks for ep-1 (5 global / 2 india), 2 for ep-2 — via the REAL POST
  // writer (writer→reader integration). Unit-3 shape rules: every source
  // page must EXIST, so the test seeds the servable pages first, and the
  // old anonymous no-target event is gone (now a counted rejection).
  const d = db();
  d.prepare(`INSERT OR IGNORE INTO comparisons (id, title, slug, status) VALUES ('cmp-earn', 'Earns Comparison', 'earns-a-lot-vs-x', 'published')`).run();
  d.prepare(`INSERT OR IGNORE INTO articles (id, title, slug, status) VALUES ('art-earn', 'Earns Article', 'some-guide', 'published')`).run();
  // Distinct client identities so the per-client rate limit never throttles seeding.
  let n = 0;
  const post = (body: any, ua: string) => route.POST(stubReq(body, ua));
  for (let i = 0; i < 5; i++) await post({ product_id: 'ep-1', destination_type: 'global', store: 'us', source_page: '/product/earns-a-lot' }, `seed-a-${n++}/1.0`);
  for (let i = 0; i < 2; i++) await post({ product_id: 'ep-1', destination_type: 'india', store: 'in', source_page: '/compare/earns-a-lot-vs-x' }, `seed-b-${n++}/1.0`);
  await post({ product_id: 'ep-2', destination_type: 'global', store: 'us', source_page: '/product/earns-a-little' }, 'mobile-agent/2.0');
  await post({ product_id: 'ep-2', destination_type: 'india', store: 'in', source_page: '/journal/some-guide' }, 'seed-c/1.0');
}

describe('TASK 18 read path: the analytics API answers "what is earning"', () => {
  let adminToken = '';

  beforeAll(async () => {
    const { seedRoles, seedAdmin } = require('@/lib/schema');
    seedRoles();
    seedAdmin();
    const d = new Database(tmpDbPath);
    // Backdate the watermark: seedAdmin() writes updated_at = now, which would
    // invalidate a token signed in the same second (TASK 30 semantics).
    d.prepare(`UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'`).run();
    const adminUser = d.prepare(`SELECT id, email FROM users WHERE username = 'admin'`).get() as any;
    d.close();
    adminToken = jwt.sign({ id: adminUser.id, email: adminUser.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' });
    await seedClicks();
  });

  it('GET /api/analytics: 401 unauthenticated (the earning data is admin-only)', async () => {
    const { GET } = await import('@/app/api/analytics/route');
    holder.auth = null;
    expect((await (GET as any)()).status).toBe(401);
  });

  it('GET /api/analytics: earning block answers product / page / hour / store / device — and nothing else about a visitor', async () => {
    const { GET } = await import('@/app/api/analytics/route');
    holder.auth = `Bearer ${adminToken}`;
    const res = (await (GET as any)());
    expect(res.status).toBe(200);
    const body = await res.json();
    const e = body.earning;
    expect(e).toBeTruthy();

    // 1. which PRODUCT earns (30-day window, per-destination split)
    const top = e.topProducts30d.find((p: any) => p.slug === 'earns-a-lot');
    expect(top).toBeTruthy();
    expect(top.clicks).toBe(7);
    expect(top.global_clicks).toBe(5);
    expect(top.india_clicks).toBe(2);
    expect(e.topProducts30d[0].slug).toBe('earns-a-lot'); // ranked by clicks

    // 2. which PAGE earns
    const pages = Object.fromEntries(e.bySourcePage.map((r: any) => [r.source_page, r.clicks]));
    expect(pages['/product/earns-a-lot']).toBe(5);
    expect(pages['/product/earns-a-little']).toBe(1);

    // 3. which TIME OF DAY earns (UTC buckets, 0-23 present as rows)
    expect(Array.isArray(e.byHourUtc)).toBe(true);
    const totalInHours = e.byHourUtc.reduce((s: number, r: any) => s + r.clicks, 0);
    expect(totalInHours).toBe(9); // every landed click lands in exactly one hour bucket
    for (const r of e.byHourUtc) {
      expect(Number.isInteger(r.hour)).toBe(true);
      expect(r.hour).toBeGreaterThanOrEqual(0);
      expect(r.hour).toBeLessThanOrEqual(23);
    }

    // 4. which STORE / DEVICE earns
    const stores = Object.fromEntries(e.byStore.map((r: any) => [r.store, r.clicks]));
    expect(stores['us']).toBe(6); // 5 + ep-2 global
    expect(stores['in']).toBe(3); // 2 + ep-2 india (9 events total)
    const devices = Object.fromEntries(e.byDevice.map((r: any) => [r.device, r.clicks]));
    expect(devices.desktop).toBe(8); // all but the ep-2 global click (mobile UA)
    expect(devices.mobile).toBe(1);

    // ALLOW-LIST: no Amazon-derived or visitor-identifying field may appear
    // anywhere in the earning block (rows are aggregates, not rows-with-PII).
    const banned = /price|rating|review|star|coupon|deal|ip|email|fingerprint|visitor|session|cookie/i;
    for (const group of ['topProducts30d', 'bySourcePage', 'byHourUtc', 'byStore', 'byDevice']) {
      for (const row of e[group]) {
        for (const key of Object.keys(row)) expect(banned.test(key)).toBe(false);
      }
    }
  });

  it('the admin twin /api/admin/analytics exposes the same earning block', async () => {
    const { GET } = await import('@/app/api/admin/analytics/route');
    holder.auth = `Bearer ${adminToken}`;
    const res = (await (GET as any)());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.earning.topProducts30d.length).toBeGreaterThan(0);
    expect(body.topProducts.find((p:any)=>p.slug==='earns-a-lot')).toMatchObject({id:'ep-1'});
  });

  it('counts published descendant products once under their real department', async () => {
    const d=db();
    d.prepare("INSERT INTO categories(id,name,slug,parent_id) VALUES ('test-dept','Test department','test-dept',NULL),('test-child','Test category','test-child','test-dept')").run();
    d.prepare("UPDATE products SET category_id='test-child' WHERE id='ep-1'").run();
    d.prepare("UPDATE products SET category_id='test-dept',subcategory_id='test-child' WHERE id='ep-2'").run();
    d.prepare("INSERT INTO products(id,name,slug,category_id,status) VALUES ('test-draft','Draft','test-draft','test-child','draft')").run();
    const { GET }=await import('@/app/api/admin/analytics/route');
    holder.auth=`Bearer ${adminToken}`;
    const response=await GET();
    expect(response.status).toBe(200);
    expect((await response.json()).topCategories.find((x:any)=>x.slug==='test-dept')).toMatchObject({product_count:2});
  });
});

describe('TASK 18 read path: the admin SCREEN renders it for a human', () => {
  const fs = require('fs');
  const path = require('path');
  const src = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'src', 'app', 'admin', 'analytics', 'page.tsx'), 'utf8');

  it('/admin/analytics renders the "What is earning" panel (person-usable, not a log file)', () => {
    expect(src).toContain("What's earning");
    // All four questions visibly answered on screen:
    expect(src).toContain('earning.topProducts30d'); // which product
    expect(src).toContain('earning.bySourcePage');   // which page
    expect(src).toContain('earning.byHourUtc');      // which time of day
    expect(src).toContain('earning.byDevice');       // which device
  });

  it('the screen never renders price/rating/review columns (allow-list all the way to the pixels)', () => {
    expect(src).not.toMatch(/current_price|rating|review_count/);
  });
});
