'use client';

import { useListWarning } from './useListWarning';
import { isSavedTemporary } from '@/lib/wishlist';
import { recordListAction } from '@/lib/shopping-metrics';
import { useEffect, useState } from 'react';
import { isSaved, subscribeSaved, toggleSaved } from '@/lib/wishlist';

interface Props {
  product: { slug: string; name: string; brand?: string; image?: string };
  /** `card` floats over product imagery; `plain` sits in a toolbar. */
  variant?: 'card' | 'plain';
  className?: string;
}

/**
 * The heart on a product card. Purely local (see src/lib/wishlist.ts):
 * no account, no request, no server write — saving is a shopper convenience,
 * not a data collection surface.
 */
export default function WishlistButton({ product, variant = 'card', className = '' }: Props) {
  const [saved, setSaved] = useState(false);
  const [warn, warning] = useListWarning();
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    const sync = () => setSaved(isSaved(product.slug));
    sync();
    return subscribeSaved(sync);
  }, [product.slug]);

  const onClick = () => {
    const nowSaved = toggleSaved({
      slug: product.slug,
      name: product.name,
      brand: product.brand,
      image: product.image,
    });
    if (isSavedTemporary()) warn('Browser storage unavailable. Changes to your saved list will be lost on refresh.');
    setSaved(nowSaved);
    if (nowSaved) recordListAction('add_to_wishlist', product.slug);
    setAnnouncement(nowSaved ? 'Saved to your list' : 'Removed from your list');
  };

  const base =
    variant === 'card'
      ? 'flex h-9 w-9 items-center justify-center rounded-full border border-line/80 bg-white/90 text-ink/70 shadow-sm backdrop-blur transition hover:border-line-strong hover:bg-white hover:text-accent'
      : 'flex h-10 w-10 items-center justify-center rounded-full text-ink-muted transition hover:bg-accent/5 hover:text-accent';

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={saved}
        aria-label={saved ? `Remove ${product.name} from your list` : `Save ${product.name}`}
        title={saved ? 'Saved' : 'Save for later'}
        data-saved={saved}
        className={`${base} ${className}`}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill={saved ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth={1.7}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={saved ? 'text-plum' : ''}
        >
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
        </svg>
      </button>
      {warning}
      <span className="sr-only" aria-live="polite">{announcement}</span>
    </>
  );
}
