import Link from 'next/link';
import PaidLinkTag from './PaidLinkTag';
import WishlistButton from './WishlistButton';

interface Props { product: any; }

/**
 * The catalogue card. One shape everywhere a product is merchandised
 * (homepage rails, /products, category, search, related).
 *
 * 2026-11-19 refresh: the box is gone. The photograph carries the card (one
 * radius, no border, no lift), the article name is the only element that
 * changes colour on hover, and the save control still floats above the link
 * (never nested inside it). The only price copy remains the honest "See live
 * price on Amazon" note — no price, rating or review claim is ever invented
 * on a card.
 */
export default function ProductCard({ product }: Props) {
  const p = product;
  const hasAffiliate = (p.global_active && p.global_affiliate_url) || (p.india_active && p.india_affiliate_url);
  const href = `/product/${p.slug}`;
  // Second shot on hover: the row's gallery, parsed defensively (it can arrive
  // as an array, a JSON string or a double-encoded string).
  const gallery = (() => {
    let g: any = p.gallery_images;
    if (typeof g === 'string') {
      try {
        g = JSON.parse(g);
        if (typeof g === 'string') g = JSON.parse(g);
      } catch {
        g = [];
      }
    }
    const list = Array.isArray(g) ? g.filter((x: any) => typeof x === 'string' && x.trim()) : [];
    return list.find((x: string) => x !== p.primary_image) || '';
  })();

  return (
    <article className="group flex h-full flex-col rounded-xl border border-line bg-white p-3 transition-[border-color,box-shadow] duration-300 hover:border-line-strong hover:shadow-hair">
      {/* 2026-11-19 (Amazon-grammar pass): the tile is a unit of inventory
          again — a hairline box with the photograph inset on white. Every
          slot Amazon fills (image, title, meta, price line, action) is here;
          the price slot stays the honest "see it on Amazon" note. */}
      <Link href={href} className="block" tabIndex={-1} aria-hidden="true">
        <div className="media-zoom relative aspect-[4/3] overflow-hidden rounded-lg bg-ivory">
          {p.primary_image ? (
            <img
              src={p.primary_image}
              alt={p.image_alt || p.name}
              width={800}
              height={600}
              className="h-full w-full object-cover"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-ivory">
              <span aria-hidden="true" className="font-display text-3xl text-warm/30">A</span>
            </div>
          )}

          {gallery && (
            <img
              src={gallery}
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-700 ease-out-expo group-hover:opacity-100"
            />
          )}

          {p.is_editors_pick ? (
            <span className="absolute left-2 top-2 rounded bg-plum px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.1em] text-white">Editor&apos;s Pick</span>
          ) : p.is_trending ? (
            <span className="absolute left-2 top-2 rounded bg-accent px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.1em] text-white">Trending</span>
          ) : null}
        </div>
      </Link>

      <WishlistButton
        className="absolute right-4 top-4 z-10"
        product={{ slug: p.slug, name: p.name, brand: p.brand_name, image: p.primary_image }}
      />

      <div className="flex flex-1 flex-col pt-3">
        <div className="mb-1 flex items-center gap-1.5">
          {p.brand_name && (
            <p className="truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-warm">{p.brand_name}</p>
          )}
          {p.brand_name && p.category_name && <span aria-hidden="true" className="h-1 w-1 rounded-full bg-line-strong" />}
          {p.category_name && <p className="truncate text-[10px] uppercase tracking-[0.06em] text-ink-muted">{p.category_name}</p>}
        </div>

        <h3 className="text-[13.5px] font-medium leading-snug text-ink">
          <Link href={href} className="line-clamp-2 transition-colors duration-300 hover:text-plum group-hover:text-plum">{p.name}</Link>
        </h3>

        <div className="mt-auto pt-3">
          <p className="text-[11.5px] text-ink-muted">See live price on Amazon</p>
          {hasAffiliate && <PaidLinkTag className="mt-0.5" />}
          <Link
            href={href}
            className="mt-2.5 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-line bg-paper text-[12px] font-medium text-accent transition-colors duration-200 hover:border-accent hover:bg-accent hover:text-white"
          >
            View details
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
          </Link>
        </div>
      </div>
    </article>
  );
}
