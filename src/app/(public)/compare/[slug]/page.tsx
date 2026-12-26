import { photoResolver } from '@/lib/supplier-photo-lookup';
import { notFound } from 'next/navigation';
import type { CSSProperties } from 'react';
import Link from 'next/link';
import { canonicalMeta, ogMeta } from '@/lib/seo';
import { headers } from 'next/headers';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import PaidLinkTag from '@/components/public/PaidLinkTag';
import CtaLink from '@/components/public/CtaLink';
import { enrichProductsWithLivePrice } from '@/lib/amazon-price';
import { resolveVisitorStore } from '@/lib/geo';
import { safeOutboundUrl } from '@/lib/outbound-url';
import { parseIdList, parseStringList } from '@/lib/json-lists';
import { countLiveComparisonProducts } from '@/lib/comparison-liveness';
import { resolveDestination } from '@/lib/store-labels';

// Geo-aware rendering (visitor store) requires per-request evaluation.
export const dynamic = 'force-dynamic';

// TASK 7: compare/[slug] had NO metadata pre-fix. Mirrors the page's own query
// (slug lookup; live-filtered member count needs >= 2 to render a comparison).
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  ensureDbReady();
  const { slug } = await params;
  const comparison = getDb().prepare("SELECT * FROM comparisons WHERE slug = ? AND status = 'published'").get(slug) as any;
  if (!comparison) return { title: 'Comparison Not Found' };
  // og:image = first LIVE member's primary_image (parsed from product_ids JSON;
  // dead/draft members never supply the share image).
  let cmpImage: string | null = null;
  try {
    const ids = parseIdList(comparison.product_ids, MAX_COMPARISON_PRODUCTS);
    const db = getDb();
    const photo = photoResolver(db);
    for (const id of ids) {
      const row = getDb()
        .prepare("SELECT slug, primary_image, gallery_images FROM products WHERE id = ? AND status = 'published' AND deleted_at IS NULL")
        .get(id) as any;
      const image = row && photo(row);
      if (image) { cmpImage = image; break; }
    }
  } catch { /* malformed product_ids -> no image, never invented */ }
  const live = getDb().prepare("SELECT 1 FROM products WHERE id = ? AND status = 'published' AND deleted_at IS NULL");
  const liveCount = countLiveComparisonProducts(comparison.product_ids, id => Boolean(live.get(id)));
  return {
    ...(liveCount < 2 ? { robots: { index: false, follow: true } } : {}),
    title: `${comparison.title} — Alaya Insider`,
    description: comparison.description || `Side-by-side: ${comparison.title}.`,
    ...canonicalMeta(`/compare/${slug}`),
    ...ogMeta({
      path: `/compare/${slug}`,
      title: `${comparison.title} — Alaya Insider`,
      description: comparison.description || `Side-by-side: ${comparison.title}.`,
      rowImage: cmpImage,
    }),
  };
}

// Direct Amazon anchor (never routed through /go/ —
// affiliate URLs stay direct, tagged and uncloaked).
// AUDIT 2026-11-26: the destination is whichever link survives the http(s)
// guard — an empty or non-http value must never reach an anchor, where href=""
// silently reloads the current page and looks like a working buy button.
const MAX_COMPARISON_PRODUCTS = 8;

const comparisonTarget = (p: any) => {
  const indiaOk = p.india_active !== 0 && p.india_active !== false;
  const globalOk = p.global_active !== 0 && p.global_active !== false;
  const amazonDirect = safeOutboundUrl(p.amazon_url);
  const indiaUrl = indiaOk ? safeOutboundUrl(p.india_affiliate_url) || safeOutboundUrl(p.amazon_in_url) ||
    (p.live_store === 'in' ? amazonDirect : '') : '';
  const globalUrl = globalOk ? safeOutboundUrl(p.us_affiliate_url) || safeOutboundUrl(p.amazon_us_url) ||
    safeOutboundUrl(p.global_affiliate_url) || (p.live_store === 'us' ? amazonDirect : '') : '';
  const india = !!indiaUrl && (p.live_store !== 'us' || !globalUrl);
  return {href: india ? indiaUrl : globalUrl, market: india ? 'india' as const : 'global' as const};
};
const ctaUrl = (p: any) => {
  return comparisonTarget(p).href;
};

