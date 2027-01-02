/**
 * "₹2,999 · checked 2 Jan" — the price WE last confirmed, never today's price.
 *
 * OFF until the owner turns it on (site_settings.show_checked_prices = '1',
 * Admin → Settings). Hiding prices was a deliberate owner decision, so nothing
 * here changes the storefront on deploy.
 *
 * When on, a price is shown only if every one of these holds:
 *   - no Amazon link on the product (Amazon's rules forbid stored prices);
 *   - a real amount in INR or USD with the date it was confirmed;
 *   - confirmed within CHECKED_PRICE_DAYS, and the item is not out of stock;
 *   - one shop only, so the amount cannot sit beside the wrong one.
 * Anything else shows no number at all.
 */
import getDb from './db';
import { isAmazonUrl } from './checked-price-links';

export const CHECKED_PRICE_SETTING = 'show_checked_prices';
export const CHECKED_PRICE_DAYS = 7;

export interface CheckedPrice { text: string; date: string }

interface PricedRow {
  current_price?: number | string | null; currency?: string | null; price_updated_at?: string | null;
  availability?: string | null; conflict?: unknown;
  india_active?: number | boolean | null; global_active?: number | boolean | null;
  india_affiliate_url?: string | null; global_affiliate_url?: string | null; us_affiliate_url?: string | null;
  affiliate_url?: string | null; additional_retailers?: unknown; sync_source?: string | null;
}

/** When each retailer feed was actually downloaded. A sync run may replay an
 * older file, so the day it ran is not the day the price was read. */
function feedDates(db: ReturnType<typeof getDb>): Map<string, number> {
  try {
    const rows = db.prepare(`SELECT source, MAX(fetched_at) AS at FROM marketplace_feed_snapshot
      WHERE complete = 1 AND body IS NOT NULL GROUP BY source`).all() as { source: string; at: string }[];
    return new Map(rows.map((r) => [r.source, Date.parse(r.at)]));
  } catch { return new Map(); }
}

/** The retailer page behind a tracking link, without its query string. */
function shopPage(link: unknown): string {
  try {
    const url = new URL(String(link || ''));
    const target = new URL(url.searchParams.get('url') || url.searchParams.get('ulp') || url.href);
    return target.hostname + target.pathname;
  } catch { return ''; }
}

export function checkedPricesEnabled(): boolean {
  try {
    const row = getDb().prepare('SELECT value FROM site_settings WHERE key = ?').get(CHECKED_PRICE_SETTING) as { value?: string } | undefined;
    return row?.value === '1';
  } catch { return false; }
}

export function checkedPrice(row: PricedRow, now = Date.now(), feeds: Map<string, number> = new Map()): CheckedPrice | null {
  const amount = Number(row.current_price);
  const currency = String(row.currency || '').toUpperCase();
  if (!(amount > 0) || !['INR', 'USD'].includes(currency) || row.availability === 'out_of_stock' || row.conflict) return null;
  // A market counts only when it is switched on and has a link to open. Two
  // markets are fine only when both open the very same shop page.
  const india = row.india_active ? shopPage(row.india_affiliate_url) : '';
  const world = row.global_active ? shopPage(row.us_affiliate_url || row.global_affiliate_url) : '';
  if ((!india && !world) || (india && world && india !== world)) return null;
  const links = [row.india_affiliate_url, row.global_affiliate_url, row.us_affiliate_url, row.affiliate_url];
  if (links.some(isAmazonUrl) || /amazon\.|amzn\./i.test(JSON.stringify(row.additional_retailers ?? ''))) return null;
  const raw = String(row.price_updated_at || '');
  // SQLite's datetime('now') has no zone; it is UTC.
  let checked = Date.parse(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(raw) ? raw.replace(' ', 'T') + 'Z' : raw);
  const source = String(row.sync_source || '');
  const read = source && links.some((u) => String(u || '').toLowerCase().includes(`${source}.com`)) ? feeds.get(source) : undefined;
  if (read && read < checked) checked = read;
  if (!Number.isFinite(checked) || checked > now || now - checked > CHECKED_PRICE_DAYS * 86400000) return null;
  const digits = Number.isInteger(amount) ? 0 : 2;
  return {
    text: new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount),
    date: new Date(checked).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }),
  };
}

/** For compact result rows that carry only an id: reads the price facts, and only when the switch is on. */
export function attachCheckedPrices<T extends { id: string }>(db: ReturnType<typeof getDb>, rows: T[]): T[] {
  if (!rows.length || !checkedPricesEnabled()) return rows;
  const facts = new Map((db.prepare(`SELECT id, current_price, currency, price_updated_at, availability, india_active, global_active, sync_source,
      india_affiliate_url, global_affiliate_url, us_affiliate_url, affiliate_url, additional_retailers
    FROM products WHERE id IN (${rows.map(() => '?').join(',')})`).all(...rows.map((r) => r.id)) as (PricedRow & { id: string })[]).map((f) => [f.id, f]));
  const feeds = feedDates(db);
  return rows.map((row) => ({ ...row, checked_price: facts.has(row.id) ? checkedPrice(facts.get(row.id)!, undefined, feeds) : null }));
}

/** Adds `checked_price` to each row: the display object, or null. */
export function withCheckedPrices<T extends object>(rows: T[], enabled = checkedPricesEnabled()): (T & { checked_price: CheckedPrice | null })[] {
  const feeds = enabled ? feedDates(getDb()) : new Map<string, number>();
  return rows.map((row) => ({ ...row, checked_price: enabled ? checkedPrice(row as PricedRow, undefined, feeds) : null }));
}
