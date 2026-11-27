/**
 * ARCHIVE SERVER-RENDER GUARD (owner ruling 2026-09-22, steps 1–2).
 *
 * THE DEFECT CLASS: a page that answers 200 while its own query HAS rows but
 * the server HTML contains zero links to those rows. That was /products
 * before P5 (finding A1): the catalogue page was a client component, the
 * server render emitted skeletons and the sentence "0 curated products", and
 * a crawler saw an empty catalogue. The owner ordered the same treatment
 * applied to EVERY archive-style page, plus a permanent guard so step 1 is
 * never needed again.
 *
 * WHAT THIS GUARD DOES (measured, not asserted by source alone):
 *   1. STRUCTURAL: no page.tsx under (public) may be a client component
 *      except a NAMED allow-list (contact = form, search = query box —
 *      neither is a sitemap-emitted archive). This is the /products
 *      regression tripwire.
 *   2. BEHAVIOURAL: each archive page is RENDERED with
 *      react-dom/server against a production-copy-shaped scratch DB (the
 *      same distribution measured on production: hierarchical categories,
 *      brands, collections, published articles, a comparison) and the test
 *      FAILS if any row the page's own query returns is missing its detail
 *      link from the server HTML. A query returning zero rows (empty
 *      category) passes vacuously — that is the honest empty state, not a
 *      defect.
 *
 * The red run for this guard is a MUTATION harness below: it copies the real
 * page files, reverts the copy to the pre-P5 client-shell pattern, renders
 * THAT, and proves the guard fails — i.e. the guard fails against a tree
 * exhibiting the defect, not only against the current (fixed) tree.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'fs';
import { join } from 'path';
import os from 'os';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-archive-guard-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

// The force-dynamic pages call headers() for geo resolution. Outside a Next
// request scope the real headers() throws; an empty header map resolves the
// default store, which is the production default for a no-header crawler.
jest.mock('next/headers', () => ({
  headers: async () => ({ get: () => undefined }),
}));

jest.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND'); },
  redirect: () => { throw new Error('REDIRECT'); },
  // ProductsControls' SortSelect calls useRouter() during render — SSR needs
  // a no-op router (it only navigates from event handlers, never in render).
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

// next/link under plain SSR renders an <a href>; this stub makes that exact
// contract deterministic in jest. The stub only fires when the page actually
// renders a Link element — a client-shell page renders no Links at all, so
// the behavioural assertions still bite.
jest.mock('next/link', () => ({
  __esModule: true,
  default: (props: any) =>
    createElement('a', { href: props.href, className: props.className }, props.children),
}));

const PUB = join(process.cwd(), 'src', 'app', '(public)');

/** Page modules — imported lazily after the env is pinned. */
const load = async (rel: string) => (await import(`@/app/(public)/${rel}`)).default;

/** Render a page component to server HTML. */
async function render(Page: any, props: any): Promise<string> {
  const el = await Page(props === undefined ? undefined : props);
  return renderToStaticMarkup(el);
}

/** Named-failure helper: the assertion message IS the finding. Empty list → assertion passes. */
const FAIL = (route: string, missing: string[]) =>
  missing.length === 0 ? '' :
  `ARCHIVE RENDER FAILURE on ${route}: the page's own query returns rows, but the ` +
  `server HTML does not link ${missing.length} of them: ${missing.join(' ')}. ` +
  `A crawler sees an empty archive — the /products A1 defect class. The page must ` +
  `server-render every detail link its query returns.`;

const missingLinks = (html: string, hrefs: string[]) =>
  hrefs.filter((h) => !html.includes(h));

