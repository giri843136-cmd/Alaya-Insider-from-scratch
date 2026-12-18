'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ProductPlaceholder from './ProductPlaceholder';
import Image from 'next/image';
import { isLinkedSupplierImage } from '@/lib/linked-supplier-images';

/**
 * PERF 2026-11-26 — the frame's photograph is the PDP's LCP element.
 *
 * The frame deliberately hugs the photograph instead of forcing a ratio, so its
 * intrinsic size has to stay the file's own: `next/image` needs width/height for
 * that, and the widths live in the database, not the component. Serving the
 * optimiser's derivative directly keeps the *exact* intrinsic ratio (the
 * optimiser never crops — it only re-scales), so layout, framing and the
 * `object-contain` edges are untouched while a 176 KB phone-camera JPEG becomes
 * a ~20 KB AVIF at the width it is actually drawn. Widths are the configured
 * device sizes, so every candidate is one the optimiser will serve.
 *
 * Local `/images/…` and served `/api/uploads/<filename>` paths are rewritten;
 * other URLs continue to use their original source.
 */
const GALLERY_WIDTHS = [640, 828, 1080, 1200, 1920] as const;

function optimizedArt(src: string, fallbackWidth = 1080): { src: string; srcSet?: string } {
  if (!src.startsWith('/images/') && !/^\/api\/uploads\/[^/?#]+$/.test(src)) return { src };
  const at = (w: number) => `/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=75`;
  return { src: at(fallbackWidth), srcSet: GALLERY_WIDTHS.map((w) => `${at(w)} ${w}w`).join(', ') };
}

/**
 * The PDP media block, 2026 editorial pass: one large frame, a numbered thumb
 * rail, no arrows. Images are the row's own listing art (never generated) and
 * the frame is white on purpose — Amazon-style product shots are already
 * cut out, so `object-contain` keeps every edge the owner shipped.
 *
 * With a single image the rail disappears and the block degrades to exactly
 * what it was: one framed photograph. With two or more, the frame opens a
 * keyboard-complete dialog (Escape/arrows/Home/End, trapped focus, scroll
 * lock) and the first image stays in the server-rendered markup so the PDP's
 * affiliate byte tests still find it without JS.
 */
export default function ProductGallery({
  images,
  alt,
  badge,
  fallbackName = '',
  fallbackCategory = null,
  fallbackSeed = null,
}: {
  images: string[];
  alt: string;
  badge?: React.ReactNode;
  /** AUDIT 2026-11-26: a product with no photograph used to render an empty grey
   *  frame with a decorative icon — no image, no name, nothing a shopper or a
   *  screen reader could use. The PDP now shows the same generated artwork the
   *  cards show (original work, never an Amazon asset), with its own aria-label. */
  fallbackName?: string;
  fallbackCategory?: string | null;
  fallbackSeed?: string | null;
}) {
  // Main caps the rail at six; the counter speaks about the same list.
  // Memoised so `show` below keeps a stable identity:  the React Compiler
  // rejects a `useCallback` whose dependency list does not match its own
  // inference, and a fresh array every render forced exactly that mismatch.
  const list = useMemo(() => images.filter(Boolean).slice(0, 6), [images]);
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  /**
   * MOTION GATE: the first frame is the product page's LCP element. Chromium can
   * defer an LCP candidate while it is mid-fade, so the swap animation must not
   * exist on first paint. It is switched on only once the visitor has actually
   * picked a frame — by which time the page is painted and the image is no longer
   * a candidate.
   */
  const [hasBrowsed, setHasBrowsed] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const multi = list.length > 1;
  const safeActive = Math.min(active, Math.max(list.length - 1, 0));
  const current = list[safeActive] || '';
  // Computed once per render (plain strings): the optimiser URLs for the frame
  // and for the lightbox copy, which is allowed a larger candidate.
  const art = optimizedArt(current);
  const artLarge = optimizedArt(current, 1920);
  // If the host's image optimizer is unavailable, retain the original photo.
  const useOriginalOnError = (event: React.SyntheticEvent<HTMLImageElement>) => {
    const image = event.currentTarget;
    if (art.src !== current && image.getAttribute('src') !== current) {
      image.removeAttribute('srcset');
      image.src = current;
    }
  };

  const show = useCallback(
    (index: number) => {
      if (list.length === 0) return;
      setHasBrowsed(true);
      setActive(((index % list.length) + list.length) % list.length);
    },
    [list, setActive],
  );

  const openViewer = (event: React.MouseEvent<HTMLButtonElement>) => {
    openerRef.current = event.currentTarget;
    setOpen(true);
  };

  const showRelative = useCallback((step: number) => {
    if (!list.length) return;
    setHasBrowsed(true);
    setActive(previous => (previous + step + list.length) % list.length);
  }, [list.length]);

  // Lightbox lifecycle: scroll lock (padded by the scrollbar so the page does
  // not shift), initial focus on the close button, key handling and a focus
  // trap. Restoring the opener's focus on close is part of the contract.
  useEffect(() => {
    if (!open) return;
    const body = document.body;
    const previousOverflow = body.style.overflow;
    const previousPaddingRight = body.style.paddingRight;
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    const triggerNode = openerRef.current;

    body.style.overflow = 'hidden';
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
    closeRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        showRelative(1);
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        showRelative(-1);
        return;
      }
      if (event.key === 'Home') {
        event.preventDefault();
        show(0);
        return;
      }
      if (event.key === 'End') {
        event.preventDefault();
        show(list.length - 1);
        return;
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])'),
        ).filter((el) => !el.hasAttribute('disabled'));
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      body.style.overflow = previousOverflow;
      body.style.paddingRight = previousPaddingRight;
      triggerNode?.focus();
    };
  }, [open, show, showRelative, list.length]);

  // The buy bar listens for this instead of sharing state with the gallery.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('pdp:lightbox', { detail: { open } }));
  }, [open]);

  return (
    <div data-gallery className="product-gallery">
      <div className="gallery-frame group relative overflow-hidden rounded-[28px] border border-line bg-white">
        {current ? (
          /* 2026-11-20: the frame hugs the photograph instead of forcing a
             ratio — a fixed 4:3 box pillarboxed every landscape listing shot
             and, on a wide screen, left a hand's depth of white under it. */
          <div className="flex w-full items-center justify-center p-3 sm:p-4">
            {multi ? (
              <button
                type="button"
                onClick={openViewer}
                onPointerMove={(event) => {
                  if (event.pointerType !== 'mouse') return;
                  const rect = event.currentTarget.getBoundingClientRect();
                  event.currentTarget.style.setProperty('--zoom-x', `${(event.clientX - rect.left) / rect.width * 100}%`);
                  event.currentTarget.style.setProperty('--zoom-y', `${(event.clientY - rect.top) / rect.height * 100}%`);
                }}
                aria-label={`Open image ${safeActive + 1} of ${list.length} for ${alt}`}
                className="gallery-image-trigger flex w-full cursor-zoom-in items-center justify-center"
              >
                <img
                  key={current}
                  src={art.src}
                  srcSet={art.srcSet}
                  onError={useOriginalOnError}
                  sizes="(max-width: 640px) 92vw, (max-width: 1024px) 60vw, 560px"
                  alt={alt}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  fetchPriority={hasBrowsed ? 'auto' : 'high'}
                  className={`mx-auto block h-auto max-h-[clamp(240px,42vw,560px)] w-auto max-w-full object-contain motion-safe:transition-transform motion-safe:duration-700 ease-out-expo group-hover:scale-[1.02] motion-reduce:transform-none ${hasBrowsed ? 'frame-in' : ''}`}
                />
              </button>
            ) : (
              <img
                key={current}
                src={art.src}
                srcSet={art.srcSet}
                onError={useOriginalOnError}
                sizes="(max-width: 640px) 92vw, (max-width: 1024px) 60vw, 560px"
                alt={alt}
                decoding="async"
                referrerPolicy="no-referrer"
                fetchPriority={hasBrowsed ? 'auto' : 'high'}
                className={`mx-auto block h-auto max-h-[clamp(240px,42vw,560px)] w-auto max-w-full object-contain motion-safe:transition-transform motion-safe:duration-700 ease-out-expo group-hover:scale-[1.02] motion-reduce:transform-none ${hasBrowsed ? 'frame-in' : ''}`}
              />
            )}
          </div>
        ) : (
          <div className="aspect-square w-full sm:aspect-[4/3]">
            <ProductPlaceholder
              name={fallbackName || alt}
              category={fallbackCategory}
              seed={fallbackSeed || fallbackName || alt}
              className="h-full w-full"
            />
          </div>
        )}
        {badge}
        {multi && (
          <button
            type="button"
            onClick={openViewer}
            aria-label="Zoom image"
            className="absolute bottom-3 right-3 flex h-9 w-9 items-center justify-center rounded-full border border-white/70 bg-white/90 text-accent shadow-hair backdrop-blur transition hover:bg-white focus-visible:outline-offset-2"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5M11 8v6M8 11h6" />
            </svg>
          </button>
        )}
      </div>

      {multi && (
        <ul className="gallery-thumbnails mt-3 flex gap-2.5" aria-label="Product images">
          {list.map((src, i) => (
            <li key={`${src}-${i}`}>
              <button
                type="button"
                onMouseEnter={() => show(i)}
                onFocus={() => show(i)}
                onClick={() => show(i)}
                onDoubleClick={openViewer}
                aria-label={`Show image ${i + 1} of ${list.length}`}
                aria-pressed={i === safeActive}
                className={`block h-16 w-16 overflow-hidden rounded-[14px] border bg-white p-1 transition-colors ${
                  i === safeActive ? 'border-accent' : 'border-line hover:border-line-strong'
                }`}
              >
                {isLinkedSupplierImage(src) ? (
                  /* A permitted supplier CDN link: the visitor's browser fetches
                     it from the shop. See ProductCard for why not the optimizer. */
                  <img
                    src={src}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <Image src={src} alt="" width={72} height={72} sizes="72px" loading="lazy" className="h-full w-full object-contain" />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {open && current && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={`${alt} — image ${safeActive + 1} of ${list.length}`}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-ink/80 backdrop-blur"
        >
          <div
            aria-hidden="true"
            onClick={() => setOpen(false)}
            className="absolute inset-0 h-full w-full cursor-default"
          />
          {/* First focusable element in the dialog, by contract. */}
          <button
            ref={closeRef}
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close image viewer"
            className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>

          <div className="relative mx-4 max-h-[86vh] w-full max-w-5xl">
            <img
              key={current}
              src={artLarge.src}
              srcSet={artLarge.srcSet}
              onError={useOriginalOnError}
              sizes="(max-width: 1024px) 92vw, 1024px"
              alt={alt}
              decoding="async"
              referrerPolicy="no-referrer"
              className="mx-auto max-h-[78vh] w-auto max-w-full rounded-[16px] object-contain"
            />
            <p className="mt-3 text-center text-[12px] text-white/80" aria-live="polite">
              {safeActive + 1} / {list.length}
            </p>
          </div>

          <button
            type="button"
            onClick={() => show(safeActive - 1)}
            aria-label="Previous image"
            className="absolute left-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 sm:left-6"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => show(safeActive + 1)}
            aria-label="Next image"
            className="absolute right-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 sm:right-6"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}
