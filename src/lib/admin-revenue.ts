/**
 * TASK 24 — REVENUE REPORT.
 *
 * WHAT THIS SITE ACTUALLY KNOWS, and what it does not:
 *
 *   KNOWN   every outbound affiliate click, when it happened (UTC in SQLite),
 *           which product, which destination type, and every click the route
 *           REFUSED and why (click_rejections).
 *   GONE   the per-click rows of a PURGED product. `product-purge.ts` aggregates
 *          them into `purged_products.clicks`, then DELETES the rows (the owner's
 *          permanent-delete ruling: four facts survive, nothing else). So those
 *          clicks can only be reported as a tombstoned TOTAL, never attributed
 *          per product or per day — `purged` in the payload says so.
 *
 *   MIRROR `amazon_clicks` is a legacy region/store log written for the SAME
 *          event after `affiliate_clicks`, including non-Amazon merchant links.
 *          Do not add mirror rows to real click counts or label them as Amazon sales.
 *   UNKNOWN whether any of those clicks became a purchase, and what it earned.
 *           There is no commission feed, no order table, no payout column —
 *           Amazon Associates and every other network report that on their own
 *           dashboards, behind their own credentials.
 *
 * So this module reports clicks in money terms where clicks are the money terms
 * and says plainly, in the payload itself (`earnings.available === false`), that
 * revenue is not measurable here. It never estimates, multiplies by an assumed
 * conversion rate, or presents a zero as if it meant "no sales" — a fabricated
 * EARNING number is the one defect an owner might actually act on.
 *
 * TIME: every stored timestamp is UTC (`datetime('now')`). The owner reads IST,
 * so day buckets are computed IN SQL with the fixed +05:30 offset. India has no
 * DST, so a fixed offset is exact — the same reasoning as src/lib/ist-time.ts.
 *
 * NEVER THROWS: an admin panel opens even when the database is unhappy. A failed
 * query degrades to `error` plus zeroed figures, and the page says which it got.
 */
import getDb from './db';

export interface RevenueDay {
  /** IST calendar day, YYYY-MM-DD. */
  day: string;
  affiliate: number;
  amazon: number;
  total: number;
}

export interface RevenueProduct {
  productId: string | null;
  label: string;
  slug: string | null;
  /** True when the product row is gone but the click history survives. */
  purged: boolean;
  affiliate: number;
  amazon: number;
  total: number;
}

export interface RevenueSummary {
  windowDays: number;
  generatedAt: string;
  /** Money is NOT derivable on this site. The page renders this, verbatim. */
  earnings: { available: false; reason: string };
  totals: {
    affiliate: number;
    amazon: number;
    all: number;
    rejected: number;
    /** Rejections as a share of all click ATTEMPTS (accepted + refused). */
    rejectionRate: number | null;
  };
  byDay: RevenueDay[];
  /** Individually show the 12 highest-click products; remainder is reconciled below. */
  topProducts: RevenueProduct[];
  otherProducts: { products: number; affiliate: number; amazon: number; total: number };
  /** Accepted clicks whose click row has no product_id. */
  unattributed: { affiliate: number; amazon: number; total: number };
  byDestination: Array<{ dest: string; clicks: number }>;
  /** Legacy regional log, not additional clicks or evidence of a merchant. */
  regionalLogByStore: Array<{ store: string; records: number }>;
  rejections: Array<{ reason: string; count: number }>;
  /**
   * Clicks belonging to permanently-purged products. These are a COUNT, not
   * rows: the purge deleted the click records by design, so they cannot be
   * attributed to a day or a destination. Reported separately so the per-product
   * table is never quietly "wrong" against the headline totals — and never
   * inflated by adding them in.
   */
  purged: { products: number; clicks: number; note: string };
  error?: string;
}

export const REVENUE_UNAVAILABLE_REASON =
  'This site records clicks, not sales. No commission, order or payout data is stored anywhere in it — ' +
  'Amazon Associates (and any other network) reports earnings on its own dashboard. ' +
  'So this page reports the one thing it can prove: how many outbound clicks happened, for which products, ' +
  'and how many were refused. It will not estimate a conversion rate.';

/** Stated wherever purged clicks appear, so the number is never read as current. */
export const PURGED_CLICKS_NOTE =
  'A purged product\'s click records were deleted with it by design; only this aggregate survives. ' +
  'These clicks are NOT added to the totals above — they are outside the window and cannot be dated. ' +
  'Older tombstones may include mirrored regional log records and cannot be reconstructed.';

/** Windows the page offers. Anything else is rejected, not clamped silently. */
export const REVENUE_WINDOWS = [7, 30, 90] as const;
export type RevenueWindow = (typeof REVENUE_WINDOWS)[number];

