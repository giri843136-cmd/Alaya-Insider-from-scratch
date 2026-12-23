/**
 * MARKETPLACE SYNC — the catalogue follows the marketplace, not the other way
 * round.
 *
 * Owner (2026-12-10): "if any price changed in ajio or any platform it should be
 * automatically updated in website, if any item is out of stock it should show
 * out of stock — literally whatever changes happens in any marketplaces it
 * should automatically updated in my website … if any price is dropped it should
 * try to promote."
 *
 * WHAT THIS MODULE OWNS, AND WHAT IT REFUSES TO OWN
 *
 * A feed is a snapshot of somebody else's shop taken at one hour. Between two
 * snapshots the shop moves: prices end, stock runs out, sizes sell through. This
 * module is the loop that keeps our row honest between snapshots.
 *
 * It is deliberately NOT a scraper and NOT an unattended editor:
 *
 *   - It reads the SUPPLIER'S OWN FEED (the file vCommission/the network issues
 *     for the advertiser), never a marketplace HTML page. A shop's terms forbid
 *     scraping it; a product feed is the channel we were given.
 *   - It updates FACTS the marketplace owns: price, availability, the reference
 *     price it compares against. It never rewrites editorial copy, never
 *     re-photographs, never changes status. An automated system that edits a
 *     review has invented a reviewer.
 *   - Every change is journalled with the value it replaced, so "was X, now Y"
 *     is provable rather than asserted, and a bad run can be read back.
 *   - A failed check is a SPIKE, not a price of zero. If the feed omits a row,
 *     or returns a blank price, nothing is assumed: the row is marked
 *     `unavailable` in the ledger with the error and left alone on the site.
 *     "Blank means free" and "missing means deleted" are how catalogues die.
 */

/* ---------------------------------------------------------------- *
 * What a feed says about one of our products
 * ---------------------------------------------------------------- */

export type FeedFact = {
  /** The supplier's own id (vCommission `product_id`, an ASIN, a handle). */
  externalId: string;
  price: number | null;
  /** The price it is being compared against at the source (list/MRP). */
  listPrice: number | null;
  available: boolean | null;
  currency: string;
};

export type OurRow = {
  id: string;
  slug: string;
  name: string;
  currentPrice: number | null;
  previousPrice: number | null;
  availability: string;
  status: string;
  /** What the ledger says we last saw. */
  lastPrice: number | null;
  lastAvailability: string;
};

export type SyncAction =
  | 'price-down' | 'price-up' | 'same' | 'now-out-of-stock' | 'back-in-stock'
  | 'unknown' | 'no-fact';

export type SyncPlan = {
  productId: string;
  slug: string;
  name: string;
  action: SyncAction;
  /** Written to the row. */
  price: number | null;
  previousPrice: number | null;
  availability: '' | 'in_stock' | 'out_of_stock';
  /** What a human reads in the report. */
  note: string;
};

/** A price move smaller than this is rounding, not a price change. */
export const PRICE_EPSILON = 0.5;

/**
 * Decide what one row does, from the fact and what we already hold.
 *
 * PRICE DOWN also records the old price as `previous_price` — that is what makes
 * "was ₹4,999, now ₹1,190" a statement of fact on the page and in a promo
 * digest, instead of a claim a script made up. PRICE UP does not: an increase is
 * not a deal, and storing it as a "previous price" would fake a discount the
 * other way round.
 */
export function planRow(row: OurRow, fact: FeedFact | null): SyncPlan {
  const base = { productId: row.id, slug: row.slug, name: row.name };

  if (!fact) {
    // The feed did not mention this product. That is NOT "it was deleted" and
    // NOT "its price is zero": leave the row exactly as it is and say so.
    return {
      ...base,
      action: 'no-fact',
      price: row.currentPrice,
      previousPrice: row.previousPrice,
      availability: (row.availability as SyncPlan['availability']) || '',
      note: 'not in this feed run — left untouched (a missing row is not a price of zero)',
    };
  }

  if (fact.price === null) {
    return {
      ...base,
      action: 'unknown',
      price: row.currentPrice,
      previousPrice: row.previousPrice,
      availability: (row.availability as SyncPlan['availability']) || '',
      note: 'feed states no usable price — left untouched',
    };
  }

  const was = row.currentPrice;
  const now = fact.price;
  const priceChanged = was === null || Math.abs(now - was) >= PRICE_EPSILON;

  // Stock first: a shopper needs availability more than a two-rupee move.
  if (fact.available === false) {
    return {
      ...base,
      action: 'now-out-of-stock',
      price: now,
      // Keep whatever reference price we already had; a sold-out row is not a
      // sale.
      previousPrice: row.previousPrice,
      availability: 'out_of_stock',
      note: `out of stock at the marketplace (price last seen ${now})`,
    };
  }

  if (fact.available === true && row.availability === 'out_of_stock') {
    return {
      ...base,
      action: 'back-in-stock',
      price: now,
      previousPrice: row.previousPrice,
      availability: 'in_stock',
      note: 'back in stock',
    };
  }

  if (!priceChanged) {
    return {
      ...base,
      action: 'same',
      price: now,
      previousPrice: row.previousPrice,
      availability: fact.available === true ? 'in_stock' : (row.availability as SyncPlan['availability']) || '',
      note: 'price unchanged',
    };
  }

  if (was !== null && now < was) {
    return {
      ...base,
      action: 'price-down',
      price: now,
      // The old price becomes the reference — a REAL "was" figure, not a
      // marketing MRP the shop invented.
      previousPrice: was,
      availability: fact.available === true ? 'in_stock' : (row.availability as SyncPlan['availability']) || '',
      note: `price down ${was} → ${now}`,
    };
  }

  return {
    ...base,
    action: 'price-up',
    price: now,
    // An increase does not become a "was" price: that would fake a discount.
    // Clear any previous "was" too — a price that went 100 → 80 → 90 is not
    // discounted against the old 100.
    previousPrice: null,
    availability: fact.available === true ? 'in_stock' : (row.availability as SyncPlan['availability']) || '',
    note: was === null ? `price set ${now}` : `price up ${was} → ${now}`,
  };
}

