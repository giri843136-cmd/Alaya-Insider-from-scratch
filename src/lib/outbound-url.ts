import { publicFunnelId } from './shopping-metrics';

/**
 * OUTBOUND LINK GUARD — the last gate before a stored URL becomes an href.
 *
 * AUDIT 2026-11-26: a product row whose affiliate columns held `javascript:` was
 * rendered on its PDP. React blocked the click ("React has blocked a javascript:
 * URL as a security precaution"), so nothing executed — but the unsafe string was
 * still serialized into the page's flight payload and shipped to every visitor.
 * A defence that depends on the framework's runtime check is one framework
 * upgrade away from being no defence at all, so the server refuses the value
 * first and emits an empty string.
 *
 * What survives: absolute `http:` and `https:` URLs, and only those. Everything
 * else — `javascript:`, `data:`, `vbscript:`, `file:`, protocol-relative `//host`,
 * relative paths, and anything unparseable — becomes '' at the boundary. Callers
 * treat '' as "no link", which the buy panel already renders as "Shopping links
 * are temporarily unavailable" rather than a dead button.
 */
function isPrivateOrLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host === '::1' || host === '::') return true;
  if (host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (!host.includes('.') && !host.includes(':')) return true;
  if (/^(0\.|10\.|127\.|169\.254\.|192\.168\.)/.test(host)) return true;
  const rfc1918 = /^172\.(\d{1,3})\./.exec(host);
  if (rfc1918) {
    const second = Number(rfc1918[1]);
    if (second >= 16 && second <= 31) return true;
  }
  if (/^(fe80|fc00|fd[0-9a-f]{2}):/i.test(host)) return true;
  return false;
}

export function safeOutboundUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  if (!raw) return '';
  // Cheap rejection before the parser runs: a stored link must be absolute.
  if (!/^https?:\/\//i.test(raw)) return '';
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    if (!url.hostname || url.username || url.password) return '';
    if (isPrivateOrLocalHost(url.hostname)) return '';
    return url.toString();
  } catch {
    return '';
  }
}

/** Sanitize the affiliate destinations of a product-shaped row in place. */
export function withSafeAffiliateUrls<T extends Record<string, any>>(row: T): T {
  const fields = ['affiliate_url', 'india_affiliate_url', 'us_affiliate_url', 'global_affiliate_url'];
  const next: Record<string, any> = { ...row };
  for (const field of fields) {
    if (field in next && next[field]) next[field] = safeOutboundUrl(next[field]);
  }
  return next as T;
}

/**
 * Is this host an Amazon marketplace we may localise (`amazon.in`, `amazon.com`,
 * `amazon.co.uk`, `www.amazon.de`)? `amzn.to` short links are not: rewriting the
 * host would destroy the destination, and neither is any other retailer.
 *
 * Lives here (not in amazon-price.ts) because this module must stay importable
 * from a client component; amazon-price pulls in better-sqlite3.
 */
export function isAmazonHost(hostname: string): boolean {
  const host = String(hostname || '').toLowerCase().replace(/^www\./, '');
  return /^amazon\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host);
}

export const ADMITAD_HOSTS = new Set(['ad.admitad.com', 'rzekl.com', 'www.rzekl.com']);

/**
 * vCommission (Trackier) product sub-ID. OFF unless the build sets
 * NEXT_PUBLIC_VCOMMISSION_SUBID=p1, because the field must first be confirmed in
 * the vCommission panel. NEXT_PUBLIC_ values are inlined at build time, so both
 * turning this on and reversing it need a new build.
 */
function vcommissionSubIdEnabled(): boolean {
  return process.env.NEXT_PUBLIC_VCOMMISSION_SUBID === 'p1';
}

/**
 * Add p1=<public product id> to a plain vCommission click link.
 *
 * Fails closed: only the exact stored shape (campaign_id, pub_id, url, once each)
 * is touched. A link that already has a sub-ID, a signature or any other
 * parameter is returned as stored. The value is appended to the original string,
 * so the encoded retailer URL stays byte-identical.
 */
function withVcommissionSubId(raw: string, url: URL, slug: string): string {
  if (!vcommissionSubIdEnabled()) return raw;
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash || raw.includes('#')) return raw;
  if (url.pathname !== '/click') return raw;
  const keys = Array.from(url.searchParams.keys()).sort().join(',');
  if (keys !== 'campaign_id,pub_id,url') return raw;
  if (!/^[1-9]\d*$/.test(url.searchParams.get('campaign_id') || '') || !/^[1-9]\d*$/.test(url.searchParams.get('pub_id') || '')) return raw;
  if (!safeOutboundUrl(url.searchParams.get('url'))) return raw;
  // The same id GA4 receives for the click. Plain truncation is not enough:
  // long slugs can share their first 64 characters.
  const id = publicFunnelId(slug);
  return id ? `${raw.trim()}&p1=${id}` : raw;
}

/**
 * Append network attribution at the outbound boundary when missing.
 * Pure & client-safe so PDP anchors and /go/[slug] apply identical tracking.
 */
export function withAffiliateTracking(raw: string, slug: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }
  // A raw stored product URL can take precedence over the enriched Amazon URL.
  // Only repair a missing tag on an exact local product link. Never change ASIN or market.
  const market = url.hostname.toLowerCase().replace(/^www\./, '');
  if ((market === 'amazon.in' || market === 'amazon.com') &&
      url.protocol === 'https:' && !url.port && !url.username && !url.password &&
      /\/(?:dp|gp\/product|gp\/aw\/d)\/[a-z0-9]{10}(?:\/|$)/i.test(url.pathname) &&
      !url.searchParams.getAll('tag').some(value => value.trim())) {
    url.searchParams.set('tag', market === 'amazon.in' ? 'alayainsider-21' : 'alayainsider-20');
    return url.toString();
  }
  if (url.hostname === 'track.vcommission.com') return withVcommissionSubId(raw, url, slug);
  if (!ADMITAD_HOSTS.has(url.hostname.toLowerCase())) return raw;
  if (!url.searchParams.get('subid')) url.searchParams.set('subid', 'alayainsider');
  if (!url.searchParams.get('subid1')) {
    const value = String(slug || '').trim().slice(0, 64);
    if (value) url.searchParams.set('subid1', value);
  }
  return url.toString();
}
