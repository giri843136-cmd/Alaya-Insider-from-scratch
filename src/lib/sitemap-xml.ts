/**
 * SITEMAP XML — written by hand because Next's metadata route cannot split.
 *
 * Owner (2026-11-27): "in future we will add products upto 2L it should handle
 * everything perfectly." At two lakh products one sitemap file is 34 MB and
 * 200,013 URLs. A sitemap may hold 50,000 URLs / 50 MB uncompressed; the rest is
 * ignored, so the catalogue would quietly stop being indexed. The protocol's own
 * answer is a sitemap INDEX pointing at several files, which is what this pair of
 * routes emits — and `buildSitemapEntries()` stays the single list, so no surface
 * grows a second definition of "what is published".
 *
 * Sizes are chosen with headroom: 45,000 URLs per file, so a product gaining a
 * gallery image (one URL each, not a factor here) or a few new departments can
 * never push a file over the hard limit.
 */

export const SITEMAP_URL_LIMIT = 45000;

export type SitemapEntry = {
  url: string;
  lastModified?: string | Date | null;
  changeFrequency?: string;
  priority?: number;
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function iso(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  // Already-normalised values pass through; anything else is left out rather
  // than emitted as an invalid <lastmod> (crawlers reject the whole file).
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value : null;
}

export function renderUrlset(entries: SitemapEntry[]): string {
  const urls = entries.map((e) => {
    const parts = [`<loc>${escapeXml(e.url)}</loc>`];
    const lastmod = iso(e.lastModified);
    if (lastmod) parts.push(`<lastmod>${escapeXml(lastmod)}</lastmod>`);
    if (e.changeFrequency) parts.push(`<changefreq>${escapeXml(String(e.changeFrequency))}</changefreq>`);
    if (typeof e.priority === 'number') parts.push(`<priority>${e.priority}</priority>`);
    return `<url>${parts.join('')}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>`;
}

export function renderSitemapIndex(baseUrl: string, count: number): string {
  const items = Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    return `<sitemap><loc>${escapeXml(`${baseUrl.replace(/\/+$/, '')}/sitemap-${n}.xml`)}</loc></sitemap>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${items.join('\n')}
</sitemapindex>`;
}

export function shardCount(total: number): number {
  return Math.max(1, Math.ceil(total / SITEMAP_URL_LIMIT));
}

/** One shard, 1-based, clamped to the last real one (a stale crawler URL still gets content). */
export function shardOf(entries: SitemapEntry[], n: number): SitemapEntry[] {
  const total = shardCount(entries.length);
  const index = Math.min(Math.max(1, Math.floor(n) || 1), total);
  const start = (index - 1) * SITEMAP_URL_LIMIT;
  return entries.slice(start, start + SITEMAP_URL_LIMIT);
}
