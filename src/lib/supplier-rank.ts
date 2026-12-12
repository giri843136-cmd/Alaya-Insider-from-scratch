/**
 * WHAT ACTUALLY SELLS (owner, 2026-12-04: "keep products which has good ratings
 * reviews or in trending unique. basically keep products which make me money
 * and remove unnecessary products").
 *
 * Two facts shaped this module:
 *
 *   1. There are NO ratings to rank by. The catalogue's `rating` and
 *      `review_count` columns are empty for every imported product, and ChicMe
 *      publishes neither stars nor review counts on its product JSON or pages.
 *      Inventing them is the one thing that is never allowed here.
 *   2. There IS a real demand signal: the supplier ranks its own products in
 *      public collections ("Best Sellers", "Best seller-Trending", VIP/email
 *      best-seller rails, seasonal best-seller sets). That ranking is the
 *      supplier's own evidence about what people buy, refreshed continuously.
 *
 * So the curation ranks on that, and stores it as `supplier_signals` — one row
 * per product per rail, with its position. Percentile rather than raw position,
 * because #3 in a 113-product rail is a much stronger signal than #3 in a
 * 650-product one.
 *
 * Rails are DISCOVERED, not hard-coded: collection names churn ("Best Sellers-3",
 * "Best Sellers-Fall"), and a list that has to be updated by hand rots. The
 * discovery step reads the supplier's public collection index and keeps the ones
 * whose title says best seller / trending / new arrival.
 */
import { getDb } from '@/lib/db';
import { supplierProductUrl } from '@/lib/gallery-intake';

const STOREFRONT = 'https://www.chicme.com';
const RAIL_PATTERN = /best\s*-?\s*sell|trending|new\s*arrival|hot\s*sale|weekly\s*best/i;
/** A rail bigger than this is a catalogue section, not a ranking. */
const MAX_RAIL_SIZE = 500;
const MAX_RAILS = 6;
const PAGE_SIZE = 250;
const MAX_PAGES = 3;
const TIMEOUT_MS = 15000;

export type FetchLike = (url: string, init?: any) => Promise<Response>;

const HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'en-GB,en;q=0.9',
  From: 'ops@alayainsider.com',
};

export type Rail = { handle: string; title: string; count: number };

export type RankReport = {
  syncedAt: string;
  rails: Array<{ handle: string; title: string; products: number; matched: number; error?: string }>;
  matched: number;
  totalRows: number;
};

/** The supplier's own collection index, filtered to the ones that rank demand. */
export async function discoverRails(deps: { fetchImpl?: FetchLike } = {}): Promise<Rail[]> {
  const fetchImpl: FetchLike = deps.fetchImpl ?? ((u, init) => fetch(u, init));
  const response = await fetchImpl(`${STOREFRONT}/collections.json?limit=250`, {
    headers: HEADERS,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`the supplier's collection index answered HTTP ${response.status}`);
  const json: any = await response.json();
  const collections: any[] = Array.isArray(json?.collections) ? json.collections : [];
  return collections
    .filter((c) => c && typeof c.handle === 'string' && RAIL_PATTERN.test(String(c.title || c.handle)))
    .map((c) => ({ handle: c.handle, title: String(c.title || c.handle), count: Number(c.products_count) || 0 }))
    // The biggest ranking rail first; a "trending" stub of 6 products is noise.
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_RAILS);
}

/** Product handles in the order the supplier lists them. */
export async function railHandles(
  rail: Rail,
  deps: { fetchImpl?: FetchLike } = {},
): Promise<string[]> {
  const fetchImpl: FetchLike = deps.fetchImpl ?? ((u, init) => fetch(u, init));
  const out: string[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const response = await fetchImpl(
      `${STOREFRONT}/collections/${encodeURIComponent(rail.handle)}/products.json?limit=${PAGE_SIZE}&page=${page}`,
      { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) },
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const json: any = await response.json();
    const products: any[] = Array.isArray(json?.products) ? json.products : [];
    for (const product of products) {
      if (product && typeof product.handle === 'string') out.push(product.handle);
    }
    if (products.length < PAGE_SIZE) break;
  }
  return out.slice(0, MAX_RAIL_SIZE);
}

/** The supplier handle behind a catalogue row, via the deeplink it already stores. */
export function handleForAffiliateUrl(affiliateUrl: string | null | undefined): string | null {
  const url = supplierProductUrl(affiliateUrl);
  if (!url) return null;
  const match = /^\/products\/([A-Za-z0-9][A-Za-z0-9-]*)$/.exec(url.pathname);
  return match ? match[1] : null;
}

/**
 * Read every ranking rail, match them against the catalogue and replace the
 * stored signals. Idempotent: a second run rewrites the same table rather than
 * appending, so the panel never accumulates yesterday's ranks.
 */
export async function syncSupplierRanks(deps: { fetchImpl?: FetchLike } = {}): Promise<RankReport> {
  const db = getDb();
  const rails = await discoverRails(deps);
  if (!rails.length) throw new Error('the supplier publishes no ranking collections right now');

  const rows = db.prepare('SELECT id, global_affiliate_url FROM products').all() as Array<{
    id: string;
    global_affiliate_url: string | null;
  }>;
  const byHandle = new Map<string, string>();
  for (const row of rows) {
    const handle = handleForAffiliateUrl(row.global_affiliate_url);
    if (handle) byHandle.set(handle.toLowerCase(), row.id);
  }

  const report: RankReport = { syncedAt: new Date().toISOString(), rails: [], matched: 0, totalRows: 0 };
  const signals: Array<{ product_id: string; rail: string; rank: number }> = [];

  for (const rail of rails) {
    try {
      const handles = await railHandles(rail, deps);
      let matched = 0;
      handles.forEach((handle, index) => {
        const id = byHandle.get(handle.toLowerCase());
        if (!id) return;
        matched += 1;
        signals.push({ product_id: id, rail: rail.handle, rank: index + 1 });
      });
      report.rails.push({ handle: rail.handle, title: rail.title, products: handles.length, matched });
    } catch (error: any) {
      // One rail failing must not lose the others — they are separate requests.
      report.rails.push({
        handle: rail.handle,
        title: rail.title,
        products: 0,
        matched: 0,
        error: String(error?.message ?? error).slice(0, 120),
      });
    }
  }

  const write = db.transaction(() => {
    db.prepare('DELETE FROM supplier_signals').run();
    const insert = db.prepare(
      'INSERT OR REPLACE INTO supplier_signals (product_id, rail, rank, synced_at) VALUES (?, ?, ?, datetime(\'now\'))',
    );
    for (const signal of signals) insert.run(signal.product_id, signal.rail, signal.rank);
  });
  write();

  report.matched = new Set(signals.map((s) => s.product_id)).size;
  report.totalRows = signals.length;
  return report;
}

export type StoredSignal = { product_id: string; rail: string; rank: number; synced_at: string };

export function storedSignals(): StoredSignal[] {
  return getDb().prepare('SELECT product_id, rail, rank, synced_at FROM supplier_signals').all() as StoredSignal[];
}
