/**
 * MARKETPLACE SYNC — the writer.
 *
 * One shared writer for every marketplace. Adapters produce `FeedFact`s; this
 * module does the deciding and the writing, so Amazon, vCommission/Ajio and
 * whatever comes next cannot each invent their own semantics for "out of stock"
 * or their own idea of when a price became a discount.
 *
 * Two rules hold for every source:
 *
 *   1. `status` is never written here. Publication is the owner's decision and
 *      lives behind the admin gate (see docs/CURATION-AND-LINK-POLICY). A row
 *      that sells out is still published; `availability` says so and the page
 *      renders it. A row that is delisted shows `out_of_stock` and the shopper
 *      is told to look elsewhere — not silently hidden, because a 404 loses the
 *      link we were paid for and loses the reader.
 *
 *   2. Every write is journalled into `product_market_sync` with the value it
 *      replaced, so nothing on the site changes without a record of what it was.
 */
import getDb from '../db';
import {
  emptyReport, planRow, readFact,
  type FeedFact, type OurRow, type SyncPlan, type SyncReport,
} from './plan';

export type SyncOptions = {
  source: string;
  /** Hard cap on rows touched, so one bad feed cannot rewrite the catalogue. */
  limit?: number;
  /** Write nothing; return the report a real run would produce. */
  dryRun?: boolean;
  /** How the external id is stored on our rows (products.india_asin, sku, slug). */
  idColumn?: string;
  now?: () => Date;
  /** When the feed's prices were true (ISO). A replay must not make them look newer. */
  priceAsOf?: string;
};

type Db = ReturnType<typeof getDb>;

/** Our rows for one source, joined to what the ledger last saw. */
export function loadRows(db: Db, source: string, idColumn: string, limit: number): Array<OurRow & { externalId: string }> {
  const safeColumn = /^[a-z_]+$/.test(idColumn) ? idColumn : 'slug';
  const rows = db.prepare(`
    SELECT p.id, p.slug, p.name, p.current_price, p.previous_price,
           COALESCE(p.availability, '') AS availability, p.status,
           TRIM(COALESCE(p.${safeColumn}, '')) AS external_id,
           m.last_price, COALESCE(m.last_availability, '') AS last_availability
      FROM products p
      LEFT JOIN product_market_sync m ON m.product_id = p.id AND m.source = ?
     WHERE p.deleted_at IS NULL
       AND COALESCE(p.sync_source, '') = ?
       -- A product whose buy link was moved to another shop (for example from
       -- Tata CLiQ to the brand's own store) keeps its sync_source, but this
       -- feed no longer describes the price a shopper will see. Leave it alone.
       AND (
         COALESCE(p.india_affiliate_url, '') || COALESCE(p.global_affiliate_url, '') = ''
         OR INSTR(LOWER(COALESCE(p.india_affiliate_url, '') || ' ' || COALESCE(p.global_affiliate_url, '')), ?) > 0
       )
     ORDER BY p.id
     LIMIT ?
  `).all(source, source, `${source}.com`, limit) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    slug: String(r.slug),
    name: String(r.name),
    externalId: String(r.external_id ?? ''),
    currentPrice: r.current_price === null ? null : Number(r.current_price),
    previousPrice: r.previous_price === null ? null : Number(r.previous_price),
    availability: String(r.availability ?? ''),
    status: String(r.status),
    lastPrice: r.last_price === null ? null : Number(r.last_price),
    lastAvailability: String(r.last_availability ?? ''),
  }));
}

/** Index a feed by external id. Duplicates keep the FIRST row (feeds repeat). */
export function indexFacts(rows: Array<Record<string, string>>): Map<string, FeedFact> {
  const byId = new Map<string, FeedFact>();
  for (const row of rows) {
    const fact = readFact(row);
    if (!fact) continue;
    if (!byId.has(fact.externalId)) byId.set(fact.externalId, fact);
  }
  return byId;
}

/**
 * Reconcile the catalogue against one feed.
 *
 * Returns the report whether or not anything was written; `dryRun` skips only
 * the writes, so the report an operator reads before a real run is the report a
 * real run produces.
 */
