import Link from 'next/link';
import Image from 'next/image';
import CollectionCard from '@/components/public/CollectionCard';
import { headers } from 'next/headers';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import ProductCard from '@/components/public/ProductCard';
import EditorialCover from '@/components/public/EditorialCover';
import NewsletterBox from '@/components/public/NewsletterBox';
import EditorialHero from '@/components/public/EditorialHero';
import DepartmentBannerCarousel from '@/components/public/DepartmentBannerCarousel';
import RecentlyViewed from '@/components/public/RecentlyViewed';
import CategoryShowcase from '@/components/public/CategoryShowcase';
import ProductRail from '@/components/public/ProductRail';
import { canonicalMeta, ogMeta } from '@/lib/seo';
import { getChrome } from '@/lib/chrome';
import { attachPromotable, gateHeroSlides, getLiveCategoryIndex } from '@/lib/category-promotion';
import { PARKED_ANCHOR } from '@/lib/taxonomy-v1';
import { trendingSubtitle } from '@/lib/trending-subtitle';

// TASK 7+8: home self-canonicalizes; og.url mirrors it and og.title is the full
// site identity (not the bare name). og:image = site default IFF the owner
// supplies public/images/og-default.jpg (ogMeta handles both states).
export const metadata = { ...canonicalMeta('/'), ...ogMeta({ path: '/', title: 'Alaya Insider — Better Products. Better Choices.', allowSiteDefault: true }) };
import { enrichProductsWithLivePrice } from '@/lib/amazon-price';
import { resolveVisitorStore } from '@/lib/geo';
import { breadcrumbNode, getSiteIdentity, jsonLdGraph, safeJsonLd, webPageNode } from '@/lib/structured-data';
import { parseContentObject } from '@/lib/json-lists';
import { getCspNonce } from '@/lib/csp-nonce';

// Slot law (owner, 2026-11-23): a department's pictures live in the BANNER
// slot — departments have no tile/card art. The opening band is a banner band
// (wide panels, the picture covering the frame), so it reads the banner slot
// and falls back to the tile only if a department ever gets card art of its
// own. Reading `image` alone made the band disappear the moment the slots were
// separated, because departments legitimately carry no `image` value.
const siteIdentity = getSiteIdentity();
const bandArt = (c: any): string => c.image || c.banner_image || '';
const bandArtOf = (cats: any[]): any[] => cats.filter((c) => bandArt(c));

// Geo-aware rendering (visitor store) requires per-request evaluation — the
// homepage renders dynamically so India/US visitors see their own store.

export const dynamic = 'force-dynamic';

