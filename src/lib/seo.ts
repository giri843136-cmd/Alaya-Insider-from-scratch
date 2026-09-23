/**
 * TASK 7 (owner queue, landed 2026-09-23): canonical + meta.
 *
 * THE DEFECT: no public page emitted <link rel="canonical"> — the archive guard's
 * own thin-content regime marks thin subcategories noindex, but nothing anywhere
 * declared the single indexable URL for a page, so query-sorted and filtered
 * variants (/products?search=…, ?sort=…) are all equally canonical to a crawler.
 *
 * THE RULE (single source): every INDEXABLE public page self-canonicalizes to its
 * path-only form. Query strings are never canonical — /products?search=Aesop
 * canonicalizes to /products; /category/beauty/skincare canonicalizes to itself.
 *
 * Same base-URL rule as src/app/sitemap.ts:
 *   NEXT_PUBLIC_SITE_URL || 'https://alayainsider.com'
 */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://alayainsider.com';

/**
 * Build the canonical URL for a path. Self-canonical rule:
 * path-only, no query, no fragment, no trailing slash beyond root.
 */
export function canonicalFor(path: string): string {
  const clean = path.split('?')[0].split('#')[0];
  const noTrailing = clean.length > 1 ? clean.replace(/\/+$/, '') : clean;
  return `${SITE_URL}${noTrailing === '' ? '/' : noTrailing}`;
}

/**
 * Metadata fragment: spread into a page's metadata/generateMetadata return.
 * Emits alternates.canonical (renders <link rel="canonical"> in the head).
 */
export function canonicalMeta(path: string) {
  return { alternates: { canonical: canonicalFor(path) } };
}
