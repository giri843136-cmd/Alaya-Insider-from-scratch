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
