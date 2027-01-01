import { purchaseChecks, retailerEvidence } from '@/lib/purchase-checks';
import {buyingNoteForQuery} from '@/lib/buying-notes';
import { recommendationAudience, recommendationClass, sameRecommendationAudience } from '@/lib/recommendation-relevance';
import { productTypeFilter, SEARCH_PHOTO_ORDER } from '@/lib/product-search-relevance';
import {listingPhoto} from '@/lib/supplier-photo-lookup';
import OutfitPreview from '@/components/looks/OutfitPreview';
import {detectedCountry,usOnlyVisible} from '@/lib/global-market-scope';
import {shoppingMarkets} from '@/lib/shopping-markets';
import {describe,validSlug,fashionGroup} from '@/lib/wardrobe';
import { fitting } from '@/lib/fitting';
import { editorialCanonical } from '@/lib/storefront-settings';
import { cache } from 'react';
import { railLabel, railProduct } from '@/lib/rail-product';
import ProductRail from '@/components/public/ProductRail';
import { complements } from '@/lib/complements';
import { distinctDetails, listingNotes, shopperText, publicFacts, specificationConflict } from '@/lib/shopper-copy';
import { toBulletList } from '@/lib/bullets';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { canonicalMeta, ogMeta, stripTitleClaims, hasJudgmentBasis, hasComparativeBasis, hasArticleTestBasis, yearTitleIsRefreshed, safeProductDescription } from '@/lib/seo';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import ProductGallery from '@/components/public/ProductGallery';
import { RecordProductView } from '@/components/public/RecentlyViewed';
import ProductCard from '@/components/public/ProductCard';
import ExploreTogether from '@/components/public/ExploreTogether';
import MobileBuyBar from '@/components/public/MobileBuyBar';
import { withSafeAffiliateUrls } from '@/lib/outbound-url';
import NewsletterBox from '@/components/public/NewsletterBox';
import ProductCTA from './ProductCTA';

import CompareButton from '@/components/public/CompareButton';
import WishlistButton from '@/components/public/WishlistButton';
import { enrichProductsWithLivePrice } from '@/lib/amazon-price';
import { resolveVisitorStore } from '@/lib/geo';
import { buildProductSchema } from '@/lib/product-schema';
import type { Metadata } from 'next';
import { safeJsonLd, breadcrumbNode } from '@/lib/structured-data';
import { getCspNonce } from '@/lib/csp-nonce';
import ProductModel from '@/components/looks/ProductModel';
import {atelierFile} from '@/lib/atelier-assets';
import { productGalleryImages } from '@/lib/product-gallery';
import { isCatalogueImage } from '@/lib/catalogue-photo';
import { productDetailParagraphs } from '@/lib/product-details';

// Geo-aware rendering (visitor store) requires per-request evaluation.
export const dynamic = 'force-dynamic';

