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
  // AS-1: the fate table is consulted FIRST — a retired path throws here
  // (clear failure text) instead of "permanentRedirect is not a function".
  permanentRedirect: (url: string) => { throw new Error('Y_PERM:' + url); },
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
    // UNIT W UPDATE (2026-09-28): initializeDatabase now converges the tree
    // on the owner's 15-main target taxonomy — beauty/electronics already
    // exist as targets, and fashion/lifestyle/home are DEMOTED CHILDREN
    // under their replacements. Fixtures therefore RESOLVE rows by slug
    // instead of blind-inserting (the old hard ids died on UNIQUE with the
    // target rows), and products sit on resolve-or-insert fixture mains.
    // The promotion CONTRACT under test is unchanged: featured-but-empty is
    // hidden everywhere, populated mains are advertised by the exact
    // surfaces, and a first product auto-reveals its main.
    const getOrIns = db.prepare(
      `INSERT INTO categories (id, name, slug, parent_id, is_featured, sort_order)
       SELECT ?, ?, ?, NULL, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM categories WHERE slug = ?)`,
    );
    const idOf = (slug: string): string =>
      (db.prepare('SELECT id FROM categories WHERE slug = ?').get(slug) as any).id;
    getOrIns.run('c-fashion', 'Guard Fashion', 'fashion', 1, 1, 'fashion');
    getOrIns.run('c-lifestyle', 'Guard Lifestyle', 'lifestyle', 1, 2, 'lifestyle');
    getOrIns.run('c-home', 'Guard Home', 'home', 1, 3, 'home');
    getOrIns.run('c-beauty', 'Guard Beauty', 'beauty', 1, 4, 'beauty');
    getOrIns.run('c-travel', 'Guard Travel', 'travel', 1, 5, 'travel');
    getOrIns.run('c-electronics', 'Guard Electronics', 'electronics', 1, 6, 'electronics');
    const CID = {
      fashion: idOf('fashion'), lifestyle: idOf('lifestyle'), home: idOf('home'),
      beauty: idOf('beauty'), travel: idOf('travel'), electronics: idOf('electronics'),
    };
    // Subcategories: fashion gets EMPTY children (prod shape), home gets a child WITH a product.
    let n = 1;
    for (const sub of EMPTY_SUBS.slice(0, 7)) {
      db.prepare('INSERT OR IGNORE INTO categories (id, name, slug, parent_id, sort_order) VALUES (?,?,?,?,?)').run('cs-f' + n, sub, sub, CID.fashion, n);
      n++;
    }
    for (const sub of EMPTY_SUBS.slice(7)) {
      db.prepare('INSERT OR IGNORE INTO categories (id, name, slug, parent_id, sort_order) VALUES (?,?,?,?,?)').run('cs-l' + n, sub, sub, CID.lifestyle, n);
      n++;
    }
    db.prepare('INSERT OR IGNORE INTO categories (id, name, slug, parent_id, sort_order) VALUES (?,?,?,?,?)').run('cs-home-1', 'Guard Lamps', 'lamps', CID.home, 1);
    // UNIT W: converge whatever the fixture seeded (getOrIns re-creates
    // legacy slugs PARENTLESS on a fresh DB) onto the owner's 15-main target
    // shape — the same reconciliation prod runs at boot. After this line:
    // fashion/lifestyle/home/travel are demoted children, beauty/electronics
    // are mains, skincare/bags/shoes/fitness re-parented by content.
    const { applyCategoryTaxonomy } = require('@/lib/category-taxonomy');
    applyCategoryTaxonomy(db);
    // The fixture's shape is FEATURED mains — re-assert it (target rows are
    // created unfeatured; the homepage showcase only considers featured).
    db.prepare("UPDATE categories SET is_featured = 1 WHERE slug IN ('fashion','lifestyle','home','beauty','travel','electronics')").run();

    db.prepare("INSERT OR IGNORE INTO brands (id, name, slug, description) VALUES ('b-1','Guard Brand','guard-brand','brand')").run();

    const ins = db.prepare(`INSERT INTO products
      (id, name, slug, brand_id, category_id, subcategory_id, status, current_price, short_description, created_at)
      VALUES (?,?,?,?,?,?,?,?,?, datetime('now'))`);
    // electronics: populated DIRECTLY (product rows carry the main's id) —
    // the adopted Unit-W main must behave exactly like a legacy populated main.
    ins.run('p-elec-1', 'Guard Tech One', 'guard-tech-one', 'b-1', CID.electronics, null, 'published', 105, 'row');
    // home: populated DIRECTLY (product rows carry category_id = home)
    ins.run('p-home-1', 'Guard Home One', 'guard-home-one', 'b-1', CID.home, null, 'published', 100, 'row');
    ins.run('p-home-2', 'Guard Home Two', 'guard-home-two', 'b-1', CID.home, null, 'published', 110, 'row');
    // beauty: populated VIA CHILD (product sits in a beauty child category)
    db.prepare('INSERT OR IGNORE INTO categories (id, name, slug, parent_id, sort_order) VALUES (?,?,?,?,?)').run('cs-beauty-1', 'Guard Skincare', 'guard-skincare', CID.beauty, 1);
    ins.run('p-beauty-1', 'Guard Beauty One', 'guard-beauty-one', 'b-1', 'cs-beauty-1', null, 'published', 120, 'row');
    // travel: populated directly
    ins.run('p-travel-1', 'Guard Travel One', 'guard-travel-one', 'b-1', CID.travel, null, 'published', 130, 'row');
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

  /**
   * UNIT AD2 (owner ruling, 2026-09-28) — SUPERSEDED MEASURE, named: the
   * homepage renders EVERY parentless main — an empty one as the sanctioned
   * "Coming soon" FACT tile (never inventory) — so bare href presence no
   * longer measures promotion on that surface. The honest measure (the very
   * one unit-x X4 re-pointed to): the slug's tile rendered in its POPULATED
   * treatment, i.e. the predicate's admission. UNIT AR joined the set: the
   * umbrella main 'fashion' is parentless again, so this suite finally met
   * its first EMPTY MAIN in the slug list.
   */
  const homepagePopulated = (slug: string): boolean => {
    const seg = homeHtml
      .split(/(?=data-state=")/)
      .find((s) => s.startsWith('data-state=') && s.slice(0, s.indexOf('</section>')).includes(`/category/${slug}"`));
    return !!seg && seg.startsWith('data-state="populated"');
  };

  it('CROSS-SURFACE CONSISTENCY: for every category, homepage, nav, footer and sitemap agree on promotion', async () => {
    // RED on the pre-predicate tree (homepage/header/footer advertised the
    // empty fashion/lifestyle while the predicate and sitemap said no); GREEN
    // once all four read the ONE predicate. This is the permanent form of the
    // ruling's item 4. (Homepage measure re-pointed BY NAME per AD2 — see
    // homepagePopulated above.)
    //
    // SUPERSEDED 2026-11-20 (JOB A, owner: "in filter option only 3
    // departments is showing it should show all departments"): the HEADER's
    // expected set is no longer the predicate but the NAVIGATION set — every
    // published, non-parked department (getNavDepartments), including empty
    // ones. The predicate still owns the homepage tile and the sitemap
    // exactly, and the footer remains a BOUNDED subset of the nav set (first
    // 8 departments + an "All departments" link), so it may never advertise a
    // department the nav hides. Carrier for the nav rule:
    // nav-departments.guard.test.ts.
    const promo = await promotableSlugs();
    const { getNavDepartments } = await import('@/lib/category-promotion');
    const navSet = new Set(getNavDepartments().map((d: { slug: string }) => d.slug));
    const sitemap = (await import('@/lib/sitemap-entries')).buildSitemapEntries;
    const paths = (sitemap() as any[]).map((e: any) => new URL(e.url).pathname);
    const mismatches: string[] = [];
    for (const slug of ['fashion', 'lifestyle', 'home', 'beauty', 'travel', 'electronics']) {
      const should = promo.has(slug);
      // Homepage and sitemap are COMPLETE surfaces: they must carry every
      // promotable category and nothing else — agreement in BOTH directions.
      // Header and footer are CURATED subsets (the footer never linked
      // beauty/travel even before this ruling): their contract is the
      // contradiction class that actually occurred — they may never advertise
      // a category the predicate says hide (subset of promotable).
      const inNav = navSet.has(slug);
      const surfaces: Array<[string, boolean, string, boolean]> = [
        ['homepage', homepagePopulated(slug), 'exact', should],
        ['sitemap', paths.includes(`/category/${slug}`), 'exact', should],
        ['header', headerHtml.includes(`/category/${slug}"`), 'exact', inNav],
        ['footer', footerHtml.includes(`/category/${slug}"`), 'subset-of-nav', inNav],
      ];
      for (const [name, state, mode, expected] of surfaces) {
        const violates = mode === 'exact' ? state !== expected : state && !expected;
        if (violates) mismatches.push(`${name}:${slug} renders=${state} expected=${expected} (${mode} surface)`);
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
    // UNIT AD2 measure re-pointed BY NAME: an empty main's FACT tile (the
    // sanctioned Coming-soon treatment) is NOT the defect — the defect is
    // an empty category rendered with the POPULATED treatment (inventory
    // implication), which homepagePopulated catches in both directions.
    const emptyPromoted = ['fashion', 'lifestyle', 'boutique'].filter(
      (s) => !promo.has(s) && homepagePopulated(s),
    );
    expect(
      emptyPromoted.length === 0 ? '' :
      FAIL_PREFIX + ': homepage renders tiles for ' + emptyPromoted.join(', ') +
      ' which hold ZERO live published products (the 2026-09-26 prod defect). ' +
      'The homepage must read the shared promotable predicate, not is_featured alone.',
    ).toBe('');
  });

  // SUPERSEDED 2026-11-20 (JOB A, owner): BOTH atoms below encoded the
  // auto-hide rule the owner has replaced for navigation. They are re-pointed
  // BY NAME to the rule that replaced it: the header advertises EXACTLY the
  // navigation set, the footer advertises only members of that set. An empty
  // department is now legitimately advertised (greyed), and a parked or
  // owner-hidden one is never advertised — which is the drift that matters.
  it('header nav advertises exactly the navigation set (empty departments included)', async () => {
    const { getNavDepartments } = await import('@/lib/category-promotion');
    const navSet = new Set(getNavDepartments().map((d: { slug: string }) => d.slug));
    const wrong = ['fashion', 'lifestyle', 'boutique'].filter(
      (s) => headerHtml.includes('/category/' + s + '"') !== navSet.has(s),
    );
    expect(
      wrong.length === 0 ? '' :
      FAIL_PREFIX + ': header nav disagrees with getNavDepartments() on ' + wrong.join(', ') +
      '. The nav renders every published department and nothing else.',
    ).toBe('');
  });

  it('footer advertises only departments in the navigation set', async () => {
    const { getNavDepartments } = await import('@/lib/category-promotion');
    const navSet = new Set(getNavDepartments().map((d: { slug: string }) => d.slug));
    const emptyPromoted = ['fashion', 'lifestyle', 'boutique'].filter(
      (s) => !navSet.has(s) && footerHtml.includes('/category/' + s + '"'),
    );
    expect(
      emptyPromoted.length === 0 ? '' :
      FAIL_PREFIX + ': footer links ' + emptyPromoted.join(', ') +
      ' which the navigation set does not include (parked or owner-hidden).',
    ).toBe('');
  });

  it('sitemap excludes empty categories (P8, already correct — kept as the reference surface)', async () => {
    const sitemap = (await import('@/lib/sitemap-entries')).buildSitemapEntries;
    const paths = (sitemap() as any[]).map((e: any) => new URL(e.url).pathname);
    // AS-1 RE-POINT BY NAME (supersedes the UNIT W pins above in place):
    // the 15 plan depts are the mains now. travel is a LIVE plan dept and
    // this fixture populates it directly, so /category/travel must be IN —
    // the old "demoted ex-main must be absent" pin is retired BY NAME.
    // fashion is a plan dept but EMPTY here → stays OUT (the predicate —
    // not the plan — decides membership); lifestyle and home PARK at the
    // anchor (storage: never sitemapped); luggage-bags is drift — the row
    // is never resurrected, so there is nothing to emit.
    const bad = ['/category/fashion', '/category/lifestyle', '/category/home', '/category/luggage-bags'].filter((p) => paths.includes(p));
    expect(
      bad.length === 0 ? '' :
      FAIL_PREFIX + ': sitemap emits ' + bad.join(', ') + ' (AS-1: fashion is empty; lifestyle/home park at the anchor; luggage-bags is drift and never resurrected).',
    ).toBe('');
    // the populated plan mains must be IN — the fixture's direct rows
    // (electronics, travel) and its via-child row (beauty, through the
    // guard-skincare child):
    for (const s of ['beauty', 'electronics', 'travel']) expect(paths).toContain('/category/' + s);
    // ...and the via-child content surfaces at its hierarchical URL:
    expect(paths).toContain('/category/beauty/guard-skincare');
    // home-kitchen carries no fixture product (the fixture's home products
    // ride the PARKED home subtree) → empty plan dept stays OUT (membership
    // ⇔ promotable, the AS-1 F pin):
    expect(paths).not.toContain('/category/home-kitchen');
  });

  it('AUTO-REVEAL: publishing the first product into an EMPTY MAIN promotes it on ALL FOUR surfaces at once', async () => {
    // Ruling item 2: the gate is dynamic — no further work by anyone.
    // UNIT W UPDATE (2026-09-28): the old fixture main (fashion) is now a
    // DEMOTED CHILD under the target taxonomy — it can never promote again,
    // and that is correct behavior, not a regression. The contract is
    // re-pinned on an empty ELIGIBLE fixture main: same flip, same surfaces.
    const db = new Database(tmpDbPath);
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, is_featured, sort_order) VALUES ('c-boutique','Guard Boutique','boutique',NULL,1,20)").run();
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order) VALUES ('cs-boutique-new','Guard New Arrivals','new-arrivals','c-boutique',99)").run();
    db.prepare(`INSERT INTO products (id, name, slug, brand_id, category_id, subcategory_id, status, current_price, short_description, created_at)
      VALUES ('p-boutique-1','Guard Boutique One','guard-boutique-one','b-1','cs-boutique-new',NULL,'published',150,'row', datetime('now'))`).run();
    db.close();

    // Re-render every surface against the SAME data (layout again — the real
    // composition path for header/footer).
    const HomePage = (await import('@/app/(public)/page')).default;
    const PublicLayout = (await import('@/app/(public)/layout')).default;
    const h2 = renderToStaticMarkup(await (HomePage as any)());
    const layout2 = renderToStaticMarkup(await (PublicLayout as any)({ children: null }));
    const nav2 = layout2.slice(0, layout2.indexOf('<main'));
    const foot2 = layout2.slice(layout2.indexOf('<footer'));
    const paths2 = ((await import('@/lib/sitemap-entries')).buildSitemapEntries() as any[]).map((e: any) => new URL(e.url).pathname);

    // SUPERSEDED 2026-11-20 (JOB A, owner): the footer is a BOUNDED column
    // (lead links + the first 8 departments + "All departments"), so its atom
    // is re-pointed BY NAME from "must list it" to "lists it only if it is
    // inside that slice; otherwise the /categories link stands in". The other
    // three surfaces still flip together on the first published product.
    const { getNavDepartments } = await import('@/lib/category-promotion');
    const navSlugs = getNavDepartments().map((d: { slug: string }) => d.slug);
    const inDiscoverSlice = navSlugs.slice(0, 8).includes('boutique');
    const surfaces: Array<[string, boolean]> = [
      ['homepage', h2.includes('/category/boutique"')],
      ['header', nav2.includes('/category/boutique"')],
      ['footer', inDiscoverSlice ? foot2.includes('/category/boutique"') : foot2.includes('href="/categories"')],
      ['sitemap', paths2.includes('/category/boutique')],
    ];
    const failed = surfaces.filter(([, ok]) => !ok).map(([name]) => name);
    expect(
      failed.length === 0 ? '' :
      FAIL_PREFIX + ': after the first boutique product was published, these surfaces STILL hide it: ' +
      failed.join(', ') + ' — the auto-reveal contract (UNIT L item 2) requires all four to flip together.',
    ).toBe('');
    // and the child page is emitted too (it now has a live product):
    expect(paths2).toContain('/category/boutique/new-arrivals');
    // ...while the still-empty PARKED fixture main stays out of every surface
    // (JOB A: emptiness no longer hides a department; parking still does):
    expect(h2).not.toContain('/category/lifestyle"');
    expect(nav2).not.toContain('/category/lifestyle"');
    expect(foot2).not.toContain('/category/lifestyle"');
    expect(paths2).not.toContain('/category/lifestyle');
  });

  it('CATEGORY PAGES STAY LIVE: promotion gating does not 404 or de-child empty categories', async () => {
    // Ruling item 3 — an EMPTY category's page still renders its honest empty
    // state. AS-1 RE-POINT BY NAME (supersedes the W/AR pins in place):
    // the old two-seg pin ['sports-fitness-outdoors','lifestyle'] is a FATE
    // KEY now — the CSV's own route claim (/category/sports-fitness-outdoors/
    // lifestyle → sports-lifestyle-fan-gear), so the fate table answers it
    // BEFORE the resolver: one hop to the live plan path, never a 404:
    const CategoryPage = (await import('@/app/(public)/category/[...slug]/page')).default;
    const render = async (slugSegs: string[]): Promise<string> => {
      try {
        const el = await CategoryPage({ params: Promise.resolve({ slug: slugSegs }) } as any);
        return renderToStaticMarkup(el);
      } catch (e: any) {
        return e?.message === 'NOT_FOUND' ? 'NOT_FOUND' : String(e?.message || e);
      }
    };
    expect(await render(['sports-fitness-outdoors', 'lifestyle'])).toBe(
      'Y_PERM:/category/sports-fitness-outdoors/sports-lifestyle-fan-gear',
    );
    // and the LIVE plan path under the same dept keeps the empty state:
    const html = await render(['sports-fitness-outdoors', 'sports-lifestyle-fan-gear']);
    expect(
      html === 'NOT_FOUND' ? 'CATEGORY PAGE 404s: the plan L2 page must stay live with its empty state (UNIT L item 3).' : '',
    ).toBe('');
    // the honest empty state renders (for a SUB it links the parent edit):
    expect(html).toContain('Something good is coming');
    expect(html).toContain('/category/sports-fitness-outdoors');
    // children are not removed — the plan L2's own children render at their
    // FULL hierarchical URLs (AS-1 display law: direct-children tiles at any
    // depth; the wellness-under-lifestyle pin dies with the park):
    expect(html).toContain('/category/sports-fitness-outdoors/sports-lifestyle-fan-gear/sports-bags-equipment-storage');
    expect(html).toContain('/category/sports-fitness-outdoors/sports-lifestyle-fan-gear/team-fan-apparel-accessories');
  });
});
