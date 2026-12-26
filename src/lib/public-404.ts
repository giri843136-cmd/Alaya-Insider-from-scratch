/**
 * WHICH PUBLIC URLS NAME A RESOURCE THAT DOES NOT EXIST?
 *
 * Pure decision logic — no database, no framework — so the rule can be tested
 * exhaustively and the proxy can stay a thin adapter. `public-path-exists.ts`
 * supplies the database half.
 *
 * WHY THIS EXISTS: `notFound()` from a page component produces an empty
 * `<body>` in Next 16.4.6 (upstream #99793 / #100596 / #99287). The proxy can
 * answer a URL that certainly names nothing BEFORE Next renders, and hand back
 * a real page. See src/lib/not-found-page.ts.
 *
 * THE SAFETY RULE. This may only fire on a certainty. Anything that could still
 * resolve through a redirect — a flat legacy category URL, a case variant — is
 * left alone, because a wrong 404 here would break a link that works today.
 */

export type PublicResourceKind =
  | 'product'
  | 'brand'
  | 'journal'
  | 'collection'
  | 'comparison'
  | 'page'
  | 'category';

export interface PublicResourcePath {
  kind: PublicResourceKind;
  /** The value that decides existence. For a category it is the LAST segment. */
  slug: string;
  /** Every category segment, in order (used by the redirect table). */
  segments: string[];
}

/**
 * Top-level routes that are real pages. A single-segment URL not in this set
 * falls through to `src/app/(public)/[slug]/page.tsx`, which serves the legal
 * pages and returns 404 for anything else — so "not reserved and not a page
 * row" is a certainty, not a guess.
 *
 * Keep in step with the page components under src/app/(public).
 * (`/product`, `/brand`, `/category` are here for completeness: as bare,
 * slugless paths they match no page and Next's own 404 handles them.)
 */
export const RESERVED_TOP_LEVEL = new Set([
  'product',
  'products',
  'brand',
  'brands',
  'category',
  'categories',
  'collections',
  'buying-guides',
  'collection',
  'compare',
  'comparisons',
  'journal',
  'search',
  'discover',
  'showroom',
  'looks',
  'saved',
  'about',
  'contact',
  'admin',
  'api',
  'md',
  'go',
  'sitemap',
  'images',
  'uploads',
  'fonts',
  '_next',
  '.well-known',
]);

const SLUG = /^[a-z0-9][a-z0-9._-]*$/i;

/**
 * Classify a pathname as "this URL names one public resource".
 * Returns null when the path is not one of the shapes below, or when it is
 * something the storefront must leave to Next (assets, admin, APIs, bare
 * sections, the 410 surface).
 */
export function classifyPublicResource(pathname: string): PublicResourcePath | null {
  if (!pathname.startsWith('/')) return null;
  const segments = pathname.split('/').filter(Boolean).map(decodeSegment);
  if (!segments.length || segments.length > 4) return null;
  if (segments.some((s) => s === null)) return null;
  const parts = segments as string[];
  if (!parts.every((s) => SLUG.test(s))) return null;
  // A single segment carrying a dot is a FILE, not a page slug — robots.txt,
  // sitemap.xml, the agent index, the manifest, a favicon. Slugs are minted by
  // slugify and never contain one. Files are Next's business, so step aside.
  if (parts.length === 1 && parts[0].includes('.')) return null;

  // /product/<slug> — the 410 tombstone surface (/product/<slug>/gone) is
  // three segments and deliberately left to its own route.
  if (parts[0] === 'product' && parts.length === 2) {
    return { kind: 'product', slug: parts[1], segments: parts };
  }
  if (parts[0] === 'brand' && parts.length === 2) {
    return { kind: 'brand', slug: parts[1], segments: parts };
  }
  if (parts[0] === 'journal' && parts.length === 2) {
    return { kind: 'journal', slug: parts[1], segments: parts };
  }
  if (parts[0] === 'collections' && parts.length === 2) {
    return { kind: 'collection', slug: parts[1], segments: parts };
  }
  if (parts[0] === 'compare' && parts.length === 2) {
    return { kind: 'comparison', slug: parts[1], segments: parts };
  }
  // /category/<a>[/<b>[/<c>]] — any depth. The deciding value is the last
  // segment; the full path is offered to the redirect table by the caller.
  if (parts[0] === 'category' && parts.length >= 2) {
    return { kind: 'category', slug: parts[parts.length - 1], segments: parts.slice(1) };
  }
  // /<slug> — the legal-page catch-all.
  if (parts.length === 1 && !RESERVED_TOP_LEVEL.has(parts[0].toLowerCase())) {
    return { kind: 'page', slug: parts[0], segments: parts };
  }
  return null;
}

function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null; // malformed escape: not ours to judge
  }
}

/**
 * True only when the resource certainly does not exist.
 *
 * `exists` is asked a single question per candidate and must answer "could this
 * URL still resolve?" — including by redirect.
 */
export function isCertainlyMissing(
  pathname: string,
  exists: (target: PublicResourcePath) => boolean,
): PublicResourcePath | null {
  const target = classifyPublicResource(pathname);
  if (!target) return null;
  try {
    return exists(target) ? null : target;
  } catch {
    // A database hiccup must never turn a live page into a 404.
    return null;
  }
}
