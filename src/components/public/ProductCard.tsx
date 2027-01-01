import {imageMatchesSlug} from '@/lib/mp-id';
import {cataloguePhoto, isCatalogueImage} from '@/lib/catalogue-photo';
import { fitting } from '@/lib/fitting';
import {describe,validSlug,fashionGroup} from '@/lib/wardrobe';
import { railLabel } from '@/lib/rail-product';
import Link from 'next/link';
import { productGalleryImages } from '@/lib/product-gallery';
import ProductPlaceholder from './ProductPlaceholder';
import SupplierImg from './SupplierImg';
import type { CSSProperties } from 'react';
import PaidLinkTag from './PaidLinkTag';
import WishlistButton from './WishlistButton';
import CompareButton from './CompareButton';
import Image from 'next/image';
import { isLinkedSupplierImage } from '@/lib/linked-supplier-images';



interface Props {
  product: any;
  /** Position in its grid — used only to stagger the entrance, never to style. */
  index?: number;
  /** Only the lead card on a catalogue grid may start its photo eagerly. */
  priorityImage?: boolean;
  /**
   * Marks the single top result of a similarity search as the best match.
   *
   * Only discovery passes this, and only for the first card. It is NOT a claim
   * that this product is right for the shopper — the ranking is a distance in
   * an embedding space, and the UI is deliberately forbidden from printing a
   * similarity number. The badge says "closest of the results we found",
   * and the disclosure beside the grid says what that means.
   */
  bestMatch?: boolean;
}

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
export default function ProductCard({ product, index = 0, bestMatch = false, priorityImage = false }: Props) {
  const p = { ...product, name: railLabel(product.name || ''), image_alt: railLabel(product.image_alt || '') };
  if (p.slug && (!isCatalogueImage(p.primary_image) || !imageMatchesSlug(p.primary_image, p.slug))) {
    p.primary_image = cataloguePhoto(p);
    p.image_alt = p.name;
  }
  const hasAffiliate = (p.global_active && p.global_affiliate_url) || (p.india_active && p.india_affiliate_url);
  const href = `/product/${p.slug}`;
  // Second shot on hover: the row's gallery, read by the same one helper the
  // product page uses — so a gallery stored as one separator-joined string, or
  // as an array, or as JSON, all resolve to a real address.
  const gallery = productGalleryImages(p.primary_image, (p as any).gallery_images, p.slug, isCatalogueImage).find(
    (src) => src !== p.primary_image,
  ) || '';

  return (
    <article
      data-product-selection={p.slug}
      className="shop-card group relative !p-2.5"
      /* Entrance motion, one property pair (opacity + translateY), staggered by
         position and played once. The card's hover behaviour is untouched: the
         reveal clears its transform when it lands, so the hover rules still own
         the element. */
      data-reveal
      style={{ '--reveal-delay': `${Math.min(index, 7) * 50}ms` } as CSSProperties}
    >
      {/* 2026-11-19: the card is no longer a box. The photograph is the card —
          one radius, no border, no lift; the text sits under the art and the
          name is the only thing that changes colour on hover. */}
      <Link href={href} prefetch={false} className="block" tabIndex={-1} aria-hidden="true">
        <div className="media-zoom relative aspect-square overflow-hidden rounded-lg bg-[#eae4da]">
          {bestMatch && (
            /* Deliberately not a percentage, a score or a "match" count: the
               ranking is an embedding distance and the UI must not present it
               as a confidence. This says only what is true — it ranked first. */
            <span className="absolute left-2 top-2 z-10 rounded-full bg-[#1f2b33] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#f6f2ec] shadow-sm">
              Closest match
            </span>
          )}
          {p.primary_image && isLinkedSupplierImage(p.primary_image) ? (
            /* The shop's own CDN, fetched by the visitor's browser (see
               isLinkedSupplierImage above). Fills the same frame, same crop. */
            <SupplierImg priority={priorityImage} src={p.primary_image} alt={p.image_alt || p.name} name={p.name} category={p.category_name ?? null} seed={(p as { india_asin?: string }).india_asin ?? p.slug ?? p.name} />
          ) : p.primary_image ? (
            /* PERF 2026-11-26: served through the optimizer at the card's own
               width. Same photograph, same object-cover crop, same classes. */
            <Image
              src={p.primary_image}
              alt={p.image_alt || p.name}
              fill
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              className="h-full w-full object-cover"
              loading={priorityImage ? "eager" : "lazy"}
              fetchPriority={priorityImage ? "high" : "auto"}
            />
          ) : (
            /* 2026-11-19: generated artwork instead of a grey letter. Original to
               the site (no Amazon asset), unique per product, and labelled as "no
               photograph yet" so it never reads as a product shot. */
            <ProductPlaceholder
              name={p.name}
              category={p.category_name ?? null}
              seed={(p as { india_asin?: string }).india_asin ?? p.slug ?? p.name}
              className="h-full w-full"
            />
          )}

          {/* SOLD OUT (owner, 2026-12-10): the card is where most readers meet a
              product, so the state has to be legible here too — otherwise the
              grid promises something the detail page contradicts one tap later.
              Empty availability renders nothing (we have not been told). */}
          {p.availability === 'out_of_stock' && (
            <span className="absolute bottom-2 left-2 z-10 rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink shadow-sm">
              Sold out
            </span>
          )}
          {gallery && !isLinkedSupplierImage(gallery) && (
            <Image
              src={gallery}
              alt=""
              aria-hidden="true"
              fill
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-700 ease-out-expo group-hover:opacity-100"
            />
          )}

          {p.is_editors_pick ? (
            <span className="absolute left-3 top-3 rounded-full bg-plum px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-white shadow-sm">Editor&apos;s Pick</span>
          ) : p.is_trending ? (
            <span className="absolute left-3 top-3 rounded-full bg-accent px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-white shadow-sm">Trending</span>
          ) : null}
        </div>
      </Link>

      <WishlistButton
        className="product-save-button absolute right-2.5 top-2.5 z-10"
        product={{ slug: p.slug, name: p.name, brand: p.brand_name, image: p.primary_image }}
      />

      {/* The shopper's own comparison (owner, 2026-11-30): any product can be
          put in the tray from the card, and the tray lines them up at /compare.
          Sits under the heart, same size, same float, same local-only store. */}
      <CompareButton
        className="product-compare-button absolute right-2.5 top-[3.25rem] z-10"
        product={{ slug: p.slug, name: p.name, brand: p.brand_name, image: p.primary_image }}
      />

      <div className="flex flex-1 flex-col px-1 pb-1 pt-2.5">
        <div className="mb-1 flex items-center gap-2">
          {p.brand_name && (
            <p className="truncate text-[10px] font-semibold uppercase tracking-[0.14em] text-warm">{p.brand_name}</p>
          )}
          {p.brand_name && p.category_name && <span aria-hidden="true" className="h-1 w-1 rounded-full bg-line-strong" />}
          {p.category_name && <p className="truncate text-[10px] uppercase tracking-[0.08em] text-ink-muted/60">{p.category_name}</p>}
        </div>

        <h3 className="text-[13.5px] leading-snug text-[#0f1111]">
          <Link href={href} prefetch={false} className="line-clamp-2 break-words transition-colors duration-300 group-hover:text-plum">{p.name}</Link>
        </h3>

        <Link href={href} prefetch={false} className="shop-detail-link" aria-label={'View details for ' + p.name}>
          View details <span aria-hidden="true">→</span>
        </Link>
        {p.global_market_scope!=='us_only' && (p.styleable === true || fashionGroup(p.category_name)) && p.primary_image && !p.conflict && p.availability!=='out_of_stock' && validSlug(p.slug) &&
          (p.india_active==null && p.global_active==null || p.india_active || p.global_active) ?
          <div className="flex flex-wrap gap-x-1 [&>a]:grow">
          {describe(product.name,p.category_name||'',p.subcategory_name||'') &&
          <Link className="outfit-card-link" href={'/looks?piece='+p.slug} prefetch={false} aria-label={'Style this piece, '+p.name}>Style this piece ↗</Link>}
          {fitting(product.name,p.category_name||'',p.subcategory_name||'') &&
          <Link className="outfit-card-link" href={'/showroom?piece='+encodeURIComponent(p.slug)+'#showroom/fashion'} prefetch={false} aria-label={'See style inspiration for '+p.name}>Photo inspiration</Link>}
          </div> : null}
        {p.global_market_scope==='us_only'&&<span className="block text-xs text-ink-muted">United States only</span>}
        {hasAffiliate && <PaidLinkTag className="mt-0.5" />}
      </div>
    </article>
  );
}