const getProduct = cache(async function getProduct(slug: string) {
  ensureDbReady();
  const db = getDb();
  const row = db.prepare(`SELECT p.*, b.name as brand_name, b.slug as brand_slug, c.name as category_name, c.slug as category_slug, sc.name as subcategory_name
    FROM products p LEFT JOIN brands b ON p.brand_id = b.id LEFT JOIN categories c ON p.category_id = c.id LEFT JOIN categories sc ON p.subcategory_id = sc.id
    WHERE p.slug = ? AND p.status = 'published' AND p.deleted_at IS NULL`).get(slug) as any;
  if (!row) return null;
  const photo = listingPhoto(db);
  const product = photo(row);

  // A row with no name is not a product a customer can shop: the page would
  // render an empty <h1> and a breadcrumb ending in a slash (measured on a
  // deliberately bare row during the 2026-11-19 audit). Treat it as absent —
  // a real 404 is honest, an empty page is not.
  if (!String(product.name || '').trim()) return null;

  // Safely parse JSON fields — handles double-stringified data
  const safeParse = (val: any, fallback: any = []) => {
    if (Array.isArray(val)) return val;
    if (typeof val !== 'string' || !val) return fallback;
    try {
      const parsed = JSON.parse(val);
      if (typeof parsed === 'string') {
        try { return JSON.parse(parsed); } catch { return fallback; }
      }
      return parsed;
    } catch { return fallback; }
  };

  const kind = recommendationClass(product.name,product.brand_name);
  const typeGuard = kind ? productTypeFilter(kind) : null;
  const audience = recommendationAudience(product.name);
  const related = (db.prepare(`SELECT p.*, b.name as brand_name, c.name as category_name FROM products p LEFT JOIN brands b ON p.brand_id = b.id LEFT JOIN categories c ON p.category_id = c.id
    WHERE p.category_id = ? AND p.id != ? AND p.status = 'published' AND p.deleted_at IS NULL
      AND (COALESCE(?, '') = '' OR p.subcategory_id = ?)
      AND COALESCE(p.availability, '') <> 'out_of_stock'
      ${typeGuard?'AND '+typeGuard.sql:''}
    ORDER BY ${SEARCH_PHOTO_ORDER}, CASE WHEN p.brand_id = ? THEN 0 ELSE 1 END, COALESCE(p.click_count,0) DESC, COALESCE(p.rating,0) DESC, p.created_at DESC, p.id ASC LIMIT 40`).all(
      product.category_id, product.id, product.subcategory_id || null, product.subcategory_id || null, ...(typeGuard?.params||[]), product.brand_id || null
    ) as any[]).filter(p => sameRecommendationAudience(audience,recommendationAudience(p.name)));

  // Geo-aware: India → .in; any detected non-India country → .com (or a
  // .com fallback when no US listing); undetected visitors → .in.
  const hdrs = await headers();
  const geo = resolveVisitorStore(hdrs);

  // Main product + related in one enrichment pass (batched, 1h cache, graceful fallback)
  const [mainEnriched, relatedWithPrices] = await Promise.all([
    enrichProductsWithLivePrice([product], geo.store),
    enrichProductsWithLivePrice(related.filter(p=>usOnlyVisible(p.global_market_scope,detectedCountry(geo))&&(shoppingMarkets(p)&(geo.store==='in'?1:2)))
      .filter(p=>!specificationConflict(p)).slice(0,24), geo.store),
  ]);
  const enriched = mainEnriched[0];
  const notes = listingNotes(product);
  const bullets = (raw: unknown) => toBulletList(safeParse(raw)).map(shopperText).filter(Boolean);
  const specs = safeParse(product.specifications, {});
  const conflict=specificationConflict(product);
  if(conflict) {
    notes.short_description='';
    notes.full_description='';
    notes.seo_description='';
    notes.why_we_recommend='';
  }
  const facts=conflict?{}:publicFacts(specs,product);

  return {
    geo,
    product: {
      // AUDIT 2026-11-26: a stored `javascript:` affiliate link reached the buy
      // panel and the flight payload. Only http(s) destinations survive here, so
      // no consumer can ever render a non-http href and the unsafe string never
      // ships to the browser.
      ...withSafeAffiliateUrls(product),
      canonical_url: product.global_market_scope==='us_only'?'':editorialCanonical(slug, product.canonical_url),
      ...notes,
      conflict,
      // Bullet cells: split each element too, so a row written before the pipe
      // rule ("a|b|c" in one cell) still reads as a list, not one run-on line.
      benefits: bullets(product.benefits),
      pros: bullets(product.pros),
      cons: bullets(product.cons),
      tags: toBulletList(safeParse(product.tags)),
      specifications: facts,
      additional_retailers: safeParse(product.additional_retailers, []),
      // TASK 4: no live_* fields are passed to the page — the enricher is a
      // no-op until an official price source is approved for display.
      live_store: enriched.live_store,
      amazon_url: enriched.amazon_url,
      amazon_in_url: enriched.amazon_in_url,
      amazon_us_url: enriched.amazon_us_url,
    },
    related: relatedWithPrices.map(photo).filter(p=>p.primary_image).slice(0,12),
  };
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const data = await getProduct(slug);
  if (!data) return { title: 'Product Not Found' };
  const p = data.product;
  // TASK 15 (owner disposition 2026-09-23): generated titles carry no review
  // claim the row cannot support. Judgment claims survive only when the row has
  // opinion basis (why_we_recommend/buying_advice/pros+cons/best_for);
  // experiential claims ("Honest Review", "tested", "we recommend") are never
  // emittable today — the schema has no basis fields for them.
  // UNIT V1: the title follows the basis rule — an emitted title carries a
  // claim only when the basis it needs exists (experiential/judgment → the
  // five fields; superlative/buy-it-for-life → a comparative test_method; a
  // year → a real editorial refresh). The bare product name emits when the
  // claim segment drops; no descriptor is invented.
  const titleBasis = {
    judgmentBasis: hasJudgmentBasis(p),
    testBasis: hasArticleTestBasis(p),
    comparativeBasis: hasComparativeBasis(p.test_method),
    editorialRefresh: yearTitleIsRefreshed(p.seo_title || '', p.updated_at),
  };
  const rawTitle = p.seo_title || `${p.name} — Alaya Insider`;
  const { title } = stripTitleClaims(rawTitle, titleBasis);
  // UNIT R: the description strings route through the SAME shared gate as the
  // titles — one implementation (stripProductDescriptionClaims over the TASK
  // 15 regexes), applied to the composed meta source and the visible short
  // description. An emptied description emits NOTHING (undefined), the
  // unspecified state — Google then writes its own snippet (owner-informed).
  const { metaDescription } = safeProductDescription(p);
  return {
    title,
    description: metaDescription || undefined,
    // Preserve editorial overrides after applying the retailer import preference.
    ...canonicalMeta(`/product/${slug}`, (p as any).canonical_url),
    ...ogMeta({
      path: `/product/${slug}`,
      title,
      description: metaDescription || undefined,
      rowImage: p.primary_image,
    }),
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const nonce = await getCspNonce();
  const { slug } = await params;
  const data = await getProduct(slug);
  if (!data) notFound();
  const { product, related, geo } = data;

  const availability = String((product as any).availability || '');
  const eligible=usOnlyVisible(product.global_market_scope,detectedCountry(geo));
  const sourceObserved=product.global_market_scope==='us_only'&&typeof product.price_updated_at==='string'&&Number.isFinite(Date.parse(product.price_updated_at))?new Date(product.price_updated_at).toISOString().slice(0,10):null;
  const soldOut = eligible && availability === 'out_of_stock';
  // A price pair alone is not proof of a current offer. Require the latest
  // successful check from the same source, without exposing ledger fields.
  const evidence = eligible && !soldOut && !product.conflict && product.sync_source && [1,2].includes(shoppingMarkets(product))
    ? retailerEvidence(getDb().prepare(`SELECT last_result,last_availability,checked_at,changed_at,
      last_price,previous_price,currency FROM product_market_sync WHERE product_id=? AND source=?`)
      .get(product.id,product.sync_source) as Parameters<typeof retailerEvidence>[0],product)
    : null;
  const inStock = eligible && availability === 'in_stock' && evidence;
  const styleable=eligible && product.global_market_scope!=='us_only' && fashionGroup(product.category_name) && !soldOut && !product.conflict && product.primary_image && validSlug(product.slug) &&
    shoppingMarkets(product)>0 &&
    describe(product.name,product.category_name||'',product.subcategory_name||'');
  const fitNote=buyingNoteForQuery(product.name);
  const canPair = eligible && product.global_market_scope!=='us_only' && !soldOut && !product.conflict && !fashionGroup(product.category_name);
  const checks = canPair ? purchaseChecks(product.name) : null;
  const extras = canPair ? complements(product, getDb(), geo.store==='in'?1:2,detectedCountry(geo)) : null;
  const priceDropped = inStock && evidence?.reduced;
  // UNIT R: the visible strings pass the SAME shared display gate as the head
  // (one decision for every emitted product description). An emptied field
  // renders nothing — the unspecified state, exactly as the article path does.
  const safeDescription = safeProductDescription(product);
  const paragraphs = distinctDetails(
    safeDescription.description,
    productDetailParagraphs(safeDescription.fullDescription),
  );
  const disclosure = (() => { const db = getDb(); return (db.prepare("SELECT value FROM site_settings WHERE key = 'affiliate_disclosure'").get() as any)?.value || ''; })();
  const specificationEntries: Array<[string, string]> = product.specifications && typeof product.specifications === 'object' && !Array.isArray(product.specifications)
    ? Object.entries(product.specifications).filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== '').map(([key, value]) => [key, String(value)])
    : [];
  // The specifications JSON is frequently empty; brand / category / where-to-buy
  // are row facts we always have, so "At a glance" is never a blank panel.
  const specificationKeys = new Set(specificationEntries.map(([key]) => key.toLowerCase()));
  const detailRows: Array<[string, string]> = [
    ...specificationEntries,
    ...(product.brand_name && !specificationKeys.has('brand') ? [['Brand', product.brand_name] as [string, string]] : []),
    ...(product.category_name && !specificationKeys.has('category') ? [['Category', product.category_name] as [string, string]] : []),
    ...(product.subcategory_name && product.subcategory_name !== product.category_name && !specificationEntries.some(([, v])=>v===product.subcategory_name) && !specificationKeys.has('collection')
      ? [['Collection', product.subcategory_name] as [string, string]] : []),
    ...(product.marketplace && !specificationKeys.has('where to buy')
      ? [['Where to buy', String(product.marketplace)] as [string, string]] : []),
  ];

  // ONE list of images, read the same way everywhere: the primary photograph
  // first, then the gallery in its stored order, de-duplicated, at most six.
  // `productGalleryImages` also expands an older row whose gallery was stored
  // as one separator-joined string (the "4 images, 2 shown" defect,
  // 2026-11-30) — those products show every image they stored without being
  // re-imported.
  const galleryImages = productGalleryImages(product.primary_image, (product as any).gallery_images, product.slug, isCatalogueImage);

  const SubHeading = safeDescription.whyWeRecommend ? 'h3' : 'h2';

  return (
    <div data-product-view={product.id} data-product-funnel={product.slug} className="container-page product-detail py-6 sm:py-10">
      <RecordProductView product={{ slug: product.slug, name: product.name, brand: product.brand_name || undefined, image: product.primary_image || undefined }} />
      <Breadcrumbs items={[
        { label: 'Products', href: '/products' },
        ...(product.category_name ? [{ label: product.category_name, href: `/category/${product.category_slug}` }] : []),
        { label: product.name },
      ]} />

      <div className="product-overview grid grid-cols-1 gap-8 lg:grid-cols-[1.02fr_0.98fr] lg:gap-8">
        {/* Details */}
        <div className="product-heading min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {product.brand_name && <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-warm">{product.brand_name}</p>}
            {product.brand_name && product.category_name && <span aria-hidden="true" className="h-1 w-1 rounded-full bg-line-strong" />}
            {product.category_name && (
              <Link href={`/category/${product.category_slug}`} className="text-[11px] uppercase tracking-[0.1em] text-ink-muted/70 transition hover:text-accent">
                {product.category_name}
              </Link>
            )}
          </div>

          {/* The product name is set in the house display face — the same voice
              the collection plates and the journal use. It was the last headline
              on the storefront still wearing the commerce sans, and on a page
              whose job is editorial recommendation that read as a listing
              rather than a choice. Size, weight and colour are unchanged. */}
          <h1 className="mt-2 break-words font-display text-[clamp(1.55rem,1.15vw+1.2rem,2.15rem)] leading-[1.1] tracking-[-0.02em] text-[#0f1111]">{product.name}</h1>

          {/* Sold out at the marketplace. This is a state, not an error: the
              page keeps its place, the link stays honest, and the reader is
              given somewhere to go rather than a dead tap. No price is
              printed — the no-price policy holds even here. */}
          {product.global_market_scope==='us_only'&&<p className="mb-3 rounded-md border border-line p-3 text-sm text-ink-muted">United States only. This merchant&apos;s offer is intended for United States shoppers; confirm delivery eligibility directly with the retailer. {sourceObserved&&<>Retailer feed dated <time dateTime={sourceObserved}>{sourceObserved}</time>; current availability is not guaranteed.</>}</p>}
          {soldOut && (
            <div className="mt-6 rounded-xl border border-line-strong bg-paper p-4" role="status">
              <p className="text-sm font-medium text-ink">Out of stock at the retailer</p>
              <p className="mt-1 text-sm text-ink-muted">
                The retailer last reported this item unavailable. Check the listing for restocks or other variants.
              </p>
            </div>
          )}
          {product.conflict && <p className="listing-conflict">The title lists 750 W and the description lists 550 W. Check the model number and motor rating on the retailer’s page before ordering.</p>}
          {priceDropped && !soldOut && (
            <p className="mt-6 flex items-start gap-2 rounded-xl border border-line bg-paper px-4 py-3 text-[12.5px] leading-relaxed text-ink-muted">
              <span aria-hidden="true" className="mt-0.5 shrink-0 rounded-full bg-sage/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-sage">Reduced</span>
              <span>The last verified price was lower than the previous one. Check today’s price at the retailer.</span>
            </p>
          )}
          {inStock && (
            <p className="mt-6 flex items-center gap-2 text-[12px] font-medium text-sage">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-sage" />
              In stock when checked on <time dateTime={inStock.date}>{inStock.date}</time>
            </p>
          )}

        </div>
        {/* Media — sticky while the details scroll on desktop. */}
        <div className="product-photos lg:sticky lg:top-[96px] lg:self-start">
          <ProductGallery
            images={galleryImages}
            alt={product.image_alt || product.name}
            fallbackName={product.name}
            fallbackCategory={product.category_name ?? null}
            fallbackSeed={product.india_asin ?? product.slug}
            badge={
              product.is_editors_pick ? (
                <span className="absolute left-4 top-4 rounded-full bg-white/90 px-3 py-1.5 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-accent backdrop-blur">Editor&apos;s Pick</span>
              ) : product.is_trending ? (
                <span className="absolute left-4 top-4 rounded-full bg-white/90 px-3 py-1.5 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-accent backdrop-blur">Trending</span>
              ) : null
            }
          />
          <p className="mt-3 text-center text-[11px] text-ink-muted/60">
            Check the retailer listing for product images, details and availability.
          </p>
        </div>

        <aside className="product-buy-panel" aria-label="Shopping options">
          {/* Destination Selector — client boundary gets an explicit allow-list:
              the raw DB row (current_price, rating, review_count, …) must never
              be serialized into the RSC flight payload (TASK 4). */}
          <div id="buy" className="scroll-mt-24 overflow-hidden rounded-[12px] border border-line bg-white">
            <div className="p-4 sm:p-5">
              <ProductCTA product={{
                id: product.id,
                slug: product.slug,
                // The panel cannot name a shop it was never told about: the
                // brand is what makes a deeplink read "Shop at ChicMe", and
                // the Store name fields are the owner's own override.
                brand_name: product.brand_name,
                india_store_label: product.india_store_label,
                global_store_label: product.global_store_label,
                global_market_scope: product.global_market_scope,
                visitor_country:detectedCountry(geo),
                india_active: product.india_active,
                global_active: product.global_active,
                india_affiliate_url: product.india_affiliate_url,
                us_affiliate_url: product.us_affiliate_url,
                global_affiliate_url: product.global_affiliate_url,
                amazon_in_url: product.amazon_in_url,
                amazon_us_url: product.amazon_us_url,
                amazon_url: product.amazon_url,
                additional_retailers: Array.isArray(product.additional_retailers) ? product.additional_retailers : [],
                live_store: product.live_store,
              }} compact />
              {/* The "(paid link)" tag now lives inside the panel, on the
                  button itself; printing it again here showed it twice
                  (owner, 2026-12-04). */}
            </div>
          </div>
        </aside>
        <div className="product-notes min-w-0">
          {atelierFile('products',product.slug)&&<ProductModel slug={product.slug} title={product.name}/>}
          {checks && (
            <details className="group my-4 rounded-2xl border border-line bg-ivory px-4">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-3 text-base font-medium text-ink">
                <span>Before you buy · {checks.topic}</span>
                <span aria-hidden="true" className="text-xl group-open:hidden">+</span>
                <span aria-hidden="true" className="hidden text-xl group-open:block">−</span>
              </summary>
              <ul className="divide-y divide-line pb-2">
                {checks.items.map(item=><li key={item}>
                  <label className="flex min-h-12 cursor-pointer gap-3 py-3 text-base leading-relaxed text-ink">
                    <input type="checkbox" className="mt-1 size-5 shrink-0 accent-[#514031]"/>{item}
                  </label>
                </li>)}
              </ul>
            </details>
          )}
          {fitNote&&<Link className="my-3 block py-3 text-sm underline" href={'/buying-guides/'+fitNote.slug}>{fitNote.title} Try the calculator →</Link>}
          {styleable && <Link prefetch={false} className="studio-entry build-look" href={'/looks?piece='+product.slug}>
            <span>Build an outfit with this piece</span><span aria-hidden="true">↗</span>
          </Link>}
          {!soldOut && !product.conflict && fitting(product.name,product.category_name||'',product.subcategory_name||'') && (
            <Link className="studio-entry" href={'/showroom?piece='+encodeURIComponent(product.slug)+'#showroom/fashion'} prefetch={false}>
              <span>See photo inspiration</span><span aria-hidden="true">↗</span>
            </Link>
          )}
          {product.supplier && <p className="source-note">Details from the retailer’s listing. We haven’t tested this item.</p>}
          {product.rating > 0 && (
            <p className="mt-2 text-[13px] text-ink-muted">
              Retailer rating: {Number(product.rating).toFixed(1)} out of 5{product.review_count > 0 ? ` (${product.review_count.toLocaleString('en-IN')} reviews)` : ''} — from the retailer listing, not our testing.
            </p>
          )}
          {safeDescription.description && (
            <p className="mt-4 text-[15px] leading-relaxed text-ink-muted">{safeDescription.description}</p>
          )}

          {safeDescription.whyWeRecommend && (
            <div className="mt-6 rounded-[18px] border border-line/80 bg-paper p-5">
              <h2 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-warm">Why we recommend it</h2>
              <p className="mt-2 text-[13.5px] leading-relaxed text-ink-muted">{safeDescription.whyWeRecommend}</p>
            </div>
          )}

          {product.best_for && (
            <div className="mt-6">
              <SubHeading className="text-[10px] font-semibold uppercase tracking-[0.16em] text-warm">Best for</SubHeading>
              <p className="mt-1.5 text-[13.5px] text-ink-muted">{product.best_for}</p>
            </div>
          )}

          {product.benefits.length > 0 && (
            <div className="mt-6">
              <SubHeading className="text-[10px] font-semibold uppercase tracking-[0.16em] text-warm">Key benefits</SubHeading>
              <ul className="mt-2.5 grid gap-2 sm:grid-cols-2">
                {product.benefits.map((b: string, i: number) => (
                  <li key={i} className="flex items-start gap-2 text-[13px] leading-snug text-ink-muted">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0 text-sage" aria-hidden="true"><path d="M20 6L9 17l-5-5" /></svg>
                    {b}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* The shopper's own comparison (owner, 2026-11-30): the product page
              can put this product into the tray too, not just the cards. */}
          <div className="mt-6 flex items-center gap-2">
            <WishlistButton variant="plain" product={{ slug: product.slug, name: product.name, brand: product.brand_name, image: product.primary_image }} />
            <CompareButton
              variant="plain"
              product={{
                slug: product.slug,
                name: product.name,
                brand: product.brand_name,
                image: product.primary_image,
              }}
            />
          </div>

        </div>

      </div>

      {/* Pros / Cons */}
      {(product.pros.length > 0 || product.cons.length > 0) && (
        <div className="mt-14 grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6">
          {product.pros.length > 0 && (
            <div
              className="rounded-[18px] border border-sage/15 bg-sage/[0.04] p-6 sm:p-7"
              data-reveal
              style={{ '--reveal-delay': '0ms' } as CSSProperties}
            >
              <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-sage">
                <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-full bg-sage/10">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
                </span>
                What we like
              </h2>
              <ul className="mt-4 space-y-2.5">
                {product.pros.map((p: string, i: number) => (
                  <li key={i} className="flex items-start gap-2.5 text-[13.5px] leading-relaxed text-ink-muted">
                    <span aria-hidden="true" className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-sage" />{p}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {product.cons.length > 0 && (
            <div
              className="rounded-[18px] border border-red-100 bg-red-50/40 p-6 sm:p-7"
              data-reveal
              style={{ '--reveal-delay': '80ms' } as CSSProperties}
            >
              <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-red-700/70">
                <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-full bg-red-100/60 text-red-500">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M12 8v5M12 17h.01" /></svg>
                </span>
                What to know
              </h2>
              <ul className="mt-4 space-y-2.5">
                {product.cons.map((c: string, i: number) => (
                  <li key={i} className="flex items-start gap-2.5 text-[13.5px] leading-relaxed text-ink-muted">
                    <span aria-hidden="true" className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-red-300" />{c}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* The feed's own long copy. Every importer writes it to
          full_description and, until now, no public page read it — so a
          product carried 1,000+ characters the shopper never saw and the
          panel showed a field the site ignored. Rendered as paragraphs
          (blank line = paragraph), through the same claim gate as the short
          description. */}
      {paragraphs.length > 0 && (
        <section className="mt-14 max-w-narrow" data-reveal>
          <h2 className="text-h2 text-accent">Product details</h2>
          <div className="mt-4 space-y-3">
            {paragraphs.map((paragraph: string, i: number) => (
              <p key={i} className="text-[13.5px] leading-relaxed text-ink-muted">{paragraph}</p>
            ))}
          </div>
        </section>
      )}

      {/* At a glance */}
      {detailRows.length > 0 && (
        <section className="mt-14 max-w-narrow" data-reveal>
          <h2 className="text-h2 text-accent">At a glance</h2>
          {/* `.rows-rise` gives each spec row its own gentle entrance on the
              browser's scroll timeline (Chrome/Edge); everywhere else the rows
              are simply there. No observer, no JS, no hidden state. */}
          <dl className="rows-rise mt-5 divide-y divide-line rounded-[18px] border border-line bg-white">
            {detailRows.map(([key, value]) => (
              <div key={key} className="grid grid-cols-1 gap-1 px-5 py-3.5 sm:grid-cols-[180px_1fr] sm:gap-4">
                <dt className="text-[11px] uppercase tracking-[0.1em] text-ink-muted/70">
                  {key}
                </dt>
                <dd className="text-[13.5px] text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {product.buying_advice && (
        <section className="mt-14 max-w-narrow rounded-[18px] bg-ivory p-6 sm:p-8" data-reveal>
          <h2 className="text-h2 text-accent">Buying advice</h2>
          <p className="mt-3 text-[14px] leading-relaxed text-ink-muted">{product.buying_advice}</p>
        </section>
      )}

      {styleable && <OutfitPreview key={product.slug} slug={product.slug}/>}
      {extras && <div className="shop-window extras">
        <ProductRail title={extras.title} href="/collections" linkLabel="Collections" products={extras.products}/>
        <p>Suggested by product type. Check the exact model and dimensions with the retailer before buying.</p>
      </div>}

      {related.length > 0 && <ExploreTogether items={[product, ...related.slice(0, 4)].map((item: any) => ({ slug: item.slug, name: railLabel(item.name), brand: item.brand_name || undefined, image: item.primary_image || undefined }))} />}

      {related.length > 0 && (
        <section className="mt-16">
          <div className="mb-7 flex items-end justify-between gap-4" data-reveal>
            <div>
              <span className="section-eyebrow">Keep looking</span>
              <h2 className="section-title">You may also like</h2>
            </div>
            <Link href="/products" className="link-arrow hidden pb-1 sm:inline-flex">
              All products
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
            </Link>
          </div>
          <ProductRail title="You may also like" href="/products" linkLabel="All products" products={related.map(railProduct)} tone="light" />
        </section>
      )}

      {disclosure && (
        <div className="mt-12 rounded-[18px] border border-line/70 bg-paper p-5">
          <p className="text-[12px] leading-relaxed text-ink-muted/80">{disclosure}</p>
        </div>
      )}

      <div className="mt-10 border-t border-line pt-4">
        <NewsletterBox source="product_page" compact />
      </div>

      <MobileBuyBar product={{ slug: product.slug, name: product.name, brand: product.brand_name, image: product.primary_image }} />
      <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(buildProductSchema(product)) }} />
      <script
        nonce={nonce}
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(
            breadcrumbNode(`/product/${product.slug}`, [
              { label: 'Home', href: '/' },
              { label: 'Products', href: '/products' },
              ...(product.category_name ? [{ label: product.category_name, href: `/category/${product.category_slug}` }] : []),
              { label: product.name },
            ]),
          ),
        }}
      />
    </div>
  );
}
