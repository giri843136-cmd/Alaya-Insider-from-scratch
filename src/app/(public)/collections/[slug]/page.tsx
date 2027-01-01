import { listingPhoto } from '@/lib/supplier-photo-lookup';
import { fillCollection } from '@/lib/collection-fill';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { canonicalMeta, ogMeta } from '@/lib/seo';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import ProductCard from '@/components/public/ProductCard';
import { enrichProductsWithLivePrice } from '@/lib/amazon-price';
import {detectedCountry,regionalCatalogueSql,usOnlyVisible} from '@/lib/global-market-scope';
import { resolveVisitorStore } from '@/lib/geo';

// Geo-aware rendering (visitor store) requires per-request evaluation.
export const dynamic = 'force-dynamic';

// TASK 7: collections/[slug] had NO metadata pre-fix.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  ensureDbReady();
  const { slug } = await params;
  const collection = getDb()
    .prepare('SELECT * FROM collections WHERE slug = ? AND is_active = 1')
    .get(slug) as any;
  if (!collection) return { title: 'Collection Not Found' };
  // Match the sitemap and visible collection grid: only live members count.
  const liveProduct = getDb().prepare(`
    SELECT 1 FROM collection_products cp JOIN products p ON p.id = cp.product_id
    WHERE cp.collection_id = ? AND p.status = 'published' AND p.deleted_at IS NULL LIMIT 1
  `).get(collection.id);
  return {
    ...(!liveProduct ? { robots: { index: false, follow: true } } : {}),
    title: `${collection.name} — Alaya Insider`,
    description: collection.description || `Curated ${collection.name} picks on Alaya Insider.`,
    ...canonicalMeta(`/collections/${slug}`),
    ...ogMeta({
      path: `/collections/${slug}`,
      title: `${collection.name} — Alaya Insider`,
      description: collection.description || `Curated ${collection.name} picks on Alaya Insider.`,
      rowImage: collection.cover_image,
    }),
  };
}

export default async function CollectionPage({ params }: { params: Promise<{ slug: string }> }) {
  ensureDbReady();
  const { slug } = await params;
  const db = getDb();
  const collection = db.prepare('SELECT * FROM collections WHERE slug = ? AND is_active = 1').get(slug) as any;
  if (!collection) notFound();

  const membership = () => db.prepare(`
    SELECT p.*, b.name as brand_name, b.slug as brand_slug, c.name as category_name
    FROM collection_products cp
    JOIN products p ON cp.product_id = p.id
    LEFT JOIN brands b ON p.brand_id = b.id
    LEFT JOIN categories c ON p.category_id = c.id
    WHERE cp.collection_id = ? AND p.status = 'published' AND p.deleted_at IS NULL
    ORDER BY cp.sort_order
  `).all(collection.id);

  let rawProducts = membership();

  // SELF-HEALING, ONCE (owner 2026-12-11). The owner's collections read "0
  // products" on the live site while the panel said nothing was wrong: they were
  // stocked from demo rows, and no run had ever refilled them. A reference to a
  // retired demo product keeps the collection looking empty forever, so an empty
  // rule-driven collection fills itself on first view.
  //
  // Deliberately narrow: ONLY when the collection has no live members AND it
  // carries a rule. A hand-stocked collection is the owner's and is never touched
  // by a page render, and a rule that matches nothing leaves it alone (fillCollection
  // refuses to write an empty selection). It runs at most once per collection
  // because a successful fill inserts members, so the next view short-circuits here.
  if (rawProducts.length === 0 && collection.rule_json) {
    try {
      const report = fillCollection(collection.slug);
      if (report.outcome === 'filled') rawProducts = membership();
    } catch {
      /* a page render must never fail because stocking did: the empty state shows */
    }
  }

  // Geo-aware enrichment: India → .in, US → .com (fallback .in), others → .in.
  const hdrs = await headers();
  const geo = resolveVisitorStore(hdrs);
  const country=detectedCountry(geo),region=regionalCatalogueSql(country);
  let products = await enrichProductsWithLivePrice((rawProducts as any[]).filter(p=>usOnlyVisible(p.global_market_scope,country)), geo.store);

  // Never ship a dead end: an empty collection (rule matched nothing, or
  // hand-stocked with retired rows) falls back to live catalogue picks on
  // the collection's own keyword, clearly labelled as related — not members.
  let fallback = false;
  if (products.length === 0) {
    const keyword = String(collection.name || '').split(/\s+/).find((w: string) => /^[A-Za-z]{4,}/.test(w)) || '';
    const related = keyword
      ? db.prepare(`
          SELECT p.*, b.name as brand_name, b.slug as brand_slug, c.name as category_name
          FROM products p LEFT JOIN brands b ON p.brand_id = b.id LEFT JOIN categories c ON p.category_id = c.id
          WHERE p.status = 'published' AND p.deleted_at IS NULL${region} AND p.name LIKE ?
          ORDER BY p.is_featured DESC, p.created_at DESC, p.id ASC LIMIT 8
        `).all(`%${keyword}%`)
      : [];
    if (related.length > 0) {
      products = await enrichProductsWithLivePrice(related as any[], geo.store);
      fallback = true;
    }
  }

  return (
    <div className="max-w-content mx-auto px-4 sm:px-6 py-8">
      <Breadcrumbs items={[{ label: 'Collections', href: '/collections' }, { label: collection.name }]} />
      {/* The same editorial header the index uses, so a collection reads as one
          object from the row to the page. Purely typographic — no new data. */}
      <header className="mb-9 max-w-2xl" data-reveal>
        <span className="section-eyebrow">The collection</span>
        <h1 className="mt-2 font-display text-[clamp(1.7rem,1.4vw+1.2rem,2.5rem)] leading-[1.08] tracking-[-0.02em] text-accent">
          {collection.name}
        </h1>
        {collection.description && (
          <p className="mt-3 text-[14px] leading-relaxed text-ink-muted">{collection.description}</p>
        )}
        <p className="mt-4 text-[11.5px] text-ink-muted/80">
          {products.length} {products.length === 1 ? 'product' : 'products'}
        </p>
      </header>
      {products.length === 0 ? (
        <p className="text-gray-500 py-10">No products in this collection yet.</p>
      ) : (
        <>
          {fallback && (
            <p className="mb-5 text-[13px] text-ink-muted">
              This collection has no live members right now — here are related picks from the catalogue while it is restocked.
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {products.map(listingPhoto(db)).map((p: any, i: number) => <ProductCard key={p.id} product={p} index={i} />)}
          </div>
        </>
      )}
    </div>
  );
}
