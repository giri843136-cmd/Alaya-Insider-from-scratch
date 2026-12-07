'use client';

import { Children, useEffect, useState, type ReactNode } from 'react';

/** Browse the real department banners without replacing their links or artwork. */
export default function DepartmentBannerCarousel({ children }: { children?: ReactNode }) {
  const slides = Children.toArray(children);
  const [active, setActive] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [manualPause, setManualPause] = useState(false);
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (slides.length < 2 || hovered || focused || manualPause || media?.matches) return;
    const timer = window.setInterval(() => setActive(i => (i + 1) % slides.length), 7000);
    return () => window.clearInterval(timer);
  }, [slides.length, hovered, focused, manualPause]);
  if (!slides.length) return null;
  const current = Math.min(active, slides.length - 1);
  const move = (delta: number) => setActive((current + delta + slides.length) % slides.length);

  return (
    <div className="department-carousel" role="region" aria-label="Featured departments" aria-roledescription="carousel" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onFocus={() => setFocused(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }}>
      {slides.map((slide, index) => (
        <div key={index} className="department-carousel-slide" hidden={index !== current} role="group" aria-roledescription="slide" aria-label={`${index + 1} of ${slides.length}`}>
          {slide}
        </div>
      ))}
      {slides.length > 1 && (
        <>
          <button type="button" className="department-carousel-arrow previous" onClick={() => move(-1)} aria-label="Previous department">‹</button>
          <button type="button" className="department-carousel-arrow next" onClick={() => move(1)} aria-label="Next department">›</button>
          <button type="button" className="absolute top-3 right-3 z-10 rounded bg-black/70 px-3 py-1 text-xs text-white" onClick={() => setManualPause(value => !value)} aria-label={manualPause ? "Resume automatic rotation" : "Pause automatic rotation"}>{manualPause ? "Play" : "Pause"}</button>
          <div className="department-carousel-dots" aria-label="Choose department">
            {slides.map((_, index) => (
              <button key={index} type="button" onClick={() => setActive(index)} aria-label={`Show department ${index + 1}`} aria-pressed={index === current} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