export function normalizeWindow(raw: string | number | null | undefined): RevenueWindow {
  const n = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim());
  return (REVENUE_WINDOWS as readonly number[]).includes(n) ? (n as RevenueWindow) : 30;
}

/** IST day expression used for every bucket — fixed offset, no DST in India. */
const IST_DAY = "strftime('%Y-%m-%d', {col}, '+330 minutes')";

function istDay(col: string): string {
  return IST_DAY.replace('{col}', col);
}

function emptySummary(windowDays: RevenueWindow, error?: string): RevenueSummary {
  return {
    windowDays,
    generatedAt: new Date().toISOString(),
    earnings: { available: false, reason: REVENUE_UNAVAILABLE_REASON },
    totals: { affiliate: 0, amazon: 0, all: 0, rejected: 0, rejectionRate: null },
    byDay: [],
    topProducts: [],
    otherProducts: { products: 0, affiliate: 0, amazon: 0, total: 0 },
    unattributed: { affiliate: 0, amazon: 0, total: 0 },
    byDestination: [],
    regionalLogByStore: [],
    rejections: [],
    purged: { products: 0, clicks: 0, note: PURGED_CLICKS_NOTE },
    error,
  };
}

const TOP_PRODUCTS = 12;

export function revenueSummary(rawWindow: string | number | null | undefined = 30): RevenueSummary {
  const windowDays = normalizeWindow(rawWindow);
  try {
    const db = getDb();
    const since = `datetime('now', '-${windowDays} days')`;

    const affiliate = Number(
      (db.prepare(`SELECT COUNT(*) AS n FROM affiliate_clicks WHERE clicked_at >= ${since}`).get() as any)?.n ?? 0,
    );
    const amazon = Number(
      (db.prepare(`SELECT COUNT(*) AS n FROM amazon_clicks WHERE created_at >= ${since}`).get() as any)?.n ?? 0,
    );
    const rejected = Number(
      (db.prepare(`SELECT COUNT(*) AS n FROM click_rejections WHERE created_at >= ${since}`).get() as any)?.n ?? 0,
    );

    // Day buckets report the canonical click count; the regional log is a non-additive diagnostic.
    const dayRows = db
      .prepare(
        `SELECT day, SUM(affiliate) AS affiliate, SUM(amazon) AS amazon FROM (
           SELECT ${istDay('clicked_at')} AS day, 1 AS affiliate, 0 AS amazon
             FROM affiliate_clicks WHERE clicked_at >= ${since}
           UNION ALL
           SELECT ${istDay('created_at')} AS day, 0 AS affiliate, 1 AS amazon
             FROM amazon_clicks WHERE created_at >= ${since}
         ) GROUP BY day ORDER BY day`,
      )
      .all() as Array<{ day: string; affiliate: number; amazon: number }>;
    const byDay: RevenueDay[] = dayRows.filter((r) => Number(r.affiliate) > 0).map((r) => ({
      day: r.day,
      affiliate: Number(r.affiliate),
      amazon: Number(r.amazon),
      total: Number(r.affiliate),
    }));

    // Per-product: live rows keep their name; purged rows keep the reserved slug
    // and are LABELLED purged — the click history outlives the product on purpose
    // (product_deletions keeps the slug), and hiding that history would make the
    // totals stop adding up.
    const productRows = db
      .prepare(
        `SELECT product_id, SUM(affiliate) AS affiliate, SUM(amazon) AS amazon FROM (
           SELECT product_id, 1 AS affiliate, 0 AS amazon FROM affiliate_clicks WHERE clicked_at >= ${since}
           UNION ALL
           SELECT product_id, 0 AS affiliate, 1 AS amazon FROM amazon_clicks WHERE created_at >= ${since}
         ) WHERE product_id IS NOT NULL GROUP BY product_id HAVING SUM(affiliate) > 0`,
      )
      .all() as Array<{ product_id: string; affiliate: number; amazon: number }>;

    const productInfo = db.prepare('SELECT id, name, slug, status, deleted_at FROM products WHERE id = ?');
    const allProducts: RevenueProduct[] = productRows
      .map((row) => {
        const product = productInfo.get(row.product_id) as
          | { name?: string; slug?: string; status?: string; deleted_at?: string | null }
          | undefined;
        const affiliate = Number(row.affiliate);
        const amazonClicks = Number(row.amazon);
        if (product) {
          const isPublic = product.status === 'published' && !product.deleted_at;
          const name = String(product.name ?? '(unnamed product)');
          return {
            productId: row.product_id,
            label: isPublic ? name : `(unpublished product: ${name})`,
            slug: isPublic && product.slug ? String(product.slug) : null,
            purged: false,
            affiliate,
            amazon: amazonClicks,
            total: affiliate,
          };
        }
        // A legacy database may contain click rows whose product row is gone
        // despite the current ON DELETE SET NULL rule. Keep them visible and
        // non-linkable rather than dropping their clicks.
        return {
          productId: row.product_id,
          label: `(removed product ${row.product_id.slice(0, 8)}…)`,
          slug: null,
          purged: true,
          affiliate,
          amazon: amazonClicks,
          total: affiliate,
        };
      })
      .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));

    const topProducts = allProducts.slice(0, TOP_PRODUCTS);
    const remainingRows = allProducts.slice(TOP_PRODUCTS);
    const otherProducts = remainingRows.reduce(
      (sum, product) => ({
        products: sum.products + 1,
        affiliate: sum.affiliate + product.affiliate,
        amazon: sum.amazon + product.amazon,
        total: sum.total + product.total,
      }),
      { products: 0, affiliate: 0, amazon: 0, total: 0 },
    );

    const unattributedRow = db.prepare(
      `SELECT SUM(affiliate) AS affiliate, SUM(amazon) AS amazon FROM (
         SELECT 1 AS affiliate, 0 AS amazon
           FROM affiliate_clicks WHERE clicked_at >= ${since} AND product_id IS NULL
         UNION ALL
         SELECT 0 AS affiliate, 1 AS amazon
           FROM amazon_clicks WHERE created_at >= ${since} AND product_id IS NULL
       )`,
    ).get() as { affiliate: number | null; amazon: number | null } | undefined;
    const unattributed = {
      affiliate: Number(unattributedRow?.affiliate ?? 0),
      amazon: Number(unattributedRow?.amazon ?? 0),
      total: Number(unattributedRow?.affiliate ?? 0),
    };

    // Only the canonical log contributes to destination click totals. The
    // historical regional log is exposed separately and is not a merchant label.
    const byDestination = (
      db.prepare(
        `SELECT COALESCE(NULLIF(destination_type, ''), 'global') AS dest, COUNT(*) AS clicks
           FROM affiliate_clicks WHERE clicked_at >= ${since}
          GROUP BY dest ORDER BY clicks DESC, dest`,
      ).all() as Array<{ dest: string; clicks: number }>
    ).map((r) => ({ dest: String(r.dest), clicks: Number(r.clicks) }));
    const regionalLogByStore = (
      db.prepare(
        `SELECT COALESCE(NULLIF(store, ''), 'unknown') AS store, COUNT(*) AS records
           FROM amazon_clicks WHERE created_at >= ${since}
          GROUP BY store ORDER BY records DESC, store`,
      ).all() as Array<{ store: string; records: number }>
    ).map((r) => ({ store: String(r.store), records: Number(r.records) }));

    const rejections = (
      db
        .prepare(
          `SELECT reason, COUNT(*) AS count FROM click_rejections
            WHERE created_at >= ${since} GROUP BY reason ORDER BY count DESC`,
        )
        .all() as Array<{ reason: string; count: number }>
    ).map((r) => ({ reason: String(r.reason), count: Number(r.count) }));

    let purged = { products: 0, clicks: 0, note: PURGED_CLICKS_NOTE };
    try {
      const row = db
        .prepare('SELECT COUNT(*) AS products, COALESCE(SUM(clicks), 0) AS clicks FROM purged_products')
        .get() as { products: number; clicks: number } | undefined;
      purged = { products: Number(row?.products ?? 0), clicks: Number(row?.clicks ?? 0), note: PURGED_CLICKS_NOTE };
    } catch { /* tombstone table absent in an old DB — report zero, keep the note */ }

    const all = affiliate;
    return {
      windowDays,
      generatedAt: new Date().toISOString(),
      earnings: { available: false, reason: REVENUE_UNAVAILABLE_REASON },
      totals: {
        affiliate,
        amazon,
        all,
        rejected,
        rejectionRate: all + rejected > 0 ? rejected / (all + rejected) : null,
      },
      byDay,
      topProducts,
      otherProducts,
      unattributed,
      byDestination,
      regionalLogByStore,
      rejections,
      purged,
    };
  } catch (error) {
    return emptySummary(windowDays, error instanceof Error ? error.message : 'unknown database error');
  }
}

/**
 * Convenience for the dashboard card: total clicks in the last 7 days.
 * Returns null (not 0) on failure so "no data" and "no answer" stay distinct.
 */
export function clicksLastWeek(): number | null {
  try {
    const db = getDb();
    const a = Number((db.prepare("SELECT COUNT(*) AS n FROM affiliate_clicks WHERE clicked_at >= datetime('now','-7 days')").get() as any)?.n ?? 0);
    return a;
  } catch {
    return null;
  }
}