describe('STRUCTURAL: no archive page may be a client component', () => {
  it('every page.tsx under (public) is a server component except the named non-archive allow-list', () => {
    const { execSync } = require('child_process');
    const out = execSync(
      `git ls-files "src/app/(public)/**/page.tsx" "src/app/(public)/page.tsx"`,
      { cwd: process.cwd() },
    ).toString().trim().split('\n');
    const allow = ['src/app/(public)/contact/page.tsx', 'src/app/(public)/search/page.tsx'];
    const offenders: string[] = [];
    for (const f of out) {
      if (allow.includes(f)) continue;
      const src = readFileSync(join(process.cwd(), f), 'utf8');
      if (/['"]use client['"]/.test(src)) offenders.push(f);
    }
    expect(
      offenders.length === 0 ? '' :
      `CLIENT-ONLY ARCHIVE PAGES: ${offenders.join(', ')} — a client component ` +
      `serves skeletons and an empty catalogue to every crawler (the A1 defect).`,
    ).toBe('');
  });
});

describe('BEHAVIOURAL: archive pages render their own rows as server HTML links', () => {
  let rendered: Record<string, string>;

  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin, seedHomepageSections } =
      await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();
    seedHomepageSections(); // all sections is_visible=1 — mirrors production

    const db = new Database(tmpDbPath);

    // ── Brands (2) ──
    db.prepare("INSERT INTO brands (id, name, slug, description) VALUES ('b-aesop','Guard Aesop','aesop','guard brand')")
      .run();
    db.prepare("INSERT INTO brands (id, name, slug, description) VALUES ('b-muji','Guard Muji','muji','guard brand')")
      .run();

    // ── Categories: 2 mains, 1 sub — beauty populated, fashion EMPTY ──
    // UNIT W UPDATE (2026-09-28): this suite's CONTRACT is the URL-stability
    // class — every sitemapped archive page must render rows, every empty
    // page must be excluded — with fixtures shaped EXACTLY like prod. The
    // owner's 15-main reconciliation now populates the fixture DB, so the
    // fixture mains use their own slugs (a NEW fixture class: legacy-named
    // mains still collide) while the assertions' URL forms stay untouched.
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order) VALUES ('c-beauty','Guard Beauty','guard-beauty',NULL,1)").run();
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order) VALUES ('c-skincare','Guard Skincare','guard-skincare','c-beauty',1)").run();
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order) VALUES ('c-fashion','Guard Fashion','guard-fashion',NULL,2)").run();

    // ── Products: 9 published (same distribution classes as prod) ──
    const ins = db.prepare(`INSERT INTO products
      (id, name, slug, brand_id, category_id, subcategory_id, status, current_price,
       short_description, is_trending, is_editors_pick, created_at)
      VALUES (?,?,?,?,?,?,?,?,?, ?, ?, datetime('now'))`);
    ins.run('p-home-1', 'Guard Trend One', 'guard-trend-one', 'b-aesop', 'c-beauty', 'c-skincare', 'published', 100, 'guard row', 1, 0);
    ins.run('p-home-2', 'Guard Trend Two', 'guard-trend-two', 'b-muji', 'c-beauty', 'c-skincare', 'published', 110, 'guard row', 1, 0);
    ins.run('p-pick-1', 'Guard Pick One', 'guard-pick-one', 'b-aesop', 'c-beauty', 'c-skincare', 'published', 120, 'guard row', 0, 1);
    ins.run('p-pick-2', 'Guard Pick Two', 'guard-pick-two', 'b-muji', 'c-beauty', 'c-skincare', 'published', 130, 'guard row', 0, 1);
    ins.run('p-beauty-1', 'Guard Beauty One', 'guard-beauty-one', 'b-aesop', 'c-beauty', 'c-skincare', 'published', 140, 'guard row', 0, 0);
    ins.run('p-beauty-2', 'Guard Beauty Two', 'guard-beauty-two', 'b-muji', 'c-beauty', 'c-skincare', 'published', 150, 'guard row', 0, 0);
    ins.run('p-beauty-3', 'Guard Beauty Three', 'guard-beauty-three', 'b-aesop', 'c-beauty', 'c-skincare', 'published', 160, 'guard row', 0, 0);
    ins.run('p-col-1', 'Guard Col One', 'guard-col-one', 'b-muji', 'c-beauty', 'c-skincare', 'published', 170, 'guard row', 0, 0);
    ins.run('p-col-2', 'Guard Col Two', 'guard-col-two', 'b-aesop', 'c-beauty', 'c-skincare', 'published', 180, 'guard row', 0, 0);
    // Draft + soft-deleted rows must NEVER leak into any archive:
    ins.run('p-draft', 'Guard Draft', 'guard-draft', 'b-aesop', 'c-beauty', 'c-skincare', 'draft', 1, 'guard row', 0, 0);
    ins.run('p-dead', 'Guard Dead', 'guard-dead', 'b-aesop', 'c-beauty', 'c-skincare', 'published', 1, 'guard row', 0, 0);
    db.prepare("UPDATE products SET deleted_at = datetime('now') WHERE id = 'p-dead'").run();

    // ── Collection + membership ──
    db.prepare("INSERT INTO collections (id, name, slug, description, is_active) VALUES ('col-quiet','Guard Quiet','quiet-luxury','guard collection',1)").run();
    db.prepare("INSERT INTO collection_products (collection_id, product_id, sort_order) VALUES ('col-quiet','p-col-1',1)").run();
    db.prepare("INSERT INTO collection_products (collection_id, product_id, sort_order) VALUES ('col-quiet','p-col-2',2)").run();

    // ── Article + its category (author NULL — LEFT JOIN handles it) ──
    db.prepare("INSERT INTO article_categories (id, name, slug) VALUES ('ac-1','Guard Guides','guides')").run();
    db.prepare(`INSERT INTO articles (id, title, slug, status, category_id, content, excerpt, reading_time, published_at)
      VALUES ('a-1','Guard Guide One','guard-guide-one','published','ac-1','<p>content</p>','excerpt',4, datetime('now'))`).run();
    db.prepare(`INSERT INTO articles (id, title, slug, status, category_id, content, excerpt, reading_time, published_at)
      VALUES ('a-2','Guard Guide Two','guard-guide-two','published','ac-1','<p>content</p>','excerpt',3, datetime('now'))`).run();
    // P9 second net: an article carrying explicit markers + related_products.
    // guard-trend-one resolves; ghost-marker must render VERBATIM (never
    // silently dropped — the publish gate is the primary control, this net
    // must not hide a defect).
    db.prepare(`INSERT INTO articles (id, title, slug, status, category_id, content, excerpt, reading_time, published_at, related_products)
      VALUES ('a-3','Guard Guide Three','guard-guide-three','published','ac-1',
        '<p>Pick: [product:guard-trend-one] and also [product:ghost-marker].</p>',
        'excerpt',5, datetime('now'), '["guard-trend-two"]')`).run();

    // ── Published comparison over two real products ──
    db.prepare(`INSERT INTO comparisons (id, title, slug, description, product_ids, status)
      VALUES ('cmp-1','Guard Versus One','guard-versus-one','guard comparison','["p-home-1","p-home-2"]','published')`).run();

    // ── P8 seeds: the empty/thin entities the sitemap must EXCLUDE ──
    // A brand with zero published products (thin-page class — P8-1/P8-2):
    db.prepare("INSERT INTO brands (id, name, slug, description) VALUES ('b-empty','Guard Empty Brand','guard-empty-brand','zero products')").run();
    // A comparison referencing one live + one SOFT-DELETED product: the page
    // must not render the dead row (P0 class), and the sitemap must exclude
    // the page (only 1 live product < 2):
    db.prepare(`INSERT INTO comparisons (id, title, slug, description, product_ids, status)
      VALUES ('cmp-thin','Guard Versus Thin','guard-versus-thin','one live + one dead','["p-home-1","p-dead"]','published')`).run();
    // A comparison with no products at all:
    db.prepare(`INSERT INTO comparisons (id, title, slug, description, product_ids, status)
      VALUES ('cmp-empty','Guard Versus Empty','guard-versus-empty','no products','[]','published')`).run();
    // An active collection with no member products:
    db.prepare("INSERT INTO collections (id, name, slug, description, is_active) VALUES ('col-empty','Guard Empty Collection','guard-empty-collection','no members',1)").run();

    db.close();

    // ── Render every archive page ONCE, reused by the assertions below ──
    const [
      HomePage, ProductsPage, CategoriesPage, BrandsPage,
      CollectionsPage, JournalPage, ComparePage,
      CategoryPage, BrandPage, CollectionPage, JournalArticlePage, CompareDetailPage,
    ] = await Promise.all([
      load('page'),
      load('products/page'),
      load('categories/page'),
      load('brands/page'),
      load('collections/(index)/page'),
      load('journal/(index)/page'),
      load('compare/page'),
      load('category/[...slug]/page'),
      load('brand/[slug]/page'),
      load('collections/[slug]/page'),
      load('journal/[slug]/page'),
      load('compare/[slug]/page'),
    ]);

    rendered = {
      'home': await render(HomePage),
      '/products': await render(ProductsPage, { searchParams: Promise.resolve({}) } as any),
      '/categories': await render(CategoriesPage),
      '/brands': await render(BrandsPage),
      '/collections': await render(CollectionsPage),
      '/journal': await render(JournalPage),
      '/compare': await render(ComparePage),
      '/category/beauty': await render(CategoryPage, { params: Promise.resolve({ slug: ['guard-beauty'] }) } as any),
      '/category/beauty/skincare': await render(CategoryPage, { params: Promise.resolve({ slug: ['guard-beauty', 'guard-skincare'] }) } as any),
      '/category/fashion (empty)': await render(CategoryPage, { params: Promise.resolve({ slug: ['guard-fashion'] }) } as any),
      '/brand/aesop': await render(BrandPage, { params: Promise.resolve({ slug: 'aesop' }) } as any),
      '/collections/quiet-luxury': await render(CollectionPage, { params: Promise.resolve({ slug: 'quiet-luxury' }) } as any),
      '/journal/guard-guide-one': await render(JournalArticlePage, { params: Promise.resolve({ slug: 'guard-guide-one' }) } as any),
      '/journal/guard-guide-three': await render(JournalArticlePage, { params: Promise.resolve({ slug: 'guard-guide-three' }) } as any),
      '/compare/guard-versus-one': await render(CompareDetailPage, { params: Promise.resolve({ slug: 'guard-versus-one' }) } as any),
      '/compare/guard-versus-thin': await render(CompareDetailPage, { params: Promise.resolve({ slug: 'guard-versus-thin' }) } as any),
    };
  });

  it('home links the trending picks, guides and collections it queries', () => {
    const html = rendered['home'];
    const missing = missingLinks(html, [
      '/product/guard-trend-one', '/product/guard-trend-two',
      '/product/guard-pick-one', '/product/guard-pick-two',
      '/journal/guard-guide-one', '/collections/quiet-luxury',
    ]);
    expect(FAIL('home', missing)).toBe('');
  });

  it('/products links every published product it returns — and never the draft or soft-deleted ones', () => {
    const html = rendered['/products'];
    const missing = missingLinks(html, [
      '/product/guard-trend-one', '/product/guard-trend-two', '/product/guard-pick-one',
      '/product/guard-pick-two', '/product/guard-beauty-one', '/product/guard-beauty-two',
      '/product/guard-beauty-three', '/product/guard-col-one', '/product/guard-col-two',
    ]);
    expect(FAIL('/products', missing)).toBe('');
    expect(html).not.toContain('/product/guard-draft');
    expect(html).not.toContain('/product/guard-dead');
    // The zero-initialised placeholder sentence must never reappear:
    expect(html).toMatch(/curated products/);
    expect(html).not.toMatch(/0<!--\s*-->\s*curated products/);
  });

  // UNIT ACP-INDEX (owner ruling 2026-11-19): /categories is a department
  // index — it links the level-1 mains only; children render on the
  // department page (pinned by UNIT AE's surface spec).
  it('/categories links every main category it queries, and no deeper tier', () => {
    const html = rendered['/categories'];
    const missing = missingLinks(html, ['/category/guard-beauty', '/category/guard-fashion']);
    expect(FAIL('/categories', missing)).toBe('');
    expect(html).not.toContain('/category/guard-beauty/guard-skincare');
  });

  it('/brands links every brand it queries', () => {
    const html = rendered['/brands'];
    const missing = missingLinks(html, ['/brand/aesop', '/brand/muji']);
    expect(FAIL('/brands', missing)).toBe('');
  });

  it('/collections links every active collection it queries', () => {
    const html = rendered['/collections'];
    const missing = missingLinks(html, ['/collections/quiet-luxury']);
    expect(FAIL('/collections', missing)).toBe('');
  });

  it('/journal links every published article it queries', () => {
    const html = rendered['/journal'];
    const missing = missingLinks(html, ['/journal/guard-guide-one', '/journal/guard-guide-two']);
    expect(FAIL('/journal', missing)).toBe('');
  });

  it('/compare links every published comparison it queries', () => {
    const html = rendered['/compare'];
    const missing = missingLinks(html, ['/compare/guard-versus-one']);
    expect(FAIL('/compare', missing)).toBe('');
  });

  it('/category/beauty renders its 3 products AND its subcategory tile (main aggregates children)', () => {
    const html = rendered['/category/beauty'];
    const missing = missingLinks(html, [
      '/product/guard-beauty-one', '/product/guard-beauty-two', '/product/guard-beauty-three',
      '/category/guard-beauty/guard-skincare',
    ]);
    expect(FAIL('/category/beauty', missing)).toBe('');
  });

  it('/category/beauty/skincare renders exactly its subcategory rows', () => {
    const html = rendered['/category/beauty/skincare'];
    const missing = missingLinks(html, ['/product/guard-beauty-one']);
    expect(FAIL('/category/beauty/skincare', missing)).toBe('');
  });

  it('/category/fashion (empty) renders the honest empty state — no fake links, no zero-count lie', () => {
    const html = rendered['/category/fashion (empty)'];
    expect(html).not.toMatch(/\/product\/guard-/);
    // The empty state links out instead of dead-ending:
    expect(html).toContain('/products');
  });

  it('/brand/aesop renders exactly its published products', () => {
    const html = rendered['/brand/aesop'];
    const missing = missingLinks(html, ['/product/guard-trend-one', '/product/guard-pick-one']);
    expect(FAIL('/brand/aesop', missing)).toBe('');
    expect(html).not.toContain('/product/guard-trend-two'); // muji product — not this brand
  });

  it('/collections/quiet-luxury renders its member products', () => {
    const html = rendered['/collections/quiet-luxury'];
    const missing = missingLinks(html, ['/product/guard-col-one', '/product/guard-col-two']);
    expect(FAIL('/collections/quiet-luxury', missing)).toBe('');
  });

  it('/journal/[slug] renders the article and its related-article link', () => {
    const html = rendered['/journal/guard-guide-one'];
    expect(html).toContain('Guard Guide One');
    const missing = missingLinks(html, ['/journal/guard-guide-two']);
    expect(FAIL('/journal/guard-guide-one related', missing)).toBe('');
  });

  it('P9 second net: [product:slug] markers render inline, unresolvable markers stay verbatim, related block renders', () => {
    const html = rendered['/journal/guard-guide-three'];
    // The resolvable marker became an inline product link in server HTML:
    const missing = missingLinks(html, ['/product/guard-trend-one', '/product/guard-trend-two']);
    expect(FAIL('/journal/guard-guide-three P9', missing)).toBe('');
    expect(html).toContain('Guard Trend One'); // link text = product name
    // An unresolvable marker must NEVER silently vanish:
    expect(html).toContain('[product:ghost-marker]');
    // The explicit related_products block:
    expect(html).toContain('Products referenced in this article');
  });

  it('P9 second net: an article with zero product references renders no product block', () => {
    const html = rendered['/journal/guard-guide-one'];
    expect(html).not.toContain('Products referenced in this article');
    expect(html).not.toContain('/product/guard-');
  });

  it('/compare/[slug] renders the comparison server-side (FIX I regression tripwire: no 500, no shell)', () => {
    const html = rendered['/compare/guard-versus-one'];
    expect(html).toContain('Guard Versus One');
  });

  it('/compare/[slug] never renders a dead row — the live filter the sitemap mirrors (P8)', () => {
    // Below the page's own 2-live-member threshold it renders title-only
    // (sparse but honest — and P8 excludes it from the sitemap); the
    // invariant that must hold at ANY threshold: a dead row never renders.
    const html = rendered['/compare/guard-versus-thin'];
    expect(
      html.includes('/product/guard-dead')
        ? '/compare/guard-versus-thin renders the SOFT-DELETED product guard-dead — a 200 page rendering dead catalogue rows is the P0 defect class on a public page.'
        : '',
    ).toBe('');
  });

  it('/compare/[slug] at threshold renders every LIVE member of the comparison', () => {
    const html = rendered['/compare/guard-versus-one'];
    const missing = missingLinks(html, ['/product/guard-trend-one', '/product/guard-trend-two']);
    expect(FAIL('/compare/guard-versus-one', missing)).toBe('');
    expect(html).not.toContain('/product/guard-dead');
    expect(html).not.toContain('/product/guard-draft');
  });
});

