import Link from 'next/link';
import type { CSSProperties } from 'react';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import CollectionCard from '@/components/public/CollectionCard';

export const revalidate = 300; // Cache collections listing 5 minutes
import { canonicalMeta, ogMeta } from '@/lib/seo';

export const metadata = { title: 'Collections — Alaya Insider', ...canonicalMeta('/collections'), ...ogMeta({ path: '/collections', title: 'Collections — Alaya Insider', description: 'Curated collections assembled by the Alaya Insider editors.', allowSiteDefault: true }) };

export default function CollectionsPage() {
  ensureDbReady();
  const collections = (getDb().prepare(`
    SELECT c.*, (SELECT COUNT(*) FROM collection_products cp JOIN products p ON p.id = cp.product_id WHERE cp.collection_id = c.id AND p.status = 'published' AND p.deleted_at IS NULL) as product_count,
      (SELECT p.primary_image FROM collection_products cp JOIN products p ON p.id = cp.product_id
        WHERE cp.collection_id = c.id AND p.status = 'published' AND p.deleted_at IS NULL
        ORDER BY cp.sort_order LIMIT 1) as cover_fallback
    FROM collections c WHERE c.is_active = 1 ORDER BY c.sort_order
  `).all() as any[]).filter((c: any) => Number(c.product_count) > 0);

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
        <div className="grid grid-cols-1 gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
          {collections.map((c: any, cIndex: number) => (
            <CollectionCard key={c.id} collection={c} index={cIndex} delayMs={cIndex * 70} headingLevel="h2" />
          ))}
        </div>
      )}
    </div>
  );
}
