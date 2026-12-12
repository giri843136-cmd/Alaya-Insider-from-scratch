/**
 * WHEN a node may be hidden for an entrance reveal — the policy, separate from
 * the observer so it can be tested without a browser.
 *
 * Two decisions, both of which have a failure mode the site cannot afford:
 *
 *  - `shouldAnimate` : if JavaScript is asked not to animate (reduced motion),
 *    or the browser can already run a `view()` timeline on its own, or there is
 *    no IntersectionObserver to notice the node entering, then NOTHING is
 *    hidden. The page renders exactly as it would with the feature absent.
 *
 *  - `isEligible`    : only nodes comfortably below the fold are ever hidden.
 *    An element the visitor can already see is never touched, so the hero and
 *    the LCP image cannot flash — and an element just past the fold has 80px
 *    of travel in hand before it can be mid-fade.
 */

/** A node must be at least this far below the fold to be animated. */
export const REVEAL_MARGIN = 80;

export function shouldAnimate(opts: {
  reducedMotion: boolean;
  nativeTimeline: boolean;
  hasIntersectionObserver: boolean;
}): boolean {
  return !opts.reducedMotion && !opts.nativeTimeline && opts.hasIntersectionObserver;
}

export function isEligible(top: number, innerHeight: number): boolean {
  if (!Number.isFinite(top) || !Number.isFinite(innerHeight)) return false;
  return top > innerHeight + REVEAL_MARGIN;
}
