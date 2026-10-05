/**
 * UNIT X — CATEGORY VOCABULARY GUARD (owner rulings, 2026-09-28, post-W).
 *
 * THE OWNER'S FRAME: "resolve only what isn't yet, on the tree W actually
 * built." No renames, no migrations in this unit — W built the vocabulary.
 * X2's ONE choice, pinned by test: "empty mains are indexable, empty subs
 * are noindexed-follow. No new 'noindex empty-category copy' page — the
 * self-noindex subs feature is LEFT as-is. Mains render even empty because
 * they'll promote to live category pages when products land."
 *
 * X5 — THE DEPENDENCY-STALL LINE (in so many words, per the owner): this
 * suite is green against the POST-W COMMITTED tree and asserts W
 * success-path correctness ONLY — not failure-path-operating-correctness —
 * because the full W canary has not run against THIS build yet (prod held
 * x-app-rev b51af12 through every poll since the W push). The W failure
 * modes are first-looked-later; the vocabulary-vs-DEPLOYED precondition
 * therefore reports a diff today (prod serves the legacy 48-category tree)
 * and stays blocked on the deploy stall, not on any code.
 *
 * BORN-GREEN BY DESIGN: X2 ruled the current state correct-as-is, so these
 * are guards (they fail if anyone later breaks: the vocabulary, the
 * demoted-main redirects, the empty-page index regime, or the one
 * hide/reveal/hide predicate). The unit's RED is the deployed-vocabulary
 * precondition — pasted raw in the ledger.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';
import fs from 'fs';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-unit-x-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

jest.mock('uuid', () => ({
  v4: () => `x-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

jest.mock('next/headers', () => ({
  headers: async () => ({ get: () => undefined }),
}));

jest.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND'); },
  permanentRedirect: (url: string) => { throw new Error('Y_PERM:' + url); },
  redirect: (url?: string) => { throw new Error('REDIRECT:' + (url || '')); },
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

jest.mock('next/link', () => ({
  __esModule: true,
  default: (props: any) =>
    createElement('a', { href: props.href, className: props.className }, props.children),
}));

// X1a — THE CANON: the exact 16 top-level categories — W's 15 as committed
// (pasted order, sorts 1..15) + the fashion umbrella main added by UNIT AR
// (owner ruling 2026-10-03, option B, sort 16). SUPERSEDED PINS re-pointed
// by name: "the exact 15" pinned the W-era canon; AP-1's "+ the four fashion
// mains" pinned the 19-main interlude — the AR umbrella demotes the four
// cohorts to fashion's children (canon 16).
const CANON: Array<[string, string]> = [
  ['Home & Kitchen', 'home-kitchen'],
  ['Beauty', 'beauty'],
  ['Luxury Beauty', 'luxury-beauty'],
  ['Baby', 'baby'],
  ['Electronics', 'electronics'],
  ['Home Appliances', 'home-appliances'],
  ['Furniture', 'furniture'],
  ['Jewelry', 'jewelry'],
  ['Shoes', 'shoes'],
  ['Handbags', 'handbags'],
  ['Watches', 'watches'],
  ['Clothing', 'clothing'],
  ['Sports, Fitness & Outdoors', 'sports-fitness-outdoors'],
  ['Luggage & Bags', 'luggage-bags'],
  ['Lawn & Garden', 'lawn-garden'],
  ['Fashion', 'fashion'],
];

// The retired mains, with the parents W demoted them under (X1b).
// SUPERSEDED IN PLACE BY NAME (UNIT AR, owner ruling 2026-10-03, option B):
// fashion is REMOVED from this list — the umbrella migration makes it target
// main #16 again (the defect-#1 correction stands for its era; AR moves
// fashion from this set to CANON, pinned below).
const DEMOTED: Array<[string, string]> = [
  ['home', 'home-kitchen'],
  ['travel', 'luggage-bags'],
  ['lifestyle', 'sports-fitness-outdoors'],
];

// X1b — the legacy two-segment canonical URLs that CEASE to resolve once a
// main is demoted (the resolver requires a parentless main as segment 1).
// These are the "no longer attainable" URLs the owner ordered stated and
// then coded nowhere. Populated-on-prod subset first; the empty-tree ones
// (lifestyle/*) were never sitemapped but resolve-dead all the same.
// SUPERSEDED IN PART, NAMED (UNIT AR): fashion/dresses LEFT this set — the
// umbrella migration puts fashion back on segment 1, so that URL is a live
// canonical page again (pinned as live below, never a redirect).
const DEAD_LEGACY_URLS: Array<[string, string]> = [
  ['home', 'kitchen'],
  ['home', 'bedroom'],
  ['home', 'decor'],
  ['home', 'lighting'],
  ['travel', 'luggage'],
  ['travel', 'travel-accessories'],
  ['lifestyle', 'fitness'],
];

const FIXED_PAGES = [
  '/', '/products', '/categories', '/journal', '/collections', '/brands',
  '/about', '/contact', '/affiliate-disclosure', '/privacy-policy', '/terms',
];

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

describe('UNIT X', () => {
  let db: Database.Database;
  let homeHtml = '';
  let headerHtml = '';
  let footerHtml = '';
  let CategoryPage: any;
  let CategoryMetadata: any;
  let HomePage: any;
  let PublicLayout: any;

  const renderCategory = async (slug: string[]): Promise<string> => {
    try {
      const el = await CategoryPage({ params: Promise.resolve({ slug }) } as any);
      return renderToStaticMarkup(el);
    } catch (e: any) {
      return e?.message === 'NOT_FOUND' ? 'NOT_FOUND' : String(e?.message || e);
    }
  };
  const categoryMeta = async (slug: string[]) =>
    await CategoryMetadata({ params: Promise.resolve({ slug }) } as any);
  const sitemapPaths = async (): Promise<string[]> =>
    ((await import('@/app/sitemap')).default() as any[]).map((e: any) => new URL(e.url).pathname);

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase();
    schema.seedRoles();
    schema.seedAdmin();
    schema.seedHomepageSections();
    schema.seedSettings();
    schema.seedArticleCategories();
    schema.seedPages();
    schema.seedHeroSlides();
    // The prod-shaped legacy tree, immediately converged by W inside the seed:
    (await import('@/lib/seed-demo')).seedDemoData();

    db = new Database(tmpDbPath);
    // X4 fixture constant: luxury-beauty is FEATURED once, here, so the
    // hide/reveal/hide cycle below reflects ONLY product state (the owner's
    // "based on only what carries a published product" — the flag never
    // varies during the cycle; homepage tiles read featured ∩ promotable).
    db.prepare("UPDATE categories SET is_featured = 1 WHERE slug = 'luxury-beauty'").run();

    CategoryPage = (await import('@/app/(public)/category/[...slug]/page')).default;
    CategoryMetadata = (await import('@/app/(public)/category/[...slug]/page')).generateMetadata;
    HomePage = (await import('@/app/(public)/page')).default;
    PublicLayout = (await import('@/app/(public)/layout')).default;

    // STAGE A — zero published products (the owner's X6 scenario).
    db.prepare('DELETE FROM products').run();
    const layout = renderToStaticMarkup(await (PublicLayout as any)({ children: null }));
    headerHtml = layout.slice(0, layout.indexOf('<main'));
    footerHtml = layout.slice(layout.indexOf('<footer'));
    homeHtml = renderToStaticMarkup(await (HomePage as any)());
  });

  // ── X1a: the vocabulary as committed ──────────────────────────────────
  describe('X1a — the pasted W vocabulary exists exactly (name, slug, order)', () => {
    test('the 16 mains, in canon order (the W-15 plus the AR fashion umbrella), with minted slugs and names', () => {
      const rows = db.prepare('SELECT name, slug FROM categories WHERE parent_id IS NULL ORDER BY sort_order').all() as any[];
      expect(rows.map((r) => [r.name, r.slug])).toEqual(CANON);
    });

    test('the THREE retired mains exist as children underneath their replacements; fashion is parentless (AR)', () => {
      const parentSlugOf = (slug: string) => {
        const row = db.prepare(
          'SELECT p.slug AS parent FROM categories c JOIN categories p ON p.id = c.parent_id WHERE c.slug = ?',
        ).get(slug) as any;
        return row?.parent;
      };
      for (const [child, parent] of DEMOTED) expect(parentSlugOf(child)).toBe(parent);
      // UNIT AR (supersession pinned BY NAME): fashion no longer demotes —
      // the umbrella row sits in CANON at sort 16, parentless.
      expect(parentSlugOf('fashion')).toBeUndefined(); // INNER JOIN drops a parentless row — no parent, period
    });

    test('luggage-bags (W-minted) resolves for routing as a real main page', async () => {
      const html = await renderCategory(['luggage-bags']);
      expect(html).not.toBe('NOT_FOUND');
      expect(html).toContain('Luggage &amp; Bags');
    });
  });

  // ── X1b: demoted-main routing — SUPERSEDED IN PART by Unit Y (owner ruling,
  // 2026-09-28: "pay the 301 debt before the tree deploys"). The X ruling
  // accepted the grandchild 404s; Y superseded that ruling with the 57-entry
  // hand-audited 308 map (src/lib/category-redirects.ts) + the three-segment
  // resolver branch. The dead-set pin below therefore now asserts that the
  // legacy URLs answer with Y's PERMANENT redirect — a regression to 404 (Y
  // map removed) or to the legacy tree (map stale) both fail this test.
  describe('X1b — demoted-main routing (Unit Y supersession: the debt is PAID, not accepted)', () => {
    test('/category/<ex-main> answers with Y\'s permanent 308 to its hierarchical form', async () => {
      expect(await renderCategory(['home'])).toBe('Y_PERM:/category/home-kitchen/home');
      expect(await renderCategory(['travel'])).toBe('Y_PERM:/category/luggage-bags/travel');
      // grandchild flat URLs answer with the same 308 (was: REDIRECT into the dead set):
      expect(await renderCategory(['kitchen'])).toBe('Y_PERM:/category/home-kitchen/home/kitchen');
    });

    test('the legacy two-segment canonical URLs resolve ONLY via the Y map (never 404, never a chain)', async () => {
      for (const [main, sub] of DEAD_LEGACY_URLS) {
        const r = await renderCategory([main, sub]);
        expect(r.startsWith('Y_PERM:')).toBe(true);
      }
      // and the TARGETS are live three-segment pages:
      expect(await renderCategory(['home-kitchen', 'home', 'kitchen'])).not.toMatch(/^(NOT_FOUND|Y_PERM|REDIRECT)/);
      expect(await renderCategory(['luggage-bags', 'travel', 'luggage'])).not.toMatch(/^(NOT_FOUND|Y_PERM|REDIRECT)/);
      // UNIT AR (supersession pinned BY NAME): the umbrella URL that came
      // BACK — fashion/dresses left the dead set and serves 200 directly
      // (the row moved with its children back to a main; never a redirect,
      // never a 404):
      const back = await renderCategory(['fashion', 'dresses']);
      expect(back).not.toMatch(/^(NOT_FOUND|Y_PERM|REDIRECT)/);
      expect(back.length).toBeGreaterThan(500);
    });
  });

  // ── X2: the ONE choice, pinned by test ────────────────────────────────
  describe('X2 — empty mains indexable, empty subs noindex,follow (left as-is, guarded)', () => {
    test('an EMPTY MAIN is noindex,follow; the page still renders its honest empty state', async () => {
      // UNIT AD3 (owner ruling, 2026-09-28) SUPERSEDES the X2 rule this test
      // pinned: empty MAINS now serve noindex,follow like empty subs (the
      // index guard is level-uniform, per-level live check). The X1 half is
      // preserved: the page itself stays live with the honest empty state.
      const meta = await categoryMeta(['luxury-beauty']); // empty target main
      expect(meta.robots).toEqual({ index: false, follow: true });
      const html = await renderCategory(['luxury-beauty']);
      expect(html).toContain('Something good is coming'); // the honest empty state
    });

    test('an EMPTY SUB is noindex,follow (the self-noindex feature, untouched)', async () => {
      const meta = await categoryMeta(['beauty', 'makeup']); // empty sub of beauty
      expect(meta.robots).toEqual({ index: false, follow: true });
    });

    test('a POPULATED sub carries no robots restriction', async () => {
      // UNIT Y note: skincare 308s to luxury-beauty now, so the populated-sub
      // probe uses makeup (an unchanged beauty child) instead.
      db.prepare(
        `INSERT INTO products (id, name, slug, category_id, subcategory_id, status, created_at)
         VALUES ('x-p-makeup', 'X Probe Makeup', 'x-probe-makeup',
                 (SELECT id FROM categories WHERE slug = 'beauty'),
                 (SELECT id FROM categories WHERE slug = 'makeup'), 'published', datetime('now'))`,
      ).run();
      const meta = await categoryMeta(['beauty', 'makeup']);
      expect(meta.robots).toBeUndefined();
    });
  });

  // ── X3/X4: one predicate — hide, reveal, hide again ───────────────────
  describe('X4 — one predicate, one place: a category hides, reveals, and hides again on product state alone', () => {
    const surfaces = async () => {
      const layout = renderToStaticMarkup(await (PublicLayout as any)({ children: null }));
      const nav = layout.slice(0, layout.indexOf('<main'));
      const footer = layout.slice(layout.indexOf('<footer'));
      const home = renderToStaticMarkup(await (HomePage as any)());
      const paths = await sitemapPaths();
      // UNIT AD2 (owner ruling, 2026-09-28): the homepage now renders EVERY
      // main — an empty one as the minimal "Coming soon" tile. The X4
      // homepage measure becomes the POPULATED-TILE treatment (the
      // predicate's admission), not bare href presence:
      const seg = home
        .split(/(?=data-state=")/)
        .find((s) => s.startsWith('data-state=') && s.slice(0, s.indexOf('</section>')).includes('/category/luxury-beauty"'));
      return {
        nav: nav.includes('/category/luxury-beauty"'),
        footer: footer.includes('/category/luxury-beauty"'),
        home: !!seg && seg.startsWith('data-state="populated"'),
        sitemap: paths.includes('/category/luxury-beauty'),
      };
    };

    test('HIDDEN while empty (nav, footer, homepage tile and sitemap all exclude)', async () => {
      expect(await surfaces()).toEqual({ nav: false, footer: false, home: false, sitemap: false });
    });

    test('REVEALS when the first published product lands — in ALL FOUR surfaces at once', async () => {
      db.prepare(
        `INSERT INTO products (id, name, slug, category_id, status, created_at)
         VALUES ('x-p-lux', 'X Probe Luxury', 'x-probe-luxury',
                 (SELECT id FROM categories WHERE slug = 'luxury-beauty'), 'published', datetime('now'))`,
      ).run();
      expect(await surfaces()).toEqual({ nav: true, footer: true, home: true, sitemap: true });
    });

    test('HIDES AGAIN when that row is DRAFTED (not deleted — drafted)', async () => {
      db.prepare(`UPDATE products SET status = 'draft' WHERE id = 'x-p-lux'`).run();
      expect(await surfaces()).toEqual({ nav: false, footer: false, home: false, sitemap: false });
    });

    test('REVEALS again when re-published, and HIDES when the row is soft-deleted while published', async () => {
      db.prepare(`UPDATE products SET status = 'published' WHERE id = 'x-p-lux'`).run();
      expect(await surfaces()).toEqual({ nav: true, footer: true, home: true, sitemap: true });
      db.prepare(`UPDATE products SET deleted_at = datetime('now') WHERE id = 'x-p-lux'`).run();
      expect(await surfaces()).toEqual({ nav: false, footer: false, home: false, sitemap: false });
      console.log('X4 REPORT — hide/reveal/hide proven on luxury-beauty across nav + footer + homepage + sitemap with ONE shared predicate; the featured flag was CONSTANT (set once before the cycle).');
    });
  });

  // ── X3/X6: sitemap set-membership (never a number) ────────────────────
  describe('X6 — sitemap set membership: what IS in at zero products, and the three-tree seed truth', () => {
    test('ZERO published products: the sitemap carries the fixed pages + journal only — NO product, NO category entries', async () => {
      // X4 left the probe soft-deleted; clear every product row entirely:
      db.prepare('DELETE FROM products').run();
      const paths = await sitemapPaths();
      expect(paths.filter((p) => p.startsWith('/product/'))).toEqual([]);
      expect(paths.filter((p) => p.startsWith('/category/'))).toEqual([]);
      for (const fixed of FIXED_PAGES) expect(paths).toContain(fixed);
      console.log('X6 REPORT — sitemap at zero published products: ' + paths.length + ' URLs = '
        + FIXED_PAGES.length + ' fixed pages + ' + (paths.length - FIXED_PAGES.length) + ' journal articles (seeded, published). '
        + 'NO category URLs: no main carries a live product, so no tree reveals.');
    });

    test('the THREE-TREE seed truth: products in exactly Home & Kitchen, Beauty and Electronics trees reveal exactly those three — nothing else', async () => {
      // The owner's seed truth: an import distributed over home-kitchen,
      // beauty and electronics ONLY. Every other main stays product-less
      // and must stay out of the sitemap.
      const ins = db.prepare(
        `INSERT INTO products (id, name, slug, category_id, subcategory_id, status, created_at)
         VALUES (?, ?, ?, (SELECT id FROM categories WHERE slug = ?), (SELECT id FROM categories WHERE slug = ?), 'published', datetime('now'))`,
      );
      const rows: Array<[string, string, string]> = [
        // home-kitchen tree (5 kitchen + 1 bedroom + 2 decor + 1 lighting — prod's real spread):
        ['x-a1', 'X A1', 'x-a1', 'home', 'kitchen'],
        ['x-a2', 'X A2', 'x-a2', 'home', 'kitchen'],
        ['x-a3', 'X A3', 'x-a3', 'home', 'kitchen'],
        ['x-a4', 'X A4', 'x-a4', 'home', 'kitchen'],
        ['x-a5', 'X A5', 'x-a5', 'home', 'kitchen'],
        ['x-a6', 'X A6', 'x-a6', 'home', 'bedroom'],
        ['x-a7', 'X A7', 'x-a7', 'home', 'decor'],
        ['x-a8', 'X A8', 'x-a8', 'home', 'decor'],
        ['x-a9', 'X A9', 'x-a9', 'home', 'lighting'],
        // beauty tree (4 skincare):
        ['x-b1', 'X B1', 'x-b1', 'beauty', 'skincare'],
        ['x-b2', 'X B2', 'x-b2', 'beauty', 'skincare'],
        ['x-b3', 'X B3', 'x-b3', 'beauty', 'skincare'],
        ['x-b4', 'X B4', 'x-b4', 'beauty', 'skincare'],
        // electronics tree (3 audio):
        ['x-c1', 'X C1', 'x-c1', 'electronics', 'audio'],
        ['x-c2', 'X C2', 'x-c2', 'electronics', 'audio'],
        ['x-c3', 'X C3', 'x-c3', 'electronics', 'audio'],
      ];
      for (const [id, name, slug, main, sub] of rows) ins.run(id, name, slug, main, sub);

      const paths = await sitemapPaths();
      const catPaths = paths.filter((p) => p.startsWith('/category/'));
      const mainsIn = catPaths.filter((p) => p.split('/').length === 3).map((p) => p.replace('/category/', ''));
      const subsIn = catPaths.filter((p) => p.split('/').length === 4);

      // EXACTLY the three trees, as mains:
      expect(mainsIn.sort()).toEqual(['beauty', 'electronics', 'home-kitchen']);
      // POPULATED SECOND-LEVEL pages. SUPERSEDED PIN (re-pointed by UNIT AH,
      // named): this array pinned the pre-AH two-level boundary — third-level
      // and adopted-parent pages did not emit ("REPORTED to the owner"). The
      // owner's X6 closure ruling (2026-09-29) makes emission depth-independent:
      // a page enters iff it carries a live product per its OWN guard, so
      // luxury-beauty/skincare (products ride subcategory_id=skincare; the
      // page renders 200 and is indexable) now belongs in the sitemap. The
      // main luxury-beauty stays OUT — its page guard (the ONE predicate) is
      // false; emission equals indexability per level, by construction.
      expect(subsIn.sort()).toEqual([
        '/category/electronics/audio',
        '/category/home-kitchen/home',
        '/category/luxury-beauty/skincare',
      ]);
      // The DEPTH-3 class this unit ships (UNIT AH): the populated home-children
      // pages emit at their true three-segment URLs — the boundary the X-era
      // comment reported is closed, not extended.
      const thirdLevelIn = catPaths.filter((p) => p.split('/').length === 5).sort();
      expect(thirdLevelIn).toEqual([
        '/category/home-kitchen/home/bedroom',
        '/category/home-kitchen/home/decor',
        '/category/home-kitchen/home/kitchen',
        '/category/home-kitchen/home/lighting',
      ]);
      // every other main stays OUT (empty = not in the sitemap, by the same predicate):
      for (const hidden of ['luxury-beauty', 'baby', 'home-appliances', 'furniture', 'jewelry', 'shoes',
        'handbags', 'watches', 'clothing', 'sports-fitness-outdoors', 'luggage-bags', 'lawn-garden']) {
        expect(catPaths).not.toContain('/category/' + hidden);
      }
      // products present again:
      expect(paths.filter((p) => p.startsWith('/product/')).length).toBe(16);
      console.log('X6 REPORT (post-UNIT AH) — three-tree truth: ' + paths.length + ' URLs = ' + FIXED_PAGES.length + ' fixed + '
        + (paths.length - FIXED_PAGES.length - catPaths.length - 16) + ' journal + 16 products + ' + catPaths.length
        + ' category URLs (3 mains + 3 second-level pages + 4 third-level pages). The pre-AH depth boundary is '
        + 'CLOSED: emission is depth-independent and reads each level\'s own page guard, so every emitted category '
        + 'page is live and indexable by construction. Count REPORTED, never pinned (X5c ruling).');
    });
  });
});
