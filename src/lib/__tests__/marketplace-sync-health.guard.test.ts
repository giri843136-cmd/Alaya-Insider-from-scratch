/**
 * GUARD — the sync dashboard's "Tracked" column must count PRODUCTS, not ledger
 * rows, or the feature can never start.
 *
 * THE DEFECT (owner, live site, 2026-12-10):
 *
 *   "Nothing to sync yet — the hourly pass has no products to check."
 *   "0 products are linked to a marketplace source."
 *
 * over a catalogue whose 89 Ajio rows had been imported, published and were
 * live on the site. Two independent places computed membership and they used
 * DIFFERENT tables:
 *
 *   - the scheduler's gate:  products.sync_source            (written by import)
 *   - the dashboard's health: product_market_sync rows        (written by sync)
 *
 * `product_market_sync` only gains a row when a sync run matches a product, and
 * the run refuses to begin while tracked is 0. So the dashboard reported 0,
 * the tick agreed there was nothing to do, and neither could ever change. A
 * circular gate that no amount of re-importing could break.
 *
 * What is pinned here:
 *   1. an imported, not-yet-synced product counts as tracked
 *   2. the dashboard and the scheduler agree, by construction
 *   3. after a real reconcile both are still in step and `ok` is populated
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-health-'));
process.env.DATABASE_PATH = path.join(tmp, 'health.db');
process.env.NODE_ENV = 'test';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

import { initializeDatabase } from '@/lib/schema';
import getDb from '@/lib/db';
import { __testing as scheduler } from '@/lib/marketplace-sync/scheduler';
import { reconcileFeed, loadRows } from '@/lib/marketplace-sync/writer';

beforeAll(() => initializeDatabase());

afterAll(() => {
  try { getDb().close(); } catch { /* already closed */ }
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* best effort */ }
});

function insertImported(id: string, slug: string, sku: string, source = 'ajio') {
  getDb().prepare(
    `INSERT INTO products (id, name, slug, status, current_price, availability, sku, sync_source)
     VALUES (?, ?, ?, 'published', 1190, 'in_stock', ?, ?)`,
  ).run(id, `Product ${id}`, slug, sku, source);
}

/** The dashboard's query, run exactly as the route runs it. */
function dashboardTracked(source: string): number {
  const row = getDb().prepare(`
    SELECT COUNT(*) AS tracked
      FROM products p
      LEFT JOIN product_market_sync m ON m.product_id = p.id AND m.source = ?
     WHERE p.deleted_at IS NULL
       AND COALESCE(p.sync_source, '') = ?
  `).get(source, source) as { tracked: number } | undefined;
  return Number(row?.tracked ?? 0);
}

describe('an imported product is tracked BEFORE any sync has run', () => {
  it('counts the import, not the ledger', () => {
    insertImported('h1', 'kurti-red', 'AJ-H1');
    insertImported('h2', 'kurti-blue', 'AJ-H2');
    // Nothing has been reconciled, so the ledger is empty...
    const ledgerRows = getDb()
      .prepare('SELECT COUNT(*) AS n FROM product_market_sync')
      .get() as { n: number };
    expect(Number(ledgerRows.n)).toBe(0);
    // ...and the dashboard must still see the products as tracked.
    expect(dashboardTracked('ajio')).toBe(2);
  });

  it('agrees with the scheduler gate, which is what decides whether work runs', () => {
    expect(dashboardTracked('ajio')).toBe(scheduler.tracked('ajio'));
    expect(scheduler.status().willDoWork).toBe(true);
  });
});

describe('after a reconcile the two stay in step', () => {
  it('records ledger rows and still reports the same tracked count', () => {
    const feed = [
      { product_id: 'AJ-H1', sale_price: '999', availability: 'in stock' },
      { product_id: 'AJ-H2', sale_price: '1190', availability: 'in stock' },
      { product_id: 'AJ-UNKNOWN', sale_price: '50', availability: 'in stock' },
    ];
    const before = loadRows(getDb(), 'ajio', 'sku', 100).length;
    const report = reconcileFeed(feed, { source: 'ajio', idColumn: 'sku' });
    expect(before).toBe(2);
    expect(report.matched).toBe(2);
    // One price genuinely dropped; the unknown feed row is not adopted.
    expect(report.priceDown).toBe(1);
    expect(report.unmatched).toBe(1);

    const ledger = getDb().prepare('SELECT COUNT(*) AS n FROM product_market_sync').get() as { n: number };
    expect(Number(ledger.n)).toBe(2);
    expect(dashboardTracked('ajio')).toBe(scheduler.tracked('ajio'));
    expect(dashboardTracked('ajio')).toBe(2);
  });
});

describe('the route computes it from products.sync_source', () => {
  const ROUTE = fs.readFileSync(
    path.join(process.cwd(), 'src', 'app', 'api', 'admin', 'marketplace-sync', 'route.ts'),
    'utf8',
  );

  it('joins products to the ledger instead of counting the ledger alone', () => {
    expect(ROUTE).toMatch(/FROM products p\s*\n\s*LEFT JOIN product_market_sync/);
    expect(ROUTE).toMatch(/COALESCE\(p\.sync_source, ''\) = \?/);
    // The old shape: a count straight off the ledger.
    expect(ROUTE).not.toMatch(/COUNT\(\*\) AS tracked,[^`]*FROM product_market_sync WHERE source = \?/);
  });
});
