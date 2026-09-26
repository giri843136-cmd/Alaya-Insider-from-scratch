/**
 * CROSS-SURFACE PROMOTION CONSISTENCY (owner UNIT L, 2026-09-26, red-first).
 *
 * THE RULING: "ONE PREDICATE, ONE PLACE: a category is promotable when it
 * holds at least one live published product, directly or through its
 * children. The homepage showcase, the header nav, the footer and the
 * sitemap must all read that same predicate. The P8 contradiction occurred
 * because four surfaces decided independently; this removes the possibility
 * rather than the instance."
 *
 * THE DEFECT THIS GUARD KILLS (measured on prod, 2026-09-26): the homepage
 * rendered tiles for fashion and lifestyle (both is_featured=1, zero
 * published products) linking 14 child pages, while the P8 sitemap gate
 * EXCLUDED exactly those categories for having no live products — visitors
 * were linked into empty pages while the sitemap told crawlers those pages
 * did not exist. Header and footer hard-coded /category/fashion on top.
 *
 * RED-FIRST CONTRACT: against the CURRENT tree (hard-coded nav, ungated
 * homepage showcase) the fashion/lifestyle assertions FAIL — that failure is
 * the proof this test tests the right thing. After the shared predicate
 * lands, all four surfaces must agree for EVERY category.
 *
 * What is NOT gated (ruling item 3): category PAGES stay live and reachable
 * by direct URL with their existing empty state. Only PROMOTION (homepage
 * tile, nav link, footer link, sitemap entry) is gated.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-promotion-guard-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

jest.mock('next/headers', () => ({
  headers: async () => ({ get: () => undefined }),
}));

jest.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND'); },
  redirect: () => { throw new Error('REDIRECT'); },
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

jest.mock('next/link', () => ({
  __esModule: true,
  default: (props: any) =>
    createElement('a', { href: props.href, className: props.className }, props.children),
}));

const EMPTY_SUBS = ['dresses', 'tops', 'co-ords', 'workwear', 'shoes', 'bags', 'accessories',
  'wellness', 'fitness', 'everyday-essentials', 'desk-office', 'gifts', 'self-care', 'outdoor-living'];

describe('UNIT L: one promotion predicate across homepage, header, footer, sitemap', () => {
  let homeHtml = '';
  let headerHtml = '';
  let footerHtml = '';

  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin, seedHomepageSections } =
      await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();
    seedHomepageSections();

    const db = new Database(tmpDbPath);
    // Mirror the production defect shape: two FEATURED main categories with
    // zero published products, each with empty children; three populated
    // mains (direct rows and via-children rows both represented).
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, is_featured, sort_order) VALUES ('c-fashion','Guard Fashion','fashion',NULL,1,1)").run();
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, is_featured, sort_order) VALUES ('c-lifestyle','Guard Lifestyle','lifestyle',NULL,1,2)").run();
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, is_featured, sort_order) VALUES ('c-home','Guard Home','home',NULL,1,3)").run();
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, is_featured, sort_order) VALUES ('c-beauty','Guard Beauty','beauty',NULL,1,4)").run();
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, is_featured, sort_order) VALUES ('c-travel','Guard Travel','travel',NULL,1,5)").run();
    // Subcategories: fashion gets EMPTY children (prod shape), home gets a child WITH a product.
    let n = 1;
    for (const sub of EMPTY_SUBS.slice(0, 7)) {
      db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order) VALUES (?,?,?,'c-fashion',?)").run('cs-f' + n, sub, sub, n);
      n++;
    }
    for (const sub of EMPTY_SUBS.slice(7)) {
      db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order) VALUES (?,?,?,'c-lifestyle',?)").run('cs-l' + n, sub, sub, n);
      n++;
    }
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order) VALUES ('cs-home-1','Guard Lamps','lamps','c-home',1)").run();

    db.prepare("INSERT INTO brands (id, name, slug, description) VALUES ('b-1','Guard Brand','guard-brand','brand')").run();

    const ins = db.prepare(`INSERT INTO products
      (id, name, slug, brand_id, category_id, subcategory_id, status, current_price, short_description, created_at)
      VALUES (?,?,?,?,?,?,?,?,?, datetime('now'))`);
    // home: populated DIRECTLY (product rows carry category_id = home)
    ins.run('p-home-1', 'Guard Home One', 'guard-home-one', 'b-1', 'c-home', null, 'published', 100, 'row');
    ins.run('p-home-2', 'Guard Home Two', 'guard-home-two', 'b-1', 'c-home', null, 'published', 110, 'row');
    // beauty: populated VIA CHILD (product sits in a beauty child category)
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order) VALUES ('cs-beauty-1','Guard Skincare','skincare','c-beauty',1)").run();
    ins.run('p-beauty-1', 'Guard Beauty One', 'guard-beauty-one', 'b-1', 'cs-beauty-1', null, 'published', 120, 'row');
    // travel: populated directly
    ins.run('p-travel-1', 'Guard Travel One', 'guard-travel-one', 'b-1', 'c-travel', null, 'published', 130, 'row');
    // the via-children child product (lamps under home)
    ins.run('p-lamp-1', 'Guard Lamp One', 'guard-lamp-one', 'b-1', 'cs-home-1', null, 'published', 140, 'row');
    // fashion + lifestyle and ALL their children: ZERO products — the defect shape.
    db.close();

    const HomePage = (await import('@/app/(public)/page')).default;
    const PublicLayout = (await import('@/app/(public)/layout')).default;
    // Header/Footer get their promoted slugs from the LAYOUT (the real
    // composition path) — rendering them bare would test the default prop,
    // not the wiring.
    const layoutHtml = renderToStaticMarkup(await (PublicLayout as any)({ children: null }));
    homeHtml = renderToStaticMarkup(await (HomePage as any)());
    headerHtml = layoutHtml.slice(0, layoutHtml.indexOf('<main'));
    footerHtml = layoutHtml.slice(layoutHtml.indexOf('<footer'));
  });

  /** The ONE predicate, evaluated against the same DB the surfaces read. */
  async function promotableSlugs(): Promise<Set<string>> {
    const { getPromotableCategorySlugs } = await import('@/lib/category-promotion');
    return getPromotableCategorySlugs();
  }

  const FAIL_PREFIX = 'PROMOTION MISMATCH';

  it('CROSS-SURFACE CONSISTENCY: for every category, homepage, nav, footer and sitemap agree on promotion', async () => {
    // RED on the pre-predicate tree (homepage/header/footer advertised the
    // empty fashion/lifestyle while the predicate and sitemap said no); GREEN
    // once all four read the ONE predicate. This is the permanent form of the
    // ruling's item 4.
    const promo = await promotableSlugs();
    const sitemap = (await import('@/app/sitemap')).default;
    const paths = (sitemap() as any[]).map((e: any) => new URL(e.url).pathname);
    const mismatches: string[] = [];
    for (const slug of ['fashion', 'lifestyle', 'home', 'beauty', 'travel']) {
      const should = promo.has(slug);
      // Homepage and sitemap are COMPLETE surfaces: they must carry every
      // promotable category and nothing else — agreement in BOTH directions.
      // Header and footer are CURATED subsets (the footer never linked
      // beauty/travel even before this ruling): their contract is the
      // contradiction class that actually occurred — they may never advertise
      // a category the predicate says hide (subset of promotable).
      const surfaces: Array<[string, boolean, string]> = [
        ['homepage', homeHtml.includes(`/category/${slug}"`), 'exact'],
        ['sitemap', paths.includes(`/category/${slug}`), 'exact'],
        ['header', headerHtml.includes(`/category/${slug}"`), 'subset'],
        ['footer', footerHtml.includes(`/category/${slug}"`), 'subset'],
      ];
      for (const [name, state, mode] of surfaces) {
        const violates = mode === 'exact' ? state !== should : state && !should;
        if (violates) mismatches.push(`${name}:${slug} renders=${state} predicate=${should} (${mode} surface)`);
      }
    }
    expect(
      mismatches.length === 0 ? '' :
      FAIL_PREFIX + ': surfaces disagree on promotion — ' + mismatches.join('; ') +
      '. Every surface must read the ONE predicate (src/lib/category-promotion.ts).',
    ).toBe('');
  });

  it('RED (pre-predicate tree): the homepage advertises empty categories', async () => {
    const promo = await promotableSlugs();
    const emptyPromoted = ['fashion', 'lifestyle'].filter(
      (s) => !promo.has(s) && homeHtml.includes('/category/' + s + '"'),
    );
    expect(
      emptyPromoted.length === 0 ? '' :
      FAIL_PREFIX + ': homepage renders tiles for ' + emptyPromoted.join(', ') +
      ' which hold ZERO live published products (the 2026-09-26 prod defect). ' +
      'The homepage must read the shared promotable predicate, not is_featured alone.',
    ).toBe('');
  });

  it('RED (pre-predicate tree): the header nav advertises empty categories', async () => {
    const promo = await promotableSlugs();
    const emptyPromoted = ['fashion', 'lifestyle'].filter(
      (s) => !promo.has(s) && headerHtml.includes('/category/' + s + '"'),
    );
    expect(
      emptyPromoted.length === 0 ? '' :
      FAIL_PREFIX + ': header nav links ' + emptyPromoted.join(', ') +
      ' which hold ZERO live published products. The nav must read the shared predicate.',
    ).toBe('');
  });

  it('RED (pre-predicate tree): the footer advertises empty categories', async () => {
    const promo = await promotableSlugs();
    const emptyPromoted = ['fashion', 'lifestyle'].filter(
      (s) => !promo.has(s) && footerHtml.includes('/category/' + s + '"'),
    );
    expect(
      emptyPromoted.length === 0 ? '' :
      FAIL_PREFIX + ': footer links ' + emptyPromoted.join(', ') +
      ' which hold ZERO live published products. The footer must read the shared predicate.',
    ).toBe('');
  });

  it('sitemap excludes empty categories (P8, already correct — kept as the reference surface)', async () => {
    const sitemap = (await import('@/app/sitemap')).default;
    const paths = (sitemap() as any[]).map((e: any) => new URL(e.url).pathname);
    const bad = ['/category/fashion', '/category/lifestyle'].filter((p) => paths.includes(p));
    expect(
      bad.length === 0 ? '' :
      FAIL_PREFIX + ': sitemap emits ' + bad.join(', ') + ' with zero live products (P8 regression).',
    ).toBe('');
    // and the populated ones must be IN:
    for (const s of ['home', 'beauty', 'travel']) expect(paths).toContain('/category/' + s);
  });

  it('AUTO-REVEAL: publishing the first product into fashion promotes it on ALL FOUR surfaces at once', async () => {
    // Ruling item 2: the gate is dynamic — no further work by anyone.
    const db = new Database(tmpDbPath);
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order) VALUES ('cs-fashion-new','Guard New Arrivals','new-arrivals','c-fashion',99)").run();
    db.prepare(`INSERT INTO products (id, name, slug, brand_id, category_id, subcategory_id, status, current_price, short_description, created_at)
      VALUES ('p-fashion-1','Guard Fashion One','guard-fashion-one','b-1','cs-fashion-new',NULL,'published',150,'row', datetime('now'))`).run();
    db.close();

    // Re-render every surface against the SAME data (layout again — the real
    // composition path for header/footer).
    const HomePage = (await import('@/app/(public)/page')).default;
    const PublicLayout = (await import('@/app/(public)/layout')).default;
    const h2 = renderToStaticMarkup(await (HomePage as any)());
    const layout2 = renderToStaticMarkup(await (PublicLayout as any)({ children: null }));
    const nav2 = layout2.slice(0, layout2.indexOf('<main'));
    const foot2 = layout2.slice(layout2.indexOf('<footer'));
    const paths2 = ((await import('@/app/sitemap')).default() as any[]).map((e: any) => new URL(e.url).pathname);

    const surfaces: Array<[string, boolean]> = [
      ['homepage', h2.includes('/category/fashion"')],
      ['header', nav2.includes('/category/fashion"')],
      ['footer', foot2.includes('/category/fashion"')],
      ['sitemap', paths2.includes('/category/fashion')],
    ];
    const failed = surfaces.filter(([, ok]) => !ok).map(([name]) => name);
    expect(
      failed.length === 0 ? '' :
      FAIL_PREFIX + ': after the first fashion product was published, these surfaces STILL hide it: ' +
      failed.join(', ') + ' — the auto-reveal contract (UNIT L item 2) requires all four to flip together.',
    ).toBe('');
    // and the child page is emitted too (it now has a live product):
    expect(paths2).toContain('/category/fashion/new-arrivals');
    // ...while lifestyle stays hidden (still empty):
    expect(h2).not.toContain('/category/lifestyle"');
    expect(nav2).not.toContain('/category/lifestyle"');
    expect(foot2).not.toContain('/category/lifestyle"');
    expect(paths2).not.toContain('/category/lifestyle');
  });

  it('CATEGORY PAGES STAY LIVE: promotion gating does not 404 or de-child empty categories', async () => {
    // Ruling item 3 — an EMPTY category's page still renders its honest empty
    // state (lifestyle stays empty through the auto-reveal test above, so it
    // is the subject here; the fashion render above proves a populated page
    // keeps its children AND gains its product).
    const CategoryPage = (await import('@/app/(public)/category/[...slug]/page')).default;
    const html = await (async () => {
      try {
        const el = await CategoryPage({ params: Promise.resolve({ slug: ['lifestyle'] }) } as any);
        return renderToStaticMarkup(el);
      } catch (e: any) {
        return e?.message === 'NOT_FOUND' ? 'NOT_FOUND' : String(e?.message || e);
      }
    })();
    expect(
      html === 'NOT_FOUND' ? 'CATEGORY PAGE 404s: /category/lifestyle must stay live with its empty state (UNIT L item 3).' : '',
    ).toBe('');
    expect(html).toContain('/products'); // the honest empty state links out
    // children are not removed:
    expect(html).toContain('/category/lifestyle/wellness');
  });
});
