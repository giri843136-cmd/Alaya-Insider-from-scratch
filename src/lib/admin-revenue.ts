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
  topProducts: RevenueProduct[];
  byDestination: Array<{ dest: string; clicks: number }>;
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
  'These clicks are NOT added to the totals above — they are outside the window and cannot be dated.';

/** Windows the page offers. Anything else is rejected, not clamped silently. */
export const REVENUE_WINDOWS = [7, 30, 90] as const;
export type RevenueWindow = (typeof REVENUE_WINDOWS)[number];

export function normalizeWindow(raw: string | number | null | undefined): RevenueWindow {
  const n = typeof raw === 'number' ? raw : Number.parseInt(String(raw ?? ''), 10);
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
    byDestination: [],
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

    // Day buckets: a UNION of both click tables, keyed by IST calendar day.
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
    const byDay: RevenueDay[] = dayRows.map((r) => ({
      day: r.day,
      affiliate: Number(r.affiliate),
      amazon: Number(r.amazon),
      total: Number(r.affiliate) + Number(r.amazon),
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
         ) WHERE product_id IS NOT NULL GROUP BY product_id`,
      )
      .all() as Array<{ product_id: string; affiliate: number; amazon: number }>;

    const productInfo = db.prepare('SELECT id, name, slug FROM products WHERE id = ?');
    const topProducts: RevenueProduct[] = productRows
      .map((row) => {
        const live = productInfo.get(row.product_id) as { name?: string; slug?: string } | undefined;
        const affiliate = Number(row.affiliate);
        const amazonClicks = Number(row.amazon);
        if (live) {
          return {
            productId: row.product_id,
            label: String(live.name ?? '(unnamed product)'),
            slug: live.slug ? String(live.slug) : null,
            purged: false,
            affiliate,
            amazon: amazonClicks,
            total: affiliate + amazonClicks,
          };
        }
        // No live row: the FK is ON DELETE SET NULL, so this only happens on a
        // database that predates it or had enforcement off. Label it honestly
        // rather than dropping the clicks and breaking the totals.
        return {
          productId: row.product_id,
          label: `(removed product ${row.product_id.slice(0, 8)}…)`,
          slug: null,
          purged: true,
          affiliate,
          amazon: amazonClicks,
          total: affiliate + amazonClicks,
        };
      })
      .sort((a, b) => b.total - a.total)
      .slice(0, TOP_PRODUCTS);

    const byDestination = (
      db
        .prepare(
          `SELECT COALESCE(NULLIF(destination_type, ''), 'global') AS dest, COUNT(*) AS clicks
             FROM affiliate_clicks WHERE clicked_at >= ${since}
            GROUP BY dest ORDER BY clicks DESC`,
        )
        .all() as Array<{ dest: string; clicks: number }>
    ).map((r) => ({ dest: String(r.dest), clicks: Number(r.clicks) }));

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

    const all = affiliate + amazon;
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
      byDestination,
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
    const b = Number((db.prepare("SELECT COUNT(*) AS n FROM amazon_clicks WHERE created_at >= datetime('now','-7 days')").get() as any)?.n ?? 0);
    return a + b;
  } catch {
    return null;
  }
}
