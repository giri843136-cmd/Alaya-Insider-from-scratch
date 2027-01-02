'use client';

import { useListWarning } from './useListWarning';
import { isCompareTemporary } from '@/lib/compare-basket';
import { recordListAction } from '@/lib/shopping-metrics';
import { useEffect, useState } from 'react';
import { COMPARE_LIMIT, isComparing, subscribeCompare, toggleCompare } from '@/lib/compare-basket';

interface Props {
  product: { slug: string; name: string; brand?: string; image?: string };
  /** `card` is the small round control on a catalogue card; `plain` is a labelled toolbar button. */
  variant?: 'card' | 'plain';
  className?: string;
}

/**
 * "Compare" on a product — the shopper's own choice, one product at a time.
 *
 * Owner, 2026-11-30: comparing must be "completely user choice". So this is not
 * a link to a curated comparison; it puts THIS product in the visitor's own tray
 * (src/lib/compare-basket.ts) and the tray travels to /compare. Purely local, no
 * request, no account.
 *
 * When the tray already holds four products the press is refused out loud
 * ("Compare is full") instead of appearing to work — a silent no-op on a button
 * is the same defect as a dead link. The reason is announced, not just coloured.
 */
export default function CompareButton({ product, variant = 'card', className = '' }: Props) {
  const [on, setOn] = useState(false);
  const [warn, warning] = useListWarning();
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    const sync = () => setOn(isComparing(product.slug));
    sync();
    return subscribeCompare(sync);
  }, [product.slug]);

  const onClick = () => {
    const result = toggleCompare({
      slug: product.slug,
      name: product.name,
      brand: product.brand,
      image: product.image,
    });
    if (!result.ok) {
      warn(`Compare is full. Remove one of your ${COMPARE_LIMIT} products first.`);
      return;
    }
    if (isCompareTemporary()) warn('Browser storage unavailable. Comparison changes will be lost on refresh.');
    setOn(result.added);
    if (result.added) recordListAction('add_to_compare', product.slug);
    setAnnouncement(!result.added ? 'Removed from your comparison' : 'Added to your comparison');
  };

  const cardBase =
    'flex h-9 w-9 items-center justify-center rounded-full border border-line/80 bg-white/90 text-ink/70 shadow-sm backdrop-blur transition hover:border-line-strong hover:bg-white hover:text-accent';
  const plainBase =
    'inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-[12.5px] font-semibold text-ink transition hover:border-line-strong hover:bg-ivory';
  const base = variant === 'card' ? cardBase : plainBase;

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={on}
        aria-label={on ? `Remove ${product.name} from your comparison` : `Add ${product.name} to your comparison`}
        title={on ? 'In your comparison' : 'Add to compare'}
        data-comparing={on}
        className={`${base} ${on ? '!border-accent !bg-accent !text-white' : ''} ${className}`}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.7}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {/* two columns with a balance bar — the side-by-side idea, drawn */}
          <path d="M8 4v16M16 4v16M3 8h5M16 8h5M3 16h5M16 16h5" />
        </svg>
        {variant === 'plain' && <span>{on ? 'In your comparison' : 'Add to compare'}</span>}
      </button>
      {warning}
      <span className="sr-only" aria-live="polite">{announcement}</span>
    </>
  );
}
