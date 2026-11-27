import { revalidatePath } from 'next/cache';
import { clearSitemapCache } from '@/lib/sitemap-entries';
import { queueSeedRefresh } from '@/lib/persisted-seed';
import { bumpCatalogueRevision } from '@/lib/catalogue-revision';

/**
 * "Make an admin edit show up everywhere, at once." (owner, 2026-11-26)
 *
 * Two caches sit between a save and the next visitor:
 *
 *   1. the Next.js full-route cache (only matters for pages that are not
 *      force-dynamic — most of this site is dynamic, but the legal pages and a
 *      few listings do carry `revalidate`, and a stale one is still a stale
 *      price on a customer's screen);
 *   2. the CLIENT Router Cache inside every already-open browser — the reason
 *      an operator can save a product, navigate back to the storefront in the
 *      same tab and see the old value even though the server is correct.
 *
 * `revalidatePath('/', 'layout')` is the documented lever for both: it purges
 * the whole route tree and tells the client router cache that every route it
 * holds is stale. It costs one cheap invalidation per write, and writes are
 * rare compared with reads.
 *
 * Never throws: called at the tail of a write that has ALREADY committed. A
 * failed invalidation must not turn a successful save into a 500 for the
 * operator — the write is the thing that matters; the cache is best-effort
 * and the next request re-renders anyway (the catalogue pages are dynamic).
 */
export function revalidateCatalogue(paths: string[] = []): void {
  // Persist the invalidation in the shared DB so every Node worker sees admin
  // changes made by another process on its next request.
  try {
    bumpCatalogueRevision();
  } catch {
    /* never turn an already-committed admin save into a failed response */
  }
  try {
    revalidatePath('/', 'layout');
  } catch {
    /* outside a request scope (tests, scripts) — nothing to purge */
  }
  for (const p of paths) {
    try {
      revalidatePath(p);
    } catch {
      /* same */
    }
  }
}

/**
 * Which public pages one editor's change can move.
 *
 * Every write route calls `invalidateContent(area)`, so the dependency map
 * lives in ONE place instead of being re-derived (or forgotten) per handler.
 * The sets are deliberately generous: a product change moves its own page, the
 * listing, the homepage rails, search and the sitemap; a category change also
 * moves every product page that shows its name in a breadcrumb.
 */
export const CONTENT_AREAS = {
  product: ['/products', '/', '/search', '/sitemap.xml'],
  category: ['/categories', '/products', '/', '/sitemap.xml'],
  brand: ['/brands', '/products', '/', '/sitemap.xml'],
  collection: ['/collections', '/', '/sitemap.xml'],
  article: ['/journal', '/', '/sitemap.xml'],
  comparison: ['/compare', '/sitemap.xml'],
  homepage: ['/'],
  navigation: ['/'],
  settings: ['/'],
  page: ['/', '/sitemap.xml'],
  media: [],
} as const;

export type ContentArea = keyof typeof CONTENT_AREAS;

/**
 * Invalidate after a successful content write.
 *
 * `slug` is added to the set when the write touches one record, so the detail
 * page is purged explicitly as well as through the listing.
 *
 * Why the root-layout purge stays: every public page in this app is
 * `force-dynamic` (verified — `grep "export const dynamic"` across
 * src/app/(public)), and middleware answers `private, no-cache`. There is no
 * Full Route Cache to rebuild, so the purge is not expensive: what it does is
 * reset the CLIENT router cache and the handful of listing pages that really do
 * carry a `revalidate` window. A partial purge would leave an open tab serving
 * a pre-edit price, which is the bug this exists to prevent.
 */
/** Areas whose rows are in the shipped catalogue snapshot. */
const SEED_AREAS = new Set<ContentArea>(['product', 'category', 'brand', 'collection', 'article', 'comparison']);

export function invalidateContent(area: ContentArea, opts: { slug?: string | null; extra?: string[] } = {}): void {
  // The sitemap list is held for a minute in production (2 lakh capacity: a
  // crawler asks for the index and then five shards, and rebuilding the list five
  // times is 45 seconds). A save must not wait for that minute — dropping the
  // cache here keeps "the panel is the truth" exact.
  try {
    clearSitemapCache();
  } catch {
    /* the cache is best-effort; never fail a write over it */
  }
  // AND THE FALLBACK COPY FOLLOWS THE SAVE (owner: "when i delete it should
  // delete from everywhere … when i add it should add everywhere").
  // The shipped seed is what a deploy boots from when it replaces the database;
  // until now only a manual button refreshed it, so a delete could come back on
  // the next deploy. Every catalogue area now schedules the rewrite itself.
  if (SEED_AREAS.has(area)) {
    try {
      queueSeedRefresh(area);
    } catch {
      /* never fail a committed save over the fallback copy */
    }
  }

  const paths = new Set<string>([...(CONTENT_AREAS[area] || [])]);
  if (opts.slug) {
    const s = opts.slug.startsWith('/') ? opts.slug : `/${opts.slug}`;
    paths.add(s);
  }
  for (const p of opts.extra || []) paths.add(p);
  revalidateCatalogue([...paths]);
}
