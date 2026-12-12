'use client';

import { useEffect, useState } from 'react';
import WishlistButton from './WishlistButton';

export default function MobileBuyBar({
  product,
}: {
  product: { slug: string; name: string; brand?: string; image?: string };
}) {
  const [visible, setVisible] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    const target = document.querySelector<HTMLElement>('[data-gallery]');
    if (!target) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        setVisible(!entry.isIntersecting);
      },
      { threshold: 0, rootMargin: '0px' },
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

  return (
    <div
      className="bar-in fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 px-4 py-3 backdrop-blur lg:hidden"
      style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
    >
      <div className="mx-auto flex max-w-content items-center gap-3">
        <p className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">{product.name}</p>
        <WishlistButton
          product={product}
          variant="plain"
          className="shrink-0"
        />
        <a href="#buy" className="btn btn-primary btn-sm shrink-0">
          Buying options
        </a>
      </div>
    </div>
  );
}
