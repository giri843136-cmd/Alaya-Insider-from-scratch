import Link from 'next/link';
import { headers } from 'next/headers';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import ProductCard from '@/components/public/ProductCard';
import NewsletterBox from '@/components/public/NewsletterBox';
import HeroCarousel from '@/components/public/HeroCarousel';
import CategoryShowcase from '@/components/public/CategoryShowcase';
import { canonicalMeta, ogMeta } from '@/lib/seo';
import { attachPromotable, gateHeroSlides } from '@/lib/category-promotion';
import { PARKED_ANCHOR } from '@/lib/taxonomy-v1';
import { trendingSubtitle } from '@/lib/trending-subtitle';

// TASK 7+8: home self-canonicalizes; og.url mirrors it and og.title is the full
// site identity (not the bare name). og:image = site default IFF the owner
// supplies public/images/og-default.jpg (ogMeta handles both states).
export const metadata = { ...canonicalMeta('/'), ...ogMeta({ path: '/', title: 'Alaya Insider — Better Products. Better Choices.', allowSiteDefault: true }) };
import { enrichProductsWithLivePrice } from '@/lib/amazon-price';
import { resolveVisitorStore } from '@/lib/geo';

// Geo-aware rendering (visitor store) requires per-request evaluation — the
// homepage renders dynamically so India/US visitors see their own store.

export const dynamic = 'force-dynamic';

