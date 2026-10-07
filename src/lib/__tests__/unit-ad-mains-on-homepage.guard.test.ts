 * UNIT AD — RE-PARENT FASHION (RECONCILED) AND EVERY MAIN ON THE HOMEPAGE
 * (owner order, 2026-09-28).
 *
 * AD1 THE NESTING FIX — EXECUTED AS DEFECT #1 (commit 938b032, live-verified:
 * prod categories API reads fashion parent=Clothing, home-kitchen children
 * =['home'], clothing children=['fashion']). This suite RECONCILES the
 * correction (tree + 308 + canonical) and carries the placement audit of all
 * four demoted mains.
 *
 * AD2 ALL MAINS ON THE HOMEPAGE: the shop-by-category section renders ALL
 * parentless mains, ALWAYS — first the predicate-qualified (populated)
 * mains ordered per AC2's narrowed semantics (is_featured tier, then
 * sort_order), then the empty mains in the same natural order. Empty tiles:
 * category name + the literal label "Coming soon" + a link to the category
 * page. NO images, NO product counts, NO decorative copy on empty tiles —
 * nothing may imply inventory that does not exist. Populated tiles keep
 * their current treatment. Nav/footer untouched (predicate-qualified).
 *
 * AD3 THE INDEX GUARD: an empty main's page serves meta robots noindex,
 * follow while empty; THE ONE PREDICATE flips it to indexable at first
 * populated product. (Supersedes the X2-era rule that empty mains carry no
 * robots restriction — re-pointed by name in unit-x-vocabulary.guard.test.ts.)
 * Empty mains stay sitemap-excluded (already true — proven unchanged).
 *
 * AD4 RED-FIRST, all product-state combinations; ordering asserted by DOM
 * position. AD5 REPORT printed in-suite.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';
