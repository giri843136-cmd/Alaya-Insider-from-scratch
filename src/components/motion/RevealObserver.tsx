'use client';

import { useEffect } from 'react';
import { isEligible, shouldAnimate } from '@/lib/reveal-policy';

/**
 * ENTRANCE MOTION — one observer for the whole page, no wrappers.
 *
 * WHY THIS SHAPE. Six MotionSites-derived ideas are worth having on this site
 * (scroll reveal, stagger, hover lift, arrow nudge, image crossfade, press
 * feedback) and four are not (autoplay video hero, 3D objects, liquid glass,
 * scroll hijacking). Everything in the "not" column costs main-thread time or
 * steals the scroll; everything in the "yes" column is a transform and an
 * opacity, which the compositor can run for free.
 *
 * Four of the six already existed before this file:
 *
 *   - hover lift / zoom ............ `.shop-card`, `.media-zoom`, `hover:-translate-y-1`
 *   - arrow nudge .................. `.link-arrow svg`
 *   - image crossfade .............. ProductCard's second-shot opacity layer
 *   - press feedback ............... `.btn:active { transform: translateY(1px) }`
 *
 * The missing one was ENTRANCE, and the repo already carried its CSS
 * (`.reveal`, `.reveal-ready`, `--reveal-delay`) with no consumer — the class
 * was applied nowhere in `src/`. This component is the consumer.
 *
 * DELIBERATELY NOT A WRAPPER COMPONENT. A `<Reveal>` that wraps children would
 * put a div between the locked layout's grid containers and their items, which
 * is how a `sm:row-span-2` banner band or an `aspect-[16/9]` tile silently
 * breaks. Marking the element that already exists (`data-reveal`) cannot
 * disturb layout, because it adds no box.
 *
 * REGISTRATION, NOT A GLOBAL HIDE. This component adds `.reveal-pending` to
 * the nodes it personally takes responsibility for. A rule like
 * `.reveal-ready [data-reveal] { opacity: 0 }` would also hide every card a
 * client component renders later — search results, the saved list, a filtered
 * catalogue — and those nodes are never observed, so they would stay invisible
 * forever. Here, an unregistered node is simply visible.
 *
 * FAILURE MODES, all of them "content visible":
 *   - JS disabled / blocked / errored  → nothing is registered, nothing hides
 *   - prefers-reduced-motion: reduce   → nothing is registered
 *   - no IntersectionObserver          → nothing is registered
 *   - scroll-driven animations present → this opts out entirely and lets the
 *                                        CSS `view()` timeline do the work
 *   - above the fold at mount          → never registered, so the LCP cannot
 *                                        flash hidden
 */
export default function RevealObserver() {
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (nodes.length === 0) return;

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
    const nativeTimeline =
      typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
        ? CSS.supports('animation-timeline: view()')
        : false;

    // Nothing to schedule: leave the DOM untouched and let the page render as
    // it always has. This is the branch a reduced-motion visitor takes.
    const animate = shouldAnimate({
      reducedMotion: reduced,
      nativeTimeline,
      hasIntersectionObserver: typeof IntersectionObserver !== 'undefined',
    });
    if (!animate) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target); // one-shot: re-animating on scroll-up is noise
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.08 },
    );

    for (const node of nodes) {
      // In view (or nearly): leave it alone entirely.
      if (!isEligible(node.getBoundingClientRect().top, window.innerHeight)) continue;
      node.classList.add('reveal-pending');
      io.observe(node);
    }

    return () => io.disconnect();
  }, []);

  return null;
}
