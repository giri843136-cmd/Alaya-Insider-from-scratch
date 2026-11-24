'use client';

import { useEffect, useRef } from 'react';
import { computeReadingProgress } from '@/lib/reading-progress';

/**
 * READING PROGRESS — a 3px line at the top of an article, drawn from the
 * article body, not from the page.
 *
 * WHY NOT CSS SCROLL-DRIVEN ANIMATION. `animation-timeline: scroll(root)`
 * measures the whole document, footer included, so a bar driven that way
 * reaches "100%" while the reader still has the affiliate disclosure and the
 * newsletter in front of them. The brief is explicit that progress must track
 * the article, so the range is the `[data-reading-range]` element and the
 * number comes from `computeReadingProgress`. The CSS still does all the
 * painting: this writes one custom property and one attribute, and the bar's
 * own `transform: scaleX()` does the rest — no layout, no paint of anything
 * but a 3px composite layer.
 *
 * WHY NOT REACT STATE. A scroll-driven `setState` re-renders the client tree on
 * every frame — the most common way a "nice touch" costs INP. This writes to
 * the DOM directly, inside a `requestAnimationFrame` that is scheduled at most
 * once per scroll burst.
 *
 * CLEANUP. One passive scroll listener, one passive resize listener, one
 * ResizeObserver (a late image or a rotated phone changes the height), all
 * removed on unmount. Unmount also cancels a pending frame, so nothing writes
 * to a detached node.
 */
export default function ReadingProgress() {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
    let range: HTMLElement | null = null;
    let frame = 0;

    const tick = () => {
      frame = 0;
      if (!range) return;
      const { top, height, bottom } = range.getBoundingClientRect();
      const { progress, visible } = computeReadingProgress({
        top,
        height,
        bottom,
        viewport: window.innerHeight,
      });
      bar.style.setProperty('--reading-progress', progress.toFixed(4));
      bar.dataset.visible = visible ? 'true' : 'false';
    };

    const measure = () => {
      range = document.querySelector<HTMLElement>('[data-reading-range]');
      if (range) {
        // The observer is attached to whichever element is the body now.
        ro?.disconnect();
        ro?.observe(range);
      }
      tick();
    };

    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(tick);
    };

    const onResize = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      tick();
    };

    // A reduced-motion reader still deserves to know where they are — this is
    // information, not decoration — but they get no travelling transition.
    if (reduced) bar.style.transition = 'none';

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;

    measure();

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    // Fonts landing late change the height of the body; re-measure once.
    document.fonts?.ready?.then(measure).catch(() => {});

    return () => {
      if (frame) cancelAnimationFrame(frame);
      ro?.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <div
      ref={barRef}
      className="reading-progress"
      data-visible="false"
      data-testid="reading-progress"
      aria-hidden="true"
    >
      <span />
    </div>
  );
}