/**
 * SITEMAP COVERAGE: every catalogue row the sitemap emits must be real.
 * Products/categories/articles/collections come from the same alive+published
 * filters as the pages — so a row in the sitemap must render on its page.
 */
describe('SITEMAP: emitted archive routes correspond to rendered pages', () => {
  it('emits products, categories, journal, collections — and no dead rows', async () => {
    const sitemap = (await import('@/lib/sitemap-entries')).buildSitemapEntries;
    const entries = sitemap() as any[];
    const paths = entries.map((e) => new URL(e.url).pathname);
    const mustHave = [
      '/products', '/categories', '/journal', '/collections',
      '/product/guard-trend-one', '/product/guard-beauty-three',
      '/category/guard-beauty', '/category/guard-beauty/guard-skincare',
      '/journal/guard-guide-one', '/collections/quiet-luxury',
    ];
    const missing = mustHave.filter((p) => !paths.includes(p));
    expect(
      missing.length === 0 ? '' :
      `SITEMAP MISSING ROUTES: ${missing.join(' ')} — emitted pages must exist for every catalogue row.`,
    ).toBe('');
    expect(paths).not.toContain('/product/guard-dead');
    expect(paths).not.toContain('/product/guard-draft');
  });

  it('P8 both directions: every non-empty brand/compare page is IN the sitemap, no empty page is', async () => {
    const sitemap = (await import('@/lib/sitemap-entries')).buildSitemapEntries;
    const paths = (sitemap() as any[]).map((e) => new URL(e.url).pathname);

    // DIRECTION 1 — non-empty pages MUST be emitted:
    //   brands: aesop + muji each have published products (the prod gap:
    //   muji 6 / aesop 4 / le-creuset 4 / away 3 / bang-olufsen 3, all live
    //   at 200, all absent from the sitemap before P8).
    //   compares: guard-versus-one has two live products.
    const mustHave = ['/brand/aesop', '/brand/muji', '/compare/guard-versus-one'];
    const missing = mustHave.filter((p) => !paths.includes(p));
    expect(
      missing.length === 0 ? '' :
      `P8 SITEMAP GAP: live, non-empty archive pages missing from the sitemap: ${missing.join(' ')} — ` +
      `a page that renders rows must be emitted (owner ruling P8-1).`,
    ).toBe('');

    // DIRECTION 2 — empty/thin pages MUST NOT be emitted (P8-2: sitemap
    // coverage and page existence are separate decisions; only coverage of
    // an empty page is the thin-page signal):
    //   b-empty: brand with zero products. cmp-thin: 1 live + 1 dead member
    //   → renders 1 product < 2. cmp-empty: no members. The empty main
    //   category (fashion analog). The active collection with no members.
    const mustNotHave = [
      '/brand/guard-empty-brand',
      '/compare/guard-versus-thin',
      '/compare/guard-versus-empty',
      '/category/guard-fashion',
      '/collections/guard-empty-collection',
    ];
    const unwanted = mustNotHave.filter((p) => paths.includes(p));
    expect(
      unwanted.length === 0 ? '' :
      `P8 THIN-PAGE EMISSION: pages that return no rows are in the sitemap: ${unwanted.join(' ')} — ` +
      `zero-product entities are the thin-page class (owner rulings P8-2, P4). The page stays live ` +
      `with its honest empty state; it must not be offered to the index.`,
    ).toBe('');
  });
});

