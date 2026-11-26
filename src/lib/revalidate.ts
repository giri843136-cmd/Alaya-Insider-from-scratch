import { revalidatePath } from 'next/cache';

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
