/**
 * RETIRED 2026-11-19 — SUPERSEDED BY NAME (kept for the record).
 *
 * UNIT AL — the 2026-09-29 card grid. Superseded by the 2026-11-19
 * storefront refresh (new card anatomy) and by the AS-1 plan (15 mains, new
 * child sets). Its live invariants — every main renders, art exists on disk
 * with alt + lazy loading, the 4-tile cap plus one "+N more" chip, no
 * level-3 links, no counts — moved verbatim to
 * homepage-card-plan.guard.test.ts.
 *
 * The suite is SKIPPED so the battery reflects the current law; re-pin its
 * assertions against TAXONOMY_V1 (and the current card markup) before
 * re-enabling.
 */
/**
 * UNIT AL — THE HOMEPAGE CARD GRID (the owner's "UNIT AJ" order, 2026-09-29;
 * recorded as AL because the ledger's AJ name is already taken by the
 * main-image batch of the same date — the AG closing-line-C disambiguation
 * rule: search for the unit under the name it shipped, not the name it was
 * drafted under. Item numbers below keep the owner's AJ numbering).
 *
 * OWNER RULINGS ON RECORD (verbatim intent):
 * (a) art on ALL tiles — mains and subs alike — SUPERSEDING AE Ruling 2's
 *     visual part IN PLACE AND BY NAME ("the Coming soon badge survives on
 *     every empty tile; honesty carries the label, art carries the
 *     aspiration"). The badge is the only copy this unit may show.
 * (b) the card shape is UNIFORM across all 16 mains (canon 16 per UNIT AR, 2026-10-03) — no per-main exceptions.
 * (c) nav/footer untouched.
 *
 * AJ1 THE DESIGN LAW: responsive card grid of mains (1 col mobile / 2 col sm
 * / 3 col lg; 4 only if the rhythm holds at max width), uniform card anatomy
 * top to bottom — hero image (16:10, object-fit cover), the main's name, a
 * 2x2 MINI-GRID of up to 4 children (populated-first), a bottom row with the
 * Explore link. Mini tiles: small image (the child's art) + child name; an
 * EMPTY child = the same mini tile + the "Coming soon" badge (verbatim, the
 * only sanctioned copy). Overflow: >4 children shows the first 4 + ONE chip
 * "+N more" linking the category page (H&K = 4 + "+11 more"). Level-3 pages
 * never surface; populated-first ordering law unchanged; EMPTY mains render
 * hero + name + badge, no mini-grid. Premium execution: house tokens,
 * ~20px radius, hairline border, subtle hover lift, no emoji, no theatrics.
 *
 * AJ2 IMAGE WIRING value-guarded exactly like AF: mains' art at
 * /images/categories/<main-slug>.jpg (ALREADY WIRED by the AJ main-image
 * batch — pinned here, never re-written); children keep their existing
 * paths; COLLISION AUDIT asserted in-suite and reported.
 *
 * RED-FIRST: written against the current full-bleed section blocks (which
 * render ALL children with no cap and no chip, label-only empties). The reds
 * below are exactly the gap between that shape and the owner's card law.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';
import fs from 'fs';

const tmpDbPath = os.tmpdir() + `/alaya-unit-al-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `al-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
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
  // forward ALL props — the card markers (data-state, data-child-state) must
  // survive the mock exactly as the AD/AI suites demanded (the AF-era lesson).
  default: (props: any) => createElement('a', props, props.children),
}));

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

const MAIN_SLUGS = [
  'home-kitchen', 'beauty', 'luxury-beauty', 'baby', 'electronics', 'home-appliances',
  'furniture', 'jewelry', 'shoes', 'handbags', 'watches', 'clothing',
  'sports-fitness-outdoors', 'luggage-bags', 'lawn-garden',
  'fashion', // UNIT AR: the fashion umbrella main (canon 16, hero-less); the four cohorts are its CHILDREN
];
const MAIN_NAMES: Record<string, string> = {
  'home-kitchen': 'Home & Kitchen', 'beauty': 'Beauty', 'luxury-beauty': 'Luxury Beauty',
  'baby': 'Baby', 'electronics': 'Electronics', 'home-appliances': 'Home Appliances',
  'furniture': 'Furniture', 'jewelry': 'Jewelry', 'shoes': 'Shoes', 'handbags': 'Handbags',
  'watches': 'Watches', 'clothing': 'Clothing',
  'sports-fitness-outdoors': 'Sports, Fitness & Outdoors',
  'luggage-bags': 'Luggage & Bags', 'lawn-garden': 'Lawn & Garden',
  'fashion': 'Fashion', // UNIT AR: the W-era label, never rewritten (cohorts are children now)
};
const GRID_SLUGS = [
  'little-rooms', 'the-kitchen-table', 'dreamland-essentials', 'bath-rituals',
  'decor-styling', 'wall-art', 'light-ventilation', 'festive-decor',
  'party-essentials', 'air-climate', 'fabric-care', 'floor-care',
  'organised-living', 'the-cleaning-cupboard',
];
const GRID_NAMES: Record<string, string> = {
  'little-rooms': 'Little Rooms', 'the-kitchen-table': 'The Kitchen Table',
  'dreamland-essentials': 'Dreamland Essentials', 'bath-rituals': 'Bath Rituals',
  'decor-styling': 'Décor & Styling', 'wall-art': 'Wall Art',
  'light-ventilation': 'Light & Ventilation', 'festive-decor': 'Festive Décor',
  'party-essentials': 'Party Essentials', 'air-climate': 'Air & Climate',
  'fabric-care': 'Fabric Care', 'floor-care': 'Floor Care',
  'organised-living': 'Organised Living', 'the-cleaning-cupboard': 'The Cleaning Cupboard',
};
/** React escapes & in rendered attributes — compare against the rendered form. */
const esc = (s: string) => s.replace(/&/g, '&amp;');

