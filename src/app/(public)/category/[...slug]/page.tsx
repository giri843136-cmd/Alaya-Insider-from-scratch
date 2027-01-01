import { listingPhoto } from '@/lib/supplier-photo-lookup';
import { notFound, redirect, permanentRedirect } from 'next/navigation';
import type { CSSProperties } from 'react';
import { lookupCategoryRedirect } from '@/lib/category-redirects';
import { PARKED_ANCHOR } from '@/lib/taxonomy-v1';
import Link from 'next/link';
import {roomPhotos} from '@/components/showroom/catalogue-photos';
import { canonicalFor, canonicalMeta, ogMeta } from '@/lib/seo';
import { headers } from 'next/headers';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getNavDepartments, getPromotableCategorySlugs, getLiveCategoryIndex, hasLiveProduct } from '@/lib/category-promotion';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import ProductCard from '@/components/public/ProductCard';
import NewsletterBox from '@/components/public/NewsletterBox';
import { enrichProductsWithLivePrice } from '@/lib/amazon-price';
import {detectedCountry,regionalCatalogueSql} from '@/lib/global-market-scope';
import { resolveVisitorStore } from '@/lib/geo';
import { breadcrumbNode, collectionPageNode, getSiteIdentity, jsonLdGraph, safeJsonLd } from '@/lib/structured-data';
import { focusToCss } from '@/lib/image-crop';
import type { Metadata } from 'next';
import Image from 'next/image';
import { getCspNonce } from '@/lib/csp-nonce';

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

