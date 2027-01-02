import type { CheckedPrice } from '@/lib/checked-price';

/** The amount and the day we confirmed it, always together. */
export default function CheckedPriceTag({ price, className = '' }: { price?: CheckedPrice | null; className?: string }) {
  if (!price) return null;
  return (
    <p className={className} data-checked-price>
      <span className="text-[15px] font-semibold text-ink">{price.text}</span>{' '}
      <span className="text-[11.5px] text-ink-muted">checked {price.date}</span>
    </p>
  );
}
