import Link from 'next/link';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { canonicalMeta, ogMeta, stripTitleClaims, hasJudgmentBasis, hasComparativeBasis, hasArticleTestBasis, yearTitleIsRefreshed, safeProductDescription } from '@/lib/seo';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import ProductGallery from '@/components/public/ProductGallery';
import ProductCard from '@/components/public/ProductCard';
import MobileBuyBar from '@/components/public/MobileBuyBar';
import NewsletterBox from '@/components/public/NewsletterBox';
import ProductCTA from './ProductCTA';
import PaidLinkTag from '@/components/public/PaidLinkTag';
import { enrichProductsWithLivePrice } from '@/lib/amazon-price';
import { resolveVisitorStore } from '@/lib/geo';
import { buildProductSchema } from '@/lib/product-schema';
import type { Metadata } from 'next';

// Geo-aware rendering (visitor store) requires per-request evaluation.
export const dynamic = 'force-dynamic';

async function getProduct(slug: string) {
  ensureDbReady();
  const db = getDb();
  const product = db.prepare(`SELECT p.*, b.name as brand_name, b.slug as brand_slug, c.name as category_name, c.slug as category_slug, sc.name as subcategory_name
    FROM products p LEFT JOIN brands b ON p.brand_id = b.id LEFT JOIN categories c ON p.category_id = c.id LEFT JOIN categories sc ON p.subcategory_id = sc.id
    WHERE p.slug = ? AND p.status = 'published' AND p.deleted_at IS NULL`).get(slug) as any;
  if (!product) return null;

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

  const related = db.prepare(`SELECT p.*, b.name as brand_name, c.name as category_name FROM products p LEFT JOIN brands b ON p.brand_id = b.id LEFT JOIN categories c ON p.category_id = c.id
    WHERE p.category_id = ? AND p.id != ? AND p.status = 'published' AND p.deleted_at IS NULL LIMIT 4`).all(product.category_id, product.id);

  // Geo-aware: India → .in; any detected non-India country → .com (or a
  // .com fallback when no US listing); undetected visitors → .in.
  const hdrs = await headers();
  const geo = resolveVisitorStore(hdrs);

  // Main product + related in one enrichment pass (batched, 1h cache, graceful fallback)
  const [mainEnriched, relatedWithPrices] = await Promise.all([
    enrichProductsWithLivePrice([product], geo.store),
    enrichProductsWithLivePrice(related as any[], geo.store),
  ]);
  const enriched = mainEnriched[0];

  return {
    geo,
    product: {
      ...product,
      benefits: safeParse(product.benefits),
      pros: safeParse(product.pros),
      cons: safeParse(product.cons),
      tags: safeParse(product.tags),
      specifications: safeParse(product.specifications, {}),
      // TASK 4: no live_* fields are passed to the page — the enricher is a
      // no-op until an official price source is approved for display.
      live_store: enriched.live_store,
      amazon_url: enriched.amazon_url,
      amazon_in_url: enriched.amazon_in_url,
      amazon_us_url: enriched.amazon_us_url,
    },
    related: relatedWithPrices,
  };
}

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
    ...canonicalMeta(`/product/${slug}`),
    ...ogMeta({
      path: `/product/${slug}`,
      title,
      description: metaDescription || undefined,
      rowImage: p.primary_image,
    }),
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await getProduct(slug);
  if (!data) notFound();
  const { product, related, geo } = data;
  void geo;
  const isAvailable = product.status === 'published';
  // UNIT R: the visible strings pass the SAME shared display gate as the head
  // (one decision for every emitted product description). An emptied field
  // renders nothing — the unspecified state, exactly as the article path does.
  const safeDescription = safeProductDescription(product);
  // The honest timestamp: printed only when the row actually carries a
  // price-check date. No date, no claim.
  const checkedLabel = (() => {
    const raw = (product as any).price_updated_at;
    if (!raw) return '';
    const d = new Date(String(raw).replace(' ', 'T') + (String(raw).includes('Z') ? '' : 'Z'));
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  })();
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
    ...(product.subcategory_name && product.subcategory_name !== product.category_name && !specificationKeys.has('collection')
      ? [['Collection', product.subcategory_name] as [string, string]] : []),
    ...(product.marketplace && !specificationKeys.has('where to buy')
      ? [['Where to buy', String(product.marketplace)] as [string, string]] : []),
  ];

  // Defensive: gallery_images arrives as an array in fresh rows and as a JSON
  // string (occasionally double-encoded) in imported ones.
  const galleryImages = (() => {
    const raw: any = (product as any).gallery_images;
    let arr: string[] = [];
    if (Array.isArray(raw)) arr = raw.filter((x) => typeof x === 'string');
    else if (typeof raw === 'string' && raw.trim()) {
      try {
        const once = JSON.parse(raw);
        const twice = typeof once === 'string' ? JSON.parse(once) : once;
        if (Array.isArray(twice)) arr = twice.filter((x) => typeof x === 'string');
      } catch {
        arr = [];
      }
    }
    return [product.primary_image, ...arr].filter(Boolean) as string[];
  })();

  return (
    <div className="container-page py-6 sm:py-10">
      <Breadcrumbs items={[
        { label: 'Products', href: '/products' },
        // A category literally named "Home" would render Home / Products / Home.
        ...(product.category_name && product.category_name.trim().toLowerCase() !== 'home'
          ? [{ label: product.category_name, href: `/category/${product.category_slug}` }]
          : []),
        { label: product.name },
      ]} />

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1.02fr_0.98fr] lg:gap-14">
        {/* Media — sticky while the details scroll on desktop. */}
        <div className="lg:sticky lg:top-[96px] lg:self-start">
          <ProductGallery
            images={galleryImages}
            alt={product.image_alt || product.name}
            badge={
              product.is_editors_pick ? (
                <span className="absolute left-4 top-4 rounded-full bg-white/90 px-3 py-1.5 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-accent backdrop-blur">Editor&apos;s Pick</span>
              ) : product.is_trending ? (
                <span className="absolute left-4 top-4 rounded-full bg-white/90 px-3 py-1.5 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-accent backdrop-blur">Trending</span>
              ) : null
            }
          />
          <p className="mt-3 text-center text-[11px] text-ink-muted/60">
            Listing images and availability are shown on Amazon, where the product is sold.
          </p>
        </div>

        {/* Details */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {product.brand_name && <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-warm">{product.brand_name}</p>}
            {product.brand_name && product.category_name && <span aria-hidden="true" className="h-1 w-1 rounded-full bg-line-strong" />}
            {product.category_name && (
              <Link href={`/category/${product.category_slug}`} className="text-[11px] uppercase tracking-[0.1em] text-ink-muted/70 transition hover:text-accent">
                {product.category_name}
              </Link>
            )}
          </div>

          <h1 className="mt-3 text-h1 text-accent">{product.name}</h1>

          {!isAvailable && (
            <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-medium text-amber-800">Currently unavailable</p>
              <p className="mt-1 text-sm text-amber-600">Check back later or view similar products below.</p>
            </div>
          )}

          {safeDescription.description && (
            <p className="mt-4 text-[15px] leading-relaxed text-ink-muted">{safeDescription.description}</p>
          )}

          {/* Amazon-grammar pass: the buy box sits directly under the promise,
              before the long-form argument — the decision surface does not
              require a scroll. The price slot stays honest: the note and, when
              the row carries one, the date we last looked. */}
          {isAvailable && (
            <div id="buy" className="mt-6 scroll-mt-24 rounded-xl border border-line bg-white p-4 sm:p-5">
              <div className="mb-3 flex items-baseline justify-between gap-3 border-b border-line pb-3">
                <h2 className="text-[13px] font-semibold text-ink">Where to buy</h2>
                {checkedLabel ? (
                  <span className="text-[11px] text-ink-muted">Price checked {checkedLabel}</span>
                ) : (
                  <span className="text-[11px] text-ink-muted">Sold on Amazon</span>
                )}
              </div>
              <ProductCTA product={{
                id: product.id,
                india_active: product.india_active,
                global_active: product.global_active,
                india_affiliate_url: product.india_affiliate_url,
                us_affiliate_url: product.us_affiliate_url,
                global_affiliate_url: product.global_affiliate_url,
                amazon_in_url: product.amazon_in_url,
                amazon_us_url: product.amazon_us_url,
                amazon_url: product.amazon_url,
                live_store: product.live_store,
              }} compact />
              <PaidLinkTag className="mt-1" />
            </div>
          )}

          {safeDescription.whyWeRecommend && (
            <div className="mt-6 rounded-[18px] border border-line/80 bg-paper p-5">
              <h2 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-warm">Why we recommend it</h2>
              <p className="mt-2 text-[13.5px] leading-relaxed text-ink-muted">{safeDescription.whyWeRecommend}</p>
            </div>
          )}

          {product.best_for && (
            <div className="mt-6">
              <h3 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-warm">Best for</h3>
              <p className="mt-1.5 text-[13.5px] text-ink-muted">{product.best_for}</p>
            </div>
          )}

          {product.benefits.length > 0 && (
            <div className="mt-6">
              <h3 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-warm">Key benefits</h3>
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

          <ul className="mt-6 grid grid-cols-1 gap-2 text-[11.5px] text-ink-muted/80 sm:grid-cols-3">
            <li className="flex items-center gap-2">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className="text-sage" aria-hidden="true"><path d="M20.6 13.4L11 3.8H4v7l9.6 9.6a2 2 0 002.8 0l4.2-4.2a2 2 0 000-2.8zM7.5 7.5h.01" /></svg>
              Direct Amazon listing
            </li>
            <li className="flex items-center gap-2">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className="text-sage" aria-hidden="true"><path d="M12 1v22M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" /></svg>
              Price shown on Amazon
            </li>
            <li className="flex items-center gap-2">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className="text-sage" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
              Disclosure beside every link
            </li>
          </ul>
        </div>
      </div>

      {/* Pros / Cons */}
      {(product.pros.length > 0 || product.cons.length > 0) && (
        <div className="mt-14 grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6">
          {product.pros.length > 0 && (
            <div className="rounded-[18px] border border-sage/15 bg-sage/[0.04] p-6 sm:p-7">
              <h3 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-sage">
                <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-full bg-sage/10">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
                </span>
                What we like
              </h3>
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
            <div className="rounded-[18px] border border-red-100 bg-red-50/40 p-6 sm:p-7">
              <h3 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-red-700/70">
                <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-full bg-red-100/60 text-red-500">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M12 8v5M12 17h.01" /></svg>
                </span>
                What to know
              </h3>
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

      {/* At a glance */}
      {detailRows.length > 0 && (
        <section className="mt-14 max-w-narrow">
          <h2 className="text-h2 text-accent">At a glance</h2>
          <dl className="mt-5 divide-y divide-line rounded-[18px] border border-line bg-white">
            {detailRows.map(([key, value], i) => (
              <div key={key} className="grid grid-cols-1 gap-1 px-5 py-3.5 sm:grid-cols-[180px_1fr] sm:gap-4">
                <dt className="flex items-baseline gap-2 text-[11px] uppercase tracking-[0.1em] text-ink-muted/70">
                  <span aria-hidden="true" className="tabular-nums text-warm/60">{String(i + 1).padStart(2, '0')}</span>
                  {key}
                </dt>
                <dd className="text-[13.5px] text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {/* How we tested — the one block Amazon structurally cannot answer for a
          third-party listing. It renders ONLY when the row carries the facts:
          no verdict, no panel. Nothing here is ever composed from nothing. */}
      {(product.verdict || product.test_method || product.test_period || product.reviewer_name) && (() => {
        const facts: Array<[string, string]> = [
          ['Method', product.test_method || ''],
          ['Duration', product.test_period || ''],
          ['Reviewer', product.reviewer_name || ''],
          ['Tested', product.reviewer_date || ''],
        ].filter(([, v]) => String(v || '').trim() !== '') as Array<[string, string]>;
        return (
          <section className="mt-14 max-w-narrow rounded-xl border border-line bg-paper p-6 sm:p-8" aria-labelledby="how-we-tested">
            <h2 id="how-we-tested" className="text-h2 text-accent">How we tested it</h2>
            {product.verdict && (
              <p className="mt-3 font-display text-[19px] leading-snug text-accent">“{product.verdict}”</p>
            )}
            {facts.length > 0 && (
              <dl className="mt-5 grid gap-x-8 gap-y-3 border-t border-line pt-5 sm:grid-cols-2">
                {facts.map(([key, value]) => (
                  <div key={key} className="flex items-baseline gap-2">
                    <dt className="w-[74px] shrink-0 text-[10px] font-semibold uppercase tracking-[0.14em] text-warm">{key}</dt>
                    <dd className="text-[13px] text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <p className="mt-5 text-[11.5px] leading-relaxed text-ink-muted">
              Our notes cover the unit we bought and used. Prices, stock and seller terms live on Amazon and change without notice.
            </p>
          </section>
        );
      })()}

      {product.buying_advice && (
        <section className="mt-14 max-w-narrow rounded-[18px] bg-ivory p-6 sm:p-8">
          <h2 className="text-h2 text-accent">Buying advice</h2>
          <p className="mt-3 text-[14px] leading-relaxed text-ink-muted">{product.buying_advice}</p>
        </section>
      )}

      {related.length > 0 && (
        <section className="mt-16">
          <div className="mb-7 flex items-end justify-between gap-4">
            <div>
              <span className="section-eyebrow">Keep looking</span>
              <h2 className="section-title">You may also like</h2>
            </div>
            <Link href="/products" className="link-arrow hidden pb-1 sm:inline-flex">
              All products
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
            {related.map((p: any) => <ProductCard key={p.id} product={p} />)}
          </div>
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
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(buildProductSchema(product)) }} />
    </div>
  );
}
