import { listingPhoto } from '@/lib/supplier-photo-lookup';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { canonicalMeta, ogMeta } from '@/lib/seo';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import ProductCard from '@/components/public/ProductCard';
import { enrichProductsWithLivePrice } from '@/lib/amazon-price';
import { resolveVisitorStore } from '@/lib/geo';
import { getCspNonce } from '@/lib/csp-nonce';
import { brandDescription, brandSummary, brandTitle } from '@/lib/brand-summary';
import { collectionPageNode, breadcrumbNode, getSiteIdentity, jsonLdGraph, safeJsonLd } from '@/lib/structured-data';

// Geo-aware rendering (visitor store) requires per-request evaluation.
export const dynamic = 'force-dynamic';

// TASK 7: brand/[slug] had NO metadata pre-fix. Title/description mirror the
// page's own row; canonical is the page's own URL. Returns only for real rows —
// unknown slugs fall through to notFound() in the page body (a 404 needs no head).
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  ensureDbReady();
  const { slug } = await params;
  const db = getDb();
  const brand = db.prepare('SELECT * FROM brands WHERE slug = ?').get(slug) as any;
  if (!brand) return { title: 'Brand Not Found' };
  const summary = brandSummary(brand.id, db);
  const title = brandTitle(brand.name, summary);
  const description = brandDescription(brand.name, brand.description, summary);
  return {
    ...(!summary.total ? { robots: { index: false, follow: true } } : {}),
    title,
    description,
    ...canonicalMeta(`/brand/${slug}`),
    ...ogMeta({
      path: `/brand/${slug}`,
      title,
      description,
      rowImage: brand.logo,
    }),
  };
}

export default async function BrandPage({ params }: { params: Promise<{ slug: string }> }) {
  ensureDbReady();
  const { slug } = await params;
  const db = getDb();
  const brand = db.prepare('SELECT * FROM brands WHERE slug = ?').get(slug) as any;
  if (!brand) notFound();

  const summary = brandSummary(brand.id, db);
  const { total } = summary;
  const rawProducts = db.prepare(`
    SELECT p.*, b.name as brand_name, b.slug as brand_slug, c.name as category_name
    FROM products p LEFT JOIN brands b ON p.brand_id = b.id LEFT JOIN categories c ON p.category_id = c.id
    WHERE p.brand_id = ? AND p.status = 'published' AND p.deleted_at IS NULL
    ORDER BY p.is_featured DESC, p.created_at DESC, p.id ASC LIMIT 24
  `).all(brand.id);

  // Geo-aware enrichment: India → .in, US → .com (fallback .in), others → .in.
  const hdrs = await headers();
  const geo = resolveVisitorStore(hdrs);
  const products = (await enrichProductsWithLivePrice(rawProducts as any[], geo.store)).map(listingPhoto(db));

  const nonce = await getCspNonce();
  const path = `/brand/${brand.slug}`;
  const trail = [{ label: 'Home', href: '/' }, { label: 'Brands', href: '/brands' }, { label: brand.name }];
  const jsonLd = jsonLdGraph([
    breadcrumbNode(path, trail),
    collectionPageNode(getSiteIdentity(), {
      path,
      name: brand.name,
      description: brandDescription(brand.name, brand.description, summary),
      breadcrumbs: trail,
      products: products.map((p: any) => ({ slug: p.slug, name: p.name })),
    }),
  ]);

  return (
    <div className="max-w-content mx-auto px-4 sm:px-6 py-8">
      {products.length > 0 && <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />}
      <Breadcrumbs items={[{ label: 'Brands', href: '/brands' }, { label: brand.name }]} />
      <header className="mb-9 max-w-2xl">
        <span className="section-eyebrow">The brand</span>
        <h1 className="mt-2 font-display text-[clamp(1.75rem,1.3vw+1.25rem,2.5rem)] leading-[1.08] tracking-[-0.025em] text-accent">
          {brand.name}
        </h1>
        {brand.description && (
          <p className="mt-3 text-[14px] leading-relaxed text-ink-muted">{brand.description}</p>
        )}
        <p className="mt-4 text-[11.5px] text-ink-muted/80">
          {total > 24 ? 'Showing 24 of ' : ''}{total} {total === 1 ? 'product' : 'products'}
        </p>
        {summary.departments.length > 1 && (
          <nav aria-label={`${brand.name} by department`} className="mt-5 flex flex-wrap gap-2">
            {summary.departments.slice(0, 8).map((d) => (
              <Link
                key={d.slug}
                prefetch={false}
                href={`/products?brand=${encodeURIComponent(brand.slug)}&category=${encodeURIComponent(d.slug)}`}
                className="inline-flex min-h-10 items-center rounded-full border border-line bg-white px-4 text-[13px] text-ink transition hover:border-line-strong hover:text-accent"
              >
                {d.name} ({d.count})
              </Link>
            ))}
          </nav>
        )}
      </header>
      {products.length === 0 ? (
        <BrandEmptyState db={db} brand={brand} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {products.map((p: any, i: number) => <ProductCard key={p.id} product={p} index={i} />)}
        </div>
      )}
      {total > products.length && (
        <div className="mt-8 text-center">
          <Link className="btn btn-primary" href={`/products?brand=${encodeURIComponent(brand.slug)}`}>
            Browse all {total} products from {brand.name}
          </Link>
        </div>
      )}
    </div>
  );
}