export function reconcileFeed(
  feedRows: Array<Record<string, string>>,
  options: SyncOptions,
): SyncReport {
  const db = getDb();
  const { source, limit = 2000, dryRun = false, idColumn = 'sku' } = options;
  const nowIso = (options.now ?? (() => new Date()))().toISOString();
  const priceAsOf = options.priceAsOf ?? nowIso;
  const report = emptyReport(source);

  report.read = feedRows.length;
  const facts = indexFacts(feedRows);
  const ours = loadRows(db, source, idColumn, limit);

  const writeRow = db.prepare(`
    UPDATE products
       SET current_price = ?, previous_price = ?, availability = ?, price_updated_at = ?,
           currency = CASE WHEN ?<>'' THEN ? ELSE currency END
     WHERE id = ?
  `);
  const writeLedger = db.prepare(`
    INSERT INTO product_market_sync
      (product_id, source, external_id, previous_price, last_price, last_availability,
       currency, last_result, last_error, changed_at, checked_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'ok', '', ?, ?)
    ON CONFLICT(product_id, source) DO UPDATE SET
      external_id = excluded.external_id,
      previous_price = CASE WHEN excluded.previous_price IS NOT NULL
                            THEN excluded.previous_price ELSE product_market_sync.previous_price END,
      last_price = excluded.last_price,
      last_availability = excluded.last_availability,
      currency = excluded.currency,
      last_result = 'ok',
      last_error = '',
      changed_at = COALESCE(excluded.changed_at, product_market_sync.changed_at),
      checked_at = excluded.checked_at
  `);

  const writeConfirmedPrice = db.prepare(`
    UPDATE products SET price_updated_at = ?,
      availability = CASE WHEN ? IN ('in_stock','out_of_stock') THEN ? ELSE availability END,
      currency = CASE WHEN ?<>'' THEN ? ELSE currency END
    WHERE id = ?
  `);

  const apply = db.transaction((plans: Array<{ plan: SyncPlan; fact: FeedFact }>) => {
    for (const { plan, fact } of plans) {
      // Retain the old currency unless the supplier supplied an explicit
      // supported currency alongside a valid numeric price. Never convert
      // the amount or silently reinterpret it as dollars.
      const currency = fact.price!==null && ['INR','USD'].includes(fact.currency) ? fact.currency : '';
      const changed = plan.action === 'price-down' || plan.action === 'price-up'
        || plan.action === 'now-out-of-stock' || plan.action === 'back-in-stock';

      if (changed) {
        writeRow.run(plan.price, plan.previousPrice, plan.availability, priceAsOf, currency, currency, plan.productId);
      } else if (plan.action === 'same' && fact.price !== null) {
        // price_updated_at is the price's as-of date, not the deal's change date.
        // A freshly confirmed unchanged price must not look stale in admin.
        // The ledger's changed_at remains unchanged, so no false price drop.
        writeConfirmedPrice.run(priceAsOf, plan.availability, plan.availability, currency, currency, plan.productId);
      }
      writeLedger.run(
        plan.productId, source, fact.externalId,
        plan.previousPrice, plan.price, plan.availability,
        fact.currency, changed ? nowIso : null, nowIso,
      );
    }
  });

  const work: Array<{ plan: SyncPlan; fact: FeedFact }> = [];
  const ourIds = new Set(ours.map(row => row.externalId));
  let unmatchedFacts = 0;

  for (const row of ours) {
    const fact = row.externalId ? facts.get(row.externalId) ?? null : null;
    const plan = planRow(row, fact);
    report.matched += fact ? 1 : 0;
    if (!fact) report.untouched += 1;

    switch (plan.action) {
      case 'price-down': {
        report.priceDown += 1;
        const was = plan.previousPrice ?? 0;
        const now = plan.price ?? 0;
        report.drops.push({
          slug: plan.slug, name: plan.name, was, now,
          pct: was > 0 ? Math.round(((was - now) / was) * 1000) / 10 : 0,
        });
        break;
      }
      case 'price-up': report.priceUp += 1; break;
      case 'now-out-of-stock':
        report.outOfStock += 1;
        report.outOfStockList.push({ slug: plan.slug, name: plan.name });
        break;
      case 'back-in-stock': report.backInStock += 1; break;
      case 'same': report.unchanged += 1; break;
      case 'unknown': report.untouched += 1; break;
      default: break;
    }

    if (fact && (plan.action === 'price-down' || plan.action === 'price-up'
      || plan.action === 'now-out-of-stock' || plan.action === 'back-in-stock')) {
      work.push({ plan, fact });
    } else if (fact) {
      // Still record the check, so "when did we last confirm this?" is answerable
      // and a stale row is visible.
      work.push({ plan, fact });
    }
  }

  for (const id of facts.keys()) {
    if (!ourIds.has(id)) unmatchedFacts += 1;
  }
  report.unmatched = unmatchedFacts;

  // Biggest drop first — this list is what a promotion picks from.
  report.drops.sort((a, b) => b.pct - a.pct);

  if (!dryRun) {
    try {
      apply(work);
    } catch (err) {
      report.errors.push(`write failed: ${(err as Error).message}`);
    }
  }

  return report;
}

/* ---------------------------------------------------------------- *
 * The promotion queue
 * ---------------------------------------------------------------- */

export type PromotableDrop = {
  slug: string;
  name: string;
  was: number;
  now: number;
  pct: number;
  daysAgo: number;
};

/**
 * Price drops worth promoting: a real fall (≥ `minPct`), recorded in the ledger
 * inside the window, and still published. Recency matters — promoting last
 * month's drop as "just dropped" would be a false claim about time.
 */
export function promotableDrops(
  db: Db, source: string, minPct = 15, withinDays = 14, limit = 24,
): PromotableDrop[] {
  const cutoff = new Date(Date.now() - withinDays * 86_400_000).toISOString();
  const rows = db.prepare(`
    SELECT p.slug, p.name, m.previous_price, m.last_price, m.changed_at
      FROM product_market_sync m
      JOIN products p ON p.id = m.product_id
     WHERE m.source = ?
       AND m.last_result = 'ok'
       AND p.status = 'published'
       AND p.deleted_at IS NULL
       AND COALESCE(p.availability, '') <> 'out_of_stock'
       AND m.previous_price IS NOT NULL
       AND m.last_price IS NOT NULL
       AND m.previous_price > m.last_price
       AND m.changed_at IS NOT NULL
       AND m.changed_at >= ?
     ORDER BY ((m.previous_price - m.last_price) / m.previous_price) DESC
     LIMIT ?
  `).all(source, cutoff, limit) as Array<Record<string, unknown>>;

  return rows
    .map((r) => {
      const was = Number(r.previous_price);
      const now = Number(r.last_price);
      const pct = was > 0 ? Math.round(((was - now) / was) * 1000) / 10 : 0;
      const daysAgo = Math.max(0, Math.floor((Date.now() - Date.parse(String(r.changed_at))) / 86_400_000));
      return { slug: String(r.slug), name: String(r.name), was, now, pct, daysAgo };
    })
    .filter((d) => d.pct >= minPct);
}
