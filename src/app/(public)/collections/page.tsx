import Link from 'next/link';
import type { CSSProperties } from 'react';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import Breadcrumbs from '@/components/public/Breadcrumbs';

export const revalidate = 300; // Cache collections listing 5 minutes
import { canonicalMeta, ogMeta } from '@/lib/seo';

export const metadata = { title: 'Collections — Alaya Insider', ...canonicalMeta('/collections'), ...ogMeta({ path: '/collections', title: 'Collections — Alaya Insider', description: 'Curated collections assembled by the Alaya Insider editors.', allowSiteDefault: true }) };

export default function CollectionsPage() {
  ensureDbReady();
  const collections = getDb().prepare(`
    SELECT c.*, (SELECT COUNT(*) FROM collection_products cp WHERE cp.collection_id = c.id) as product_count,
      (SELECT p.primary_image FROM collection_products cp JOIN products p ON p.id = cp.product_id
        WHERE cp.collection_id = c.id AND p.status = 'published' AND p.deleted_at IS NULL
        ORDER BY cp.sort_order LIMIT 1) as cover_fallback
    FROM collections c WHERE c.is_active = 1 ORDER BY c.sort_order
  `).all() as any[];

  return (
    <div className="container-page py-8 sm:py-10">
      <Breadcrumbs items={[{ label: 'Collections' }]} />
      <header className="mb-10 max-w-2xl border-b border-line pb-8">
        <span className="section-eyebrow">Assembled by our editors</span>
        <h1 className="shop-h1">Collections</h1>
        <p className="section-subtitle">Curated product selections for every need — grouped so you can shop a whole idea at once.</p>
      </header>

      {collections.length === 0 ? (
        <div className="rounded-[28px] border border-line bg-paper px-6 py-20 text-center">
          <p className="font-display text-xl text-accent">Collections are being assembled</p>
          <p className="mt-2 text-sm text-ink-muted">Check back soon, or browse the full catalogue.</p>
          <Link href="/products" className="btn btn-primary mt-6">Browse products</Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {collections.map((c, cIndex) => (
            <Link key={c.id} href={`/collections/${c.slug}`}
              className="shop-card group !p-3"
              data-reveal
              style={{ '--reveal-delay': `${cIndex * 70}ms` } as CSSProperties}>
              <div className="media-zoom relative aspect-[16/10] overflow-hidden rounded-lg bg-[#f6f1e9]">
                {c.cover_image || c.cover_fallback ? (
                  <img src={c.cover_image || c.cover_fallback} alt={c.name} width={800} height={500} className="h-full w-full object-cover" loading="lazy" decoding="async" />
                ) : (
                  <div className="flex h-full w-full items-end justify-between p-5">
                    <span aria-hidden="true" className="font-display text-4xl text-warm/25">A</span>
                    <span aria-hidden="true" className="h-px w-16 bg-line-strong" />
                  </div>
                )}
              </div>
              <div className="flex flex-1 flex-col px-1 pb-1 pt-3">
                <h2 className="text-[15px] font-semibold leading-snug text-[#0f1111] group-hover:underline">{c.name}</h2>
                {c.description && <p className="mt-1.5 line-clamp-3 text-[12.5px] leading-relaxed text-ink-muted">{c.description}</p>}
                <div className="mt-auto flex items-center justify-between border-t border-cardline pt-2.5 text-[11.5px] text-ink-muted">
                  <span>{c.product_count} {c.product_count === 1 ? 'product' : 'products'}</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#0f1111]">Explore <span aria-hidden="true">›</span></span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
