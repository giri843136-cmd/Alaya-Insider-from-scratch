'use client';

import Link from 'next/link';
import WishlistButton from './WishlistButton';
import CompareButton from './CompareButton';
import { isLinkedSupplierImage } from '@/lib/linked-supplier-images';
import ProductPlaceholder from './ProductPlaceholder';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { FALLBACK_STEP, railKeyAction, railScrollTarget } from '@/lib/rail-keys';
import Image from 'next/image';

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
 * "See today's price" note — never an invented number, never a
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

  // A rail that animates for a visitor who asked it not to is worse than a rail
  // that jumps — so the behaviour is decided per call, not baked in.
  const scrollBehavior = useCallback((): ScrollBehavior => {
    if (typeof window === 'undefined') return 'auto';
    return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'auto' : 'smooth';
  }, []);

  const scrollBy = (direction: -1 | 1) => {
    const el = track.current;
    if (!el) return;
    el.scrollBy({ left: direction * Math.max(320, el.clientWidth * 0.8), behavior: scrollBehavior() });
  };

  // One card plus one gap, measured — the width classes are responsive, so a
  // hard-coded step would be wrong at two of the three breakpoints.
  const step = () => {
    const el = track.current;
    const first = el?.firstElementChild as HTMLElement | null | undefined;
    if (!el || !first) return FALLBACK_STEP;
    const gap = parseFloat(getComputedStyle(el).columnGap || '0') || 0;
    return first.getBoundingClientRect().width + gap || FALLBACK_STEP;
  };

  /**
   * Keyboard: the rail is a scroll container, so it is focusable and answers
   * ArrowLeft / ArrowRight / Home / End. Nothing else is intercepted — no
   * PageUp/PageDown, no vertical arrows, no key handling once focus is inside a
   * card (the handler is on the track and checks the target).
   */
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return; // a focused card keeps its own keys
    if (e.metaKey || e.ctrlKey || e.altKey) return; // never shadow a browser shortcut
    const action = railKeyAction(e.key);
    if (!action) return;
    const el = track.current;
    if (!el) return;
    e.preventDefault();
    el.scrollTo({
      left: railScrollTarget(action, {
        scrollLeft: el.scrollLeft,
        clientWidth: el.clientWidth,
        scrollWidth: el.scrollWidth,
        step: step(),
      }),
      behavior: scrollBehavior(),
    });
  };

  if (!products || products.length === 0) return null;

  const dark = tone === 'forest';

  return (
    <section className={dark ? 'shop-band storefront-rail' : 'bg-cream storefront-rail'} aria-label={title} data-home-rail={title}>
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

          <div
            ref={track}
            className="rail-track focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-current/60"
            tabIndex={0}
            role="region"
            aria-label={`${title} — product rail, use the arrow keys to browse`}
            onKeyDown={onKeyDown}
          >
            {products.map((p, index) => (
              <div
                key={p.id}
                className="rail-item w-[152px] sm:w-[210px] lg:w-[228px]"
                data-reveal
                style={{ '--reveal-delay': `${Math.min(index, 7) * 45}ms` } as CSSProperties}
              >
                <article className="rail-card group relative" data-product-selection={p.slug}>
                  <Link href={`/product/${p.slug}`} className="block" tabIndex={-1} aria-hidden="true">
                    <span className="relative block aspect-square overflow-hidden rounded-md bg-[#eae4da]">
                      {p.primary_image && isLinkedSupplierImage(p.primary_image) ? (
                        /* A permitted supplier CDN link, fetched by the visitor's
                           browser — see ProductCard.tsx for why the optimizer
                           cannot be used for those. */
                        <img
                          src={p.primary_image}
                          alt={p.image_alt || p.name}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out-expo group-hover:scale-[1.04]"
                        />
                      ) : p.primary_image ? (
                        <Image
                          src={p.primary_image}
                          alt={p.image_alt || p.name}
                          fill
                          sizes="(max-width: 640px) 45vw, 320px"
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-500 ease-out-expo group-hover:scale-[1.04]"
                        />
                      ) : (
                        <ProductPlaceholder
                          name={p.name}
                          category={p.category_name ?? null}
                          seed={(p as { india_asin?: string }).india_asin ?? p.slug ?? p.name}
                          className="h-full w-full"
                        />
                      )}
                    </span>
                  </Link>
                  <WishlistButton className="rail-save" product={{slug:p.slug,name:p.name,brand:p.brand_name,image:p.primary_image}} />
                  <CompareButton className="rail-compare" product={{slug:p.slug,name:p.name,brand:p.brand_name,image:p.primary_image}} />
                  {p.category_name && <span className="rail-dept">{p.category_name}</span>}
                  <h3 className="mt-2 line-clamp-2 text-[12.5px] leading-snug text-[#0f1111]">
                    <Link href={`/product/${p.slug}`} className="break-words hover:underline">{p.name}</Link>
                  </h3>
                  {p.brand_name && <p className="mt-0.5 truncate text-[11px] text-ink-muted">{p.brand_name}</p>}
                  {Number((p as any).previous_price) > 0 && Number((p as any).current_price) > 0 && Number((p as any).previous_price) > Number((p as any).current_price) && (
                    <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-sage">Price reduced at retailer</p>
                  )}
                  <Link href={`/product/${p.slug}`} className="shop-detail-link" aria-label={'View details for '+p.name}>View details <span aria-hidden="true">→</span></Link>
                </article>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