async function getHomeData() {
  ensureDbReady();
  const db = getDb();
  const sections = db.prepare('SELECT * FROM homepage_sections ORDER BY sort_order, id').all() as any[];
  const sMap: Record<string, any> = {};
  // AUDIT 2026-11-26: one malformed homepage_sections.content row used to
  // blank the whole storefront with a 500; an unreadable section is now empty.
  sections.forEach(s => { sMap[s.section_key] = { ...s, content: parseContentObject(s.content) }; });

  // UNIT AC2 (owner ruling, 2026-09-28): is_featured is ORDERING-ONLY on this
  // surface. Admission = every parentless main (the predicate-qualified set);
  // the flag then orders that set (featured mains first, sort_order within
  // each tier) and may never admit or withhold a row. attachPromotable (the
  // UNIT L predicate) strips empties at render, and the 6-tile display cap is
  // applied AFTER stripping so an empty main can never consume a tile slot a
  // populated main earned. (Before this unit the WHERE admitted featured
  // mains only — the flag was an ADMISSION gate and withheld populated but
  // unfeatured mains; pinned otherwise by unit-ac-rulings.guard.test.ts.)
  //
  // UNIT AD2 (owner ruling, 2026-09-28): the section now renders ALL
  // parentless mains, ALWAYS — the predicate-qualified (populated) mains
  // FIRST in the AC2 order, then the empty mains in the same natural order
  // with the owner-sanctioned empty-tile treatment. The 6-tile cap is
  // RETIRED (15 mains can no longer fit under it); nav/footer are untouched
  // by this unit (predicate-qualified per prior rulings). attachPromotable
  // remains THE visibility rule for populated tiles — display is ADDED
  // beside the predicate, never a second one: an empty main's tile is a
  // empty-state fact (state marker + muted name), never inventory.
  const allCats = db.prepare(`SELECT c.id, c.name, c.slug, c.description, c.image, c.banner_image, c.parent_id, c.is_featured, c.sort_order FROM categories c ORDER BY c.sort_order, c.id`).all() as any[];
  // UNIT AS-1: the parked anchor is parentless storage — never a card.
  const mainCats = allCats
    .filter((c: any) => !c.parent_id && c.slug !== PARKED_ANCHOR)
    .sort((a: any, b: any) => (b.is_featured || 0) - (a.is_featured || 0) || a.sort_order - b.sort_order);
  const subsByParent = new Map<string, any[]>();
  allCats.filter(c => c.parent_id).forEach((s: any) => {
    const arr = subsByParent.get(s.parent_id) || [];
    arr.push(s);
    subsByParent.set(s.parent_id, arr);
  });
  // UNIT L (owner ruling, 2026-09-26): the showcase reads the ONE promotable
  // predicate — a tile renders only while the category holds at least one live
  // published product (direct or via children), and an empty child link is
  // dropped from promoted tiles. Auto-reveal: the next request after the first
  // product lands re-renders the tile with no further work.
  //
  // UNIT AI (owner ruling, 2026-09-29): the section now shows EVERY main's
  // DIRECT children. attachPromotable stays THE admission authority for
  // mains (display added beside the predicate, never a second one) — but its
  // child-filter is no longer the DISPLAY filter: the full direct-children
  // set is attached here, each child's liveness computed with the SAME
  // predicate (hasLiveProduct), so the component can render populated
  // children with the full treatment and empty ones with the sanctioned
  // empty cell (state marker only, AE/AF extended one level down).
  // Level-3 pages never surface: direct children only. Nav/footer untouched.
  const { getPromotableCategorySlugs, hasLiveProduct, getLiveCategoryIndex } = await import('@/lib/category-promotion');
  // ONE index for the whole showcase (2 lakh capacity): hasLiveProduct() per
  // child used to rebuild the predicate for every subcategory — 452 x 27 ms at
  // 200,000 products, which was 2.3 s of this page.
  const showcaseIndex = getLiveCategoryIndex();
  const promotableSet = getPromotableCategorySlugs(showcaseIndex);
  const withAllChildren = (c: any) => ({
    ...c,
    isEmpty: !promotableSet.has(c.slug) || undefined,
    // AI: DIRECT children only, in the tree's natural order, each tagged with
    // its own predicate result (populated first, then empties — the
    // component's contract).
    children: (subsByParent.get(c.id) || []).map((s: any) => ({
      ...s,
      childPopulated: hasLiveProduct(s.slug, showcaseIndex),
    })),
  });
  const populatedCats = mainCats.filter((c: any) => promotableSet.has(c.slug)).map(withAllChildren);
  const emptyCats = mainCats.filter((c: any) => !promotableSet.has(c.slug)).map(withAllChildren);
  const populatedSlugs = new Set(populatedCats.map((c: any) => c.slug));
  // AI: the mains' own tier order is UNCHANGED (populated tier in the AC2
  // order — the flag reorders within the predicate-qualified set — then the
  // empties in natural order). Children ride their main's tile per AI.
  const featuredCats = [...populatedCats, ...emptyCats];
  const trending = db.prepare(`SELECT p.*, b.name as brand_name, b.slug as brand_slug, c.name as category_name FROM products p LEFT JOIN brands b ON p.brand_id = b.id LEFT JOIN categories c ON p.category_id = c.id WHERE p.is_trending = 1 AND p.status = 'published' AND p.deleted_at IS NULL ORDER BY p.created_at DESC, p.id ASC LIMIT 8`).all();
  const editorsPicks = db.prepare(`SELECT p.*, b.name as brand_name, b.slug as brand_slug, c.name as category_name FROM products p LEFT JOIN brands b ON p.brand_id = b.id LEFT JOIN categories c ON p.category_id = c.id WHERE p.is_editors_pick = 1 AND p.status = 'published' AND p.deleted_at IS NULL ORDER BY p.created_at DESC, p.id ASC LIMIT 4`).all();
  const mostClicked = db.prepare(`SELECT p.*, b.name as brand_name, b.slug as brand_slug, c.name as category_name FROM products p LEFT JOIN brands b ON p.brand_id = b.id LEFT JOIN categories c ON p.category_id = c.id WHERE p.status = 'published' AND p.deleted_at IS NULL AND p.click_count > 0 ORDER BY p.click_count DESC, p.id ASC LIMIT 8`).all();
  const popular = db.prepare(`SELECT p.*, b.name as brand_name, b.slug as brand_slug, c.name as category_name FROM products p LEFT JOIN brands b ON p.brand_id = b.id LEFT JOIN categories c ON p.category_id = c.id WHERE p.status = 'published' AND p.deleted_at IS NULL ORDER BY p.click_count DESC, p.id ASC LIMIT 1`).all();
  const articles = db.prepare(`SELECT a.*, ac.name as category_name, u.first_name || ' ' || u.last_name as author_name FROM articles a LEFT JOIN article_categories ac ON a.category_id = ac.id LEFT JOIN users u ON a.author_id = u.id WHERE a.status = 'published' AND a.deleted_at IS NULL ORDER BY a.published_at DESC, a.id ASC LIMIT 3`).all();
  const collections = db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM collection_products cp WHERE cp.collection_id = c.id) as product_count,
    (SELECT p.primary_image FROM collection_products cp JOIN products p ON p.id = cp.product_id
      WHERE cp.collection_id = c.id AND p.status = 'published' AND p.deleted_at IS NULL
      ORDER BY cp.sort_order LIMIT 1) as cover_fallback
    FROM collections c WHERE c.is_active = 1 ORDER BY c.sort_order, c.id LIMIT 3`).all();
  const disclosure = (db.prepare("SELECT value FROM site_settings WHERE key = 'affiliate_disclosure'").get() as any)?.value || '';

  // Hero slides + settings (single query for settings)
  // UNIT O item 2: the hero is the FIFTH promotion surface. A slide whose
  // primary CTA targets a non-promotable category cannot render; a secondary
  // CTA targeting one is stripped (the slide stays). Copy is never changed.
  // ONE index for the whole page (2 lakh capacity): the showcase and the hero
  // gate used to build the promotion predicate separately per surface.
  const liveIndex = getLiveCategoryIndex();
  const heroSlides = gateHeroSlides(db.prepare(`SELECT * FROM hero_slides WHERE status = 'published'
    AND (start_date IS NULL OR start_date <= datetime('now'))
    AND (end_date IS NULL OR end_date >= datetime('now'))
    ORDER BY sort_order ASC`).all() as any[], liveIndex);
  const heroSettings: Record<string, string> = {};
  (db.prepare('SELECT key, value FROM hero_settings').all() as any[]).forEach((s: any) => { heroSettings[s.key] = s.value; });

  // Geo-aware: India → .in/₹, US → .com/$ (fallback to .in when no US ASIN),
  // everywhere else → .in default (direct tagged links for all visitors).
  const hdrs = await headers();
  const geo = resolveVisitorStore(hdrs);
  const enrichWithPrices = (items: any[]) => enrichProductsWithLivePrice(items, geo.store);

  const [enrichedTrending, enrichedEditorsPicks, enrichedPopular, enrichedMostClicked] = await Promise.all([
    enrichWithPrices(trending as any[]),
    enrichWithPrices(editorsPicks as any[]),
    enrichWithPrices(popular as any[]),
    enrichWithPrices(mostClicked as any[]),
  ]);

  // UNIT M + UNIT O (owner rulings, 2026-09-26): the popularity subtitle is
  // CONDITIONAL on evidence, and when the owner copy is unset the page
  // renders NO subtitle node at all (a placeholder token reaching visitors
  // was prod-measured and is banned — trending-subtitle.guard.test.ts).
  const trendingClickTotal = (trending as any[]).reduce((n, p) => n + (p.click_count || 0), 0);
  const trendingCopy = sMap['trending']?.content || {};
  const trendingSubtitleText = trendingSubtitle(trendingClickTotal, trendingCopy);

  return { sMap, featuredCats, trending: enrichedTrending, trendingSubtitleText, editorsPicks: enrichedEditorsPicks, popular: enrichedPopular, mostClicked: enrichedMostClicked, articles, collections, disclosure, heroSlides, heroSettings };
}

/** Bold band heading: the storefront's own title + the chevron that opens it. */
function BandHead({
  title,
  subtitle,
  href,
  linkLabel,
}: {
  title: string;
  subtitle?: string;
  href: string;
  linkLabel?: string;
}) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4">
      <div className="min-w-0">
        <Link
          href={href}
          className="inline-flex items-center gap-1.5 text-[clamp(1.05rem,0.55vw+0.85rem,1.35rem)] font-bold leading-tight tracking-[-0.01em] text-[#0f1111] hover:underline hover:underline-offset-4"
        >
          <span>{title}</span>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </Link>
        {subtitle && <p className="mt-1 max-w-[62ch] text-[13px] leading-snug text-ink-muted">{subtitle}</p>}
      </div>
      {linkLabel && (
        <Link href={href} className="hidden shrink-0 text-[12.5px] font-semibold text-[#0f1111] underline underline-offset-4 hover:text-forest sm:block">
          {linkLabel}
        </Link>
      )}
    </div>
  );
}

export default async function HomePage() {
  const nonce = await getCspNonce();
  const { sMap, featuredCats, trending, trendingSubtitleText, editorsPicks, popular, mostClicked, articles, collections, disclosure, heroSlides } = await getHomeData();
  // JOB B (owner, 2026-11-20): the announcement strip is owned by the admin
  // (site_settings), with the homepage section row as the fallback so an
  // existing database renders exactly what it rendered before.
  const announcement = getChrome().announcement;
  const announcementText = announcement.text || sMap['announcement']?.title || '';
  const announcementVisible = announcement.text ? announcement.visible : sMap['announcement']?.is_visible === 1;
  const featuredPick = (editorsPicks as any[])[0] || (popular as any[])[0] || null;
  const editionLabel = new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  return (
    <>
      {/* 2026-11-19 COMMERCE PASS (owner: "front design in same this screenshot
          … department, category, sub category, product placements, and each
          major and minor detail same as amazon.com").

          The page is now the storefront grammar: a slim announcement strip, the
          departments as a 3-up grid of white merch cards (title + 2x2 tiles),
          a dark product rail, the handpicked feature, and card rows for the
          collections and the guides. Every word on the page is the site's own
          copy from the database; only the composition changed. */}
      <div className="shop-canvas">
        {/* The document needs one h1 per page. */}
        <h1 className="sr-only">Alaya Insider — better products, better choices</h1>

        {/* 2026-11-24: the homepage had no page entity at all — Organization and
            WebSite were declared site-wide in the layout, but nothing said
            "this URL is a WebPage, it is part of that site, it is published by
            that organization, and this is its trail". One graph, safe-escaped. */}
        <script
          nonce={nonce}
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: safeJsonLd(
              jsonLdGraph([
                webPageNode(siteIdentity, {
                  path: '/',
                  name: 'Alaya Insider — Better Products. Better Choices.',
                  description:
                    'Curated products, honest comparisons, and practical recommendations to help you buy with confidence.',
                  breadcrumbs: [{ label: 'Home', href: '/' }],
                }),
                breadcrumbNode('/', [{ label: 'Home', href: '/' }]),
              ]),
            ),
          }}
        />

        {/* Announcement — a slim strip, the way a storefront opens. */}
        {announcementVisible && announcementText && (
          <div className="bg-forest-deep text-center text-white">
            <p className="container-page flex items-center justify-center gap-2 py-2 text-[12px] tracking-[0.01em] text-white/90">
              <span aria-hidden="true" className="hidden h-1 w-1 shrink-0 rounded-full bg-gold sm:block" />
              {announcementText}
            </p>
          </div>
        )}

        {/* 2026-11-19 (owner ruling): the editorial hero block is gone. The banner
            renders ONLY when the lead slide carries art; otherwise the page starts
            at the departments. No eyebrow, no lede, no secondary CTA, no rail. */}
        <EditorialHero slide={(heroSlides as any[])[0]} />

        {/* The opening merch band — the departments' own banner art, three
            panels wide, exactly what the reference page opens on. It is not
            the retired editorial block: no eyebrow, no lede, no second CTA,
            no rail — the photograph, the department's real name, a chevron. */}
        {bandArtOf(featuredCats as any[]).length > 0 && (
          <section className="container-page pt-3" aria-label="Departments">
            <DepartmentBannerCarousel>
              {bandArtOf(featuredCats as any[]).slice(0, 3).map((c: any, i: number) => (
                <Link
                  key={c.id}
                  href={`/category/${c.slug}`}
                  className="department-hero-link group relative isolate block overflow-hidden bg-forest"
                >
                  <span className="relative block h-full">
                    {/*
                      PERF 2026-11-26: this is the homepage's LCP element (the
                      lead department banner). The file on disk is 461 KB; the
                      optimizer serves the same picture, same crop, at the slot's
                      own width — 10.6 KB as AVIF at 828 px. `priority` keeps it
                      eager and high-priority, which it already was; nothing about
                      the image, its framing or its hover animation changed.
                    */}
                    <Image
                      src={bandArt(c)}
                      alt={c.name}
                      fill
                      sizes="100vw"
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-[900ms] ease-out-expo group-hover:scale-[1.04]"
                      {...(i === 0 ? { priority: true } : { loading: 'lazy' as const })}
                    />
                  </span>
                  <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[#0c2a21]/85 via-[#0c2a21]/10 to-transparent" />
                  <span className="department-hero-copy absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4">
                    <span><span className="department-hero-eyebrow">Discover the Alaya edit</span><span className="department-hero-title">{c.name}</span><span className="department-hero-cta">Explore department <span aria-hidden="true">→</span></span></span>
                    <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/90 text-[#0f1111]">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg>
                    </span>
                  </span>
                </Link>
              ))}
            </DepartmentBannerCarousel>
          </section>
        )}

        <nav className="container-page discovery-links" aria-label="Explore Alaya Insider">
          <Link href="/categories"><strong>Browse departments</strong><span>Find your next discovery</span></Link>
          <Link href="/products"><strong>Shop the catalogue</strong><span>Explore curated products</span></Link>
          <Link href="/compare"><strong>Compare your picks</strong><span>Make a considered choice</span></Link>
          <Link href="/saved"><strong>Your saved items</strong><span>Keep favourites close</span></Link>
        </nav>

        {(featuredCats as any[]).some(c => !c.isEmpty) && <nav className="container-page flex flex-wrap gap-2 pt-5" aria-label="Browse departments">{(featuredCats as any[]).filter(c => !c.isEmpty).map(c => <Link key={c.id} href={`/category/${c.slug}`} className="rounded-full border border-line bg-white px-4 py-2 text-xs font-semibold hover:border-plum">{c.name}</Link>)}</nav>}
        <section className="container-page grid gap-3 pt-5 sm:grid-cols-2 lg:grid-cols-4" aria-label="Shopping tools">
          <Link href="/categories" className="rounded-xl border border-line bg-white p-4 hover:border-plum"><strong className="block">Shop by department</strong><span className="mt-1 block text-xs text-ink-muted">Explore categories you love</span></Link>
          <Link href="/products?editors_pick=true" className="rounded-xl border border-line bg-white p-4 hover:border-plum"><strong className="block">Editor&apos;s picks</strong><span className="mt-1 block text-xs text-ink-muted">Browse our curated selection</span></Link>
          <Link href="/saved" className="rounded-xl border border-line bg-white p-4 hover:border-plum"><strong className="block">Your shopping list</strong><span className="mt-1 block text-xs text-ink-muted">Save and share your finds</span></Link>
          <Link href="/compare" className="rounded-xl border border-line bg-white p-4 hover:border-plum"><strong className="block">Compare products</strong><span className="mt-1 block text-xs text-ink-muted">Choose products to compare</span></Link>
        </section>

        <RecentlyViewed />

        {/* 02 — Trending: the curated product rail. */}
        {sMap['trending']?.is_visible === 1 && (trending as any[]).length > 0 && (
          <div className="mt-4" data-reveal>
            <ProductRail
              title={sMap['trending'].title}
              subtitle={trendingSubtitleText || undefined}
              href="/products?sort=popular"
              linkLabel="Shop trending"
              products={trending as any[]}
            />
          </div>
        )}

        {(mostClicked as any[]).length > 0 && <div className="mt-4"><ProductRail title="Most clicked" subtitle="Products visitors have clicked through to retailers." href="/products?sort=popular" linkLabel="Browse popular products" products={mostClicked as any[]} /></div>}

        {/* 01 — Departments: the 3-up card grid. */}
        {sMap['featured_categories']?.is_visible === 1 && (featuredCats as any[]).length > 0 && (
          <section className="container-page pt-4 pb-2 sm:pt-6" data-home-section="departments">
            <BandHead
              title={sMap['featured_categories'].title}
              subtitle={sMap['featured_categories'].content?.subtitle || 'Explore curated finds across the spaces, styles and essentials that matter most.'}
              href="/categories"
              linkLabel="All departments"
            />
            <CategoryShowcase categories={featuredCats as any[]} sectionTitle={undefined} sectionSubtitle={undefined} />
          </section>
        )}

        {/* 03 — The handpicked feature: one product, one card. */}
        {featuredPick && (
          <section className="container-page pt-5 sm:pt-7" data-reveal>
            <div className="shop-card !p-0 overflow-hidden">
              <div className="w-full sm:flex sm:items-stretch">
                <Link href={`/product/${featuredPick.slug}`} className="group relative block bg-[#f6f1e9] sm:w-[46%] sm:shrink-0">
                  {/* The same index pill the collection plates carry, so the
                      editorial section reads as part of one system rather than
                      a one-off band. */}
                  <span aria-hidden="true" className="lookbook-index">Edit 01</span>
                  <div className="media-zoom relative aspect-[4/3] w-full sm:h-full sm:aspect-auto sm:min-h-[280px]">
                    {featuredPick.primary_image ? (
                      <Image src={featuredPick.primary_image} alt={featuredPick.image_alt || featuredPick.name} fill sizes="(max-width: 768px) 100vw, 50vw" className="absolute inset-0 h-full w-full object-cover transition-transform duration-[900ms] ease-out-expo group-hover:scale-[1.03]" loading="lazy" />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center"><span aria-hidden="true" className="font-display text-6xl text-warm/25">A</span></div>
                    )}
                  </div>
                </Link>

                <div className="min-w-0 flex-1 px-5 py-5 sm:px-7 sm:py-6">
                  <p className="flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-forest">
                    The Alaya Edit
                    <span aria-hidden="true" className="h-px w-8 bg-line-strong" />
                  </p>
                  <h2 className="mt-2 font-display text-[clamp(1.4rem,0.9vw+1.05rem,1.95rem)] leading-[1.12] tracking-[-0.02em] text-[#0f1111]">
                    One considered choice at a time
                  </h2>
                  {sMap['editors_picks']?.content?.subtitle && (
                    <p className="mt-1.5 max-w-[54ch] text-[13px] leading-relaxed text-ink-muted">{sMap['editors_picks'].content.subtitle}</p>
                  )}

                  <div className="mt-4 border-t border-cardline pt-4">
                    <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-warm">{featuredPick.brand_name || editionLabel}</p>
                    <h3 className="mt-1 text-[17px] font-semibold leading-snug text-[#0f1111]">{featuredPick.name}</h3>
                    {featuredPick.category_name && (
                      <p className="mt-0.5 text-[12.5px] text-ink-muted">{featuredPick.category_name}</p>
                    )}
                    <div className="mt-4 flex flex-wrap items-center gap-2.5">
                      <Link href={`/product/${featuredPick.slug}`} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-brand px-3.5 text-[12.5px] font-semibold text-[#1a1206] transition hover:bg-brand-deep">
                        Explore this pick
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
                      </Link>
                      <Link href="/products?editors_pick=true" className="inline-flex h-9 items-center rounded-md border border-cardline px-3.5 text-[12.5px] font-semibold text-[#0f1111] transition hover:bg-cream">
                        All editor&apos;s picks
                      </Link>
                    </div>
                    <p className="mt-3 text-[11.5px] text-ink-muted">
                      Prices and availability are set by the retailer and may change.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {(editorsPicks as any[]).length > 1 && (
              <div className="mt-4">
                <BandHead title="More from this edit" href="/products?editors_pick=true" linkLabel="All editor's picks" />
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {(editorsPicks as any[]).slice(1, 5).map((p, i) => <ProductCard key={p.id} product={p} index={i} />)}
                </div>
              </div>
            )}
          </section>
        )}

        {/* 04 — Collections: one card row. */}
        {sMap['collections']?.is_visible === 1 && (collections as any[]).length > 0 && (
          <section className="container-page pt-5 sm:pt-7" data-reveal>
            <BandHead
              title={sMap['collections'].title}
              subtitle={sMap['collections'].content?.subtitle || undefined}
              href="/collections"
              linkLabel="All collections"
            />
            <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
              {(collections as any[]).map((c: any, index: number) => (
                <CollectionCard key={c.id} collection={c} index={index} delayMs={Math.min(index, 5) * 60} />
              ))}
            </div>
          </section>
        )}

        {/* 05 — Guides: one card row. */}
        {sMap['guides']?.is_visible === 1 && (articles as any[]).length > 0 && (
          <section className="container-page pt-5 pb-2 sm:pt-7" data-reveal>
            <BandHead
              title={sMap['guides'].title}
              subtitle={sMap['guides'].content?.subtitle || undefined}
              href="/journal"
              linkLabel="All guides"
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(articles as any[]).map((a, i) => (
                <Link
                  key={a.id}
                  href={`/journal/${a.slug}`}
                  className="shop-card group !p-3"
                  data-reveal
                  style={{ '--reveal-delay': `${Math.min(i, 5) * 60}ms` } as React.CSSProperties}
                >
                  <div className="media-zoom relative aspect-[16/10] overflow-hidden rounded-lg bg-[#f6f1e9]">
                    {a.featured_image
                      ? <Image src={a.featured_image} alt={a.title} fill sizes="(max-width: 768px) 100vw, 33vw" className="h-full w-full object-cover" loading="lazy" />
                      : <EditorialCover label={a.category_name || 'The Journal'} index={i + 1} />}
                  </div>
                  <div className="flex flex-1 flex-col px-1 pb-1 pt-2.5">
                    <div className="flex items-center gap-2">
                      {a.category_name && <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-warm">{a.category_name}</p>}
                      {a.reading_time ? <p className="text-[10.5px] text-ink-muted/70">· {a.reading_time} min read</p> : null}
                    </div>
                    <h3 className="mt-1 line-clamp-2 text-[14px] font-semibold leading-snug text-[#0f1111] group-hover:underline">{a.title}</h3>
                    <span className="mt-auto pt-2.5 text-[11.5px] font-semibold text-[#0f1111]">Read the guide <span aria-hidden="true">›</span></span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* 06 — Newsletter: the only marketing band left, kept slim. */}
        {sMap['newsletter']?.is_visible === 1 && (
          <section className="container-page pt-5 sm:pt-7" data-reveal>
            <div className="shop-card overflow-hidden !p-0">
              <div className="grid items-center gap-5 px-5 py-6 sm:px-7 lg:grid-cols-[1.1fr_1fr]">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-forest">The Insider letter</p>
                  <h2 className="mt-1 text-[clamp(1.2rem,0.7vw+1rem,1.6rem)] font-bold leading-tight tracking-[-0.01em] text-[#0f1111]">
                    {sMap['newsletter'].title || 'Get the good finds first'}
                  </h2>
                  <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-ink-muted">
                    {sMap['newsletter'].content?.subtitle || 'One useful email with curated products, shopping guides and new discoveries.'}
                  </p>
                </div>
                <div className="lg:pl-4">
                  <NewsletterBox
                    title=""
                    subtitle=""
                    ctaText={sMap['newsletter'].content?.cta_text || 'Join free'}
                    source="homepage"
                    compact
                  />
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Disclosure */}
        {disclosure && (
          <div className="container-page pb-8 pt-4 text-center">
            <p className="mx-auto max-w-2xl text-[11.5px] leading-relaxed text-ink-muted/80">{disclosure} <Link href="/affiliate-disclosure" className="underline underline-offset-2 hover:text-forest">Learn more</Link>.</p>
          </div>
        )}
      </div>
    </>
  );
}
