'use client';

import { Children, useEffect, useRef, useState, type ReactNode } from 'react';

/** Browse the real department banners without replacing their links or artwork. */
export default function DepartmentBannerCarousel({ children }: { children?: ReactNode }) {
  const slides = Children.toArray(children);
  const [active, setActive] = useState(0);
  const carouselRef = useRef<HTMLDivElement>(null);
  const dotsRef = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const preloaded = useRef(new Map<string, HTMLImageElement>());
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  // Selecting an arrow or dot stops auto-rotation, without adding a play/pause button.
  const [interacted, setInteracted] = useState(false);
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (slides.length < 2 || hovered || focused || interacted || media?.matches) return;
    const timer = window.setInterval(() => (!media?.matches && setActive(i => (i + 1) % slides.length)), 7000);
    return () => window.clearInterval(timer);
  }, [slides.length, hovered, focused, interacted]);
  // Hidden lazy images are not fetched by browsers. Warm only the adjacent
  // responsive candidates after the current banner has loaded, at low priority.
  // This avoids a blank slide without competing with the first/LCP image.
  useEffect(() => {
    if (slides.length < 2) return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (connection?.saveData || connection?.effectiveType === 'slow-2g' || connection?.effectiveType === '2g') return;
    const elements = carouselRef.current?.querySelectorAll<HTMLElement>('.department-carousel-slide');
    const currentIndex = Math.min(active, slides.length - 1);
    const currentImage = elements?.[currentIndex]?.querySelector('img');
    if (!currentImage) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      timer = setTimeout(() => {
        for (const index of [(currentIndex + 1) % slides.length, (currentIndex - 1 + slides.length) % slides.length]) {
          const image = elements?.[index]?.querySelector('img');
          const src = image?.getAttribute('src');
          if (!image || !src || preloaded.current.has(src)) continue;
          const preload = new window.Image();
          preload.fetchPriority = 'low';
          preload.sizes = image.getAttribute('sizes') || '100vw';
          preload.srcset = image.getAttribute('srcset') || '';
          preload.src = src;
          preloaded.current.set(src, preload);
        }
      }, 1000);
    };
    if (currentImage.complete) schedule();
    else {
      currentImage.addEventListener('load', schedule, { once: true });
      currentImage.addEventListener('error', schedule, { once: true });
    }
    return () => {
      currentImage.removeEventListener('load', schedule);
      currentImage.removeEventListener('error', schedule);
      if (timer) clearTimeout(timer);
    };
  }, [active, slides.length]);
  // Keep the selected dot visible inside the mobile-only scrolling dot strip.
  useEffect(() => {
    const dots = dotsRef.current;
    const selected = dots?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!dots || !selected || dots.scrollWidth <= dots.clientWidth) return;
    const start = selected.offsetLeft - dots.offsetLeft;
    if (start < dots.scrollLeft) dots.scrollLeft = start;
    else if (start + selected.offsetWidth > dots.scrollLeft + dots.clientWidth) {
      dots.scrollLeft = start + selected.offsetWidth - dots.clientWidth;
    }
  }, [active]);
  if (!slides.length) return null;
  const current = Math.min(active, slides.length - 1);
  const move = (delta: number) => { setInteracted(true); setActive((current + delta + slides.length) % slides.length); };
  const startSwipe = (event: React.TouchEvent<HTMLDivElement>) => {
    touchStart.current = null;
    if (event.touches.length !== 1 || (event.target as Element).closest('button')) return;
    touchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  };
  const endSwipe = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || event.changedTouches.length !== 1) return;
    const x = event.changedTouches[0].clientX - start.x;
    const y = event.changedTouches[0].clientY - start.y;
    if (Math.abs(x) >= 50 && Math.abs(x) > Math.abs(y) * 1.5) move(x < 0 ? 1 : -1);
  };

  return (
    <div ref={carouselRef} className="department-carousel" role="region" aria-label="Featured departments" aria-roledescription="carousel" onTouchStart={startSwipe} onTouchEnd={endSwipe} onTouchCancel={() => { touchStart.current = null; }} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onFocus={() => setFocused(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }}>
      {slides.map((slide, index) => (
        <div key={index} className="department-carousel-slide" hidden={index !== current} role="group" aria-roledescription="slide" aria-label={`${index + 1} of ${slides.length}`}>
          {slide}
        </div>
      ))}
      {slides.length > 1 && (
        <>
          <button type="button" className="department-carousel-arrow previous" onClick={() => move(-1)} aria-label="Previous department">‹</button>
          <button type="button" className="department-carousel-arrow next" onClick={() => move(1)} aria-label="Next department">›</button>
          <div ref={dotsRef} className="department-carousel-dots" aria-label="Choose department">
            {slides.map((_, index) => (
              <button key={index} type="button" onClick={() => { setInteracted(true); setActive(index); }} aria-label={`Show department ${index + 1}`} aria-pressed={index === current} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