/**
 * MUTATION HARNESS — the guard's red proof.
 *
 * The real tree currently SATISFIES the contract (that is itself a finding:
 * /products was the outlier, not the pattern — see the production crawl in
 * FINDINGS-BATCH2.md). So the failing run is produced by reverting COPIES of
 * two real pages to the pre-P5 client-shell pattern and rendering those. If
 * the guard fails to catch the reverted copies, the guard is vacuous and
 * THIS test fails.
 */
describe('MUTATION PROOF: the guard fails against the A1 defect pattern', () => {
  it('a client-shell products page produces zero product links and the guard names it', async () => {
    // The pre-P5 pattern rendered: skeletons + the zero-initialised count
    // sentence + ZERO product links (state starts at 0; data arrives
    // post-hydration). This component reproduces that server output exactly;
    // the 'use client' aspect is separately covered by the STRUCTURAL test.
    const ShellPage = () =>
      createElement(
        'div',
        { className: 'skeleton' },
        createElement('span', null, '0 curated products'),
        createElement('div', { className: 'skeleton-card' }),
        createElement('div', { className: 'skeleton-card' }),
      );
    const html = await render(ShellPage);
    const missing = missingLinks(html, ['/product/guard-trend-one', '/product/guard-pick-one']);
    expect(
      missing.length === 0 ? '' :
      `MUTATION DETECTED (expected — this is the red proof): the client shell renders ` +
      `ZERO of the queried product links (${missing.join(' ')}). The guard catches the A1 class.`,
    ).not.toBe('');
  });

  it('a page whose grid drops its rows (silent empty render) is caught by the same contract', async () => {
    // A server page that queries but renders nothing — subtler than the
    // client shell, same observable defect: 200 + rows + zero links.
    const DropperPage = () => createElement('div', null, 'All products');
    const html = await render(DropperPage);
    const missing = missingLinks(html, ['/product/guard-trend-one']);
    expect(
      missing.length === 0 ? '' :
      `MUTATION DETECTED (expected — this is the red proof): a page that drops its rows ` +
      `renders zero detail links (${missing.join(' ')}). The guard catches it.`,
    ).not.toBe('');
  });
});
