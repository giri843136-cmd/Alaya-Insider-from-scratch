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
  const liveProduct = db
    .prepare("SELECT 1 FROM products WHERE brand_id = ? AND status = 'published' AND deleted_at IS NULL LIMIT 1")
    .get(brand.id);
  return {
    ...(!liveProduct ? { robots: { index: false, follow: true } } : {}),
    title: `${brand.name} — Alaya Insider`,
    description: brand.description || `Curated ${brand.name} picks on Alaya Insider.`,
    ...canonicalMeta(`/brand/${slug}`),
    ...ogMeta({
      path: `/brand/${slug}`,
      title: `${brand.name} — Alaya Insider`,
      description: brand.description || `Curated ${brand.name} picks on Alaya Insider.`,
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

  const total = Number((db.prepare(`
    SELECT COUNT(*) AS total FROM products
    WHERE brand_id = ? AND status = 'published' AND deleted_at IS NULL
  `).get(brand.id) as {total: number | string}).total);
  const rawProducts = db.prepare(`
    SELECT p.*, b.name as brand_name, b.slug as brand_slug, c.name as category_name
    FROM products p LEFT JOIN brands b ON p.brand_id = b.id LEFT JOIN categories c ON p.category_id = c.id
    WHERE p.brand_id = ? AND p.status = 'published' AND p.deleted_at IS NULL
    ORDER BY p.is_featured DESC, p.created_at DESC, p.id ASC LIMIT 24
  `).all(brand.id);

  // Geo-aware enrichment: India → .in, US → .com (fallback .in), others → .in.
  const hdrs = await headers();
  const geo = resolveVisitorStore(hdrs);
  const products = await enrichProductsWithLivePrice(rawProducts as any[], geo.store);

  return (
    <div className="max-w-content mx-auto px-4 sm:px-6 py-8">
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
      </header>
      {products.length === 0 ? (
        <p className="text-gray-500 py-10">No products from this brand yet.</p>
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