/**
 * An empty brand page must not be a dead end. Offer the two escapes a
 * shopper actually needs: other brands that do have stock, and the
 * departments — instead of a bare "No products yet" wall.
 */
function BrandEmptyState({ db, brand }: { db: any; brand: any }) {
  const otherBrands = db.prepare(`
    SELECT b.id, b.name, b.slug,
      (SELECT COUNT(*) FROM products p WHERE p.brand_id = b.id AND p.status = 'published' AND p.deleted_at IS NULL) as product_count
    FROM brands b
    WHERE b.id <> ? AND (SELECT COUNT(*) FROM products p WHERE p.brand_id = b.id AND p.status = 'published' AND p.deleted_at IS NULL) > 0
    ORDER BY product_count DESC, b.name ASC LIMIT 6
  `).all(brand.id) as any[];
  const departments = db.prepare(
    'SELECT id, name, slug FROM categories WHERE parent_id IS NULL ORDER BY sort_order, id LIMIT 8',
  ).all() as any[];

  return (
    <div className="py-6">
      <p className="text-gray-500 py-4">No products from {brand.name} are live in the catalogue right now.</p>
      {otherBrands.length > 0 && (
        <section aria-label="Other brands with products">
          <h2 className="mt-6 mb-3 text-[13px] font-semibold uppercase tracking-[0.12em] text-ink">Brands with products right now</h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {otherBrands.map((b: any) => (
              <li key={b.id}>
                <Link href={`/brand/${b.slug}`} className="block rounded-xl border border-line bg-white p-4 transition hover:border-line-strong hover:shadow-card">
                  <span className="font-display text-lg text-accent">{b.name}</span>
                  <span className="block text-[12px] text-ink-muted">{b.product_count} {b.product_count === 1 ? 'product' : 'products'}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {departments.length > 0 && (
        <section aria-label="Shop by department" className="mt-8">
          <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-[0.12em] text-ink">Or browse a department</h2>
          <ul className="flex flex-wrap gap-2">
            {departments.map((d: any) => (
              <li key={d.id}>
                <Link href={`/category/${d.slug}`} className="inline-block rounded-full border border-line bg-white px-4 py-2 text-[13px] transition hover:border-line-strong hover:shadow-card">{d.name}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="mt-8">
        <Link href={`/search?q=${encodeURIComponent(brand.name)}`} className="underline underline-offset-2">Search the catalogue for “{brand.name}” instead →</Link>
      </p>
    </div>
  );
}
