/**
 * MARKETPLACE SYNC — the Amazon leg.
 *
 * Amazon already has a refresh loop (`/api/cron/amazon-prices`, Creators API);
 * what it did NOT do is tell the storefront anything. It wrote `amazon_price_cache`
 * and stopped, so an Amazon product that sold out kept a buy button and a page
 * that said nothing. The owner's rule (2026-12-10) is that a marketplace change
 * shows up on the site, and "any marketplace" includes this one.
 *
 * This module reads the cache the refresh loop maintains — no second network
 * call, no second source of truth — and writes the one fact the page needs
 * through the SAME writer as every other source:
 *
 *   cache: ok + available  → availability 'in_stock'
 *   cache: ok + not avail. → availability 'out_of_stock'
 *   cache: missing/expired → nothing at all (unknown is not "out of stock")
 *
 * Prices are not promoted from Amazon on purpose. The site publishes no prices,
 * and the Amazon cache already exists for internal display elsewhere; copying it
 * into `products.current_price` would create a number that two loops disagree
 * about. Availability is the fact this page was missing.
 */
import { productIndiaAsin } from '../amazon-price';
import getDb from '../db';
import { reconcilAvailability } from './availability';
import type { SyncReport } from './plan';
import { emptyReport } from './plan';

export const AMAZON_SOURCE = 'amazon';

type CacheRow = { asin: string; ok: number; payload: string; fetched_at: string };

/** Availability out of a cached Creators response. `null` = we were not told. */
export function availabilityFromCacheRow(row: CacheRow): boolean | null {
  if (row.ok !== 1) return null;
  try {
    const payload = JSON.parse(row.payload) as { available?: unknown; price?: unknown };
    if (typeof payload.available === 'boolean') {
      // A cache row that says "available" but carries no price is Amazon telling
      // us the item has no live offer — Creators returns the item, not an offer.
      if (payload.available && (payload.price === null || payload.price === undefined)) return false;
      return payload.available;
    }
    return payload.price === null || payload.price === undefined ? false : true;
  } catch {
    return null;
  }
}

/**
 * Reconcile `products.availability` for Amazon-linked rows against the cache.
 *
 * Only rows whose buy link is an Amazon ASIN are considered, and only when the
 * cache row exists. Written as one pass over the cache so a 300-ASIN refresh is
 * 300 indexed reads, not 300 scans.
 */
export function reconcileAmazonAvailability(options: { dryRun?: boolean } = {}): SyncReport {
  const db = getDb();
  const report = emptyReport(AMAZON_SOURCE);

  let rows: Array<{ id: string; slug: string; name: string; asin: string; availability: string }> = [];
  try {
    // Use the same identifiers as the India price refresh. ASIN is an import
    // field, while the catalogue stores the resolved affiliate URL.
    const candidates = db.prepare(`
      SELECT id, slug, name, india_affiliate_url, affiliate_url,
             COALESCE(availability, '') AS availability
        FROM products
       WHERE deleted_at IS NULL
         AND (india_affiliate_url LIKE '%amazon.in/%' OR affiliate_url LIKE '%amazon.in/%')
    `).iterate() as Iterable<Omit<typeof rows[number], 'asin'> & {india_affiliate_url:string; affiliate_url:string}>;
    for (const row of candidates) {
      try {
        const host = new URL(row.india_affiliate_url || row.affiliate_url).hostname;
        if (host !== 'amazon.in' && !host.endsWith('.amazon.in')) continue;
      } catch { continue; }
      const asin = productIndiaAsin(row);
      if (asin) rows.push({ ...row, asin });
    }
  } catch {
    report.errors.push('products table is not readable yet');
    return report;
  }

  const cache = new Map<string, CacheRow>();
  try {
    const cached = db.prepare(
      "SELECT asin, ok, payload, fetched_at FROM amazon_price_cache WHERE store = 'in'",
    ).all() as CacheRow[];
    for (const row of cached) cache.set(row.asin, row);
  } catch {
    // No cache table yet (nothing has ever been refreshed). Nothing to say.
    return report;
  }

  report.read = cache.size;
  const apply = db.prepare('UPDATE products SET availability = ? WHERE id = ?');

  const writes: Array<[string, string]> = [];
  const staleAfterMs = 7 * 24 * 3_600_000;
  for (const row of rows) {
    const cached = cache.get(row.asin);
    if (!cached) { report.untouched += 1; continue; }
    report.matched += 1;
    // A cache row older than a week proves nothing about today: drop the
    // verdict instead of leaving a stale in_stock/out_of_stock on the page.
    if (cached.fetched_at && Date.now() - Date.parse(cached.fetched_at) > staleAfterMs) {
      if (row.availability) writes.push(['', row.id]);
      report.untouched += 1;
      continue;
    }

    const available = availabilityFromCacheRow(cached);
    if (available === null) { report.untouched += 1; continue; }

    const next = reconcilAvailability(available);
    if (next === row.availability) { report.unchanged += 1; continue; }

    if (next === 'out_of_stock') {
      report.outOfStock += 1;
      report.outOfStockList.push({ slug: row.slug, name: row.name });
    } else if (row.availability === 'out_of_stock') {
      report.backInStock += 1;
    } else {
      report.unchanged += 1;
    }
    writes.push([next, row.id]);
  }

  if (!options.dryRun && writes.length) {
    try {
      db.transaction((list: Array<[string, string]>) => {
        for (const [next, id] of list) apply.run(next, id);
      })(writes);
    } catch (err) {
      report.errors.push(`write failed: ${(err as Error).message}`);
    }
  }

  return report;
}