async function getHomeData() {
  ensureDbReady();
  const db = getDb();
  const sections = db.prepare('SELECT * FROM homepage_sections ORDER BY sort_order').all() as any[];
  const sMap: Record<string, any> = {};
  sections.forEach(s => { sMap[s.section_key] = { ...s, content: JSON.parse(s.content || '{}') }; });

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
  // "Coming soon" fact, never inventory.
  const allCats = db.prepare(`SELECT c.id, c.name, c.slug, c.description, c.image, c.parent_id, c.is_featured, c.sort_order FROM categories c ORDER BY c.sort_order`).all() as any[];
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
  // "Coming soon" cell (label-only, AE/AF extended verbatim one level down).
  // Level-3 pages never surface: direct children only. Nav/footer untouched.
  const { getPromotableCategorySlugs, hasLiveProduct } = await import('@/lib/category-promotion');
  const promotableSet = getPromotableCategorySlugs();
  const withAllChildren = (c: any) => ({
    ...c,
    isEmpty: !promotableSet.has(c.slug) || undefined,
    // AI: DIRECT children only, in the tree's natural order, each tagged with
    // its own predicate result (populated first, then empties — the
    // component's contract).
    children: (subsByParent.get(c.id) || []).map((s: any) => ({
      ...s,
      childPopulated: hasLiveProduct(s.slug),
    })),
  });
  const populatedCats = mainCats.filter((c: any) => promotableSet.has(c.slug)).map(withAllChildren);
  const emptyCats = mainCats.filter((c: any) => !promotableSet.has(c.slug)).map(withAllChildren);
  const populatedSlugs = new Set(populatedCats.map((c: any) => c.slug));
  // AI: the mains' own tier order is UNCHANGED (populated tier in the AC2
  // order — the flag reorders within the predicate-qualified set — then the
  // empties in natural order). Children ride their main's tile per AI.
  const featuredCats = [...populatedCats, ...emptyCats];
  const trending = db.prepare(`SELECT p.*, b.name as brand_name, b.slug as brand_slug, c.name as category_name FROM products p LEFT JOIN brands b ON p.brand_id = b.id LEFT JOIN categories c ON p.category_id = c.id WHERE p.is_trending = 1 AND p.status = 'published' AND p.deleted_at IS NULL ORDER BY p.created_at DESC LIMIT 8`).all();
  const editorsPicks = db.prepare(`SELECT p.*, b.name as brand_name, b.slug as brand_slug, c.name as category_name FROM products p LEFT JOIN brands b ON p.brand_id = b.id LEFT JOIN categories c ON p.category_id = c.id WHERE p.is_editors_pick = 1 AND p.status = 'published' AND p.deleted_at IS NULL ORDER BY p.created_at DESC LIMIT 4`).all();
  const popular = db.prepare(`SELECT p.*, b.name as brand_name, b.slug as brand_slug, c.name as category_name FROM products p LEFT JOIN brands b ON p.brand_id = b.id LEFT JOIN categories c ON p.category_id = c.id WHERE p.status = 'published' AND p.deleted_at IS NULL ORDER BY p.click_count DESC LIMIT 4`).all();
  const articles = db.prepare(`SELECT a.*, ac.name as category_name, u.first_name || ' ' || u.last_name as author_name FROM articles a LEFT JOIN article_categories ac ON a.category_id = ac.id LEFT JOIN users u ON a.author_id = u.id WHERE a.status = 'published' AND a.deleted_at IS NULL ORDER BY a.published_at DESC LIMIT 3`).all();
  const collections = db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM collection_products cp WHERE cp.collection_id = c.id) as product_count FROM collections c WHERE c.is_active = 1 ORDER BY c.sort_order LIMIT 3`).all();
  const disclosure = (db.prepare("SELECT value FROM site_settings WHERE key = 'affiliate_disclosure'").get() as any)?.value || '';

  // Hero slides + settings (single query for settings)
  // UNIT O item 2: the hero is the FIFTH promotion surface. A slide whose
  // primary CTA targets a non-promotable category cannot render; a secondary
  // CTA targeting one is stripped (the slide stays). Copy is never changed.
  const heroSlides = gateHeroSlides(db.prepare(`SELECT * FROM hero_slides WHERE status = 'published'
    AND (start_date IS NULL OR start_date <= datetime('now'))
    AND (end_date IS NULL OR end_date >= datetime('now'))
    ORDER BY sort_order ASC`).all() as any[]);
  const heroSettings: Record<string, string> = {};
  (db.prepare('SELECT key, value FROM hero_settings').all() as any[]).forEach((s: any) => { heroSettings[s.key] = s.value; });

  // Geo-aware: India → .in/₹, US → .com/$ (fallback to .in when no US ASIN),
  // everywhere else → .in default (direct tagged links for all visitors).
  const hdrs = await headers();
  const geo = resolveVisitorStore(hdrs);
  const enrichWithPrices = (items: any[]) => enrichProductsWithLivePrice(items, geo.store);

  const [enrichedTrending, enrichedEditorsPicks, enrichedPopular] = await Promise.all([
    enrichWithPrices(trending as any[]),
    enrichWithPrices(editorsPicks as any[]),
    enrichWithPrices(popular as any[]),
  ]);

  // UNIT M + UNIT O (owner rulings, 2026-09-26): the popularity subtitle is
  // CONDITIONAL on evidence, and when the owner copy is unset the page
  // renders NO subtitle node at all (a placeholder token reaching visitors
  // was prod-measured and is banned — trending-subtitle.guard.test.ts).
  const trendingClickTotal = (trending as any[]).reduce((n, p) => n + (p.click_count || 0), 0);
  const trendingCopy = sMap['trending']?.content || {};
  const trendingSubtitleText = trendingSubtitle(trendingClickTotal, trendingCopy);

  return { sMap, featuredCats, trending: enrichedTrending, trendingSubtitleText, editorsPicks: enrichedEditorsPicks, popular: enrichedPopular, articles, collections, disclosure, heroSlides, heroSettings };
}

export default async function HomePage() {
  const { sMap, featuredCats, trending, trendingSubtitleText, editorsPicks, popular, articles, collections, disclosure, heroSlides, heroSettings } = await getHomeData();

  return (
    <div>
      {/* Announcement */}
      {sMap['announcement']?.is_visible === 1 && (
        <div className="bg-ivory text-center py-2 px-4 border-b border-ivory-dark">
          <p className="text-xs text-warm">{sMap['announcement'].title}</p>
        </div>
      )}

      {/* Hero Carousel */}
      {(heroSlides as any[]).length > 0 && (
        <section className="max-w-content mx-auto">
          <HeroCarousel
            slides={heroSlides as any[]}
            autoplay={heroSettings.autoplay !== 'false'}
            interval={parseInt(heroSettings.interval || '5000')}
            transition={heroSettings.transition || 'fade'}
            transitionDuration={parseInt(heroSettings.transition_duration || '500')}
          />
        </section>
      )}

      {/* Categories — Premium visual merchandising showcase. UNIT AD2: the
          section renders whenever there are mains — populated tiles first
          (predicate-qualified), then the empty "Coming soon" tiles. */}
      {sMap['featured_categories']?.is_visible === 1 && (featuredCats as any[]).length > 0 && (
        <section className="py-14 px-4">
          <div className="max-w-content mx-auto">
            <CategoryShowcase
              categories={featuredCats as any[]}
              sectionTitle={sMap['featured_categories'].title}
              sectionSubtitle={sMap['featured_categories'].content?.subtitle || 'Explore curated finds across the spaces, styles and essentials that matter most.'}
            />
          </div>
        </section>
      )}

      {/* Trending */}
      {sMap['trending']?.is_visible === 1 && (trending as any[]).length > 0 && (
        <section className="py-14 px-4 bg-white">
          <div className="max-w-content mx-auto">
            <div className="flex items-end justify-between mb-6">
              <div>
                <h2 className="text-xl font-semibold text-accent">{sMap['trending'].title}</h2>
                {/* UNIT M + UNIT O: conditional subtitle — the owner's copy
                    from the row when the state's string is set; NO node at
                    all when unset (never a token, never an empty element);
                    never a popularity claim without data, never a numeric
                    count (M3). */}
                {trendingSubtitleText && (
                  <p className="text-sm text-gray-400 mt-1">{trendingSubtitleText}</p>
                )}
              </div>
              <Link href="/products?sort=popular" className="text-sm text-warm hover:text-accent transition-colors hidden sm:block">View all →</Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {(trending as any[]).slice(0, 4).map(p => <ProductCard key={p.id} product={p} />)}
            </div>
          </div>
        </section>
      )}

      {/* Editor's Picks */}
      {sMap['editors_picks']?.is_visible === 1 && (editorsPicks as any[]).length > 0 && (
        <section className="py-14 px-4 bg-ivory">
          <div className="max-w-content mx-auto">
            <div className="flex items-end justify-between mb-6">
              <div>
                <h2 className="text-xl font-semibold text-accent">{sMap['editors_picks']?.title || "Editor's Picks"}</h2>
                <p className="text-sm text-gray-400 mt-1">{sMap['editors_picks']?.content?.subtitle}</p>
              </div>
              <Link href="/products?editors_pick=true" className="text-sm text-warm hover:text-accent transition-colors hidden sm:block">View all →</Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {(editorsPicks as any[]).map(p => <ProductCard key={p.id} product={p} />)}
            </div>
          </div>
        </section>
      )}

      {/* Collections */}
      {sMap['collections']?.is_visible === 1 && (collections as any[]).length > 0 && (
        <section className="py-14 px-4">
          <div className="max-w-content mx-auto">
            <h2 className="text-xl font-semibold text-accent mb-2">{sMap['collections'].title}</h2>
            <p className="text-sm text-gray-400 mb-6">{sMap['collections'].content?.subtitle}</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
              {(collections as any[]).map(c => (
                <Link key={c.id} href={`/collections/${c.slug}`}
                  className="group bg-ivory rounded-lg p-6 border border-transparent hover:border-gray-200 hover:shadow-md transition-all">
                  <h3 className="text-base font-semibold text-accent group-hover:text-plum">{c.name}</h3>
                  <p className="text-sm text-gray-500 mt-2 line-clamp-2">{c.description}</p>
                  <span className="text-xs text-warm mt-3 inline-block">Explore collection →</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Guides */}
      {sMap['guides']?.is_visible === 1 && (articles as any[]).length > 0 && (
        <section className="py-14 px-4 bg-ivory">
          <div className="max-w-content mx-auto">
            <div className="flex items-end justify-between mb-6">
              <div>
                <h2 className="text-xl font-semibold text-accent">{sMap['guides'].title}</h2>
                <p className="text-sm text-gray-400 mt-1">{sMap['guides'].content?.subtitle}</p>
              </div>
              <Link href="/journal" className="text-sm text-warm hover:text-accent transition-colors hidden sm:block">All guides →</Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              {(articles as any[]).map(a => (
                <Link key={a.id} href={`/journal/${a.slug}`} className="group block bg-white rounded-lg overflow-hidden border border-gray-100 hover:shadow-md transition-all">
                  <div className="aspect-[16/9] bg-gray-100">{a.featured_image && <img src={a.featured_image} alt={a.title} className="w-full h-full object-cover" loading="lazy" />}</div>
                  <div className="p-4">
                    {a.category_name && <p className="text-[11px] font-medium text-warm uppercase tracking-wider mb-1">{a.category_name}</p>}
                    <h3 className="text-sm font-medium text-gray-800 group-hover:text-accent line-clamp-2 mb-1">{a.title}</h3>
                    <p className="text-xs text-gray-400">{a.reading_time} min read</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Newsletter */}
      {sMap['newsletter']?.is_visible === 1 && (
        <section className="py-14 px-4 bg-accent">
          <div className="max-w-content mx-auto">
            <NewsletterBox title={sMap['newsletter'].title} subtitle={sMap['newsletter'].content?.subtitle}
              ctaText={sMap['newsletter'].content?.cta_text || 'Join Free'} source="homepage" dark />
          </div>
        </section>
      )}

      {/* Disclosure */}
      {disclosure && (
        <div className="py-5 px-4 text-center">
          <p className="text-[11px] text-gray-400 max-w-2xl mx-auto">{disclosure} <Link href="/affiliate-disclosure" className="underline">Learn more</Link>.</p>
        </div>
      )}
    </div>
  );
}
