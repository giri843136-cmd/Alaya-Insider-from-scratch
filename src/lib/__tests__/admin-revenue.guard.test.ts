/**
 * TASK 24 — REVENUE REPORT.
 *
 * The report's job is to be TRUE, not encouraging. These tests pin the three
 * ways a click report lies:
 *
 *   1. WRONG DAY. Timestamps are stored UTC; the owner reads IST. A click at
 *      20:00Z on the 20th is 01:30 IST on the 21st. Bucketing that into the
 *      20th is a silent off-by-one every single evening.
 *   2. INVENTED MONEY. There is no commission feed. The payload must carry
 *      `earnings.available === false` with its reason, and the page must render
 *      that reason — not a ₹0 that reads as "no sales".
 *   3. LOST HISTORY. A purged product still has clicks. Dropping them from the
 *      per-product table makes the table disagree with the totals above it.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

function setup() {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-revenue-')), 'alaya.db');
  process.env.DATABASE_PATH = file;
  process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
  process.env.NODE_ENV = 'test';
  process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';
  jest.resetModules();
  require('@/lib/db-path').resetDbLocationCache?.();
  const db = require('@/lib/db').default();
  require('@/lib/schema').initializeDatabase();
  const lib = require('@/lib/admin-revenue');
  return { file, db, lib };
}

const IST_OFFSET_MS = 330 * 60_000;

/** Format a UTC SQLite datetime string (`YYYY-MM-DD HH:MM:SS`) safely inside the 30-day window. */
function utcAtDaysAgo(daysAgo: number, hour = 10, minute = 0, anchor: Date = new Date()): string {
  const d = new Date(
    Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), anchor.getUTCDate() - daysAgo, hour, minute, 0),
  );
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

