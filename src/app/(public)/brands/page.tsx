import {headers} from 'next/headers';
import {resolveVisitorStore} from '@/lib/geo';
import {detectedCountry,regionalCatalogueSql} from '@/lib/global-market-scope';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import Breadcrumbs from '@/components/public/Breadcrumbs';

export const dynamic='force-dynamic'; // Regional counts are never shared across countries.
import { canonicalMeta, ogMeta } from '@/lib/seo';

export const metadata = { title: 'Brands — Alaya Insider', ...canonicalMeta('/brands'), ...ogMeta({ path: '/brands', title: 'Brands — Alaya Insider', description: 'Every brand curated on Alaya Insider.', allowSiteDefault: true }) };

export default async function BrandsPage() {
  ensureDbReady();
  const region=regionalCatalogueSql(detectedCountry(resolveVisitorStore(await headers())));
  // Brands with zero live products are dead ends (a page that says "no
  // products yet" and stops). The index only lists brands a shopper can
  // actually buy from; the brand row itself still 404s / noindexes as before.
  const brands = getDb().prepare(`
    SELECT b.*, (SELECT COUNT(*) FROM products p WHERE p.brand_id = b.id AND p.status = 'published' AND p.deleted_at IS NULL${region}) as product_count
    FROM brands b
    WHERE (SELECT COUNT(*) FROM products p WHERE p.brand_id = b.id AND p.status = 'published' AND p.deleted_at IS NULL${region}) > 0
    ORDER BY b.name
  `).all() as any[];

  return (
    <div className="container-page py-8 sm:py-10">
      <Breadcrumbs items={[{ label: 'Brands' }]} />
      <header className="mb-10 max-w-2xl border-b border-line pb-8">
        <span className="section-eyebrow">The names we carry</span>
        <h1 className="shop-h1">Brands</h1>
        <p className="section-subtitle">Every brand represented in the Alaya Insider catalogue.</p>
      </header>

      {brands.length === 0 ? (
        <p className="py-16 text-center text-sm text-ink-muted">No brands yet — check back soon.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {brands.map((b, bIndex) => (
            <Link key={b.id} href={`/brand/${b.slug}`}
              className="group flex items-start justify-between gap-4 rounded-[18px] border border-line bg-white p-6 transition-all duration-500 ease-out-expo hover:-translate-y-1 hover:border-line-strong hover:shadow-card"
              data-reveal
              style={{ '--reveal-delay': `${Math.min(bIndex, 6) * 55}ms` } as CSSProperties}>
              <div className="min-w-0">
                <h2 className="font-display text-xl leading-snug text-accent transition-colors group-hover:text-plum">{b.name}</h2>
                {b.description && <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed text-ink-muted">{b.description}</p>}
                <p className="mt-3 text-[11px] text-ink-muted/70">{b.product_count} {b.product_count === 1 ? 'product' : 'products'}</p>
              </div>
              <span aria-hidden="true" className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line text-ink-muted transition-all group-hover:border-accent group-hover:bg-accent group-hover:text-white">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
