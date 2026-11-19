import Link from 'next/link';
import { headers } from 'next/headers';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import ProductCard from '@/components/public/ProductCard';
import NewsletterBox from '@/components/public/NewsletterBox';
import HeroCarousel from '@/components/public/HeroCarousel';
import CategoryShowcase from '@/components/public/CategoryShowcase';
import SectionHeading from '@/components/public/SectionHeading';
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
  const collections = db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM collection_products cp WHERE cp.collection_id = c.id) as product_count,
    (SELECT p.primary_image FROM collection_products cp JOIN products p ON p.id = cp.product_id
      WHERE cp.collection_id = c.id AND p.status = 'published' AND p.deleted_at IS NULL
      ORDER BY cp.sort_order LIMIT 1) as cover_fallback
    FROM collections c WHERE c.is_active = 1 ORDER BY c.sort_order LIMIT 3`).all();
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

/** Small, factual service promises — no superlatives, no invented numbers. */
const SERVICE_NOTES = [
  {
    title: 'Chosen, not crowded',
    copy: 'Every listing is selected by our editors.',
    icon: <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />,
  },
  {
    title: 'Prices live on Amazon',
    copy: 'We send you to the store for today’s price.',
    icon: <path d="M20.6 13.4L11 3.8H4v7l9.6 9.6a2 2 0 002.8 0l4.2-4.2a2 2 0 000-2.8zM7.5 7.5h.01" />,
  },
  {
    title: 'Every link disclosed',
    copy: 'Affiliate relationships are always labelled.',
    icon: <path d="M10 13a5 5 0 007 0l3-3a5 5 0 00-7-7l-1.5 1.5M14 11a5 5 0 00-7 0l-3 3a5 5 0 007 7l1.5-1.5" />,
  },
  {
    title: 'No account needed',
    copy: 'Browse freely and save picks on your device.',
    icon: <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z" />,
  },
];

export default async function HomePage() {
  const { sMap, featuredCats, trending, trendingSubtitleText, editorsPicks, popular, articles, collections, disclosure, heroSlides, heroSettings } = await getHomeData();
  const featuredPick = (editorsPicks as any[])[0] || (popular as any[])[0] || null;
  const editionLabel = sMap['editors_picks']?.title || "Editor's Picks";

  return (
    <div>
      {/* The document needs one h1 per page; the hero is artwork + an h2, so
          the site identity is carried here for assistive tech and crawlers. */}
      <h1 className="sr-only">Alaya Insider — better products, better choices</h1>

      {/* Announcement */}
      {sMap['announcement']?.is_visible === 1 && (
        <div className="border-b border-line/70 bg-ivory text-center">
          <p className="container-page flex items-center justify-center gap-2 py-2.5 text-[11.5px] tracking-[0.01em] text-ink-muted">
            <span aria-hidden="true" className="h-1 w-1 rounded-full bg-sage" />
            {sMap['announcement'].title}
          </p>
        </div>
      )}

      {/* Hero Carousel */}
      {(heroSlides as any[]).length > 0 && (
        <section className="container-page pt-4 sm:pt-6">
          <HeroCarousel
            slides={heroSlides as any[]}
            autoplay={heroSettings.autoplay !== 'false'}
            interval={parseInt(heroSettings.interval || '5000')}
            transition={heroSettings.transition || 'fade'}
            transitionDuration={parseInt(heroSettings.transition_duration || '500')}
          />
        </section>
      )}

      {/* Service promises — quiet, factual, scanned in a second. */}
      <section aria-label="How Alaya Insider works" className="container-page">
        <ul className="grid grid-cols-2 gap-x-6 gap-y-7 border-b border-line/80 py-8 sm:py-10 lg:grid-cols-4 lg:gap-x-10">
          {SERVICE_NOTES.map((note) => (
            <li key={note.title} className="flex items-start gap-3">
              <span aria-hidden="true" className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-paper text-warm">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">{note.icon}</svg>
              </span>
              <span>
                <span className="block text-[12.5px] font-semibold text-ink">{note.title}</span>
                <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-muted/80">{note.copy}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* Categories — Premium visual merchandising showcase. UNIT AD2: the
          section renders whenever there are mains — populated tiles first
          (predicate-qualified), then the empty "Coming soon" tiles. */}
      {sMap['featured_categories']?.is_visible === 1 && (featuredCats as any[]).length > 0 && (
        <section className="section reveal">
          <div className="container-page">
            <SectionHeading
              eyebrow="Browse the departments"
              title={sMap['featured_categories'].title}
              subtitle={sMap['featured_categories'].content?.subtitle || 'Explore curated finds across the spaces, styles and essentials that matter most.'}
              href="/categories"
              linkLabel="All departments"
              className="mb-10"
            />
            <CategoryShowcase
              categories={featuredCats as any[]}
              sectionTitle={undefined}
              sectionSubtitle={undefined}
            />
          </div>
        </section>
      )}

      {/* Trending */}
      {sMap['trending']?.is_visible === 1 && (trending as any[]).length > 0 && (
        <section className="section reveal border-y border-line/70 bg-paper">
          <div className="container-page">
            <SectionHeading
              title={sMap['trending'].title}
              subtitle={trendingSubtitleText || undefined}
              href="/products?sort=popular"
              linkLabel="Shop trending"
              className="mb-10"
            />
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
              {(trending as any[]).slice(0, 4).map(p => <ProductCard key={p.id} product={p} />)}
            </div>
          </div>
        </section>
      )}

      {/* The Edit — one editorial feature, one considered product. */}
      {featuredPick && (
        <section className="section reveal">
          <div className="container-page">
            <div className="grid items-center gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
              <Link href={`/product/${featuredPick.slug}`} className="group relative overflow-hidden rounded-[26px] border border-line bg-ivory">
                <div className="media-zoom aspect-[5/4] sm:aspect-[4/3]">
                  {featuredPick.primary_image ? (
                    <img src={featuredPick.primary_image} alt={featuredPick.image_alt || featuredPick.name} className="h-full w-full object-cover" loading="lazy" decoding="async" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center"><span aria-hidden="true" className="font-display text-6xl text-warm/25">A</span></div>
                  )}
                </div>
                <span className="absolute left-4 top-4 rounded-full bg-white/90 px-3 py-1.5 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-accent backdrop-blur">
                  {featuredPick.is_editors_pick ? "Editor's Pick" : 'The Edit'}
                </span>
              </Link>

              <div className="lg:pl-2">
                <span className="section-eyebrow">The Alaya Edit</span>
                <h2 className="section-title">One considered choice at a time</h2>
                {sMap['editors_picks']?.content?.subtitle && (
                  <p className="section-subtitle">{sMap['editors_picks'].content.subtitle}</p>
                )}
                <div className="mt-8 border-t border-line pt-6">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-warm">{featuredPick.brand_name || editionLabel}</p>
                  <h3 className="mt-2 font-display text-2xl leading-tight tracking-[-0.01em] text-ink sm:text-[28px]">{featuredPick.name}</h3>
                  {featuredPick.category_name && (
                    <p className="mt-1 text-[13px] text-ink-muted">{featuredPick.category_name}</p>
                  )}
                  <div className="mt-7 flex flex-wrap items-center gap-3">
                    <Link href={`/product/${featuredPick.slug}`} className="btn btn-primary">
                      Explore this pick
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
                    </Link>
                    <Link href="/products?editors_pick=true" className="btn btn-outline">All editor&apos;s picks</Link>
                  </div>
                  <p className="mt-5 text-[11.5px] text-ink-muted/70">
                    Prices and availability are shown on Amazon — they change daily.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Editor's Picks */}
      {sMap['editors_picks']?.is_visible === 1 && (editorsPicks as any[]).length > 0 && (
        <section className="section reveal border-y border-line/70 bg-ivory">
          <div className="container-page">
            <SectionHeading
              eyebrow="Chosen by our editors"
              title={sMap['editors_picks']?.title || "Editor's Picks"}
              subtitle={sMap['editors_picks']?.content?.subtitle || undefined}
              href="/products?editors_pick=true"
              linkLabel="View all picks"
              className="mb-10"
            />
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
              {(editorsPicks as any[]).map(p => <ProductCard key={p.id} product={p} />)}
            </div>
          </div>
        </section>
      )}

      {/* Collections */}
      {sMap['collections']?.is_visible === 1 && (collections as any[]).length > 0 && (
        <section className="section reveal">
          <div className="container-page">
            <SectionHeading
              eyebrow="Assembled for a reason"
              title={sMap['collections'].title}
              subtitle={sMap['collections'].content?.subtitle || undefined}
              href="/collections"
              linkLabel="All collections"
              className="mb-10"
            />
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
              {(collections as any[]).map((c, index) => (
                <Link
                  key={c.id}
                  href={`/collections/${c.slug}`}
                  className="group flex h-full flex-col overflow-hidden rounded-[20px] border border-line bg-white transition-all duration-500 ease-out-expo hover:-translate-y-1 hover:border-line-strong hover:shadow-lift"
                >
                  <div className="media-zoom relative aspect-[16/10] bg-ivory">
                    {c.cover_image || c.cover_fallback ? (
                      <img src={c.cover_image || c.cover_fallback} alt={c.name} className="h-full w-full object-cover" loading="lazy" decoding="async" />
                    ) : (
                      <div className="flex h-full w-full items-end justify-between p-5">
                        <span aria-hidden="true" className="font-display text-4xl text-warm/25">0{index + 1}</span>
                        <span aria-hidden="true" className="h-px w-16 bg-line-strong" />
                      </div>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <h3 className="font-display text-xl leading-snug tracking-[-0.01em] text-accent transition-colors group-hover:text-plum">{c.name}</h3>
                    {c.description && <p className="mt-2 line-clamp-2 text-[12.5px] leading-relaxed text-ink-muted">{c.description}</p>}
                    <div className="mt-auto flex items-center justify-between pt-5 text-[11px] text-ink-muted/80">
                      <span>{c.product_count} {c.product_count === 1 ? 'product' : 'products'}</span>
                      <span className="link-arrow text-[11px]">Explore <span aria-hidden="true">→</span></span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Guides */}
      {sMap['guides']?.is_visible === 1 && (articles as any[]).length > 0 && (
        <section className="section reveal border-y border-line/70 bg-paper">
          <div className="container-page">
            <SectionHeading
              eyebrow="The Journal"
              title={sMap['guides'].title}
              subtitle={sMap['guides'].content?.subtitle || undefined}
              href="/journal"
              linkLabel="All guides"
              className="mb-10"
            />
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
              {(articles as any[]).map(a => (
                <Link key={a.id} href={`/journal/${a.slug}`} className="group flex h-full flex-col overflow-hidden rounded-[20px] border border-line bg-white transition-all duration-500 ease-out-expo hover:-translate-y-1 hover:border-line-strong hover:shadow-lift">
                  <div className="media-zoom aspect-[16/10] bg-ivory">
                    {a.featured_image
                      ? <img src={a.featured_image} alt={a.title} className="h-full w-full object-cover" loading="lazy" decoding="async" />
                      : <div className="h-full w-full" />}
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center gap-2">
                      {a.category_name && <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-warm">{a.category_name}</p>}
                      {a.reading_time ? <p className="text-[10.5px] text-ink-muted/70">· {a.reading_time} min read</p> : null}
                    </div>
                    <h3 className="mt-2 line-clamp-2 font-display text-[19px] leading-snug tracking-[-0.01em] text-ink transition-colors group-hover:text-accent">{a.title}</h3>
                    <span className="link-arrow mt-auto pt-5 text-[11px] text-ink-muted group-hover:text-accent">Read the guide <span aria-hidden="true">→</span></span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Newsletter */}
      {sMap['newsletter']?.is_visible === 1 && (
        <section className="container-page py-14 sm:py-20">
          <div className="on-dark overflow-hidden rounded-[28px] bg-ink px-6 py-12 sm:px-12 sm:py-16">
            <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
              <div>
                <span className="section-eyebrow text-white/40">The Insider letter</span>
                <h2 className="font-display text-3xl leading-[1.1] tracking-[-0.02em] text-white sm:text-[40px]">
                  {sMap['newsletter'].title || 'Get the good finds first'}
                </h2>
                <p className="mt-3 max-w-md text-[14px] leading-relaxed text-white/55">
                  {sMap['newsletter'].content?.subtitle || 'One useful email with curated products, shopping guides and new discoveries.'}
                </p>
              </div>
              <div className="lg:pl-6">
                <NewsletterBox
                  title=""
                  subtitle=""
                  ctaText={sMap['newsletter'].content?.cta_text || 'Join free'}
                  source="homepage"
                  dark
                  compact
                />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Disclosure */}
      {disclosure && (
        <div className="container-page pb-10 text-center">
          <p className="mx-auto max-w-2xl text-[11.5px] leading-relaxed text-ink-muted/70">{disclosure} <Link href="/affiliate-disclosure" className="underline underline-offset-2 hover:text-accent">Learn more</Link>.</p>
        </div>
      )}
    </div>
  );
}
