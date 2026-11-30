/**
 * WHAT TO CALL THE STORE BEHIND A BUY LINK (owner, 2026-11-30).
 *
 * He sent the live buy panel:
 *
 *   RETAILER
 *   Shop at link.amazon
 *   Check price at link.amazon (opens in a new tab)
 *
 * Two things are wrong there. "Retailer" tells a shopper nothing, and
 * "link.amazon" is the shape of the link, not the shop — the visitor is being
 * sent to an Amazon storefront and the panel never says so. He asked for it to
 * read the way a shopper thinks: amazon.com worldwide, amazon.in for India,
 * with an admin field to overrule the wording when a link really is another
 * retailer.
 *
 * The rule, in order:
 *   1. An admin override wins verbatim (that is the new "Store name" field).
 *   2. Otherwise a link that names its marketplace is named by its host —
 *      amazon.co.uk stays amazon.co.uk, never "amazon.com".
 *   3. Otherwise an Amazon-owned short link (link.amazon, amzn.to, a.co …) is
 *      labelled by the STOREFRONT ITS COLUMN SERVES: the India column is
 *      amazon.in, the global column is amazon.com. A short link cannot tell us
 *      the store, so we name the store we meant to send people to.
 *   4. Otherwise the retailer's own host is the honest name.
 *
 * Browser-safe (imported by the client buy panel).
 */

/** Amazon-owned hosts that open a storefront without naming it in the URL. */
const AMAZON_SHORT_HOSTS = new Set([
  'link.amazon',
  'amzn.to',
  'amzn.eu',
  'amzn.asia',
  'a.co',
  'amzlink.to',
]);

export type StoreSlot = 'global' | 'india';

/** The storefront label a column stands for when the link itself is opaque. */
const SLOT_STOREFRONT: Record<StoreSlot, string> = {
  global: 'amazon.com',
  india: 'amazon.in',
};

export function normalizeHost(hostname: unknown): string {
  return String(hostname || '').trim().toLowerCase().replace(/^www\./, '');
}

/** `amazon.in`, `amazon.com`, `amazon.co.uk` — a marketplace the URL names. */
export function isMarketplaceHost(hostname: string): boolean {
  return /^amazon\.[a-z]{2,3}(\.[a-z]{2})?$/.test(normalizeHost(hostname));
}

/** Amazon-owned link that opens a storefront the URL does not name. */
export function isAmazonShortHost(hostname: string): boolean {
  const host = normalizeHost(hostname);
  return AMAZON_SHORT_HOSTS.has(host) || /^(link|amzn)\.amazon\./.test(host);
}

export interface StoreIdentity {
  /** What the card calls the store, e.g. "amazon.com" or "shop.example". */
  store: string;
  /** True when this destination is an Amazon storefront (drives "Shop on"). */
  isAmazon: boolean;
  /** Where the link came from, for the card's small caption. */
  viaShortLink: boolean;
}

/**
 * Name the store behind `href`'s host for the column it sits in.
 * `override` is the admin "Store name" field — verbatim, trimmed.
 */
export function resolveStore(
  hostname: string,
  slot: StoreSlot,
  override?: string | null,
): StoreIdentity {
  const host = normalizeHost(hostname);
  const named = override?.trim();
  const marketplace = isMarketplaceHost(host);
  const short = isAmazonShortHost(host);

  if (named) {
    return { store: named, isAmazon: marketplace || short, viaShortLink: short };
  }
  if (marketplace) return { store: host, isAmazon: true, viaShortLink: false };
  if (short) return { store: SLOT_STOREFRONT[slot], isAmazon: true, viaShortLink: true };
  return { store: host, isAmazon: false, viaShortLink: false };
}

/**
 * The line above the store name. Never "Retailer" — the owner's ruling — and
 * never a country we cannot know from a short link.
 */
export function storeRegionLabel(store: StoreIdentity, slot: StoreSlot): string {
  if (!store.isAmazon) return slot === 'india' ? 'India' : 'Worldwide';
  if (store.viaShortLink) return slot === 'india' ? 'India' : 'Worldwide';
  if (store.store === 'amazon.in') return 'India';
  if (store.store === 'amazon.com') return 'United States';
  return 'International';
}
