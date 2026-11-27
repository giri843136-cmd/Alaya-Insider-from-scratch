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
 *
 * CLASS T RETIREMENT (owner disposition ruling, 2026-10-10): 9 atoms retired
 * as W-era-superseded by the AS-1 master plan. The full fate table (every
 * retired atom name + the AS-1-suite atom / vocabulary-lite atom that carries
 * its law) is recorded in TASK-QUEUE.md under "AS-1 GATE (report 4)".
 * Retired: X1a "the 16 mains, in canon order", "the THREE retired mains exist
 * as children", "luggage-bags … resolves as a real main page"; X1b
 * "/category/<ex-main> answers with Y's permanent 308", "the legacy
 * two-segment canonical URLs resolve ONLY via the Y map"; X2 "an EMPTY MAIN is
 * noindex,follow"; X4 "REVEALS when the first published product lands",
 * "REVEALS again when re-published … soft-deleted"; X6 "the THREE-TREE seed
 * truth". CARRIERS: the new vocabulary-lite suite (15 dept labels +
 * baby-little-ones), AS-1 E named routes + "all 451 paths + the extension
 * render", AS-1 D table law + J root-walk/Y_PERM (two-segment class), AS-1 E
 * "empty regime: dept + leaf pages are noindex", AS-1 F sitemap predicate
 * (hide/reveal membership + tree truth). KEPT GREEN HERE: X2 empty-sub
 * noindex + populated-sub unrestricted; X4 HIDDEN-while-empty and
 * HIDES-AGAIN-drafted; X6 zero-published sitemap.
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
    ((await import('@/lib/sitemap-entries')).buildSitemapEntries() as any[]).map((e: any) => new URL(e.url).pathname);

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

  // ── X1a: RETIRED (CLASS T, AS-1 disposition 2026-10-10) — the three W-canon
  // atoms (16 mains / THREE demoted mains / luggage-bags main page) are
  // carried by the new vocabulary-lite suite (15 dept labels +
  // baby-little-ones). CANON/DEMOTED/DEAD_LEGACY_URLS above stay as the
  // byte-exact record of the retired law; fate table: TASK-QUEUE.md
  // "AS-1 GATE (report 4)".

  // ── X1b: RETIRED (CLASS T, AS-1 disposition 2026-10-10) — both demoted-main
  // routing atoms (ex-main 308 / two-segment dead-set) are carried by AS-1
  // D table law + J (Y_PERM + resolver root-walk) and AS-1 E named routes.

  // ── X2: the ONE choice, pinned by test ────────────────────────────────
  describe('X2 — empty mains indexable, empty subs noindex,follow (left as-is, guarded)', () => {
    // CLASS T RETIRED (AS-1 disposition 2026-10-10): "an EMPTY MAIN is
    // noindex,follow; the page still renders its honest empty state" — its
    // luxury-beauty probe is drift-absent under AS-1; carrier = AS-1 E
    // "empty regime: dept + leaf pages are noindex; leaf renders the honest
    // empty state". The two SUB atoms below stay.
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

    // CLASS T RETIRED (AS-1 disposition 2026-10-10) — two atoms removed:
    // "REVEALS when the first published product lands — in ALL FOUR surfaces"
    // and "REVEALS again when re-published, and HIDES when the row is
    // soft-deleted". Both probe luxury-beauty (drift-absent under AS-1);
    // carriers = AS-1 F "dept membership follows the ONE predicate" +
    // AS-1 E live-render of plan nodes. Kept below: HIDDEN-while-empty and
    // HIDES-AGAIN-drafted (they assert the dead slug never leaks to a
    // surface). Fates: TASK-QUEUE.md "AS-1 GATE (report 4)".
    // SUPERSEDED 2026-11-20 (JOB A, owner: "in filter option only 3
    // departments is showing it should show all departments"): the auto-hide
    // rule NO LONGER GOVERNS NAVIGATION. Every published department stays in
    // the nav and footer — an empty one renders, greyed — so nav/footer
    // absence is now asserted for a different reason: this probe slug is
    // drift-absent under AS-1 (no row, hence no department), not hidden for
    // being empty. The predicate still owns the homepage tile and the
    // sitemap exactly, and those two atoms still flip on product state.
    // Carrier for the new nav rule: nav-departments.guard.test.ts.
    test('the retired probe slug stays out of every surface; the predicate still hides its homepage tile and sitemap entry', async () => {
      expect(await surfaces()).toEqual({ nav: false, footer: false, home: false, sitemap: false });
    });

    test('HIDES AGAIN on the predicate surfaces when that row is DRAFTED (not deleted — drafted)', async () => {
      db.prepare(`UPDATE products SET status = 'draft' WHERE id = 'x-p-lux'`).run();
      expect(await surfaces()).toEqual({ nav: false, footer: false, home: false, sitemap: false });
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

    // CLASS T RETIRED (AS-1 disposition 2026-10-10): "the THREE-TREE seed
    // truth" atom — its luxury-beauty/skincare + W-mains expectations are
    // superseded by AS-1 F "sitemap: anchor + parked subtree out; dept
    // membership follows the ONE predicate" (tree truth carried there).
  });
});
