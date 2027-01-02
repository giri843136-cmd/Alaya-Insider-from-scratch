'use client';

import { useEffect, useState } from 'react';
import WishlistButton from './WishlistButton';
import PaidLinkTag from './PaidLinkTag';

/**
 * Docked shopping bar for phones and tablets.
 *
 * 2027-01-02: two defects kept it from doing its job. The analytics choice bar
 * covered it for every first-time visitor, and its button only scrolled back
 * up the page. It now sits above that bar, appears whenever the real shopping
 * button is off screen, and opens the same link in one tap.
 *
 * The panel's own anchor stays the single source of the destination, its
 * tracking and its click beacon: a plain tap here is forwarded to it.
 */
export default function MobileBuyBar({
  product,
}: {
  product: { slug: string; name: string; brand?: string; image?: string };
}) {
  const [visible, setVisible] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  /** Set only when the page offers exactly one shop; otherwise the shopper chooses. */
  const [shop, setShop] = useState<{ href: string; store: string } | null>(null);

  useEffect(() => {
    const target = document.querySelector<HTMLElement>('#buy [data-buy-action]');
    if (!target) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const anchors = document.querySelectorAll<HTMLAnchorElement>('#buy a[data-store]');
        const only = anchors.length === 1 ? anchors[0] : null;
        setShop(only ? { href: only.href, store: only.dataset.store || 'the retailer' } : null);
        setVisible(entries[entries.length - 1].intersectionRatio < 0.9);
      },
      // The bottom strip is where the analytics choice sits, so a button behind it is not visible.
      { threshold: [0, 0.9], rootMargin: '0px 0px -64px 0px' },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const handler = (event: Event) => {
      setLightboxOpen((event as CustomEvent<{ open?: boolean }>).detail?.open === true);
    };
    window.addEventListener('pdp:lightbox', handler);
    return () => window.removeEventListener('pdp:lightbox', handler);
  }, []);

  if (!visible || lightboxOpen) return null;

  const openShop = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const source = document.querySelector<HTMLAnchorElement>('#buy a[data-store]');
    if (!source) return;
    event.preventDefault();
    source.click();
  };

  return (
    <div
      className="bar-in fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 px-4 py-2.5 backdrop-blur lg:hidden"
      style={{
        bottom: 'var(--consent-bar-h, 0px)',
        paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))',
      }}
    >
      <div className="mx-auto flex max-w-content items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-ink">{product.name}</p>
          {shop && (
            <p className="truncate text-[12px] text-ink-muted">
              at {shop.store} <PaidLinkTag />
            </p>
          )}
        </div>
        <WishlistButton
          product={product}
          variant="plain"
          className="shrink-0"
        />
        {shop ? (
          <a
            href={shop.href}
            target="_blank"
            rel="noopener noreferrer nofollow sponsored"
            onClick={openShop}
            aria-label={`Check price at ${shop.store} (opens in a new tab, paid link)`}
            className="btn btn-primary btn-sm shrink-0"
          >
            Check price
          </a>
        ) : (
          <a href="#buy" className="btn btn-primary btn-sm shrink-0">
            Buying options
          </a>
        )}
      </div>
    </div>
  );
}
