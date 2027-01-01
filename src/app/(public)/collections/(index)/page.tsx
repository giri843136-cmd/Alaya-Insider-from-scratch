import {headers} from 'next/headers';
import {resolveVisitorStore} from '@/lib/geo';
import {detectedCountry,regionalCatalogueSql} from '@/lib/global-market-scope';
import {buyingNotes} from '@/lib/buying-notes';
import Link from 'next/link';
import ProductRail from '@/components/public/ProductRail';
import { guideSets, fieldNotes } from '@/lib/shopping-guides';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import CollectionCard from '@/components/public/CollectionCard';

export const dynamic = 'force-dynamic';
import { canonicalMeta, ogMeta } from '@/lib/seo';

export const metadata = { title: 'Collections — Alaya Insider', ...canonicalMeta('/collections'), ...ogMeta({ path: '/collections', title: 'Collections — Alaya Insider', description: 'Curated collections assembled by the Alaya Insider editors.', allowSiteDefault: true }) };

export default async function CollectionsPage() {
  ensureDbReady();
  const country=detectedCountry(resolveVisitorStore(await headers())),region=regionalCatalogueSql(country);
  const guides = guideSets(undefined,country);
  const collections = (getDb().prepare(`
    SELECT c.*, (SELECT COUNT(*) FROM collection_products cp JOIN products p ON p.id = cp.product_id WHERE cp.collection_id = c.id AND p.status = 'published' AND p.deleted_at IS NULL${region}) as product_count,
      (SELECT p.primary_image FROM collection_products cp JOIN products p ON p.id = cp.product_id
        WHERE cp.collection_id = c.id AND p.status = 'published' AND p.deleted_at IS NULL${region}
        ORDER BY cp.sort_order LIMIT 1) as cover_fallback
    FROM collections c WHERE c.is_active = 1 ORDER BY c.sort_order
  `).all() as any[]).filter((c: any) => Number(c.product_count) > 0);

  return (
    <div className="container-page py-8 sm:py-10">
      <Breadcrumbs items={[{ label: 'Collections' }]} />
      <header className="mb-10 max-w-2xl border-b border-line pb-8">
        <span className="section-eyebrow">The shopping guides</span>
        <h1 className="shop-h1">Collections</h1>
        <p className="section-subtitle">Choose a collection, compare the details and save the pieces that work for you.</p>
      </header>

      <nav aria-label="Measurement guides" className="mb-9 grid gap-4 md:grid-cols-3">
        {buyingNotes.map(g=><Link key={g.slug} href={'/buying-guides/'+g.slug} className="rounded-xl border border-line p-5 hover:bg-[#eeeadf]">
          <span className="section-eyebrow">{g.label} · Fit calculator</span>
          <span className="my-3 block font-display text-2xl">{g.title}</span>
          <span className="text-sm underline">Read and measure →</span>
        </Link>)}
      </nav>
      {guides.length>0 && <div className="guide-links">{guides.map(g=><a key={g.search} href={'#'+g.category}>{g.title}</a>)}</div>}
      {guides.map(g=><section className="shop-window guide-edit" key={g.search} id={g.category}>
        <ProductRail title={g.title} products={g.products} href={g.href} linkLabel="Browse all" />
        <div className="guide-advice"><p>{g.note}</p><Link href={g.compare}>Compare {g.products.slice(0,3).length} items →</Link></div>
        <details className="field-note">
          <summary>{fieldNotes[g.category][0]}</summary>
          <div><p>{fieldNotes[g.category][1]}</p><p>{fieldNotes[g.category][2]}</p></div>
        </details>
      </section>)}
      {!guides.length && !collections.length && <Link href="/products" className="btn btn-primary">Browse the catalogue</Link>}
      {collections.length>0 && (
        <div className="grid grid-cols-1 gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
          {collections.map((c: any, cIndex: number) => (
            <CollectionCard key={c.id} collection={c} index={cIndex} delayMs={cIndex * 70} headingLevel="h2" />
          ))}
        </div>
      )}
    </div>
  );
}
