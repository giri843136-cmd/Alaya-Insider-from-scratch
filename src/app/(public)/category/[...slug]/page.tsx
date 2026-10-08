import { notFound, redirect, permanentRedirect } from 'next/navigation';
import { lookupCategoryRedirect } from '@/lib/category-redirects';
import { PARKED_ANCHOR } from '@/lib/taxonomy-v1';
import Link from 'next/link';
import { canonicalMeta, ogMeta } from '@/lib/seo';
import { headers } from 'next/headers';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getPromotableCategorySlugs, hasLiveProduct } from '@/lib/category-promotion';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import ProductCard from '@/components/public/ProductCard';
import NewsletterBox from '@/components/public/NewsletterBox';
import { enrichProductsWithLivePrice } from '@/lib/amazon-price';
import { resolveVisitorStore } from '@/lib/geo';
import type { Metadata } from 'next';

// Geo-aware rendering (visitor store) requires per-request evaluation.
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/*  Resolve the URL segments into a category record                   */
/*  Supports:                                                         */
/*    /category/fashion           → main category                     */
/*    /category/fashion/dresses   → subcategory (hierarchical)        */
/*    /category/dresses           → redirect → /category/fashion/dresses */
/* ------------------------------------------------------------------ */
type ResolveResult = 
  | { type: 'redirect'; redirect: string }
  | { type: 'found'; category: any; parent: any | null }
  | null;

/* ------------------------------------------------------------------ */
/*  UNIT Y (owner ruling, 2026-09-28): the 301-debt map, paid.        */
/*  The hand-audited table in src/lib/category-redirects.ts carries   */
/*  every legacy URL the public web has seen that dies when the W     */
/*  tree deploys (two-segment URLs under demoted mains, grandchild    */
/*  flat URLs, the four demoted flat mains). The map is consulted     */
/*  FIRST — before the resolver's flat-307 canonical rule — and each  */
/*  entry answers with a PERMANENT redirect resolving in exactly one  */
/*  hop to a live target. Chains are forbidden by construction and    */
/*  verified by test. The catch-all NEVER invents a redirect for an   */
/*  unknown slug: a URL not in the map gets the standard dead-end.    */
/* ------------------------------------------------------------------ */
function mapRedirectFor(slugs: string[]): string | undefined {
  // DEFECT #1 (2026-09-28): the Y-era depth gate (">2 segments = miss") is
  // retired — the audited map now reaches THREE segments (the relocation
  // 308s for the defect-era /category/home-kitchen/fashion/* class, live-measured
  // by the owner). The table is exact-match plain data: unknown paths simply
  // miss and keep the standard dead-end. Consult-first semantics unchanged.
  return lookupCategoryRedirect('/category/' + slugs.join('/'));
}