const PER_PAGE = 24;
type CategoryProps = {
  params: Promise<{ slug: string[] }>;
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

function categoryPageNumber(raw: string | string[] | undefined) {
  if (raw === undefined) return 1;
  if (typeof raw !== 'string' || !/^[1-9][0-9]{0,6}$/.test(raw)) notFound();
  return Number(raw);
}

function categoryPageHref(base: string, page: number) {
  return page === 1 ? base : `${base}?page=${page}`;
}

export async function generateMetadata({ params, searchParams }: CategoryProps): Promise<Metadata> {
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

  const page = categoryPageNumber((await searchParams)?.page);
  const base = '/category/' + slug.join('/');
  const absolutePage = categoryPageHref(canonicalFor(base), page);
  const title = (cat.seo_title || `${cat.name} — Alaya Insider`) + (page > 1 ? ` | Page ${page}` : '');
  const og = ogMeta({
    path: base,
    title,
    description: cat.seo_description || cat.description || `Discover curated ${cat.name.toLowerCase()} picks on Alaya Insider.`,
    // The unfurl follows the ART SLOT the node actually has. A department
    // node's hero is 3:1 banner art and lives in `banner_image` (the slot law
    // keeps it out of the 4:3 tile column), so reading `image` alone left
    // every department page sharing with no picture at all. `image` first
    // keeps subs and cards exactly as they were.
    rowImage: cat.image || cat.banner_image || null,
  });
  return {
    title,
    description: og.openGraph.description,
    ...canonicalMeta(base, absolutePage),
    openGraph: { ...og.openGraph, url: absolutePage },
    ...(hasLive ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function CategoryPage({ params, searchParams }: CategoryProps) {
  const nonce = await getCspNonce();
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
  const parentPath = `/category/${slug.slice(0, -1).join('/')}`;

  // Slot law (owner, 2026-11-23): the band renders BANNER art and nothing
  // else. It used to fall back to the row's tile image, which put a 4:3 card
  // file into a 3:1 frame — the owner's "banner images in cards / cards on
  // banners" report. No banner art means the type-only header, the sanctioned
  // empty shape, never a stretched thumbnail.
  const bannerImage = category.banner_image || '';
  // Guard Image construction so empty bannerImage never passes src="" to <Image>.
  const bandImg = bannerImage ? (
    <Image
      src={bannerImage}
      alt=""
      aria-hidden="true"
      fill
      sizes="100vw"
      priority
      className="h-full w-full object-cover object-[50%_30%]"
      style={{ objectPosition: focusToCss(category.banner_focus) }}
    />
  ) : null;

  const hdrs=await headers(),geo=resolveVisitorStore(hdrs);
  const country=detectedCountry(geo),region=regionalCatalogueSql(country);
  const liveIndex = getLiveCategoryIndex(country);
  const subcategories = db.prepare(
    'SELECT id, name, slug, description, image FROM categories WHERE parent_id = ? ORDER BY sort_order, id'
  ).all(category.id) as any[];

  // Build URL prefix for subcategory links.
  // UNIT AR (2026-10-03): the prefix is the CURRENT page's full path. The
  // old parent-only form dropped this page's own segment on any level-2
  // page, so cohort children rendered /category/fashion/<leaf> instead of
  // /category/fashion/women/<leaf> (broken: those slugs live under women).
  const subUrlPrefix = `/category/${slug.join('/')}`;

  const page = categoryPageNumber((await searchParams)?.page);
  const offset = (page - 1) * PER_PAGE;
  const scope = `(p.category_id = ? OR p.subcategory_id = ? OR p.category_id IN (SELECT id FROM categories WHERE parent_id = ?))
      AND p.status = 'published' AND p.deleted_at IS NULL${region}`;
  const bindings = [category.id, category.id, category.id];
  const count = db.prepare(`SELECT COUNT(*) AS total FROM products p WHERE ${scope}`)
    .get(...bindings) as { total: number | string };
  const total = Number(count.total);
  const availableDepartments = total === 0
    ? getNavDepartments(liveIndex).filter(d => d.is_live && d.slug !== slug[0])
    : [];
  const lastPage = Math.max(1, Math.ceil(total / PER_PAGE));
  if (page > lastPage) notFound();
  // Bound the SQL result before price enrichment, cards and structured data.
  const products = db.prepare(`
    SELECT p.*, b.name as brand_name, b.slug as brand_slug, c.name as category_name
    FROM products p
    LEFT JOIN brands b ON p.brand_id = b.id
    LEFT JOIN categories c ON p.category_id = c.id
    WHERE ${scope}
    ORDER BY p.is_featured DESC, p.created_at DESC, p.id ASC
    LIMIT ? OFFSET ?
  `).all(...bindings, PER_PAGE, offset) as any[];
  if (page > 1 && !products.length) notFound();

  // Geo-aware enrichment: India → .in, US → .com (fallback .in), others → .in.

  const enrichedProducts = (await enrichProductsWithLivePrice(products as any[], geo.store)).map(listingPhoto(db));

  // JSON-LD breadcrumb
  const breadcrumbItems = [
    { label: 'Home', href: '/' },
    { label: 'Categories', href: '/categories' },
    ...(parentCategory ? [{ label: parentCategory.name, href: parentPath }] : []),
    { label: category.name },
  ];

  // One graph: the trail, the collection page, and the ItemList of the products
  // this page actually renders (in rendered order). 2026-11-24 — the page used
  // to emit a bare BreadcrumbList and nothing else, so a category told a crawler
  // where it sat but never what it was or what it contained.
  const categoryPath = categoryPageHref(subUrlPrefix, page);
  // Offer nearby pages and logarithmic jumps without rendering thousands of links.
  const jumpPages = Array.from(new Set([1, page - 100, page - 10, page - 1, page, page + 1, page + 10, page + 100, lastPage]))
    .filter(n => n >= 1 && n <= lastPage)
    .sort((a, b) => a - b);
  const siteIdentity = getSiteIdentity();
  const jsonLd = jsonLdGraph([
    breadcrumbNode(categoryPath, breadcrumbItems),
    collectionPageNode(siteIdentity, {
      path: categoryPath,
      name: category.seo_title || category.name,
      description: category.seo_description || category.description || undefined,
      image: bannerImage || category.image || undefined,
      breadcrumbs: breadcrumbItems,
      products: enrichedProducts.map((p: any) => ({ slug: p.slug, name: p.name })),
    }),
  ]);

  return (
    <div className="container-page py-8 sm:py-10">
      <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />

      <Breadcrumbs items={[
        { label: 'Categories', href: '/categories' },
        ...(parentCategory ? [{ label: parentCategory.name, href: parentPath }] : []),
        { label: category.name },
      ]} />

      {/* Department band: when the row carries its banner, the name sits on the
          art (scrim from ink) instead of under a plain heading. With no art the
          header keeps the measured type-only shape — never a placeholder box. */}
      <header className={`mb-10 overflow-hidden ${bannerImage ? 'rounded-[28px] border border-line bg-ivory' : 'max-w-3xl border-b border-line pb-8'}`}>
        {bannerImage ? (
          <div className="relative isolate">
            {/* The banner art is authored 3:1 (2400x800). The old box pinned a
                240-300px height, which cropped ~30% of the height on desktop
                and ~48% of the width on a phone. The box now matches the art,
                and on phones the copy steps out of the picture instead of
                sitting on a sliver of it. */}
            <div className="relative aspect-[3/1] w-full overflow-hidden">
              {/* Phone art is a separate crop. The <picture> appears only when
                  one exists; otherwise the markup is the element it always was. */}
              {category.banner_image_mobile ? (
                <picture>
                  <source media="(max-width: 639px)" srcSet={category.banner_image_mobile} />
                  {bandImg}
                </picture>
              ) : bandImg}
              <div
                aria-hidden="true"
                className="absolute inset-0 hidden bg-gradient-to-t from-ink/85 via-ink/30 to-transparent lg:block"
              />
            </div>
            <div className="px-5 py-5 lg:absolute lg:inset-x-0 lg:bottom-0 lg:z-10 lg:px-9 lg:pb-8">
              <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-warm lg:text-white/65">
                {parentCategory ? parentCategory.name : 'Department'}
              </span>
              <h1 className="mt-2 max-w-[24ch] font-display text-[clamp(1.9rem,3.4vw,3.4rem)] leading-[1.0] tracking-[-0.03em] text-accent lg:mt-3 lg:text-white">
                {category.name}
              </h1>
              {category.description && (
                <p className="mt-2 max-w-[56ch] text-[13px] leading-relaxed text-ink-muted lg:mt-3 lg:text-[13.5px] lg:text-white/70">
                  {category.description}
                </p>
              )}
            </div>
          </div>
        ) : (
          <>
            <span className="section-eyebrow">{parentCategory ? parentCategory.name : 'Department'}</span>
            <h1 className="shop-h1">{category.name}</h1>
            {category.description && <p className="section-subtitle">{category.description}</p>}
          </>
        )}
      </header>
      {Object.hasOwn(roomPhotos,slug[0]) && (
        <Link className="studio-entry mb-6" prefetch={false} href={'/showroom#showroom/'+slug[0]}>
          <span>Explore department style references</span><span aria-hidden="true">↗</span>
        </Link>
      )}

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
      {page === 1 && subcategories.length > 0 && (
        <div className="mb-12">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5">
            {subcategories.map((sub: any, subIndex: number) => {
              const empty = !hasLiveProduct(sub.slug, liveIndex);
              return (
              <Link
                key={sub.id}
                href={`${subUrlPrefix}/${sub.slug}`}
                className="group block overflow-hidden rounded-[18px] border border-line bg-white transition-all duration-500 ease-out-expo hover:-translate-y-1 hover:border-line-strong hover:shadow-card"
                data-state={empty ? 'empty' : 'populated'}
                /* Entrance motion. A transform and an opacity — the same two
                   properties the hover state already animates — so the browser
                   composites it. The card is marked, never wrapped: adding a
                   box between this grid and its items would change the locked
                   column maths. */
                data-reveal
                style={{ '--reveal-delay': `${Math.min(subIndex, 7) * 45}ms` } as CSSProperties}
              >
                {sub.image ? (
                  <div className="media-zoom aspect-[4/3] bg-ivory">
                    <Image src={sub.image} alt={sub.name} width={400} height={300} sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw" className="h-full w-full object-cover" loading="lazy" />
                  </div>
                ) : null}
                <div className="p-3.5">
                  <h3 className={`text-[13px] font-medium transition-colors group-hover:text-accent ${empty ? 'text-ink-muted' : 'text-ink'}`}>{sub.name}</h3>
                  {!empty && sub.description && (
                    <p className="mt-1 line-clamp-1 text-[11px] text-ink-muted">{sub.description}</p>
                  )}
                </div>
              </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Products */}
      {products.length === 0 ? (
        <div className="rounded-[28px] border border-line bg-paper px-6 py-20 text-center">
          <span aria-hidden="true" className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-line bg-white text-ink-muted">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
            </svg>
          </span>
          <h3 className="mt-5 font-display text-xl text-accent">Something good is coming</h3>
          <p className="mt-2 text-sm text-ink-muted">There are no products in this collection yet.</p>
          {availableDepartments.length > 0 && (
            <nav aria-label="Departments with products" className="mx-auto mt-6 max-w-2xl">
              <h4 className="mb-3 text-sm font-semibold text-ink">Shop available departments</h4>
              <div className="flex flex-wrap justify-center gap-2">
                {availableDepartments.map(d => (
                  <Link key={d.slug} href={`/category/${d.slug}`} prefetch={false}
                    className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 py-2 text-sm text-ink hover:border-accent focus-visible:outline-accent">
                    {d.name}
                  </Link>
                ))}
              </div>
            </nav>
          )}
          <div className="mt-6">
            {parentCategory ? (
              <Link href={parentPath} className="btn btn-primary">
                Explore the wider {parentCategory.name} edit
              </Link>
            ) : (
              <Link href="/products" className="btn btn-primary">Browse all products</Link>
            )}
          </div>
        </div>
      ) : (
        <>
          <div id="catalogue" className="mb-6 flex scroll-mt-28 items-end justify-between gap-4">
            <h2 className="font-display text-2xl tracking-[-0.015em] text-accent">
              {subcategories.length > 0 ? 'All Products' : `${category.name} Products`}
            </h2>
            <p className="hidden text-[12px] text-ink-muted sm:block">Check price and availability at the retailer</p>
          </div>
          <div className="grid grid-cols-1 gap-5 product-grid sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
            {enrichedProducts.map((p: any, prodIndex: number) => (
              <ProductCard key={p.id} product={p} index={prodIndex} />
            ))}
          </div>
          {lastPage > 1 && (
            <nav aria-label="Product pages" className="mt-10 flex flex-wrap items-center justify-center gap-4">
              {page > 1 && (
                <Link className="btn btn-secondary" prefetch={false} rel="prev"
                  href={categoryPageHref(subUrlPrefix, page - 1) + '#catalogue'}>Previous</Link>
              )}
              <span className="text-sm" aria-current="page">Page {page} of {lastPage}</span>
              {page < lastPage && (
                <Link className="btn btn-secondary" prefetch={false} rel="next"
                  href={categoryPageHref(subUrlPrefix, page + 1) + '#catalogue'}>Next</Link>
              )}
              {lastPage > 3 && (
                <div className="flex w-full flex-wrap justify-center gap-2">
                  {jumpPages.map(n => n === page ? (
                    <span key={n} className="rounded-lg bg-ink p-3 text-sm text-white">{n}</span>
                  ) : (
                    <Link key={n} className="rounded-lg border border-line p-3 text-sm"
                      aria-label={`Go to page ${n}`} prefetch={false}
                      href={categoryPageHref(subUrlPrefix, n) + '#catalogue'}>{n}</Link>
                  ))}
                </div>
              )}
            </nav>
          )}
        </>
      )}

      <div className="mt-16">
        <NewsletterBox source="category_page" />
      </div>
    </div>
  );
}