describe.skip('UNIT AL — the homepage card grid (owner AJ order, 2026-09-29)', () => {
  let db: Database.Database;
  let HomePage: any;
  let CategoryModule: any;

  const renderHome = async () => renderToStaticMarkup(await (HomePage as any)());

  /** Isolate one main's <section>…</section> card block by its main href. */
  const mainCard = (html: string, slug: string): string => {
    const at = html.indexOf(`href="/category/${slug}"`);
    if (at < 0) return '';
    const secStart = html.lastIndexOf('<section', at);
    const secEnd = html.indexOf('</section>', at);
    return html.slice(secStart, secEnd);
  };

  const count = (html: string, marker: string) => html.split(marker).length - 1;

  const populate = (slug: string, name: string) => {
    // OR IGNORE: probes may collide on slug across tests (a leftover row from
    // an earlier block must not fail a later one — the row is re-usable).
    db.prepare(
      `INSERT OR IGNORE INTO products (id, name, slug, category_id, status, created_at)
       VALUES (?, ?, ?, (SELECT id FROM categories WHERE slug = ?), 'published', datetime('now'))`,
    ).run(`alp-${Date.now()}-${Math.random().toString(36).slice(2)}-${slug}`, name, `al-probe-${slug}`, slug);
  };
  const populateChild = (main: string, sub: string) => {
    db.prepare(
      `INSERT INTO products (id, name, slug, category_id, subcategory_id, status, created_at)
       VALUES ('al-child-${sub}-${Date.now()}', 'AL Child Probe', 'al-probe-child-${sub}',
               (SELECT id FROM categories WHERE slug = ?), (SELECT id FROM categories WHERE slug = ?),
               'published', datetime('now'))`,
    ).run(main, sub);
  };
  const cleanup = () => {
    db.prepare(`DELETE FROM products WHERE slug LIKE 'al-probe-%' OR slug LIKE 'al-probe-child-%'`).run();
  };
  // afterEach (runs even when a test FAILS mid-body): probe rows must never
  // leak into later blocks — a failed expect skips the in-test cleanup, and
  // the leftover row would UNIQUE-crash the next probe (named test-infra fix,
  // before the red claim).
  afterEach(cleanup);

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase(); // 16 mains (canon 16 per UNIT AR: the 15 W mains + the fashion umbrella; the cohorts are its children) + the 14 AE grid subs + the 211 empty fashion children, art wired by the boot chain
    schema.seedRoles();
    schema.seedAdmin();
    schema.seedHomepageSections();
    schema.seedSettings();
    schema.seedArticleCategories();
    schema.seedPages();
    schema.seedHeroSlides();
    db = new Database(tmpDbPath);
    // the prod-shaped legacy children (this DB has no seedDemoData):
    const legacyChild = db.prepare(
      "INSERT OR IGNORE INTO categories (id, name, slug, description, image, parent_id, sort_order) VALUES (?, ?, ?, '', '', (SELECT id FROM categories WHERE slug = ?), 1)",
    );
    legacyChild.run('al-c-home', 'Home', 'home', 'home-kitchen');
    legacyChild.run('al-c-makeup', 'Makeup', 'makeup', 'beauty');
    legacyChild.run('al-c-audio', 'Audio', 'audio', 'electronics');
    legacyChild.run('al-c-travel', 'Travel', 'travel', 'luggage-bags');
    legacyChild.run('al-c-travel-tech', 'Travel Tech', 'travel-tech', 'luggage-bags');
    // UNIT AK settlement (named): this fixture mints the legacy children
    // IMAGELESS after initializeDatabase — the rows the AK wiring (boot step
    // 5b) now fills with the owner-delivered paths. One settling pass before
    // any test reads, so every pin sees the post-AK state the prod DB boots
    // with (the five batch-named children carry their files; travel-tech
    // stays imageless — the boundary child).
    (await import('@/lib/category-taxonomy')).applyCategoryTaxonomy(db);
    HomePage = (await import('@/app/(public)/page')).default;
    CategoryModule = (await import('@/app/(public)/category/[...slug]/page')) as any;
  });

  // ── AJ3(a): all 16 mains render as CARDS — arted cards carry a hero img; the fashion umbrella main carries the hero-less hero + the cohort child tiles ──
  describe('AJ3(a) — every main renders the uniform card; arted cards carry hero art, the fashion umbrella main renders hero-less', () => {
    test('all 16 mains render; each POPULATED arted card carries a hero <img>; the fashion umbrella main renders the hero fallback and carries the four cohort child tiles', async () => {
      // Populate every main so each renders the FULL card anatomy (the card
      // shape is uniform across populated AND empty states — pinned separately
      // below; the empty state renders hero + name + badge, no mini-grid).
      // TEST-SIDE CORRECTION NAMED: the first draft asserted hero imgs against
      // the all-empty fixture, where empty mains render the EmptyBlock shape
      // (no img) — conflating the card shape with the populated/empty
      // distinction. The populate pass is idempotent by slug.
      for (const slug of MAIN_SLUGS) populate(slug, `AL AllPop ${slug}`);
      const html = await renderHome();
      // PIN RE-POINTED BY NAME (UNIT AR, 2026-10-03): the img pin held while
      // every main had art on file. The four AP-1 cohort mains are fashion's
      // CHILDREN since the umbrella migration — their homepage cards no
      // longer exist (they surface as the fashion card's child tiles, pinned
      // below). The umbrella main itself is the ONE hero-less card: its
      // bytes sit on disk (df28f32) but the row is born imageless — the
      // sequel wiring unit records them. Its HERO LINK carries the fallback
      // span (never a broken or empty-src img) while the card legitimately
      // contains cohort tile art (the anatomy pre-existed: this suite's own
      // art-less fallback pin below — nothing is invented).
      const HEROLESS = ['fashion'];
      for (const slug of MAIN_SLUGS) {
        const card = mainCard(html, slug);
        expect(card).not.toBe('');
        if (HEROLESS.includes(slug)) {
          // scope the no-img pin to the HERO link — the child tiles below
          // may carry the cohorts' art (5a-AR wiring):
          const ariaAt = card.indexOf(`aria-label="${MAIN_NAMES[slug]}"`);
          expect(ariaAt).toBeGreaterThanOrEqual(0);
          const hero = card.slice(card.lastIndexOf('<a ', ariaAt), card.indexOf('</a>', ariaAt) + 4);
          expect(hero).not.toMatch(/<img/); // no broken or empty-src img — the fallback span renders
          expect(card).toContain('Explore');
          // the cohorts ride the umbrella card as CHILD tiles with their art:
          for (const cohort of ['men', 'women', 'girls', 'boys']) {
            expect(card).toContain(`href="/category/fashion/${cohort}"`);
            expect(card).toContain(`<img src="/images/categories/${cohort}.jpg"`);
          }
        } else {
          expect(card).toContain(`<img src="/images/categories/${slug}.jpg"`);
        }
      }
      cleanup();
    });

    test('the graceful art-less fallback: a main whose image row is cleared renders NO broken img and keeps name + badge', async () => {
      try {
        db.prepare(`UPDATE categories SET image = '' WHERE slug = 'watches'`).run();
        const html = await renderHome();
        const card = mainCard(html, 'watches');
        expect(card).not.toBe('');
        expect(card).not.toMatch(/<img/); // never a broken or empty-src img
        expect(card).not.toContain('src=""');
        expect(card).toContain('Watches');
        expect(card).toContain('Coming soon'); // the badge survives art-less
      } finally {
        db.prepare(`UPDATE categories SET image = '/images/categories/watches.jpg' WHERE slug = 'watches'`).run();
      }
    });
  });

  // ── AJ1: uniform anatomy + the 2x2 mini-grid + the overflow chip ──
  describe('AJ1 — the uniform card anatomy and the overflow chip', () => {
    test('RED (b): every main card carries hero, name, mini-grid and the Explore bottom row; the shape is uniform (one class)', async () => {
      const html = await renderHome();
      // populate home-kitchen so the card shows its mini-grid:
      populate('home-kitchen', 'AL Probe HK');
      populateChild('home-kitchen', 'home');
      const populatedHtml = await renderHome();
      cleanup();
      for (const slug of MAIN_SLUGS) {
        const card = mainCard(populatedHtml, slug);
        expect(card).toContain('data-state='); // the uniform card marker
        expect(card).toMatch(/class="[^"]*cardHero|href="\/category\//); // hero link present
        expect(card).toContain('Explore'); // the bottom row link
      }
      // uniformity: one card class across all 16 (no per-main variants; canon 16 per UNIT AR)
      const src = fs.readFileSync('src/components/public/CategoryShowcase.tsx', 'utf8');
      expect(src).not.toMatch(/LAYOUTS/); // the per-main variant table is retired (ruling b)
      expect(src).not.toMatch(/layoutIndex/);
    });

    test('RED (AJ1): the mini-grid shows UP TO 4 children; H&K renders exactly 4 + one "+11 more" chip', async () => {
      populate('home-kitchen', 'AL Probe HK2');
      populateChild('home-kitchen', 'home');
      const html = await renderHome();
      const card = mainCard(html, 'home-kitchen');
      // exactly 4 child tiles render (home populated + the first 3 grid subs):
      const childTiles = GRID_SLUGS.filter((g) => card.includes(`href="/category/home-kitchen/${g}"`));
      expect(card.includes('href="/category/home-kitchen/home"')).toBe(true);
      expect(childTiles.length).toBe(3); // + home = 4 visible children
      // the chip: single, exact, links the category page:
      const chips = card.match(/\+\d+ more/g) || [];
      expect(chips).toEqual(['+11 more']);
      expect(card).toMatch(/href="\/category\/home-kitchen"[^>]*>\s*\+11 more/);
      cleanup();
    });

    test('RED (AJ1): a main with ≤4 children renders them all and NO chip; the chip text is the only overflow copy', async () => {
      populate('luggage-bags', 'AL Probe LB');
      populateChild('luggage-bags', 'travel');
      populateChild('luggage-bags', 'travel-tech');
      const html = await renderHome();
      const card = mainCard(html, 'luggage-bags');
      expect(card.includes('href="/category/luggage-bags/travel"')).toBe(true);
      expect(card.includes('href="/category/luggage-bags/travel-tech"')).toBe(true);
      expect(card).not.toMatch(/\+\d+ more/);
      cleanup();
    });

    test('RED (d): populated-first child order — the populated child leads the mini-grid', async () => {
      populate('home-kitchen', 'AL Probe HK3');
      populateChild('home-kitchen', 'home');
      const html = await renderHome();
      const card = mainCard(html, 'home-kitchen');
      const idxHome = card.indexOf('href="/category/home-kitchen/home"');
      // TEST-SIDE CORRECTION NAMED: min over POSITIVE indexes only — a tile
      // capped out of the mini-grid legitimately yields -1 here (it renders
      // as part of the chip, not a link in the card).
      const idxFirstGrid = Math.min(...GRID_SLUGS.map((g) => card.indexOf(`href="/category/home-kitchen/${g}"`)).filter((i) => i >= 0));
      expect(idxHome).toBeGreaterThanOrEqual(0);
      expect(idxHome).toBeLessThan(idxFirstGrid);
      cleanup();
    });

    test('RED (AJ1): an EMPTY main renders hero + name + Coming soon badge and NO mini-grid (watches)', async () => {
      const html = await renderHome();
      const card = mainCard(html, 'watches');
      expect(card).toContain('Watches');
      expect(card).toContain('Coming soon');
      expect(card).not.toMatch(/data-child-state/); // no mini-grid
      expect(card).toContain('Explore'); // the bottom row survives
    });
  });

  // ── AJ3(c): the amended empty-child tile — art + badge ──
  describe('AJ3(c) — empty child = mini tile WITH art + the verbatim badge (AE Ruling 2 visual superseded)', () => {
    test('RED: an empty child renders its image AND the "Coming soon" badge in the same mini tile; no invented copy', async () => {
      populate('home-kitchen', 'AL Probe HK4');
      const html = await renderHome();
      const card = mainCard(html, 'home-kitchen');
      // The card law caps the mini-grid at 4 tiles (home populated + the
      // first 3 empty grid subs); the rest are the chip. TEST-SIDE CORRECTION
      // NAMED: the first draft required ALL 14 grid links in the card —
      // contradicting the cap this same unit pins. The empty-tile SHAPE is
      // asserted on the tiles that render; the cap test owns the overflow.
      const visibleEmptyGrid = GRID_SLUGS.filter((g) => card.includes(`href="/category/home-kitchen/${g}"`));
      expect(visibleEmptyGrid.length).toBe(3);
      for (const g of visibleEmptyGrid) {
        const at = card.indexOf(`href="/category/home-kitchen/${g}"`);
        const tile = card.slice(at, card.indexOf('</a>', at));
        expect(tile).toContain(`<img src="/images/categories/${g}.jpg"`);
        expect(tile).toContain('Coming soon');
        // alt = the exact category name (verbatim; & renders escaped):
        expect(tile).toContain(`alt="${esc(GRID_NAMES[g])}"`);
      }
      cleanup();
    });

    test('an imageless child keeps the graceful tile (fallback block + badge, never a broken img)', async () => {
      // FALSE-GREEN CORRECTION NAMED (UNIT AK BATCH 2): since the batch-1
      // amendment this test probed beauty/makeup but sliced HOME-KITCHEN's
      // card — empty in that fixture state, so the tile lookup returned -1
      // and the slice was vacuous (it asserted nothing). Rewritten against a
      // child that IS imageless today (travel-tech, named by NO batch) with
      // an anti-vacuity guard on the tile lookup:
      populate('luggage-bags', 'AL Probe LB2');
      populateChild('luggage-bags', 'travel-tech');
      const html = await renderHome();
      const card = mainCard(html, 'luggage-bags');
      const at = card.indexOf('href="/category/luggage-bags/travel-tech"');
      expect(at).toBeGreaterThanOrEqual(0); // the tile must actually render
      const tile = card.slice(at, card.indexOf('</a>', at));
      expect(tile).not.toMatch(/<img/);
      expect(tile).not.toContain('src=""');
      // TEST-SIDE CORRECTION (named): this child is POPULATED-imageless (the
      // probe inserts a live product), so the badge does NOT ride it — the
      // badge is the EMPTY tile's copy (the AF flip law; the original makeup
      // probe asserted the same populated shape). What must hold: the
      // fallback block + the name, never a broken img:
      expect(tile).toContain('Travel Tech');
      cleanup();
    });
  });

  // ── AJ3(e)/(g): level-3 absence + alt/loading discipline ──
  describe('AJ3(e)/(g) — level-3 never surfaces; every card image alt = exact name, lazy-loaded', () => {
    test('no three-segment category URL renders anywhere in the homepage section', async () => {
      try {
        populate('home-kitchen', 'AL Probe HK6');
        // INSERT OR IGNORE: an earlier block's leftover row must not fail this one.
        db.prepare(
          `INSERT OR IGNORE INTO products (id, name, slug, category_id, subcategory_id, status, created_at)
           VALUES ('al-l3', 'AL L3', 'al-l3', (SELECT id FROM categories WHERE slug = 'home'), (SELECT id FROM categories WHERE slug = 'kitchen'), 'published', datetime('now'))`,
        ).run();
        const html = await renderHome();
        expect(html).not.toMatch(/href="\/category\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+"/);
      } finally {
        cleanup();
      }
    });

    test('every main hero img: alt = the exact category name, loading="lazy"', async () => {
      const html = await renderHome();
      // PIN RE-POINTED BY NAME (UNIT AR): the alt/lazy pin runs on the
      // ARTED mains (the AJ batch roster); the hero-less fashion umbrella
      // main renders no img at all (pinned in AJ3(a) above).
      const ARTED = MAIN_SLUGS.filter((s) => s !== 'fashion');
      for (const slug of ARTED) {
        const card = mainCard(html, slug);
        const imgAt = card.indexOf('<img');
        expect(imgAt).toBeGreaterThanOrEqual(0);
        const img = card.slice(imgAt, card.indexOf('>', imgAt) + 1);
        // React escapes & as &amp; in rendered attribute strings:
        expect(img).toContain(`alt="${MAIN_NAMES[slug].replace(/&/g, '&amp;')}"`);
        expect(img).toContain('loading="lazy"');
      }
    });

    test('mini-tile images are lazy too, and nothing in the section invents copy beyond the sanctioned badge', async () => {
      populate('home-kitchen', 'AL Probe HK7');
      const html = await renderHome();
      const card = mainCard(html, 'home-kitchen');
      const imgs = card.match(/<img[^>]*>/g) || [];
      // hero + up to 4 tile imgs (the fixture's imageless home tile renders
      // the fallback, so exact counts are fixture-dependent — the LAW is
      // that every img that does render is lazy):
      expect(imgs.length).toBeGreaterThan(3);
      for (const img of imgs) expect(img).toContain('loading="lazy"');
      // the ONLY new copy this unit may show:
      expect(card).not.toMatch(/Discover|Curated|Collection of|Shop now/);
      cleanup();
    });
  });

  // ── AJ2: the collision audit + value-guarded wiring ──
  describe('AJ2 — collision audit + wiring (value-guarded like AF, never overwriting owner rows)', () => {
    test('COLLISION AUDIT: no two categories map to the same public image path; mains and children disjoint — table reported', async () => {
      const rows = db.prepare('SELECT slug, name, parent_id, image FROM categories ORDER BY parent_id, slug').all() as any[];
      const byPath: Record<string, string[]> = {};
      for (const r of rows) {
        if (!r.image) continue;
        (byPath[r.image] = byPath[r.image] || []).push(r.slug);
      }
      const collisions = Object.entries(byPath).filter(([, slugs]) => slugs.length > 1);
      const table = rows.map((r) => ({ slug: r.slug, kind: r.parent_id ? 'child' : 'main', image: r.image || '(none)' }));
      console.log('AL COLLISION AUDIT (fixture tree) —', JSON.stringify({ categories: rows.length, withImages: table.filter((t) => t.image !== '(none)').length, collisions }), '\n' + table.map((t) => `${t.kind.padEnd(5)} ${t.slug.padEnd(26)} ${t.image}`).join('\n'));
      expect(collisions).toEqual([]);
      // main paths vs child paths are disjoint BY SLUG (the path function is injective on slugs):
      const mainSlugs = new Set(rows.filter((r) => !r.parent_id).map((r) => r.slug));
      const childSlugs = rows.filter((r) => r.parent_id).map((r) => r.slug);
      for (const c of childSlugs) expect(mainSlugs.has(c)).toBe(false);
    });

    test('WIRING: every arted main image = its exact path (the AJ batch wiring, pinned not re-written); the umbrella row stays imageless; the cohorts keep their hero wiring; children keep their existing paths', async () => {
      // PIN RE-POINTED BY NAME (UNIT AR): the wiring pin scopes to the
      // ARTED mains (the 15 originals — fashion excluded; the cohorts are
      // children now and pin their own wiring below).
      const ARTED = MAIN_SLUGS.filter((s) => s !== 'fashion');
      for (const slug of ARTED) {
        const r = db.prepare('SELECT image, image_source FROM categories WHERE slug = ?').get(slug) as any;
        expect(r.image).toBe(`/images/categories/${slug}.jpg`);
        expect(r.image_source).toBe('owner-generated');
      }
      // UNIT AR §4 (5a-AR): the four cohorts — fashion's CHILDREN since the
      // umbrella migration — keep the EXACT value-guarded hero wiring they
      // had as main rows (owner bytes at 78fa637, provenance ensured):
      for (const slug of ['men', 'women', 'girls', 'boys']) {
        const r = db.prepare('SELECT image, image_source FROM categories WHERE slug = ?').get(slug) as any;
        expect(r.image).toBe(`/images/categories/${slug}.jpg`);
        expect(r.image_source).toBe('owner-generated');
      }
      // UNIT AR: the fashion umbrella row is born IMAGELESS — the boot
      // writes NO path for it (the owner's bytes ride the repo since
      // df28f32; the RECORD is the sequel wiring unit's — bytes before
      // records). The one field that fills is the AM close's own stamp
      // (AM_RECORD carries fashion — provenance without a path):
      {
        const r = db.prepare('SELECT image, image_source FROM categories WHERE slug = ?').get('fashion') as any;
        expect(r.image).toBe('');
        expect(r.image_source).toBe('owner-generated');
      }
      for (const g of GRID_SLUGS) {
        const r = db.prepare('SELECT image FROM categories WHERE slug = ?').get(g) as any;
        expect(r.image).toBe(`/images/categories/${g}.jpg`);
      }
      // PIN RE-POINTED BY NAME (UNIT AK): "the legacy child home stays
      // imageless" pinned the pre-AK rule; the owner's legacy-child art batch
      // (2026-09-30) sanctions the three POPULATED legacy children — home now
      // carries its exact delivered file + owner-generated provenance. The
      // AF no-backfill boundary SURVIVES everywhere else: makeup (a populated
      // child NOT in the owner's batch) stays imageless, pinned.
      const home = db.prepare('SELECT image, image_source FROM categories WHERE slug = ?').get('home') as any;
      expect(home.image).toBe('/images/categories/home.jpg'); // AK-wired, value-guarded
      expect(home.image_source).toBe('owner-generated');
      // PIN RE-POINTED BY NAME (UNIT AK BATCH 2): makeup is NAMED by the
      // art-for-every-child ruling (with smart-home); the no-backfill
      // boundary lives on children named by NO batch — travel-tech:
      const makeup = db.prepare('SELECT image FROM categories WHERE slug = ?').get('makeup') as any;
      expect(makeup.image).toBe('/images/categories/makeup.jpg'); // batch-2 wired, value-guarded
      const travelTech = db.prepare('SELECT image FROM categories WHERE slug = ?').get('travel-tech') as any;
      expect(travelTech.image).toBe(''); // NOT named by any batch — no backfill
      // the files exist on disk (the owner's batch rides the repo); the
      // five AR uploads ride too — 78fa637 (the four cohort heroes) and
      // df28f32 (the umbrella hero): bytes before records. The FILES all
      // exist while the umbrella ROW alone stays imageless:
      for (const slug of ARTED) {
        expect(fs.existsSync(`public/images/categories/${slug}.jpg`)).toBe(true);
      }
      for (const slug of ['men', 'women', 'girls', 'boys', 'fashion']) {
        expect(fs.existsSync(`public/images/categories/${slug}.jpg`)).toBe(true);
      }
    });

    test('IDEMPOTENT + OWNER-SAFE: a second boot pass touches nothing; an owner-set image is never overwritten', async () => {
      const { applyCategoryTaxonomy } = await import('@/lib/category-taxonomy');
      const before = db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all();
      applyCategoryTaxonomy(db);
      expect(db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all()).toEqual(before);
      db.prepare(`UPDATE categories SET image = '/images/categories/owner-custom.jpg' WHERE slug = 'watches'`).run();
      applyCategoryTaxonomy(db);
      const w = db.prepare('SELECT image FROM categories WHERE slug = ?').get('watches') as any;
      expect(w.image).toBe('/images/categories/owner-custom.jpg'); // never clobbered
      db.prepare(`UPDATE categories SET image = '/images/categories/watches.jpg' WHERE slug = 'watches'`).run();
    });
  });

  // ── AJ1: the responsive law + premium execution (source/CSS pins) ──
  describe('AJ1 — responsive card grid + house-token premium execution', () => {
    test('CSS: 1 col mobile / 2 col sm / 3 col lg; 16:10 hero; wrap-by-construction mini-grid; no scroll hiding', async () => {
      const css = fs.readFileSync('src/components/public/CategoryShowcase.module.css', 'utf8');
      expect(css).toMatch(/\.cardGrid\s*\{[^}]*grid-template-columns:\s*1fr/);
      expect(css).toMatch(/@media\s*\(min-width:\s*640px\)[\s\S]*?\.cardGrid\s*\{[^}]*repeat\(2/);
      expect(css).toMatch(/@media\s*\(min-width:\s*1024px\)[\s\S]*?\.cardGrid\s*\{[^}]*repeat\(3/);
      expect(css).toMatch(/\.cardHero\s*\{[^}]*aspect-ratio:\s*16\s*\/\s*10/);
      expect(css).toMatch(/\.cardHero img\s*\{[^}]*object-fit:\s*cover/);
      expect(css).toMatch(/\.miniGrid\s*\{[^}]*repeat\(2/); // the 2x2 mini-grid
      // nothing may hide children in a scroll/overflow container (the AI2 ban):
      expect(css).not.toMatch(/\.subsRowScroll\s*\{/);
      expect(css).not.toMatch(/overflow-x:\s*(auto|scroll)/);
    });

    test('CSS: house tokens — the ~20px radius token, hairline border, subtle hover lift + shadow', async () => {
      const globals = fs.readFileSync('src/app/globals.css', 'utf8');
      expect(globals).toMatch(/--radius-xl:\s*20px/); // the house token this unit adds
      const css = fs.readFileSync('src/components/public/CategoryShowcase.module.css', 'utf8');
      // the fallback-value form var(--radius-xl, 20px) matches:
      expect(css).toMatch(/\.mainCard\s*\{[^}]*border-radius:\s*var\(--radius-xl/);
      expect(css).toMatch(/\.mainCard\s*\{[^}]*border:\s*1px solid/);
      expect(css).toMatch(/\.mainCard:hover[\s\S]{0,200}transform:\s*translateY\(-\d+px\)/);
      expect(css).toMatch(/\.mainCard:hover[\s\S]{0,200}box-shadow/);
    });
  });

  // ── the display layer never touches admission (standing rule) ──
  describe('the predicate stays THE sole admission authority', () => {
    test('admission + ordering rules unchanged: the page still reads attachPromotable; empty mains keep the Coming soon fact', async () => {
      const pageSrc = fs.readFileSync('src/app/(public)/page.tsx', 'utf8');
      expect(pageSrc).toMatch(/attachPromotable|promotableSet/);
      expect(pageSrc).not.toMatch(/\(c\.parent_id IS NULL AND c\.is_featured = 1\)/); // AC2's retired admission line
      const src = fs.readFileSync('src/components/public/CategoryShowcase.tsx', 'utf8');
      expect(src).toMatch(/isEmpty/); // the empty-main fact still drives badge + no mini-grid
      // an EMPTY main is never rendered with a mini-grid even if children exist in data:
      const html = await renderHome();
      for (const slug of MAIN_SLUGS) {
        const card = mainCard(html, slug);
        if (card.includes('data-state="empty"')) expect(card).not.toMatch(/data-child-state/);
      }
    });

    test('REPORT: overflow math per main in the fixture tree (printed, not pinned)', async () => {
      const rows = db.prepare('SELECT id, slug, parent_id FROM categories').all() as any[];
      const kidsOf = (id: string) => rows.filter((r) => r.parent_id === id);
      const report = MAIN_SLUGS.map((slug) => {
        const main = rows.find((r) => r.slug === slug)!;
        const kids = kidsOf(main.id);
        const visible = Math.min(kids.length, 4);
        return { main: slug, children: kids.length, visible, chip: kids.length > 4 ? `+${kids.length - 4} more` : '—' };
      });
      console.log('AL OVERFLOW MATH (fixture tree) —\n' + report.map((r) => `${r.main.padEnd(26)} children=${String(r.children).padStart(2)} visible=${r.visible} chip=${r.chip}`).join('\n'));
      // SUPERSEDED PIN re-pointed in place, named (UNIT AR): 19 → 16 — the
      // report walks the full canon; the umbrella prints its 4 cohort
      // children (44/81/34/31 leaves underneath) and the cohorts are no
      // longer mains at all.
      expect(report).toHaveLength(16);
    });
  });
});