/**
 * THE DISCLOSURE FOLLOWS THE LINK (owner, 2026-12-04). Every CTA on this page
 * printed "As an Amazon Associate I earn from qualifying purchases." — true for
 * an Amazon link, false for a ChicMe deeplink that never touches Amazon.
 */
const COMPANY_DISCLOSURE = 'We may earn a commission from qualifying purchases made through this link.';
function disclosureFor(p: any): string {
  const href = ctaUrl(p);
  if (!href) return COMPANY_DISCLOSURE;
  const destination = resolveDestination(
    href,
    comparisonTarget(p).market,
    comparisonTarget(p).market === 'india' ? p.india_store_label : p.global_store_label,
    p.brand_name,
  );
  return destination.program === 'amazon'
    ? 'As an Amazon Associate I earn from qualifying purchases.'
    : COMPANY_DISCLOSURE;
}

export default async function ComparisonPage({ params }: { params: Promise<{ slug: string }> }) {
  ensureDbReady();
  const { slug } = await params;
  const db = getDb();

  // A draft comparison is not a page (audit 2026-12-01): the index listed only
  // published ones, while a draft stayed readable by its slug.
  const comparison = db.prepare("SELECT * FROM comparisons WHERE slug = ? AND status = 'published'").get(slug) as any;
  if (!comparison) notFound();

  const productIds = parseIdList(comparison.product_ids, MAX_COMPARISON_PRODUCTS);
  // P8 (owner ruling: sitemap mirrors the pages): only LIVE members render —
  // published and not soft-deleted. Without this filter a comparison kept
  // 200-ing while rendering dead catalogue rows (the P0 class on a public
  // page), and the sitemap's live-count gate could not mirror the page.
  const rawProducts = productIds.length
    ? db.prepare(`
        SELECT p.*, b.name as brand_name, b.slug as brand_slug
        FROM products p LEFT JOIN brands b ON p.brand_id = b.id
        WHERE p.id IN (${productIds.map(() => '?').join(',')})
          AND p.status = 'published' AND p.deleted_at IS NULL
      `).all(...productIds)
        // Column order is the author's order in product_ids, not whatever order
        // the database happened to return the rows in. SQLite's scan order used
        // to coincide with it; Postgres makes no such promise, and a comparison
        // table whose two columns swap between requests is a real defect.
        .sort((a: any, b: any) => productIds.indexOf(a.id) - productIds.indexOf(b.id))
        .map((p: any) => ({
          ...p,
          pros: parseStringList(p.pros),
          cons: parseStringList(p.cons),
          benefits: parseStringList(p.benefits),
        }))
    : [];

  // Geo-aware enrichment: India → .in, US → .com (fallback .in), others → .in.
  const hdrs = await headers();
  const geo = resolveVisitorStore(hdrs);
  const products = await enrichProductsWithLivePrice(rawProducts, geo.store);

  return (
    <div className="container-page py-6 sm:py-10">
      <Breadcrumbs items={[{ label: 'Comparisons', href: '/compare' }, { label: comparison.title }]} />
      <header className="mb-8 max-w-3xl border-b border-line pb-6">
        <h1 className="shop-h1 mb-2">{comparison.title}</h1>
      {comparison.description && <p className="section-subtitle">{comparison.description}</p>}
      </header>

      {products.length < 2 && (
        <p className="text-sm text-ink-muted">This comparison is currently unavailable because fewer than two products are published. <Link className="underline" href="/products">Browse products</Link>.</p>
      )}
      {products.length >= 2 && (
        <>
          {/* Mobile: Cards */}
          <div className="sm:hidden space-y-6">
            {products.map((p: any, colIndex: number) => (
              <div
                key={p.id}
                className="compare-col rounded-[14px] border border-cardline bg-white p-5"
                /* The two comparison columns enter 80ms apart, in reading
                   order. Nothing is hidden for a reduced-motion or no-JS
                   visitor: the marker is only honoured once the observer
                   registers the node. */
                data-reveal
                style={{ '--reveal-delay': `${colIndex * 80}ms` } as CSSProperties}
              >
                <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-muted/70">{p.brand_name}</p>
                <h3 className="mb-2 font-semibold text-[#0f1111]">
                  {/* P8 (archive-render guard finding): the comparison's own query returns
                      these products — their names must server-render as detail links, or a
                      crawler on the comparison page has no in-site path to the catalogue. */}
                  <Link href={`/product/${p.slug}`} className="break-words hover:underline">{p.name}</Link>
                </h3>
                {p.best_for && <p className="mt-3 text-[12.5px] leading-relaxed text-ink-muted"><strong>Best for:</strong> {p.best_for}</p>}
                {p.pros[0] && <p className="mt-2 text-[12.5px] text-forest">+ {p.pros[0]}</p>}
                {p.cons[0] && <p className="mt-1 text-[12.5px] text-[#b12704]">− {p.cons[0]}</p>}
                <CtaLink href={ctaUrl(p)} productId={p.id} productSlug={p.slug}
                  destinationType={comparisonTarget(p).market}
                  className="mt-4 inline-flex rounded-md bg-forest px-5 py-2 text-[13px] font-semibold text-white">
                  {p.cta_text || 'Check Price'}
                </CtaLink>
                <PaidLinkTag className="mt-1" />
                {/* TASK 27: >=14px, >=4.5:1 (was text-[10px] text-gray-400). */}
                <p className="text-[14px] font-medium text-gray-600 mt-1">{disclosureFor(p)}</p>
              </div>
            ))}
          </div>

          {/* Desktop: Table */}
          <div className="hidden sm:block overflow-x-auto" data-reveal>
            <table className="w-full overflow-hidden rounded-[14px] border border-cardline text-[13px]">
              <thead>
                <tr className="bg-[#f7f7f7]">
                  <th className="w-40 p-4 text-left font-semibold text-ink-muted">Feature</th>
                  {products.map((p: any) => (
                    <th key={p.id} className="p-4 text-left font-semibold text-[#0f1111]">
                      <Link href={`/product/${p.slug}`} className="break-words hover:underline">{p.name}</Link>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-gray-100">
                  <td className="p-4 text-gray-500">Brand</td>
                  {products.map((p: any) => <td key={p.id} className="p-4">{p.brand_name}</td>)}
                </tr>
                <tr className="border-t border-gray-100 bg-[#f7f7f7]">
                  <td className="p-4 text-gray-500">Best For</td>
                  {products.map((p: any) => <td key={p.id} className="p-4">{p.best_for || '—'}</td>)}
                </tr>
                <tr className="border-t border-gray-100">
                  <td className="p-4 text-gray-500">Top Advantage</td>
                  {products.map((p: any) => <td key={p.id} className="p-4 text-green-700">{p.pros[0] || '—'}</td>)}
                </tr>
                <tr className="border-t border-gray-100 bg-[#f7f7f7]">
                  <td className="p-4 text-gray-500">Main Limitation</td>
                  {products.map((p: any) => <td key={p.id} className="p-4 text-red-700">{p.cons[0] || '—'}</td>)}
                </tr>
                <tr className="border-t border-gray-100">
                  <td className="p-4 text-gray-500">Action</td>
                  {products.map((p: any) => (
                    <td key={p.id} className="p-4">
                      <CtaLink href={ctaUrl(p)} productId={p.id} productSlug={p.slug}
                        destinationType={comparisonTarget(p).market}
                        className="inline-block px-4 py-2 bg-accent text-white text-xs rounded-md hover:bg-accent-light transition-colors">
                        {p.cta_text || 'Check Price'}
                      </CtaLink>
                      <PaidLinkTag className="mt-1" />
                      {/* TASK 27: >=14px, >=4.5:1 (was text-[10px] text-gray-400). */}
                      <p className="text-[14px] font-medium text-gray-600 mt-1">{disclosureFor(p)}</p>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
