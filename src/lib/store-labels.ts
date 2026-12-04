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

/* ───────────────────────────────────────────────────────────────────────────
 * THE NETWORK IS NOT THE SHOP (owner, 2026-12-04).
 *
 * He sent the live buy panel of a ChicMe dress:
 *
 *   Worldwide
 *   Shop at rzekl.com
 *   Check price at rzekl.com (opens in a new tab)
 *
 * rzekl.com is the affiliate network's redirect hop (Admitad). The visitor is
 * being sent to ChicMe, and the panel named the middleman — the same defect as
 * "Shop at link.amazon", one layer further out. He ruled: "we are promoting
 * ChicMe brand products, not rzekl.com".
 *
 * Rule, applied after the admin override and the Amazon cases above:
 *   1. Unwrap the hop — a network deeplink carries its real destination in a
 *      query parameter (`ulp=` on Admitad, `url=`, `dl=`, `to=` …). The host
 *      that matters is the one the shopper lands on.
 *   2. Name that destination by the brand we already know it is: a link landing
 *      on chicme.com for a product whose brand is ChicMe reads "ChicMe".
 *   3. When a hop cannot be unwrapped but the brand is known, name the brand —
 *      never the middleman.
 *   4. Otherwise the destination's own host, exactly as before.
 * ────────────────────────────────────────────────────────────────────────── */

/** Hosts that exist only to forward a click to a merchant. */
const AFFILIATE_HOP_HOSTS = new Set([
  'rzekl.com',
  'ad.admitad.com',
  'admitad.com',
  'prf.hn',
  'awin1.com',
  'tidd.ly',
  'go.skimresources.com',
  'sjv.io',
  'howl.me',
  'redirectingat.com',
  'shareasale.com',
  'dpbolvw.net',
  'linksynergy.com',
  'click.linksynergy.com',
  'anrdoezrs.net',
  'jdoqocy.com',
  'kqzyfj.com',
  'tkqlhce.com',
  'impactradius.link',
  'px.a8.net',
  'c.ketou.com',
]);

/** Query parameters that carry the real destination of a deeplink. */
const TARGET_PARAMS = ['ulp', 'ul', 'url', 'u', 'dl', 'to', 'target', 'dest', 'redirect', 'r', 'u1', 'deeplink'];

export function isAffiliateHopHost(hostname: string): boolean {
  const host = normalizeHost(hostname);
  return AFFILIATE_HOP_HOSTS.has(host) || /(^|\.)admitad\.com$/.test(host);
}

/** The http(s) URL inside a query parameter, or null. */
function targetInQuery(url: URL): URL | null {
  for (const key of TARGET_PARAMS) {
    for (const value of url.searchParams.getAll(key)) {
      if (!value) continue;
      try {
        const inner = new URL(value);
        if (inner.protocol === 'http:' || inner.protocol === 'https:') return inner;
      } catch {
        /* not a URL — try the next parameter */
      }
    }
  }
  return null;
}

export interface PromotedTarget {
  /** Host the shopper actually lands on (hop already unwrapped). */
  host: string;
  /** The forwarding host, when the raw link went through one. */
  hopHost: string | null;
}

/**
 * Where does this link really send the shopper? Unwraps one layer of an
 * affiliate deeplink. Anything unparseable is returned as-is, host-normalised.
 */
export function promotedTarget(href: string): PromotedTarget {
  let raw: URL;
  try {
    raw = new URL(String(href || '').trim());
  } catch {
    return { host: normalizeHost(href), hopHost: null };
  }
  const hopHost = normalizeHost(raw.hostname);
  const inner = targetInQuery(raw);
  if (inner) return { host: normalizeHost(inner.hostname), hopHost };
  if (isAffiliateHopHost(hopHost)) return { host: hopHost, hopHost };
  return { host: hopHost, hopHost: null };
}

/** `ChicMe` matches `chicme.com`, `shop.chicme.com`, `chic-me.com`. */
export function brandMatchesHost(hostname: string, brand?: string | null): boolean {
  const b = String(brand || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (b.length < 3) return false;
  const label = normalizeHost(hostname).split('.')[0].replace(/[^a-z0-9]/g, '');
  if (!label) return false;
  return label === b || label.startsWith(b) || label.endsWith(b);
}

export interface ResolvedDestination extends StoreIdentity {
  /** Host after unwrapping a hop. */
  host: string;
  /** True when the raw href was a network deeplink. */
  viaHop: boolean;
  /** 'amazon' | 'brand' (we know the brand) | 'retailer' (its own shop). */
  program: 'amazon' | 'brand' | 'retailer';
}

/**
 * The buy panel's whole resolution for one link: unwrap the hop, then apply the
 * store rules (override → Amazon → brand → host).
 */
export function resolveDestination(
  href: string,
  slot: StoreSlot,
  override?: string | null,
  brand?: string | null,
): ResolvedDestination {
  const { host, hopHost } = promotedTarget(href);
  const viaHop = hopHost !== null;
  const named = String(override || '').trim();
  if (named) {
    const identity = resolveStore(host, slot, named);
    return { ...identity, host, viaHop, program: identity.isAmazon ? 'amazon' : 'brand' };
  }
  const identity = resolveStore(host, slot);
  if (identity.isAmazon) return { ...identity, host, viaHop, program: 'amazon' };
  // The brand we are promoting, when the destination is (or must be) its shop.
  if (brand && (brandMatchesHost(host, brand) || viaHop)) {
    return { store: String(brand).trim(), isAmazon: false, viaShortLink: false, host, viaHop, program: 'brand' };
  }
  return { ...identity, host, viaHop, program: 'retailer' };
}