/* ---------------------------------------------------------------- *
 * Reading a feed into facts
 * ---------------------------------------------------------------- */

/**
 * A feed row is whatever the network felt like emitting. These readers take the
 * columns this codebase has actually met (Google-shopping/vCommission shape,
 * Admitad YML, and the plain `sku,price,stock` sheets small advertisers send)
 * and return ONE fact or nothing. They never guess: an unreadable price is
 * `null`, and `null` means "leave the site alone".
 */
export function readFact(row: Record<string, string>): FeedFact | null {
  const get = (...keys: string[]) => {
    for (const k of keys) {
      const v = row[k] ?? row[k.toLowerCase()] ?? row[k.toUpperCase()];
      if (v !== undefined && String(v).trim() !== '') return String(v).trim();
    }
    return '';
  };

  const externalId = get('product_id', 'id', 'sku', 'asin', 'offer_id', 'external_id');
  if (!externalId) return null; // a row we cannot tie to a product is not a fact

  const priceRaw = get('sale_price', 'price', 'search_price', 'current_price');
  const price = parseMoney(priceRaw);
  const listRaw = get('price', 'oldprice', 'old_price', 'list_price', 'mrp', 'strike_price');
  const listPrice = parseMoney(listRaw);

  const availability = get('availability', 'stock', 'in_stock', 'available');
  const available = readAvailability(availability);

  return {
    externalId,
    price,
    // The list price is only a fact when it is genuinely higher than what the
    // shopper pays; a "list price" below the sale price is a feed bug.
    listPrice: listPrice !== null && price !== null && listPrice > price ? listPrice : null,
    available,
    currency: get('currency', 'currencyid', 'currency_id').toUpperCase().slice(0, 3),
  };
}

/**
 * "₹1,190.00", "1190", "1,19,000.50" (Indian grouping), "1 190,00" (European
 * decimal comma) → a number. Anything else → null.
 *
 * Kept explicit because the separators carry two different meanings and reading
 * them wrong is a 1000× error on a price: with a decimal point present every
 * comma is a thousands mark; without one, a two-digit tail after the last comma
 * is a decimal, anything else is grouping.
 */
export function parseMoney(raw: string): number | null {
  let s = String(raw ?? '').replace(/[^\d.,-]/g, '');
  if (!s || !/\d/.test(s)) return null;

  if (s.includes('.')) {
    s = s.replace(/,/g, '');
  } else if (s.includes(',')) {
    const parts = s.split(',');
    const tail = parts[parts.length - 1];
    s = tail.length === 2
      ? `${parts.slice(0, -1).join('')}.${tail}`
      : parts.join('');
  }

  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}

/**
 * Three-valued on purpose. `null` means the feed did not say, which is NOT the
 * same as "in stock" (Google-shopping treats a blank `availability` as unknown,
 * and so do we).
 */
export function readAvailability(raw: string): boolean | null {
  const v = String(raw ?? '').toLowerCase().trim();
  if (!v) return null;
  if (/(^|\b)(outofstock|out of stock|out_of_stock|sold ?out|unavailable|no|false)(\b|$)/.test(v) || v === '0') return false;
  if (/(^|\b)(instock|in stock|in_stock|available|yes|true)(\b|$)/.test(v) || v === '1') return true;
  return null;
}

/* ---------------------------------------------------------------- *
 * What the run reports
 * ---------------------------------------------------------------- */

export type SyncReport = {
  source: string;
  read: number;
  matched: number;
  unmatched: number;
  priceDown: number;
  priceUp: number;
  outOfStock: number;
  backInStock: number;
  unchanged: number;
  untouched: number;
  errors: string[];
  /** The deal list: real drops, biggest first. */
  drops: Array<{ slug: string; name: string; was: number; now: number; pct: number }>;
  outOfStockList: Array<{ slug: string; name: string }>;
};

export function emptyReport(source: string): SyncReport {
  return {
    source, read: 0, matched: 0, unmatched: 0, priceDown: 0, priceUp: 0,
    outOfStock: 0, backInStock: 0, unchanged: 0, untouched: 0, errors: [],
    drops: [], outOfStockList: [],
  };
}
