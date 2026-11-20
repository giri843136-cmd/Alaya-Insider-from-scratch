'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

/**
 * The merch rail — the horizontal product band a mass-market storefront runs
 * between its card rows (owner instruction, 2026-11-19: "product placements …
 * same as amazon.com").
 *
 * It is a BAND, not a section: a dark ground, a bold heading with a chevron
 * that opens the full listing, then a swipeable track of white product tiles.
 *
 * HONESTY RULES (unchanged, and they are why this card has no price line):
 * the catalogue carries no live price, so the only price copy is the honest
 * "See live price on Amazon" note — never an invented number, never a
 * discount badge, never a strike-through.
 */
export default function ProductRail({
  title,
  subtitle,
  href,
  linkLabel,
  products,
  tone = 'forest',
}: {
  title: string;
  subtitle?: string;
  href: string;
  linkLabel?: string;
  products: any[];
  tone?: 'forest' | 'light';
}) {
  const track = useRef<HTMLDivElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  // The arrows only appear when there is somewhere to go — a dead arrow on a
  // five-item rail is worse than no arrow.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const sync = () => {
      setAtStart(el.scrollLeft <= 2);
      setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 2);
    };
    sync();
    el.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    return () => {
      el.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, [products.length]);

  const scrollBy = (direction: -1 | 1) => {
    const el = track.current;
    if (!el) return;
    el.scrollBy({ left: direction * Math.max(320, el.clientWidth * 0.8), behavior: 'smooth' });
  };

  if (!products || products.length === 0) return null;

  const dark = tone === 'forest';

  return (
    <section className={dark ? 'shop-band' : 'bg-cream'} aria-label={title} data-home-rail={title}>
      <div className="container-page py-6 sm:py-7">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div className="min-w-0">
            {/* The band title is a real heading (h2) whose link opens the full
                listing — the subtitle sits directly under it. */}
            <h2 className={dark ? 'shop-band-head' : 'shop-band-head !text-ink'}>
              <Link href={href} className="inline-flex items-center gap-1.5 hover:underline hover:underline-offset-4">
                <span>{title}</span>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M9 6l6 6-6 6" />
                </svg>
              </Link>
            </h2>
            {subtitle && (
              <p className={`mt-1 text-[13px] ${dark ? 'text-white/70' : 'text-ink-muted'}`}>{subtitle}</p>
            )}
          </div>
          {linkLabel && (
            <Link
              href={href}
              className={`hidden shrink-0 text-[12.5px] font-semibold underline underline-offset-4 sm:block ${dark ? 'text-white/85 hover:text-white' : 'text-ink hover:text-accent'}`}
            >
              {linkLabel}
            </Link>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => scrollBy(-1)}
            aria-label="Scroll back"
            data-at-end={atStart}
            className="rail-arrow -left-3.5"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => scrollBy(1)}
            aria-label="Scroll forward"
            data-at-end={atEnd}
            className="rail-arrow -right-3.5"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>

          <div ref={track} className="rail-track">
            {products.map((p) => (
              <div key={p.id} className="rail-item w-[152px] sm:w-[210px] lg:w-[228px]">
                <article className="rail-card group">
                  <Link href={`/product/${p.slug}`} className="block" tabIndex={-1} aria-hidden="true">
                    <span className="relative block aspect-square overflow-hidden rounded-md bg-white">
                      {p.primary_image ? (
                        <img
                          src={p.primary_image}
                          alt={p.image_alt || p.name}
                          width={320}
                          height={320}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-contain p-1.5 transition-transform duration-500 ease-out-expo group-hover:scale-[1.04]"
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-[22px] text-warm/40" aria-hidden="true">A</span>
                      )}
                    </span>
                  </Link>
                  <h3 className="mt-2 line-clamp-2 text-[12.5px] leading-snug text-[#0f1111]">
                    <Link href={`/product/${p.slug}`} className="hover:underline">{p.name}</Link>
                  </h3>
                  {p.brand_name && <p className="mt-0.5 truncate text-[11px] text-ink-muted">{p.brand_name}</p>}
                  <p className="mt-auto pt-1.5 text-[11px] italic text-ink-muted/80">See live price on Amazon</p>
                </article>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