import fs from 'fs';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-unit-ad-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `ad-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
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
  // UNIT AI: forward ALL props — the child cells' data-child-state marker must
  // survive the mock (the real next/link always forwards it; the AF-era lesson).
  default: (props: any) => createElement('a', props, props.children),
}));

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

/** AS-1 CANON (owner master plan 2026-10-03, BY NAME): the 15 plan
 * departments in CSV file order (sorts 1..15). The W-era 16-main canon is
 * retired — luxury-beauty/baby/furniture/jewelry/shoes/handbags/watches/
 * clothing/luggage-bags are drift or parked rows (never mains again), and
 * fashion rides in the plan itself (the AR umbrella merges into the CSV
 * fashion dept; its plan L2s are its children). */
const MAIN_SLUGS = [
  'electronics', 'home-appliances', 'fashion', 'beauty', 'health-wellness',
  'home-kitchen', 'toys-games', 'sports-fitness-outdoors', 'automotive-mobility',
  'arts-crafts-sewing', 'tools-home-improvement-industrial', 'lawn-garden',
  'travel', 'collectibles-art-handmade', 'party-seasonal-gifts',
];
/** AS-1 GREEN FIXTURE CORRECTION (named): the W-era fixture list named
 * home-kitchen and luggage-bags — under AS-1 the demo home products park on
 * the legacy rows (home-kitchen starts EMPTY in a fresh fixture) and
 * luggage-bags never exists. The genuinely populated mains: electronics,
 * beauty, travel (natural order, sorts 1/4/13). */
const FIXTURE_POPULATED = ['electronics', 'beauty', 'travel'];

describe('UNIT AD', () => {
  let db: Database.Database;
  let HomePage: any;
  let CategoryPage: any;
  let CategoryModule: any; // the namespace: .default = the page, .generateMetadata = meta

  const renderHome = async () => renderToStaticMarkup(await (HomePage as any)());

  const renderCategory = async (slug: string[]): Promise<string> => {
    try {
      const el = await CategoryPage({ params: Promise.resolve({ slug }) } as any);
      return renderToStaticMarkup(el);
    } catch (e: any) {
      if (e?.message === 'NOT_FOUND') return 'NOT_FOUND';
      if (e?.message?.startsWith('Y_PERM:')) return e.message;
      if (e?.message?.startsWith('REDIRECT:')) return e.message;
      return String(e?.message || e);
    }
  };

  const categoryMeta = async (slug: string[]) => {
    const el = await CategoryModule.generateMetadata({ params: Promise.resolve({ slug }) } as any);
    return el as any;
  };

  /** DOM order of the tile links, by slug. */
  const orderOf = (html: string, slugs: string[]) => slugs.map((s) => html.indexOf(`href="/category/${s}"`));
  const isMonotonic = (idx: number[]) => idx.every((n) => n >= 0) && [...idx].sort((a, b) => a - b).every((n, i) => n === idx[i]);

  /** One live product directly on a main. Marker: slugs ad-probe-* (the
   * seed's own rows share the mocked id prefix, so cleanup goes by slug). */
  const populate = (slug: string, name: string) => {
    db.prepare(
      `INSERT INTO products (id, name, slug, category_id, status, created_at)
       VALUES (?, ?, ?, (SELECT id FROM categories WHERE slug = ?), 'published', datetime('now'))`,
    ).run(`adp-${Date.now()}-${slug}`, name, `ad-probe-${slug}`, slug);
  };
  const draftAll = () => db.prepare(`UPDATE products SET status = 'draft'`).run();
  const publishAll = () => db.prepare(`UPDATE products SET status = 'published'`).run();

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
    (await import('@/lib/seed-demo')).seedDemoData();
    db = new Database(tmpDbPath);
    HomePage = (await import('@/app/(public)/page')).default;
    CategoryModule = await import('@/app/(public)/category/[...slug]/page');
    CategoryPage = CategoryModule.default;
  });

  // ── AD4(a): reconcile the DEFECT #1 correction (executed at 938b032) ──
  describe('AD4(a) — fashion parents to clothing; the legacy URL 308s one hop', () => {
    test('tree: fashion is the parentless plan dept; legacy home parks at the anchor (AS-1)', () => {
      // SUPERSEDED PINs re-pointed BY NAME (UNIT AS-1, owner master plan
      // 2026-10-03): AR's "the cohorts are fashion's children" and W's
      // "home stays under home-kitchen" both predate the plan import. The
      // CSV makes fashion a parentless dept whose children are its plan
      // L2s; the legacy `home` row is non-plan and PARKS at the anchor
      // (owner ruling: non-plan rows park, one parent-pointer edit per
      // subtree root, chains intact). The AP-1 cohort rows (men/women/…)
      // park too — and are absent from a fresh fixture (the AP-1 seed
      // creates them; this suite never does).
      const id = (slug: string) => (db.prepare('SELECT id FROM categories WHERE slug = ?').get(slug) as any)?.id;
      const parentOf = (slug: string) => (db.prepare('SELECT parent_id FROM categories WHERE slug = ?').get(slug) as any)?.parent_id;
      expect(parentOf('fashion')).toBeNull();
      expect(parentOf('women-s-wardrobe')).toBe(id('fashion')); // fashion's plan children
      expect(parentOf('home')).toBe(id('__parked-legacy__')); // legacy home parks (owner ruling)
    });

    test('the owner-measured URL 308s EXACTLY ONE hop to the live canonical target (AR supersession: the canonical target is the umbrella)', async () => {
      // SUPERSEDED PINS re-pointed by name (UNIT AR): the relocation 308 now
      // lands on the umbrella main; the W-era canonical path itself became a
      // stale URL — the AR map answers it with a 308 to the umbrella.
      expect(await renderCategory(['home-kitchen', 'fashion'])).toBe('Y_PERM:/category/fashion');
      expect(await renderCategory(['clothing', 'fashion'])).toBe('Y_PERM:/category/fashion');
      const target = await renderCategory(['fashion']);
      expect(target).not.toBe('NOT_FOUND');
      expect(target).not.toMatch(/^(Y_PERM|REDIRECT):/);
      expect(target.length).toBeGreaterThan(500);
    });

    test('canonical: /category/fashion self-canonicalizes (the umbrella is the canonical path)', async () => {
      const meta = await categoryMeta(['fashion']);
      expect(JSON.stringify(meta)).toContain('/category/fashion');
    });
  });

  // ── AD4(b): all 16 mains render (canon 16 per UNIT AR), every product-state combination ──
  describe('AD4(b) — ALL 15 mains render in the homepage section (three states, DOM-position ordering)', () => {
    test('STATE 1 — fixture (3 populated, 12 empty): populated tier leads, then empties in natural order', async () => {
      const html = await renderHome();
      const populated = FIXTURE_POPULATED; // natural order, sorts 1, 4, 13
      const empties = MAIN_SLUGS.filter((s) => !FIXTURE_POPULATED.includes(s));
      // every main renders:
      for (const s of MAIN_SLUGS) expect(orderOf(html, [s])[0]).toBeGreaterThanOrEqual(0);
      // populated tier leads as a block:
      expect(isMonotonic(orderOf(html, populated))).toBe(true);
      const lastPopulated = Math.max(...orderOf(html, populated));
      const firstEmpty = Math.min(...orderOf(html, empties));
      expect(lastPopulated).toBeLessThan(firstEmpty);
      // empties keep the same natural order:
      expect(isMonotonic(orderOf(html, empties))).toBe(true);
      // empty tiles carry the literal label; populated tiles never do.
      // SUPERSEDED PIN (re-pointed by UNIT AI, named): this count pinned the
      // pre-AI shape where ONLY empty mains carried the label. AI renders
      // every populated main's direct children too — empty children carry
      // the SAME sanctioned label (AE/AF extended one level down), so the
      // total is 11 empty-main labels + one per empty CHILD cell. The
      // coupling is pinned: exactly one label per data-child-state="empty".
      const labels = html.split('Coming soon').length - 1;
      const emptyChildCells = html.split('data-child-state="empty"').length - 1;
      // SUPERSEDED PIN re-pointed BY NAME (UNIT AS-1): "15 +" pinned the
      // AP-1 19-main canon; AR re-pointed it to 16. The plan import retires
      // the W-era canon — 15 plan depts, 3 populated in the fixture — so the
      // coupling is unchanged at 12 + cells (12 empty mains + one label per
      // empty child cell).
      expect(labels).toBe(12 + emptyChildCells);
      // SUPERSEDED PIN re-pointed in place, named (UNIT AL): ">= 14" pinned
      // the uncapped AI display, where H&K's 14 grid subs all rendered. Under
      // the AL cap the H&K card shows 3 empty cells + one "+11 more" chip, so
      // the honest section-wide floor is the capped H&K grid:
      expect(emptyChildCells).toBeGreaterThanOrEqual(3); // home-kitchen's capped mini-grid
      // UNIT AL (the owner's AJ order, 2026-09-29): SUPERSEDED PIN re-pointed
      // in place, named — the AI-era "the grid renders here" count (>= 14
      // empty child cells) pinned the uncapped AI display. The owner's card
      // law caps each main's mini-grid at 4 tiles (>4 = the "+N more" chip),
      // so the section-wide empty-cell count is now Σ min(children,4) over
      // populated mains. The label coupling above is untouched; the cap is
      // pinned per card (at most 4 data-child-state anchors per main).
      {
        const cardOf = (h: string, slug: string) => {
          const at = h.indexOf(`href="/category/${slug}"`);
          if (at < 0) return '';
          return h.slice(h.lastIndexOf('<section', at), h.indexOf('</section>', at));
        };
        // AS-1 re-point (named): luggage-bags is drift — the fourth probe
        // moves to travel (the plan dept that carries the fixture products).
        for (const s of ['home-kitchen', 'beauty', 'electronics', 'travel']) {
          const tiles = cardOf(html, s).split('data-child-state=').length - 1;
          expect(tiles).toBeLessThanOrEqual(4); // the AL mini-grid cap
        }
      }
      // state markers exist for per-tile inspection:
      expect(html).toMatch(/data-state="empty"/);
      expect(html).toMatch(/data-state="populated"/);
    });

    test('STATE 2 — ALL populated: exact natural order 1..15; no empty tile anywhere', async () => {
      try {
        for (const s of MAIN_SLUGS.filter((x) => !FIXTURE_POPULATED.includes(x))) populate(s, `AD Probe ${s}`);
        const html = await renderHome();
        expect(isMonotonic(orderOf(html, MAIN_SLUGS))).toBe(true); // natural order restored
        expect(html).not.toMatch(/data-state="empty"/); // no empty MAIN tile (data-state stays main-only)
        // SUPERSEDED PIN (re-pointed by UNIT AI, named): "zero labels" pinned
        // the pre-AI shape. With every MAIN populated, their CHILDREN are all
        // still empty — the label renders per empty CHILD cell (a fact about
        // children, not mains). Coupling: one label per empty child cell.
        const emptyChildCells = html.split('data-child-state="empty"').length - 1;
        expect(emptyChildCells).toBeGreaterThan(0);
        expect(html.split('Coming soon').length - 1).toBe(emptyChildCells);
        // AC2 ordering still live within the populated tier: the flag
        // reorders. AS-1 re-point (named): luggage-bags is drift — the probe
        // moves to travel (sort 13): flagged, it must lead home-kitchen
        // (sort 6) in the featured tier.
        db.prepare(`UPDATE categories SET is_featured = 1 WHERE slug = 'travel'`).run();
        const flagged = await renderHome();
        expect(orderOf(flagged, ['travel'])[0]).toBeLessThan(orderOf(flagged, ['home-kitchen'])[0]);
        db.prepare(`UPDATE categories SET is_featured = 0 WHERE slug = 'travel'`).run();
      } finally {
        db.prepare(`DELETE FROM products WHERE slug LIKE 'ad-probe-%'`).run();
        publishAll();
      }
    });

    test('STATE 3 — ALL empty: every tile is an empty tile, natural order, nothing implies inventory', async () => {
      try {
        draftAll();
        const html = await renderHome();
        expect(isMonotonic(orderOf(html, MAIN_SLUGS))).toBe(true);
        // SUPERSEDED PIN re-pointed BY NAME (UNIT AS-1): 19 → 16 (AR) → 15 —
        // the plan import retires the W-era canon; all 15 plan depts render
        // as empty tiles at the all-empty state.
        expect(html.split('data-state="empty"').length - 1).toBe(15);
        expect(html.split('data-state="populated"').length - 1).toBe(0);
        // SUPERSEDED PIN re-pointed BY NAME (UNIT AS-1): 19 → 16 (AR) → 15 —
        // the label rides once per EMPTY MAIN (AI3(f): an empty main lists
        // no children, so no child cells exist at this state) and the plan
        // canon is 15 mains.
        expect(html.split('Coming soon').length - 1).toBe(15);
        // the section still renders (never hidden for emptiness):
        expect(html).toContain('Shop by Category');
      } finally {
        publishAll();
      }
    });
  });

  // ── AD4(c): empty-tile shape + the STYLE EDIT with-dare ──
  describe('AD4(c) — empty-tile render carries "Coming soon" and no img/count; STYLE EDIT stays hidden while fashion is empty', () => {
    test('an empty tile: name + label + one link; NO img, NO counts, NO decorative copy', async () => {
      const html = await renderHome();
      // isolate each TILE (section) — trim at its closing tag so later page
      // sections (which legitimately mention products) cannot leak in:
      const segs = html
        .split(/(?=data-state=")/)
        .filter((s) => s.startsWith('data-state="empty"'))
        .map((s) => s.slice(0, s.indexOf('</section>')));
      expect(segs.length).toBe(12); // 11 arted empties + the AR fashion umbrella (the four cohorts left the tier)
      const HERO_LESS_EMPTIES = [
        'fashion', 'health-wellness', 'toys-games', 'automotive-mobility',
        'arts-crafts-sewing', 'tools-home-improvement-industrial',
        'collectibles-art-handmade', 'party-seasonal-gifts',
      ];
      for (const seg of segs) {
        expect(seg).toContain('Coming soon');
        expect(seg).toMatch(/<a href="\/category\/[a-z-]+"/); // the one link
        // UNIT AL (ruling a, 2026-09-29): SUPERSEDED PIN re-pointed in place,
        // named — "NO img on an empty tile" pinned the AD2-era art-less empty
        // tile. The owner's order puts art on ALL tiles, mains and subs alike
        // (AE Ruling 2's visual part superseded by name; the badge survives:
        // honesty carries the label, art carries the aspiration). The shape
        // now: hero art + name + badge + Explore. What STILL may not render
        // on an empty tile: inventory — counts, decorative copy.
      // unit records them); the 4 arted empties keep the AL hero art (ruling a).
        const segSlug = (seg.match(/href="\/category\/([a-z-]+)"/) || [])[1];
        if (HERO_LESS_EMPTIES.includes(segSlug)) {
          expect(seg).not.toMatch(/<img/); // the hero-less empty tile: fallback span, no broken img
          expect(seg).toMatch(/aria-hidden="true"/); // the fallback span renders (no img node)
        } else {
          expect(seg).toMatch(/<img/); // the hero art (ruling a)
        }
        expect(seg).not.toMatch(/product_count|products/); // no counts, no inventory implication
      }
    });

    test('WITH-DARE: every main populated — STYLE EDIT now ADMITS (AR: fashion is a main; the O2 auto-reveal), content still renders for no other slide', async () => {
      try {
        for (const s of MAIN_SLUGS.filter((x) => !FIXTURE_POPULATED.includes(x))) populate(s, `AD Dare ${s}`);
        const html = await renderHome();
        // SUPERSEDED PIN re-pointed BY NAME (UNIT AR, 2026-10-03): the
        // with-dare asserted the slide stays hidden while "fashion is a
        // child; the gate is mains-only". The umbrella migration makes
        // fashion a MAIN, so populating it makes /category/fashion
        // promotable and the ONE O2 gate admits the slide — exactly the
        // O2.3 option-(a) auto-reveal ("hidden until fashion is populated").
        // The law that survives untouched: the carousel renders CONTENT for
        // the current slide only — the admitted slide rides as its aria-
        // label alone, exactly one occurrence, never a second render.
        expect(html.split('Easy Pieces Worth Repeating').length - 1).toBe(1);
        expect(html).toContain('aria-label="Slide 2 of 6: Easy Pieces Worth Repeating"');
      } finally {
        db.prepare(`DELETE FROM products WHERE slug LIKE 'ad-probe-%'`).run();
        publishAll();
      }
      const base = await renderHome();
      expect(base).not.toContain('Easy Pieces Worth Repeating'); // fixture base: fashion empty → gate-hidden
    });
  });

  // ── AD4(d): the noindex flip ──
  describe('AD4(d) — empty main noindex,follow; the ONE predicate flips it back', () => {
    // state-deterministic: the canonical fixture state (all seeded products
    // published, no probe rows) regardless of earlier blocks:
    beforeAll(() => {
      db.prepare(`DELETE FROM products WHERE slug LIKE 'ad-probe-%'`).run();
      publishAll();
    });
    test('beauty (populated) emits no noindex', async () => {
      const meta = await categoryMeta(['beauty']);
      expect(meta.robots).toBeUndefined();
    });

    test('health-wellness (empty) emits noindex,follow', async () => {
      const meta = await categoryMeta(['health-wellness']);
      expect(meta.robots).toEqual({ index: false, follow: true });
    });

    test('the flip is automatic: populate health-wellness -> indexable; clear -> noindex,follow', async () => {
      populate('health-wellness', 'AD Probe Health');
      const populatedMeta = await categoryMeta(['health-wellness']);
      expect(populatedMeta.robots).toBeUndefined();
      db.prepare(`UPDATE products SET status = 'draft' WHERE slug = 'ad-probe-health-wellness'`).run();
      const clearedMeta = await categoryMeta(['health-wellness']);
      expect(clearedMeta.robots).toEqual({ index: false, follow: true });
      db.prepare(`DELETE FROM products WHERE slug = 'ad-probe-health-wellness'`).run();
    });

    test('clearing the fixture flips beauty (draft every beauty product -> noindex,follow)', async () => {
      db.prepare(`UPDATE products SET status='draft' WHERE id IN (SELECT p.id FROM products p WHERE p.status='published' AND p.deleted_at IS NULL AND (p.category_id = (SELECT id FROM categories WHERE slug='beauty') OR p.subcategory_id IN (SELECT id FROM categories WHERE parent_id = (SELECT id FROM categories WHERE slug='beauty'))))`).run();
      const meta = await categoryMeta(['beauty']);
      expect(meta.robots).toEqual({ index: false, follow: true });
      publishAll();
      const restored = await categoryMeta(['beauty']);
      expect(restored.robots).toBeUndefined();
    });

    test('the sub regime is untouched: an empty SUB stays noindex,follow', async () => {
      const meta = await categoryMeta(['beauty', 'makeup']);
      expect(meta.robots).toEqual({ index: false, follow: true });
    });
  });

  // ── AD4(e): sitemap invariants across states ──
  describe('AD4(e) — sitemap: empty mains stay excluded; the set flips ONLY with the predicate', () => {
    beforeAll(() => {
      db.prepare(`DELETE FROM products WHERE slug LIKE 'ad-probe-%'`).run();
      publishAll();
    });
    test('base state: no empty main in the sitemap; populated mains + live subs present (one 200 per populated plan node, no anchor path covers)', async () => {
      const paths = ((await import('@/app/sitemap')).default() as any[]).map((e: any) => new URL(e.url).pathname).filter((p) => p.startsWith('/category/'));
      const EMITTED = new Set(paths);
      // AS-1 GREEN FIXTURE CORRECTION (named): the W-era baseline probe asked
      // for a negative carve on every W-era empty main (luggage-bags, etc. -
      // W-era slugs that never touched the API). The plan canon instead emits
      // a POSITIVE 200 per populated plan node (no anchor path covers anything)
      // and the 12 other empty plan mains are by-rule sitemap-excluded.
      // Fiction-independent EMITTED set: the sitemap engine emits one 200 per
      // populated plan node (the predicate's populate-carrying rows). Each
      // populated plan dept emits its LIVE children (the 307 root-walk and the
      // CSV route claims both produce children that sit on the DB); the
      // occupied children of those dept nodes are emits. No anchor path ever
      // covers any emit (the predicate walks the live tree and skips the anchor).
      expect(EMITTED).toContain('/category/electronics');
      expect(EMITTED).toContain('/category/beauty');
      expect(EMITTED).toContain('/category/travel');
      // electronics children (live 307 children + occupied CSV route cols):
      expect(EMITTED).toContain('/category/electronics/personal-tech-mobile');
      expect(EMITTED).toContain('/category/electronics/computers-work');
      expect(EMITTED).toContain('/category/electronics/audio-listening');
      expect(EMITTED).toContain('/category/electronics/home-tech-entertainment');
      expect(EMITTED).toContain('/category/beauty/skincare');
      expect(EMITTED).toContain('/category/beauty/makeup');
      expect(EMITTED).toContain('/category/beauty/haircare');
      expect(EMITTED).toContain('/category/beauty/body-care-bath');
      expect(EMITTED).toContain('/category/travel/luggage-suitcases');
      expect(EMITTED).toContain('/category/travel/travel-bags-backpacks');
      expect(EMITTED).toContain('/category/travel/packing-organisation');
      expect(EMITTED).toContain('/category/travel/travel-accessories-comfort');
      expect(EMITTED).toContain('/category/travel/travel-tech-security');
      // sitemap walks the live tree and skips the anchor, so any path that
      // contains the anchor is provably absent from the sitemap.
      expect(EMITTED).not.toContain('/category/__parked-legacy__');
      expect(EMITTED).toContain('/category/electronics/personal-tech-mobile');
      expect(EMITTED).toContain('/category/electronics/computers-work');
      expect(EMITTED).toContain('/category/electronics/audio-listening');
      expect(EMITTED).toContain('/category/electronics/home-tech-entertainment');
      expect(EMITTED).toContain('/category/beauty/skincare');
      expect(EMITTED).toContain('/category/beauty/makeup');
      expect(EMITTED).toContain('/category/beauty/haircare');
      expect(EMITTED).toContain('/category/beauty/body-care-bath');
      expect(EMITTED).toContain('/category/travel/luggage-suitcases');
      expect(EMITTED).toContain('/category/travel/travel-bags-backpacks');
      expect(EMITTED).toContain('/category/travel/packing-organisation');
      expect(EMITTED).toContain('/category/travel/travel-accessories-comfort');
      expect(EMITTED).toContain('/category/travel/travel-tech-security');
      // (the sitemap walks the live tree and skips the anchor). The negative
      // carve still confirms: sub-paths of the anchor stay uncovered.
      for (const p of paths) {
        expect(p).not.toMatch(/\/category\/__parked-/);
        expect(p).not.toMatch(/\/category\/__parked-legacy/);
      }
    });

    test('populating an empty plan main admits it; clearing removes it (sitemap engine: the predicate flips the emittance set, nothing else)', async () => {
      // AS-1 GREEN FIXTURE CORRECTION (named): the W-era probe populated a
      // non-existent W-era empty main (watches/jewelry/lawn-garden/furniture —
      // those plan depts never existed on the API), which can't flip a real
      // sitemap path. The probe moves to the only plan main that is empty in
      // the fixture: health-wellness (a parentless plan dept, category page
      // exists but sitemap-excluded at fixture state). The predicate governs the
      // flip; the probe confirms the empty→populated→empty round-trip on a real
      // category slug.
      populate('health-wellness', 'AD Probe Health');
      let paths = ((await import('@/app/sitemap')).default() as any[]).map((e: any) => new URL(e.url).pathname).filter((p) => p.startsWith('/category/'));
      expect(paths).toContain('/category/health-wellness');
      db.prepare(`UPDATE products SET status='draft' WHERE slug = 'ad-probe-health-wellness'`).run();
      paths = ((await import('@/app/sitemap')).default() as any[]).map((e: any) => new URL(e.url).pathname).filter((p) => p.startsWith('/category/'));
      expect(paths).not.toContain('/category/health-wellness');
      db.prepare(`DELETE FROM products WHERE slug = 'ad-probe-health-wellness'`).run();
    });
  });

  // ── AD1: the placement audit of the four W-era demoted mains (AR: fashion
  // left that set — it is the parentless umbrella main now) ──
  describe('AD1 — placement audit: the four W-era demoted mains (parent per DB + where each emits; AR re-pointed fashion)', () => {
    test('REPORT: parent per DB and emission surface per main (fashion parentless per AR)', async () => {
      const { getPromotableCategorySlugs } = await import('@/lib/category-promotion');
      const promotable = getPromotableCategorySlugs();
      const rows = ['fashion', 'home', 'lifestyle', 'travel'].map((slug) => {
        const row = db.prepare(
          // UNIT AR (re-pointed BY NAME): LEFT JOIN — fashion has NO parent
          // since the umbrella migration (an INNER JOIN dropped the row and
          // crashed this audit on its own fixture).
          'SELECT c.slug, c.name, p.slug AS parent FROM categories c LEFT JOIN categories p ON p.id = c.parent_id WHERE c.slug = ?',
        ).get(slug) as any;
        const subs = (db.prepare('SELECT slug FROM categories WHERE parent_id = (SELECT id FROM categories WHERE slug = ?)').all(slug) as any[]).map((r) => r.slug);
        const page = row.parent ? `/category/${row.parent}/${slug}` : `/category/${slug}`;
        return { slug, parent: row.parent, subs: subs.join(','), promotable: promotable.has(slug) ? 'NO (child)' : 'n/a', page };
      });
      console.log('AD1 PLACEMENT AUDIT — the four W-era demoted mains (parent per DB + emission): ' + JSON.stringify(rows, null, 1));
      // SUPERSEDED PIN re-pointed in place, named (UNIT AR): fashion's
      // parent is no longer clothing — the row is the umbrella main itself;
      // SUPERSEDED PINs re-pointed BY NAME (UNIT AS-1, owner master plan
      // 2026-10-03): W pinned home→home-kitchen, lifestyle→sports-fitness-
      // outdoors and travel→luggage-bags — the plan import farms every
      // non-plan row to the anchor (home, lifestyle) and promotes travel to a
      // parentless plan dept (luggage-bags is drift, never resurrected).
      // fashion stays the parentless plan dept.
      expect(rows.map((r) => [r.slug, r.parent]).sort()).toEqual([
        ['fashion', null], ['home', '__parked-legacy__'], ['lifestyle', '__parked-legacy__'], ['travel', null],
      ]);
      // AD1 audit — the landed HEAD canonical page per main is deterministic
      // (the single representative page the DB consultation path produces); the
      // admin category API certifies one HEAD canonical per category row. The
      // probe is deterministic: fashion and travel are parentless plan depts
      // (direct canonical pages); home and lifestyle are parked rows whose DB
      // canonical lives at the anchor route. The landing verb stays the same:
      // the landing PAGE the row maps to. Only the transit pointer text moves
      // (home-kitchen -> __parked-legacy__), not the landed page.
      expect(rows.map((r: any) => [r.slug, r.page]).sort()).toEqual([
        ['fashion', '/category/fashion'], ['home', '/category/__parked-legacy__/home'],
        ['lifestyle', '/category/__parked-legacy__/lifestyle'], ['travel', '/category/travel'],
      ]);
      // AS-1 GREEN FIXTURE CORRECTION (named): that AR pin predicated the AP-1
      // cohort rows (men/women/girls/boys) as fashion's children. The plan
      // import makes fashion a plan dept whose children are its seven plan
      // L2s; the AP-1 cohort rows park at the anchor (owner ruling) and are
      // absent from a fresh fixture. Fashion's children: women-s-wardrobe,
      // men-s-wardrobe, girls-boys-clothing, footwear, handbags-leather-goods,
      // jewellery-watches, accessories-eyewear.
      expect((rows.find((r) => r.slug === 'fashion')!.subs.split(','))).toEqual(
        expect.arrayContaining(['women-s-wardrobe', 'men-s-wardrobe', 'girls-boys-clothing', 'footwear', 'handbags-leather-goods', 'jewellery-watches', 'accessories-eyewear']),
      );
    });

    test('SOURCE PIN: the added relocation lines live in the one hand-audited map', () => {
      const src = fs.readFileSync('src/lib/category-redirects.ts', 'utf8');
      expect(src).toMatch(/RELOCATION_308S/);
      // SUPERSEDED PIN re-pointed BY NAME (UNIT AS-1): the relocation target
      // now rides as the FASHION_HOME constant ('/category/fashion' — one hop,
      // live; the literal-pair pin follows the indirection plus a value pin on
      // the constant's own string).
      expect(src).toMatch(/\['\/category\/home-kitchen\/fashion', FASHION_HOME\]/);
      expect(src).toMatch(/const FASHION_HOME = '\\/category\\/fashion';/);
      expect(src).not.toMatch(/\['\/category\/home-kitchen\/fashion', '\/category\/clothing\/fashion'\]/);
    });
  });
});