function resolveCategory(slugs: string[]): ResolveResult {
  const db = getDb();

  // UNIT AS-1: the parked anchor is level-0 storage — never routed. A URL
  // under it (directly or via the flat root-walk below) is an honest 404:
  // the fate table owns every parked URL that the web has seen.
  if (slugs.length === 0 || slugs[0] === PARKED_ANCHOR) return null;

  if (slugs.length === 1) {
    const cat = db.prepare('SELECT * FROM categories WHERE slug = ?').get(slugs[0]) as any;
    if (!cat) return null;

    // If it's a subcategory accessed via flat URL, redirect to hierarchical.
    // UNIT AR (2026-10-03): the walk goes to the ROOT — the cohort migration
    // made leaves level-3 (fashion/women/<leaf>), so a single hop from the
    // immediate parent would 301 to /category/women/<leaf> (women is not a
    // main → dead end). The full ancestor chain is the canonical path.
    // UNIT AS-1: a chain whose root is the parked anchor never redirects —
    // parked rows are storage (the fate table owns their URLs; a table miss
    // is an honest 404, never a bounce through the anchor).
    if (cat.parent_id) {
      const chain: string[] = [cat.slug];
      let cur = cat;
      while (cur.parent_id) {
        const up = db.prepare('SELECT slug, parent_id FROM categories WHERE id = ?').get(cur.parent_id) as any;
        if (!up) break;
        chain.unshift(up.slug);
        cur = up;
      }
      if (chain[0] === PARKED_ANCHOR) return null;
      return { type: 'redirect', redirect: `/category/${chain.join('/')}` };
    }
    return { type: 'found', category: cat, parent: null };
  }

  if (slugs.length === 2) {
    const parent = db.prepare('SELECT * FROM categories WHERE slug = ? AND parent_id IS NULL').get(slugs[0]) as any;
    if (!parent) return null;
    const child = db.prepare('SELECT * FROM categories WHERE slug = ? AND parent_id = ?').get(slugs[1], parent.id) as any;
    if (!child) return null;
    return { type: 'found', category: child, parent };
  }

  // UNIT Y (2026-09-28): three-segment paths resolve the grandchild chain
  // main/sub/sub — the Y redirect map's targets are exactly these (every
  // legacy grandchild URL lands on its true full path). A chain that does
  // not exist 404s as usual — the resolver never invents a page.
  if (slugs.length === 3) {
    const main = db.prepare('SELECT * FROM categories WHERE slug = ? AND parent_id IS NULL').get(slugs[0]) as any;
    if (!main) return null;
    const mid = db.prepare('SELECT * FROM categories WHERE slug = ? AND parent_id = ?').get(slugs[1], main.id) as any;
    if (!mid) return null;
    const child = db.prepare('SELECT * FROM categories WHERE slug = ? AND parent_id = ?').get(slugs[2], mid.id) as any;
    if (!child) return null;
    return { type: 'found', category: child, parent: mid };
  }

  return null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string[] }> }): Promise<Metadata> {
  const { slug } = await params;
  // UNIT Y: legacy URLs answer with the permanent redirect before anything else.
  const mapped = mapRedirectFor(slug);
  if (mapped) permanentRedirect(mapped);
  ensureDbReady();
  const db = getDb();
  const resolved = resolveCategory(slug);
  if (!resolved || resolved.type === 'redirect') return { title: 'Category Not Found' };
  const cat = resolved.category;

  // UNIT AD3 (owner ruling, 2026-09-28): the index guard. A category page
  // serves meta robots noindex,follow WHILE EMPTY — main or sub — and the
  // ONE predicate (src/lib/category-promotion.ts, the same authority as the
  // tiles/nav/footer/sitemap) flips it back to indexable automatically at
  // the first populated product. Supersedes the X2-era rule that empty MAINS
  // carry no robots restriction (empty subs were already noindex,follow —
  // the same unified shape now covers both levels: per-level live check).
  const hasLive = cat.parent_id
    ? hasLiveProduct(cat.slug)
    : getPromotableCategorySlugs().has(cat.slug);

  return {
    title: cat.seo_title || `${cat.name} — Alaya Insider`,
    description: cat.seo_description || cat.description || `Discover curated ${cat.name.toLowerCase()} picks on Alaya Insider.`,
    ...canonicalMeta(`/category/${slug.join('/')}`),
    ...ogMeta({
      path: `/category/${slug.join('/')}`,
      title: cat.seo_title || `${cat.name} — Alaya Insider`,
      description: cat.seo_description || cat.description || `Discover curated ${cat.name.toLowerCase()} picks on Alaya Insider.`,
      rowImage: cat.image,
    }),
    ...(hasLive ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function CategoryPage({ params }: { params: Promise<{ slug: string[] }> }) {
  ensureDbReady();
  const { slug } = await params;
  // UNIT Y: legacy URLs answer with the permanent redirect before anything else.
  const mapped = mapRedirectFor(slug);
  if (mapped) permanentRedirect(mapped);
  const db = getDb();

  const resolved = resolveCategory(slug);
  if (!resolved) notFound();
  if (resolved.type === 'redirect') redirect(resolved.redirect);

  const { category, parent: parentCategory } = resolved;

  const subcategories = db.prepare(
    'SELECT id, name, slug, description, image FROM categories WHERE parent_id = ? ORDER BY sort_order'
  ).all(category.id) as any[];

  // Build URL prefix for subcategory links.
  // UNIT AR (2026-10-03): the prefix is the CURRENT page's full path. The
  // old parent-only form dropped this page's own segment on any level-2
  // page, so cohort children rendered /category/fashion/<leaf> instead of
  // /category/fashion/women/<leaf> (broken: those slugs live under women).
  const subUrlPrefix = `/category/${slug.join('/')}`;

  // Get products in this category or its subcategories
  const products = db.prepare(`
    SELECT p.*, b.name as brand_name, b.slug as brand_slug, c.name as category_name
    FROM products p
    LEFT JOIN brands b ON p.brand_id = b.id
    LEFT JOIN categories c ON p.category_id = c.id
    WHERE (p.category_id = ? OR p.subcategory_id = ? OR p.category_id IN (SELECT id FROM categories WHERE parent_id = ?))
      AND p.status = 'published' AND p.deleted_at IS NULL
    ORDER BY p.is_featured DESC, p.created_at DESC
  `).all(category.id, category.id, category.id) as any[];

  // Geo-aware enrichment: India → .in, US → .com (fallback .in), others → .in.
  const hdrs = await headers();
  const geo = resolveVisitorStore(hdrs);
  const enrichedProducts = await enrichProductsWithLivePrice(products as any[], geo.store);

  // JSON-LD breadcrumb
  const breadcrumbItems = [
    { label: 'Home', href: '/' },
    { label: 'Categories', href: '/categories' },
    ...(parentCategory ? [{ label: parentCategory.name, href: `/category/${parentCategory.slug}` }] : []),
    { label: category.name },
  ];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbItems.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.label,
      ...('href' in item && item.href ? { item: `https://alayainsider.com${item.href}` } : {}),
    })),
  };

  return (
    <div className="max-w-content mx-auto px-4 sm:px-6 py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <Breadcrumbs items={[
        { label: 'Categories', href: '/categories' },
        ...(parentCategory ? [{ label: parentCategory.name, href: `/category/${parentCategory.slug}` }] : []),
        { label: category.name },
      ]} />

      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-semibold text-accent">{category.name}</h1>
        {category.description && <p className="text-gray-500 mt-2 max-w-xl">{category.description}</p>}
      </div>

      {/* Subcategory navigation tiles. UNIT AE (owner ruling 2, 2026-09-28):
          an EMPTY child rendered LABEL ONLY — name + the literal "Coming
          soon" + one link; NO description on an empty shelf (the approved
          tile copy lives on the sub page as its meta description).

          UNIT AR (owner ruling 2026-10-03, option B) — THE TIER LAW,
          SUPERSEDING AE RULING 2's VISUAL PART IN PLACE AND BY NAME (the
          same supersession class the AL homepage ruling executed; AE
          Ruling 2's DESCRIPTION part is untouched): the level-3-never-
          surfaced law rescope lands here — category pages render their
          DIRECT children, and an EMPTY child mirrors the existing
          ART-BEARING empty children exactly: the row's art when it has one
          (the fashion cohorts' heroes stream on their own tiles exactly as
          the LEGACY_CHILDREN ×5 law streams og-only art) + name + the
          verbatim badge. A row with no art keeps the quiet label-only
          shape. The measure is the same predicate: hasLiveProduct. */}
      {subcategories.length > 0 && (
        <div className="mb-10">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {subcategories.map((sub: any) => {
              const empty = !hasLiveProduct(sub.slug);
              return (
              <Link
                key={sub.id}
                href={`${subUrlPrefix}/${sub.slug}`}
                className="group block rounded-lg overflow-hidden border border-gray-100 hover:border-gray-200 hover:shadow-sm transition-all"
                data-state={empty ? 'empty' : 'populated'}
              >
                {empty ? (
                  <>
                    {/* UNIT AR: the art-bearing empty child — art streams from
                        the ROW (og-only while unpopulated per the mirror law;
                        tile art appears on population). A row with no image
                        renders no img — the quiet label-only shape survives. */}
                    {sub.image ? (
                      <div className="aspect-[4/3] bg-ivory overflow-hidden">
                        <img src={sub.image} alt={sub.name} className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200" loading="lazy" />
                      </div>
                    ) : null}
                    <div className="p-3">
                      <h3 className="text-sm font-medium text-gray-800 group-hover:text-accent transition-colors">{sub.name}</h3>
                      <p className="text-[11px] text-gray-400 mt-0.5">Coming soon</p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="aspect-[4/3] bg-ivory overflow-hidden">
                      {sub.image ? (
                        <img src={sub.image} alt={sub.name} className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200" loading="lazy" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-gray-200">
                          <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                          </svg>
                        </div>
                      )}
                    </div>
                    <div className="p-3">
                      <h3 className="text-sm font-medium text-gray-800 group-hover:text-accent transition-colors">{sub.name}</h3>
                      {sub.description && <p className="text-[11px] text-gray-400 mt-0.5">{sub.description}</p>}
                    </div>
                  </>
                )}
              </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Products */}
      {products.length === 0 ? (
        <div className="text-center py-20 bg-ivory/50 rounded-xl">
          <div className="max-w-sm mx-auto">
            <svg className="w-12 h-12 text-gray-200 mx-auto mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
            </svg>
            <h3 className="text-base font-semibold text-gray-600 mb-2">Something good is coming</h3>
            <p className="text-sm text-gray-400 mb-4">We&apos;re curating the best finds for this collection.</p>
            {parentCategory ? (
              <Link href={`/category/${parentCategory.slug}`} className="text-sm text-accent underline underline-offset-2">
                Explore the wider {parentCategory.name} edit
              </Link>
            ) : (
              <Link href="/products" className="text-sm text-accent underline underline-offset-2">Browse all products</Link>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-end justify-between mb-5">
            <h2 className="text-base font-semibold text-accent">
              {subcategories.length > 0 ? 'All Products' : `${category.name} Products`}
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {enrichedProducts.map((p: any) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </>
      )}

      <div className="mt-16">
        <NewsletterBox source="category_page" />
      </div>
    </div>
  );
}
