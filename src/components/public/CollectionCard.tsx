import Link from 'next/link';
import type { CSSProperties } from 'react';
import Image from 'next/image';

/**
 * THE LOOKBOOK CARD — a collection, presented as an editorial plate.
 *
 * Where it came from: the MotionSites "Lookbook" / "Boutique Rail" designs put
 * a **number, a display-serif title and a hairline rule** around a photograph,
 * and let the image carry the page. Alaya's collection cards were the plainest
 * surface left on the site — a 16:10 thumbnail, a bold 15px title, a caption.
 * This is that idea, translated, not transplanted: the photograph is bigger,
 * the number is set as an index (01/02/03), and the name is in the house
 * display face instead of the commerce sans.
 *
 * WHAT IT DELIBERATELY DOES NOT DO
 *  - no text over the photograph. An overlay needs a scrim, a scrim needs
 *    contrast discipline, and this site's photography is not colour-controlled.
 *    The index badge is the only thing on the image, and it is a solid pill.
 *  - no new interaction model. It is a `Link`; the hover states are transform
 *    and colour only, and every piece of information is in the server HTML.
 *  - no client JavaScript. It renders on the server; `data-reveal` is picked up
 *    by the one observer on pages where the card is below the fold.
 */
interface CollectionLike {
  id?: string | number;
  slug: string;
  name: string;
  description?: string | null;
  cover_image?: string | null;
  cover_fallback?: string | null;
  product_count?: number | null;
}

interface Props {
  collection: CollectionLike;
  /** Position in its row — drives the "01/02/03" index and the stagger. */
  index?: number;
  /** Override the stagger step; the homepage row is tighter than /collections. */
  delayMs?: number;
  /** The homepage row sits inside a section that already has an h2. */
  headingLevel?: 'h2' | 'h3';
}

export default function CollectionCard({ collection: c, index = 0, delayMs, headingLevel = 'h3' }: Props) {
  const art = c.cover_image || c.cover_fallback || '';
  const number = String(index + 1).padStart(2, '0');
  const count = Number(c.product_count || 0);
  const Heading = headingLevel;
  const delay = delayMs ?? Math.min(index, 5) * 60;

  return (
    <Link
      href={`/collections/${c.slug}`}
      className="lookbook-card group"
      data-reveal
      style={{ '--reveal-delay': `${delay}ms` } as CSSProperties}
      data-collection-index={number}
    >
      <div className="lookbook-media">
        {art ? (
          <Image
            src={art}
            alt={c.name}
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1180px) 50vw, 33vw"
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center">
            <span aria-hidden="true" className="font-display text-5xl text-warm/25">A</span>
          </span>
        )}
        <span className="lookbook-index" aria-hidden="true">{number}</span>
      </div>

      <div className="lookbook-body">
        <p className="lookbook-eyebrow">Collection {number}</p>
        <Heading className="lookbook-title">{c.name}</Heading>
        {c.description && <p className="lookbook-desc">{c.description}</p>}
        <div className="lookbook-foot">
          <span>{count} {count === 1 ? 'product' : 'products'}</span>
          <span className="lookbook-cta">
            Explore
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </span>
        </div>
      </div>
    </Link>
  );
}