/** Expected IST calendar day (`YYYY-MM-DD`) matching SQLite `strftime('%Y-%m-%d', col, '+330 minutes')`. */
function expectedIstDay(utcSqlTimestamp: string): string {
  const utcMs = Date.parse(`${utcSqlTimestamp.replace(' ', 'T')}Z`);
  return new Date(utcMs + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function insertAffiliate(db: any, id: string, when: string, productId: string | null = null, dest = 'global') {
  db.prepare(
    `INSERT INTO affiliate_clicks (id, link_id, product_id, destination_type, clicked_at) VALUES (?, NULL, ?, ?, ?)`,
  ).run(id, productId, dest, when);
}

function insertAmazon(db: any, id: string, when: string, productId: string | null = null, store = 'amazon') {
  db.prepare('INSERT INTO amazon_clicks (id, product_id, store, created_at) VALUES (?, ?, ?, ?)').run(
    id,
    productId,
    store,
    when,
  );
}

describe('admin revenue report', () => {
  it('buckets by IST day, not UTC day', () => {
    const { db, lib } = setup();
    const anchor = new Date();
    const lateUtc = utcAtDaysAgo(4, 20, 0, anchor);
    const eveningUtc = utcAtDaysAgo(4, 18, 0, anchor);
    const istNextDay = expectedIstDay(lateUtc);
    const istSameDay = expectedIstDay(eveningUtc);
    const istPriorDay = expectedIstDay(utcAtDaysAgo(5, 18, 0, anchor));

    // 20:00Z is 01:30 IST the next calendar day → belongs to istNextDay.
    insertAffiliate(db, 'c1', lateUtc);
    // 18:00Z is 23:30 IST the same calendar day → belongs to istSameDay.
    insertAffiliate(db, 'c2', eveningUtc);

    const summary = lib.revenueSummary(3650);
    const byDay = new Map(summary.byDay.map((d: any) => [d.day, d.total]));
    expect(istNextDay).not.toBe(istSameDay);
    expect(byDay.get(istNextDay)).toBe(1);
    expect(byDay.get(istSameDay)).toBe(1);
    // and no UTC-day bucket sneaks in
    expect(byDay.get(istPriorDay)).toBeUndefined();
  });

  it('never publishes an earnings figure, and says why', () => {
    const { db, lib } = setup();
    insertAffiliate(db, 'c1', utcAtDaysAgo(4, 10, 0));
    const summary = lib.revenueSummary(30);
    expect(summary.earnings.available).toBe(false);
    expect(summary.earnings.reason).toMatch(/records clicks, not sales/i);
    expect(summary.earnings.reason).toMatch(/will not estimate a conversion rate/i);
    // There is no revenue field to misread, by construction.
    expect(Object.keys(summary.earnings).sort()).toEqual(['available', 'reason']);
  });

  it('counts the real outbound events only and computes the refusal rate over actual attempts', () => {
    const { db, lib } = setup();
    const anchor = new Date();
    insertAffiliate(db, 'c1', utcAtDaysAgo(4, 10, 0, anchor));
    insertAffiliate(db, 'c2', utcAtDaysAgo(4, 11, 0, anchor));
    insertAmazon(db, 'a1', utcAtDaysAgo(4, 10, 0, anchor));
    insertAmazon(db, 'orphan-mirror', utcAtDaysAgo(5, 12, 0, anchor));
    db.prepare(`INSERT INTO click_rejections (id, reason, client_hash) VALUES ('r1','unknown-product','h')`).run();

    const summary = lib.revenueSummary(3650);
    expect(summary.totals).toMatchObject({ affiliate: 2, amazon: 2, all: 2, rejected: 1 });
    // One refusal plus two canonical records = three attempts. Mirror rows never add attempts.
    expect(summary.totals.rejectionRate).toBeCloseTo(1 / 3, 5);
    expect(summary.byDay.reduce((sum: number, day: any) => sum + day.total, 0)).toBe(2);
    expect(lib.clicksLastWeek()).toBe(2);
    expect(summary.rejections).toEqual([{ reason: 'unknown-product', count: 1 }]);
  });

  it('reports purged clicks as a tombstoned total, never as per-product rows', () => {
    const { db, lib } = setup();
    // The purge path (product-purge.ts) deletes the click rows and keeps an
    // aggregate in the tombstone — reproduce exactly that end state.
    db.prepare(
      `INSERT INTO purged_products (product_id, slug, purged_at, clicks) VALUES ('p-gone','le-creuset-mug', ?, 7)`,
    ).run(utcAtDaysAgo(20, 0, 0));

    const summary = lib.revenueSummary(3650);
    expect(summary.purged).toMatchObject({ products: 1, clicks: 7 });
    expect(summary.purged.note).toMatch(/NOT added to the totals above/i);
    // They are outside the window and outside the per-product table…
    expect(summary.totals.all).toBe(0);
    expect(summary.topProducts).toEqual([]);
  });

  it('labels a live product by name and links its slug', () => {
    const { db, lib } = setup();
    db.prepare(`INSERT INTO products (id, name, slug, status) VALUES ('p1','Kenhao 67W Charger','kenhao-67w','published')`).run();
    insertAffiliate(db, 'c-p1', utcAtDaysAgo(4, 10, 0), 'p1');
    insertAmazon(db, 'a1', utcAtDaysAgo(4, 10, 0), 'p1');
    const row = lib.revenueSummary(3650).topProducts.find((p: any) => p.productId === 'p1');
    expect(row).toMatchObject({ label: 'Kenhao 67W Charger', slug: 'kenhao-67w', purged: false, amazon: 1, total: 1 });
  });

  it('reconciles every accepted click across top products, remaining products and unattributed rows', () => {
    const { db, lib } = setup();
    const anchor = new Date();
    for (let i = 1; i <= 13; i += 1) {
      const id = `p${i}`;
      db.prepare('INSERT INTO products (id, name, slug, status) VALUES (?, ?, ?, ?)').run(
        id, `Product ${i}`, `product-${i}`, 'published',
      );
      insertAffiliate(db, `affiliate-${i}`, utcAtDaysAgo(4, 10, 0, anchor), id);
    }
    insertAmazon(db, 'amazon-product-1', utcAtDaysAgo(4, 12, 0, anchor), 'p1', 'amazon-in');
    insertAffiliate(db, 'unattributed-affiliate', utcAtDaysAgo(4, 13, 0, anchor), null);
    insertAmazon(db, 'unattributed-amazon', utcAtDaysAgo(4, 14, 0, anchor), null, 'amazon-in');

    const summary = lib.revenueSummary(90);
    expect(summary.totals).toMatchObject({ affiliate: 14, amazon: 2, all: 14 });
    expect(summary.topProducts).toHaveLength(12);
    expect(summary.otherProducts).toEqual({ products: 1, affiliate: 1, amazon: 0, total: 1 });
    expect(summary.unattributed).toEqual({ affiliate: 1, amazon: 1, total: 1 });
    const detailed = summary.topProducts.reduce((sum: number, row: any) => sum + row.total, 0);
    expect(detailed + summary.otherProducts.total + summary.unattributed.total).toBe(summary.totals.all);
    expect(summary.byDestination.reduce((sum: number, row: any) => sum + row.clicks, 0)).toBe(14);
    expect(summary.regionalLogByStore).toContainEqual({ store: 'amazon-in', records: 2 });
  });

  it('does not link unpublished products from the admin click report', () => {
    const { db, lib } = setup();
    db.prepare('INSERT INTO products (id, name, slug, status) VALUES (?, ?, ?, ?)').run(
      'draft-1', 'Private Draft', 'private-draft', 'draft',
    );
    insertAffiliate(db, 'draft-click', utcAtDaysAgo(4, 10, 0), 'draft-1');

    const row = lib.revenueSummary(30).topProducts[0];
    expect(row).toMatchObject({
      label: '(unpublished product: Private Draft)',
      slug: null,
      purged: false,
      total: 1,
    });
  });

  it('treats a junk window as the default 30 days instead of clamping silently', () => {
    const { lib } = setup();
    expect(lib.normalizeWindow('7')).toBe(7);
    expect(lib.normalizeWindow('90')).toBe(90);
    expect(lib.normalizeWindow('3650')).toBe(30);
    expect(lib.normalizeWindow('abc')).toBe(30);
    expect(lib.normalizeWindow('7days')).toBe(30);
    expect(lib.normalizeWindow(null)).toBe(30);
    expect(lib.REVENUE_WINDOWS).toEqual([7, 30, 90]);
  });

  it('an empty database reports zeros — and still states the earnings gap', () => {
    const { lib } = setup();
    const summary = lib.revenueSummary(30);
    expect(summary.totals).toEqual({ affiliate: 0, amazon: 0, all: 0, rejected: 0, rejectionRate: null });
    expect(summary.byDay).toEqual([]);
    expect(summary.topProducts).toEqual([]);
    expect(summary.error).toBeUndefined();
    expect(summary.earnings.available).toBe(false);
  });

  it('the page renders the honesty statement and the IST framing (static markup)', () => {
    const page = fs.readFileSync(path.join(process.cwd(), 'src/app/admin/revenue/page.tsx'), 'utf8');
    // The panel is above the numbers in source order.
    expect(page.indexOf('Earnings are not measurable')).toBeLessThan(page.indexOf('Outbound clicks'));
    expect(page).toContain('summary.earnings.reason');
    expect(page).toContain('Bucketed in India Standard Time');
    expect(page).toContain('href={`/product/${p.slug}`}');
    expect(page).not.toContain('href={`/products/${p.slug}`}');
    expect(page).toMatch(/India Standard Time/);
    // No fabricated currency formatting anywhere in the report.
    expect(page).not.toMatch(/₹\s*\{/);
    expect(page).not.toMatch(/toLocaleString\('en-IN',\s*\{\s*style:\s*'currency'/);

    const shell = fs.readFileSync(path.join(process.cwd(), 'src/components/admin/AdminShell.tsx'), 'utf8');
    expect(shell).toContain("{ href: '/admin/revenue'");
  });

  it('a failed read is an error, not a quiet week', () => {
    const { lib } = setup();
    // Force the failure path by pointing the module at a table-less file.
    jest.resetModules();
    process.env.DATABASE_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-broken-')), 'missing.db');
    require('@/lib/db-path').resetDbLocationCache?.();
    const broken = require('@/lib/admin-revenue');
    const summary = broken.revenueSummary(30);
    expect(summary.error).toBeTruthy();
    expect(summary.totals.all).toBe(0);
    // The honesty statement survives a failure — it is not part of the query.
    expect(summary.earnings.available).toBe(false);
    void lib;
  });
});

describe('admin revenue page renders (real React, not a string check)', () => {
  it('renders the honesty panel, IST buckets and a refused-clicks row from real data', async () => {
    const { db } = setup();
    const anchor = new Date();
    const eveningUtc = utcAtDaysAgo(4, 18, 0, anchor);
    const lateUtc = utcAtDaysAgo(4, 20, 0, anchor);
    const istSameDay = expectedIstDay(eveningUtc);
    const istNextDay = expectedIstDay(lateUtc);

    insertAffiliate(db, 'c1', eveningUtc, null, 'amazon-in');
    insertAffiliate(db, 'c2', lateUtc, null, 'amazon-in');
    db.prepare('INSERT INTO products (id, name, slug, status) VALUES (?, ?, ?, ?)').run(
      'p-report', 'Report Test Product', 'report-test-product', 'published',
    );
    insertAffiliate(db, 'product-click', utcAtDaysAgo(4, 21, 0, anchor), 'p-report', 'global');
    insertAmazon(db, 'amazon-store-click', utcAtDaysAgo(4, 21, 30, anchor), 'p-report', 'amazon-in');
    db.prepare(`INSERT INTO click_rejections (id, reason, client_hash) VALUES ('r1','rate-limited','h')`).run();

    // Same module registry as the page (setup() reset it), and the page already
    // RETURNS an element — wrapping it in createElement would pass an element as
    // the element TYPE, which React rejects.
    const { renderToStaticMarkup } = require('react-dom/server');
    const Page = require('@/app/admin/revenue/page').default;
    const element = await Page({ searchParams: Promise.resolve({ days: '30' }) });
    const html = renderToStaticMarkup(element);

    expect(html).toContain('Earnings are not measurable on this site');
    expect(html).toContain('will not estimate a conversion rate');
    expect(html).toContain('Bucketed in India Standard Time');
    // IST split: 18:00Z → 23:30 IST on istSameDay; 20:00Z → 01:30 IST on istNextDay.
    expect(istNextDay).not.toBe(istSameDay);
    expect(html).toContain(istSameDay);
    expect(html).toContain(istNextDay);
    expect(html).toContain('rate-limited');
    expect(html).toContain('amazon-in');
    expect(html).toContain('Report Test Product');
    expect(html).toContain('href="/product/report-test-product"');
    // No currency glyph anywhere: the report has no money in it to show.
    expect(html).not.toContain('₹');
  });
});
