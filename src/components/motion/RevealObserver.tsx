'use client';

import { useEffect } from 'react';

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
 * FAILURE MODES, all of them "content visible":
 *   - JS disabled / blocked / errored  → no `.reveal-ready`, nothing hidden
 *   - prefers-reduced-motion: reduce   → nothing hidden (checked twice: here
 *                                        and in globals.css)
 *   - no IntersectionObserver          → nothing hidden
 *   - scroll-driven animations present → this opts out entirely and lets the
 *                                        CSS `view()` timeline do the work
 *   - above the fold at mount          → marked visible synchronously, before
 *                                        the hiding class lands, so the LCP
 *                                        never flashes or fades
 */
export default function RevealObserver() {
  useEffect(() => {
    const root = document.documentElement;
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (nodes.length === 0) return;

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
    const nativeTimeline =
      typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
        ? CSS.supports('animation-timeline: view()')
        : false;

    // Nothing to schedule: leave the DOM untouched and let the page render as
    // it always has. This is the branch most visitors on Safari/Firefox with
    // reduced motion will take.
    if (reduced || nativeTimeline || typeof IntersectionObserver === 'undefined') {
      nodes.forEach((n) => n.classList.add('is-visible'));
      return;
    }

    // Anything already on screen is marked visible BEFORE the class that hides
    // [data-reveal] is added, so the first paint is never a blank hero.
    const inView = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return r.top < window.innerHeight && r.bottom > 0;
    };
    for (const n of nodes) if (inView(n)) n.classList.add('is-visible');

    root.classList.add('reveal-ready');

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

    for (const n of nodes) if (!n.classList.contains('is-visible')) io.observe(n);
    return () => io.disconnect();
  }, []);

  return null;
}
