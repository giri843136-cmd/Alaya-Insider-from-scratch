import Link from 'next/link';
import PaidLinkTag from './PaidLinkTag';
import WishlistButton from './WishlistButton';

interface Props { product: any; }

/**
 * The catalogue card. One shape everywhere a product is merchandised
 * (homepage rails, /products, category, search, related).
 *
 * 2026 refresh: larger media, an editorial name lock-up, a save control that
 * floats above the link (never nested inside it) and a hairline footer whose
 * only price copy remains the honest "see the price on Amazon" note — no
 * price, rating or review claim is ever invented on a card.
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
    <article className="group relative flex h-full flex-col overflow-hidden rounded-[18px] border border-line bg-white transition-all duration-500 ease-out-expo hover:-translate-y-1 hover:border-line-strong hover:shadow-lift">
      <Link href={href} className="block" tabIndex={-1} aria-hidden="true">
        <div className="media-zoom relative aspect-[4/3] bg-ivory">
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
            <span className="absolute left-3 top-3 rounded-full bg-plum px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-white shadow-sm">Editor&apos;s Pick</span>
          ) : p.is_trending ? (
            <span className="absolute left-3 top-3 rounded-full bg-accent px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-white shadow-sm">Trending</span>
          ) : null}

          <span className="pointer-events-none absolute inset-x-3 bottom-3 flex translate-y-2 items-center justify-center gap-1.5 rounded-full bg-white/95 py-2 text-[11px] font-medium text-accent opacity-0 shadow-sm backdrop-blur transition-all duration-300 ease-out-expo group-hover:translate-y-0 group-hover:opacity-100">
            View details
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
          </span>
        </div>
      </Link>

      <WishlistButton
        className="absolute right-3 top-3 z-10"
        product={{ slug: p.slug, name: p.name, brand: p.brand_name, image: p.primary_image }}
      />

      <div className="flex flex-1 flex-col p-4 sm:p-[18px]">
        <div className="mb-1 flex items-center gap-2">
          {p.brand_name && (
            <p className="truncate text-[10px] font-semibold uppercase tracking-[0.14em] text-warm">{p.brand_name}</p>
          )}
          {p.brand_name && p.category_name && <span aria-hidden="true" className="h-1 w-1 rounded-full bg-line-strong" />}
          {p.category_name && <p className="truncate text-[10px] uppercase tracking-[0.08em] text-ink-muted/60">{p.category_name}</p>}
        </div>

        <h3 className="text-[13.5px] font-medium leading-snug text-ink">
          <Link href={href} className="line-clamp-2 transition-colors group-hover:text-accent">{p.name}</Link>
        </h3>

        <div className="mt-auto flex items-end justify-between gap-3 pt-4">
          <div className="min-w-0">
            <p className="truncate text-[11.5px] italic text-ink-muted/80">See live price on Amazon</p>
            {hasAffiliate && <PaidLinkTag className="mt-0.5" />}
          </div>
          <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line text-ink-muted transition-all duration-300 group-hover:border-accent group-hover:bg-accent group-hover:text-white">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
          </span>
        </div>
      </div>
    </article>
  );
}
