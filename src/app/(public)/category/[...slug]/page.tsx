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
// JOB B (owner, 2026-11-20): this page uses ISR with revalidate=60 so
// the catalogue becomes cacheable and navigation feels instant.
export const revalidate = 60;
// export const dynamic = 'force-dynamic'; // replaced by ISR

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
//*  tree deploys (two-segment URLs under demoted mains, grandchild    */
/*  flat URLs, the four demoted flat mains). The map is consulted     */
/*  FIRST — before the resolver's flat-307 canonical rule — and each  */
/*  entry answers with a PERMANENT redirect resolving in exactly one  */
/*  hop to a live target. Chains are forbidden by construction and    */
/*  verified by test. The catch-all NEVER invents a redirect for an   */
/*  unknown slug: a URL not in the map gets the standard dead-end.    */
/* ------------------------------------------------------------------ */
function mapRedirectFor(slugs: string[]): string | undefined {
  // DEFECT #1 (2026-09-28): the Y-era depth gate (\">2 segments = miss\") is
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

  // UNIT AS-1 (2026-11-20): banner hero only at department level.
  // A subcategory page opens like a shelf header on Amazon: breadcrumb,
  // title, count, rail — no photograph of a shelf.
  const showBand = !parentCategory && !!category.image;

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
    <div className="container-page py-8 sm:py-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <Breadcrumbs items={[
        { label: 'Categories', href: '/categories' },
        ...(parentCategory ? [{ label: parentCategory.name, href: `/category/${parentCategory.slug}` }] : []),
        { label: category.name },
      ]} />

      <header className="mb-10 max-w-3xl border-b border-line pb-8">
        <span className="section-eyebrow">{parentCategory ? parentCategory.name : 'Department'}</span>
        <h1 className="section-title">{category.name}</h1>
        {showBand ? (
          <img
            src={category.image}
            alt={category.name}
            className="h-48 w-full object-cover"
            style={{ objectPosition: '50% 30%' }}
          />
        ) : null}
        {category.description && <p className="section-subtitle">{category.description}</p>}
      </header>

      {/* Subcategory navigation rail — text links only, Amazon parity.       */}
      {/* Desktop (lg+): left column, sticky under header.                    */}
      {/* Mobile: horizontal chip row under the title.                      */}
      {/* Counts are real, never invented; (0) never prints.               */}
      <nav className="mb-4" aria-label="Subcategories">
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
          {subcategories.map((sub: any) => {
            const count = sub.products_count ?? 0;
            const empty = count === 0;
            return (
              <li key={sub.id} className="flex flex-col items-center py-2 text-[10px] uppercase tracking-wider opacity-60 transition-opacity hover:opacity-100">
                <Link
                  href={`${subUrlPrefix}/${sub.slug}`}
                  className="relative flex flex-col items-center text-[10px] uppercase tracking-wider hover:no-underline"
                  aria-current={sub.slug === (parentCategory ? /* current sub under parent */ null : /* current category slug will be compared at runtime */ '')}
                >
                  <span className="relative block w-full text-center mb-1 min-h-[44px]">
                    {sub.name}
                  </span>
                  {count > 0 && (
                    <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 text-[8px] text-ink-muted opacity-40">{count}</span>
                  )}
                </Link>
                <div className="absolute -top-1 -left-1 w-3 h-3 rounded-full border-2 bg-white opacity-0 hover:opacity-100 transition-opacity group-data-state-empty:opacity-0 group-data-state-populated:opacity-100"></div>
              </li>
            );
          })}
        </ul>
      </nav>
      {/* Empty state when no children have products */}
      {subcategories.length > 0 && subcategories.every((s: any) => (s.products_count ?? 0) === 0) && (
        <p className="text-[10px] uppercase tracking-wider text-ink-muted/60">No subcategories with products</p>
      )}

      {/* Promoted children card grid — only is_featured + live, max 4 */}
      {(() => {
        const promoted = subcategories
          .filter((s: any) => s.is_featured && hasLiveProduct(s.slug))
          .sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
          .slice(0, 4);
        if (promoted.length === 0) return null;
        return (
          <div className="mb-6">
            <h2 className="font-display text-base tracking-[-0.015em] text-accent mb-3">Promoted</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-4">
              {promoted.map((sub: any) => {
                return (
                  <Link
                    key={sub.id}
                    href={`${subUrlPrefix}/${sub.slug}`}
                    className="group block overflow-hidden rounded-[18px] border border-line bg-white transition-all duration-500 ease-out-expo hover:-translate-y-1 hover:border-line-strong hover:shadow-card"
                  >
                    <picture>
                      <source media="(min-width: 640px)" srcSet={sub.image_tablet || sub.image} />
                      <img
                        src={sub.image_mobile || sub.image_tablet || sub.image}
                        alt={sub.name}
                        width={400}
                        height={300}
                        className="h-full w-full object-cover"
                        loading="lazy"
                        decoding="async"
                        style={{ objectPosition: sub.image_focus || '50% 50%' }}
                      />
                    </picture>
                    <div className="p-3.5">
                      <h3 className="text-[13px] font-medium text-ink transition-colors group-hover:text-accent">{sub.name}</h3>
                      {sub.description && <p className="mt-1 line-clamp-1 text-[11px] text-ink-muted">{sub.description}</p>}
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })()}
n      {/* Products */}
      {products.length === 0 ? (
        <div className="rounded-[28px] border border-line bg-paper px-6 py-20 text-center">
          <span aria-hidden="true" className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-line bg-white text-ink-muted">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
            </svg>
          </span>
          <h3 className="mt-5 font-display text-xl text-accent">Something good is coming</h3>
          <p className="mt-2 text-sm text-ink-muted">We're curating the best finds for this collection.</p>
          <div className="mt-6">
            {parentCategory ? (
              <Link href={`/category/${parentCategory.slug}`} className="btn btn-primary">
                Explore the wider {parentCategory.name} edit
              </Link>
            ) : (
              <Link href="/products" className="btn btn-primary">Browse all products</Link>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="mb-6 flex items-end justify-between gap-4">
            <h2 className="font-display text-2xl tracking-[-0.015em] text-accent">
              {subcategories.length > 0 ? 'All Products' : `${category.name} Products`}
            </h2>
            <p className="hidden text-[12px] text-ink-muted sm:block">Prices and availability on Amazon</p>
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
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