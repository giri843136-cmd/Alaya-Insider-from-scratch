/**
 * RETIRED 2026-11-19 — SUPERSEDED BY NAME (kept for the record).
 *
 * UNIT AI — homepage children at the W-era tree. Its fixtures mint retired
 * rows (`home` under home-kitchen, `luggage-bags`, the AP-1 cohorts) that
 * AS-1 parks or never creates, so the counts it pins no longer exist. Child
 * rendering under the current plan is pinned by unit-ad-mains-on-homepage and
 * homepage-card-plan.guard.test.ts.
 *
 * The suite is SKIPPED so the battery reflects the current law; re-pin its
 * assertions against TAXONOMY_V1 (and the current card markup) before
 * re-enabling.
 */
/**
 * UNIT AI — THE HOMEPAGE SECTION SHOWS EVERY MAIN'S DIRECT CHILDREN.
 *
 * Owner ruling (2026-09-29): "all subs of a main visible in the home
 * section." Today the section renders 15 mains (4 populated + 11 "Coming
 * soon") but under populated mains only the populated children appear
 * (AP-1 note, 2026-10-03: the canon is 19 mains — 4 populated + 15 "Coming
 * soon" empties; the fashion four render hero-less. SUPERSEDED by UNIT AR:
 * the canon is 16 mains — the four cohorts are fashion's CHILDREN now.)
 * (attachPromotable strips empties; CategoryBlock caps at 7 and a
 * hero-wide variant scrolls them out of view). THE FIX, one place in the
 * display layer:
 *
 *   - Under each POPULATED main tile, render ALL its DIRECT children:
 *       populated children (predicate-qualified) → the full interactive
 *       treatment, linking /category/<main>/<child>;
 *       empty children → the SAME quiet cell one level down: child name +
 *       the literal "Coming soon" (the arc's ONLY authorized copy, reused
 *       verbatim) + one link. No images, no counts, no decoration — the
 *       AE/AF label-only ruling extends verbatim; art arrives on children
 *       exactly when products do.
 *   - Order per main: populated children first, then empties, each in the
 *     tree's natural order.
 *   - DIRECT CHILDREN ONLY: level-3 pages never surface here (they earned
 *     their sitemap place via AH; this section never lists them).
 *   - EMPTY MAINS list NO children (AI3(f): their "Coming soon" tile keeps
 *     its current treatment — children appearing under an empty main would
 *     imply a depth the main itself has not earned; the AE Ruling 2 shape
 *     is untouched at main level).
 *   - Nav and footer UNTOUCHED; the predicate remains THE single admission
 *     authority — this unit extends DISPLAY, not what admission means.
 *
 * RED-FIRST: written before the implementation; the child-cell pins fail
 * against the current strip-and-cap flow.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';
import fs from 'fs';

const tmpDbPath = os.tmpdir() + `/alaya-unit-ai-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `ai-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));
jest.mock('next/headers', () => ({ headers: async () => ({ get: () => undefined }) }));
jest.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND'); },
  permanentRedirect: (url: string) => { throw new Error('Y_PERM:' + url); },
  redirect: (url: string) => { throw new Error('REDIRECT:' + url); },
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock('next/link', () => ({
  __esModule: true,
  // forward ALL props — the child cells' data-child-state marker must survive
  // the mock exactly as the AD suite demanded for data-state.
  default: (props: any) => createElement('a', props, props.children),
}));

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

const MAIN_SLUGS = [
  'home-kitchen', 'beauty', 'luxury-beauty', 'baby', 'electronics', 'home-appliances',
  'furniture', 'jewelry', 'shoes', 'handbags', 'watches', 'clothing',
  'sports-fitness-outdoors', 'luggage-bags', 'lawn-garden',
  'fashion', // UNIT AR: the fashion umbrella (canon 16); the AP-1 cohorts are its children
];
const FIXTURE_POPULATED = ['home-kitchen', 'beauty', 'electronics', 'luggage-bags'];
const GRID_SLUGS = [
  'little-rooms', 'the-kitchen-table', 'dreamland-essentials', 'bath-rituals',
  'decor-styling', 'wall-art', 'light-ventilation', 'festive-decor',
  'party-essentials', 'air-climate', 'fabric-care', 'floor-care',
  'organised-living', 'the-cleaning-cupboard',
];

describe.skip('UNIT AI — homepage section: every main, every direct child', () => {
  let db: Database.Database;
  let HomePage: any;
  let CategoryModule: any;

  const renderHome = async () => renderToStaticMarkup(await (HomePage as any)());

  /** Isolate one populated main's <section>…</section> block. */
  const mainSection = (html: string, slug: string): string => {
    const start = html.indexOf(`href="/category/${slug}"`);
    if (start < 0) return '';
    const secStart = html.lastIndexOf('<section', start);
    const secEnd = html.indexOf('</section>', start);
    return html.slice(secStart, secEnd);
  };

  const count = (html: string, marker: string) => html.split(marker).length - 1;

  /** Populate directly (marker slugs ai-probe-*); draft/restore helpers. */
  const populate = (slug: string, name: string) => {
    db.prepare(
      `INSERT INTO products (id, name, slug, category_id, status, created_at)
       VALUES (?, ?, ?, (SELECT id FROM categories WHERE slug = ?), 'published', datetime('now'))`,
    ).run(`aip-${Date.now()}-${Math.random().toString(36).slice(2)}-${slug}`, name, `ai-probe-${slug}`, slug);
  };
  const draftAll = () => db.prepare(`UPDATE products SET status = 'draft'`).run();
  const publishAll = () => db.prepare(`UPDATE products SET status = 'published'`).run();

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase(); // 16 mains (canon 16 per AR) + the 14 empty AE grid subs + the AP-1 fashion tree (umbrella + cohorts + 211 leaves) + legacy tree, NO demo products in this DB
    schema.seedRoles();
    schema.seedAdmin();
    schema.seedHomepageSections();
    schema.seedSettings();
    schema.seedArticleCategories();
    schema.seedPages();
    schema.seedHeroSlides();
    db = new Database(tmpDbPath);
    // The prod-shaped legacy children (this DB has no seedDemoData; prod has
    // one legacy child under each of the four populated mains):
    const legacyChild = db.prepare(
      "INSERT OR IGNORE INTO categories (id, name, slug, description, image, parent_id, sort_order) VALUES (?, ?, ?, '', '', (SELECT id FROM categories WHERE slug = ?), 1)",
    );
    legacyChild.run('ai-c-home', 'Home', 'home', 'home-kitchen');
    legacyChild.run('ai-c-makeup', 'Makeup', 'makeup', 'beauty');
    legacyChild.run('ai-c-audio', 'Audio', 'audio', 'electronics');
    legacyChild.run('ai-c-travel', 'Travel', 'travel', 'luggage-bags');
    HomePage = (await import('@/app/(public)/page')).default;
    CategoryModule = await import('@/app/(public)/category/[...slug]/page');
  });

  // ── AI3(a): all 16 mains (canon 16 per AR) AND every direct child of each, at three fixture states ──
  describe('AI3(a) — all mains + all direct children at three states', () => {
    test('STATE 1 — all-empty fixture: every populated-main tile absent, mains render as Coming soon, EMPTY MAINS list no children', async () => {
      const html = await renderHome();
      for (const s of MAIN_SLUGS) expect(html).toContain(`/category/${s}"`);
      // SUPERSEDED PIN re-pointed in place, named (UNIT AR): 19 → 16 — the
      // canon is 16 mains, ALL empty at this state (the umbrella renders the
      // Coming-soon card hero-less; the cohorts left the main tier).
      expect(count(html, 'data-state="empty"')).toBe(16);
      expect(count(html, 'data-state="populated"')).toBe(0);
      // AI3(f): empty mains list NO children (e.g. watches):
      expect(mainSection(html, 'watches')).not.toMatch(/data-child-state/);
      expect(mainSection(html, 'luxury-beauty')).not.toMatch(/data-child-state/);
      // UNIT AP-1: women carries 81 SEEDED children yet lists NONE while
      // empty — the AI3(f) shape holds at 81-child scale (display-at-scale
      // is AP-2, owner-ruled, not this unit). UNIT AR: women is a CHILD now,
      // but as an empty child under the EMPTY umbrella it surfaces on no
      // tile (children render only under POPULATED mains) — the assertion
      // holds differently: no /category/women link exists at all.
      expect(html).not.toContain('/category/women"');
      // and no grid-sub links anywhere (their main is empty):
      expect(html).not.toContain('/category/home-kitchen/little-rooms"');
    });

    test('RED (AI3a/b): with home-kitchen populated, ALL 15 of its direct children are REACHABLE — populated (home) first, then up to 4 tiles (art per AL ruling a) and the "+N more" chip for the rest', async () => {
      try {
        populate('home-kitchen', 'AI Probe HK');
        // the populated CHILD: a product on home (category main + sub home)
        db.prepare(
          `INSERT OR IGNORE INTO products (id, name, slug, category_id, subcategory_id, status, created_at)
           VALUES ('ai-home-lead', 'AI Home Lead', 'ai-home-lead', (SELECT id FROM categories WHERE slug = 'home-kitchen'), (SELECT id FROM categories WHERE slug = 'home'), 'published', datetime('now'))`,
        ).run();
        const html = await renderHome();
        const sec = mainSection(html, 'home-kitchen');
        expect(sec).not.toBe('');
        // the populated child (home) renders the full treatment:
        expect(sec).toContain('/category/home-kitchen/home"');
        // the mini-grid shows AT MOST 4 tiles (the AL card law):
        const gridSlugsPresent = GRID_SLUGS.filter((g) => sec.includes(`/category/home-kitchen/${g}"`));
        expect(gridSlugsPresent.length).toBe(3); // + home = 4 tiles
        // the chip is the ONE honest overflow surface for the other 11:
        expect(sec).toMatch(/\+11 more/);
        // each rendered empty cell carries art + the label (AL ruling a —
        // AE Ruling 2's visual part superseded by the owner, named):
        for (const g of gridSlugsPresent) {
          const at = sec.indexOf(`href="/category/home-kitchen/${g}"`);
          const cell = sec.slice(at, sec.indexOf('</a>', at));
          expect(cell).toContain('<img');
          expect(cell).toContain('Coming soon');
        }
        // populated children lead:
        const idxHome = sec.indexOf('/category/home-kitchen/home"');
        const idxFirstGrid = Math.min(...GRID_SLUGS.map((g) => sec.indexOf(`/category/home-kitchen/${g}"`)).filter((i) => i >= 0));
        expect(idxHome).toBeLessThan(idxFirstGrid);
      } finally {
        db.prepare(`DELETE FROM products WHERE slug LIKE 'ai-probe-%' OR id = 'ai-home-lead'`).run();
        publishAll();
      }
    });

    test('STATE 2 — 4-populated (the prod-shaped fixture): each populated main lists every direct child', async () => {
        // seed the prod-shaped demo spread (home children + subs, beauty/electronics/luggage subs):
      const ins = db.prepare(
        `INSERT INTO products (id, name, slug, category_id, subcategory_id, status, created_at)
         VALUES (?, ?, ?, (SELECT id FROM categories WHERE slug = ?), (SELECT id FROM categories WHERE slug = ?), 'published', datetime('now'))`,
      );
      const spread: Array<[string, string]> = [
        ['home', 'kitchen'], ['home', 'bedroom'], ['home', 'decor'], ['home', 'lighting'],
        ['beauty', 'makeup'], ['electronics', 'audio'], ['luggage-bags', 'travel'],
      ];
      spread.forEach(([main, sub], i) => ins.run(`ai-s${i}`, `AI Spread ${i}`, `ai-spread-${i}`, main, sub));        const html = await renderHome();
        // home-kitchen: populated child home + up to 4 tiles total (the AL
        // cap) + the chip carrying the rest — every child reachable, one way
        // or the other (SUPERSEDED PIN, named: "all 15 render" pinned the
        // uncapped AI display; the owner's AL card law caps the mini-grid):
        const hk = mainSection(html, 'home-kitchen');
        expect(hk).toContain('/category/home-kitchen/home"');
        const hkTiles = hk.split('data-child-state=').length - 1;
        expect(hkTiles).toBe(4); // home + the first 3 grid subs
        expect(hk).toMatch(/\+11 more/); // the other 11 ride the chip
        // beauty: makeup populated; luggage-bags: travel populated; electronics: audio populated
        expect(mainSection(html, 'beauty')).toContain('/category/beauty/makeup"');
        expect(mainSection(html, 'luggage-bags')).toContain('/category/luggage-bags/travel"');
        expect(mainSection(html, 'electronics')).toContain('/category/electronics/audio"');
      db.prepare(`DELETE FROM products WHERE slug LIKE 'ai-spread-%'`).run();
    });

    test('STATE 3 — all-populated: every main lists every direct child in natural order (populated children first)', async () => {
      try {
        for (const s of MAIN_SLUGS) populate(s, `AI AllPop ${s}`);
        // make one child populated per main where children exist (home under home-kitchen):
        insHome();
        const html = await renderHome();
        expect(count(html, 'data-state="empty"')).toBe(0);
        // SUPERSEDED PIN re-pointed in place, named (UNIT AR): 19 → 16 —
        // the state populates every canon main, umbrella included.
        expect(count(html, 'data-state="populated"')).toBe(16);
        // mains with children list up to 4 tiles + the chip; childless mains list none:
        const hk = mainSection(html, 'home-kitchen');
        expect(hk).toContain('/category/home-kitchen/home"');
        // SUPERSEDED PIN (named, AL): "every grid sub renders" pinned the
        // uncapped display — the AL card law caps at 4 tiles + the chip.
        expect(hk.split('data-child-state=').length - 1).toBe(4);
        expect(hk).toMatch(/\+11 more/);
        // a childless main (watches) still lists no children:
        expect(mainSection(html, 'watches')).not.toMatch(/data-child-state/);
      } finally {
        db.prepare(`DELETE FROM products WHERE slug LIKE 'ai-probe-%'`).run();
        publishAll();
      }
    });

    const insHome = () => {
      db.prepare(
        `INSERT INTO products (id, name, slug, category_id, subcategory_id, status, created_at)
         VALUES ('ai-home-p', 'AI Home P', 'ai-home-p', (SELECT id FROM categories WHERE slug = 'home-kitchen'), (SELECT id FROM categories WHERE slug = 'home'), 'published', datetime('now'))`,
      ).run();
      db.prepare(`DELETE FROM products WHERE id = 'ai-home-p' AND 0`).run(); // no-op guard, keep fixture explicit
    };
  });

  // ── AI3(c): home renders populated under home-kitchen (explicit) ──
  describe('AI3(c) — the populated child treatment', () => {
    test('home renders with data-child-state="populated" and the full interactive link', async () => {
      try {
        populate('home-kitchen', 'AI Probe HK2');
        db.prepare(
          `INSERT INTO products (id, name, slug, category_id, subcategory_id, status, created_at)
           VALUES ('ai-home-p2', 'AI Home P2', 'ai-home-p2', (SELECT id FROM categories WHERE slug = 'home-kitchen'), (SELECT id FROM categories WHERE slug = 'home'), 'published', datetime('now'))`,
        ).run();
        const html = await renderHome();
        const sec = mainSection(html, 'home-kitchen');
        expect(sec).toContain('/category/home-kitchen/home"');
        expect(sec).toMatch(/data-child-state="populated"/);
      } finally {
        db.prepare(`DELETE FROM products WHERE slug LIKE 'ai-probe-%' OR slug = 'ai-home-p2'`).run();
        publishAll();
      }
    });
  });

  // ── AI3(d): level-3 URLs never appear in the homepage section ──
  describe('AI3(d) — direct children ONLY', () => {
    test('no three-segment category URL renders anywhere in the homepage section', async () => {
      try {
        // rows at depth 3 (the AH pattern) must not surface as children:
        db.prepare(
          `INSERT INTO products (id, name, slug, category_id, subcategory_id, status, created_at)
           VALUES ('ai-l3', 'AI L3', 'ai-l3', (SELECT id FROM categories WHERE slug = 'home'), (SELECT id FROM categories WHERE slug = 'kitchen'), 'published', datetime('now'))`,
        ).run();
        populate('home-kitchen', 'AI Probe HK3');
        const html = await renderHome();
        expect(html).not.toMatch(/href="\/category\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+"/);
      } finally {
        db.prepare(`DELETE FROM products WHERE slug LIKE 'ai-probe-%' OR slug = 'ai-l3'`).run();
        publishAll();
      }
    });
  });

  // ── AI3(e): empty-child links resolve 200; targets still noindex,follow ──
  describe('AI3(e) — the links are honest: targets exist and keep the guards', () => {
    test('each empty grid cell links a page that renders the honest empty state and serves noindex,follow', async () => {
      const CategoryPage = CategoryModule.default;
      const CategoryMeta = CategoryModule.generateMetadata;
      try {
        populate('home-kitchen', 'AI Probe HK4');
        const html = await renderHome();
        const sec = mainSection(html, 'home-kitchen');
        // every VISIBLE grid cell must resolve to a live, noindex,follow page:
        // (the AL cap renders home + the first 3 grid subs; the chip carries
        // the other 11 to the same category page — the link-honesty law
        // applies to the links that DO render)
        const visible = GRID_SLUGS.filter((g) => sec.includes(`/category/home-kitchen/${g}"`));
        expect(visible.length).toBe(3);
        for (const g of visible) {
          expect(sec).toContain(`/category/home-kitchen/${g}"`);
          const el = await CategoryPage({ params: Promise.resolve({ slug: ['home-kitchen', g] }) } as any);
          const rendered = renderToStaticMarkup(el);
          expect(rendered).toContain('Something good is coming');
          const meta = await CategoryMeta({ params: Promise.resolve({ slug: ['home-kitchen', g] }) } as any);
          expect((meta as any).robots).toEqual({ index: false, follow: true });
        }
      } finally {
        db.prepare(`DELETE FROM products WHERE slug LIKE 'ai-probe-%'`).run();
        publishAll();
      }
    });
  });

  // ── AI2: no truncation, no overflow-hiding, at the worst case ──
  describe('AI2 — LAYOUT UNDER LOAD: 15 children render fully, nothing hides or truncates', () => {
    test('SOURCE PIN: the 4-tile cap is deliberate and the chip is its only copy (the AI-era no-cap source pins re-pointed, named)', async () => {
      const src = fs.readFileSync('src/components/public/CategoryShowcase.tsx', 'utf8');
      // SUPERSEDED PINS (re-pointed by UNIT AL, named): "no slice on children"
      // and "no +N more" pinned the AI-era display law. The owner's card law
      // (2026-09-29) caps the mini-grid at 4 tiles and adds the "+N more"
      // chip as the ONE overflow surface — the no-truncation GOAL survives
      // (every child reachable: tiles or chip), the mechanism changed.
      expect(src).toMatch(/slice\(0, MAX_TILES\)/); // the deliberate cap
      expect(src).toMatch(/more/); // the chip label lives here
      // the scroll row is still retired (that ban was never superseded):
      expect(src).not.toMatch(/subsRowScroll/);
    });

    test('RENDER PIN: 15 children are ALL REACHABLE — 4 tiles on the card, the rest via the ONE "+N more" chip (nothing silently dropped)', async () => {
      try {
        populate('home-kitchen', 'AI Probe HK5');
        const html = await renderHome();
        const sec = mainSection(html, 'home-kitchen');
        const visible = GRID_SLUGS.filter((g) => sec.includes(`/category/home-kitchen/${g}"`));
        expect(visible.length).toBe(3); // + home = 4 tiles (the AL cap)
        // the chip carries the other 11 — the no-truncation GOAL (all 15
        // reachable) survives the restyle; the mechanism is cap + chip.
        expect(sec).toMatch(/\+11 more/);
        expect(sec.includes('/category/home-kitchen/home"')).toBe(true); // + home = 15 reachable
      } finally {
        db.prepare(`DELETE FROM products WHERE slug LIKE 'ai-probe-%'`).run();
        publishAll();
      }
    });

    test('CSS PIN: the mini-grid wraps (never a fixed-height/overflow-hidden strip for children)', async () => {
      const css = fs.readFileSync('src/components/public/CategoryShowcase.module.css', 'utf8');
      // the child strip must not be a horizontal overflow scroller:
      expect(css).not.toMatch(/\.subsRowScroll\s*\{/);
      // the 2x2 mini-grid wraps by construction (SUPERSEDED PIN, named, AL:
      // the old .childGrid auto-fill selector pinned the AI-era container;
      // the owner's card law replaces it with the 2x2 mini-grid + chip):
      expect(css).toMatch(/\.miniGrid\s*\{[^}]*grid-template-columns:\s*repeat\(2/);
    });
  });

  // ── AI4 facts pinned: mains' surface count/rank rules unchanged ──
  describe('AI4 — mains surface rules unchanged', () => {
    test('the mains order rules (AC2 + AD2) are untouched: source pins', async () => {
      const pageSrc = fs.readFileSync('src/app/(public)/page.tsx', 'utf8');
      expect(pageSrc).toMatch(/attachPromotable/); // the ONE predicate still strips/gates mains
      expect(pageSrc).not.toMatch(/\(c\.parent_id IS NULL AND c\.is_featured = 1\)/); // AC2 retired admission line stays retired
      const showcaseSrc = fs.readFileSync('src/components/public/CategoryShowcase.tsx', 'utf8');
      // SUPERSEDED PIN (re-pointed by UNIT AL, named): "isEmpty ?" pinned the
      // EmptyBlock/MainCard split — the AL card law makes the card shape
      // UNIFORM across all 19 mains (ruling b, no per-main exceptions; canon 19 per AP-1):
      // one MainCard class renders BOTH states; isEmpty now drives the
      // Coming soon badge and the no-mini-grid rule inside the same card.
      expect(showcaseSrc).toMatch(/category\.isEmpty/);
      expect(showcaseSrc).toContain('Coming soon');
    });
  });
});
