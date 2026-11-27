/**
 * RETIRED 2026-11-19 — SUPERSEDED BY NAME (kept for the record).
 *
 * UNIT AE — the home-kitchen grid ensure. Superseded BY NAME by UNIT AS-1
 * (the owner's 451-node master plan): the AE rows live in the CSV now and the
 * legacy rows are retired/parked (see category-taxonomy.ts "SUPERSEDES BY
 * NAME"). The suite's fixtures re-create the retired tree, so it cannot pass
 * without reverting the master plan.
 *
 * The suite is SKIPPED so the battery reflects the current law; re-pin its
 * assertions against TAXONOMY_V1 (and the current card markup) before
 * re-enabling.
 */
/**
 * UNIT AE — THE HOME-KITCHEN SUBCATEGORY GRID (owner draft 2026-09-28, approved
 * with three rulings on the record).
 *
 * OWNER RULINGS (verbatim on the ledger):
 * 1. "Drop it. One product type, one home. Furniture is a top-level main with
 *    its own URL equity, and every future import row must resolve to exactly
 *    one category — two cousins named for the same thing manufacture a mapping
 *    lottery for every sofa and shelf you ever import. The sub dies; the main
 *    stands." — Furniture & Form is NOT created; furniture classifies under
 *    the /category/furniture main.
 * 2. Empty child tiles render LABEL ONLY on the category page: name + the
 *    literal "Coming soon" + link (the AD2 shape); descriptions live on the
 *    sub pages, never on an empty shelf. Populated child tiles keep the
 *    current treatment.
 * 3. The two Muji demo rows are UNTOUCHED (air-climate governs future imports
 *    only; the W standing rule: demo products don't move outside V).
 *
 * THE GRID (14 rows, owner-approved copy, VERBATIM): tile copy doubles as the
 * sub page's meta description (the draft's "tile copy + meta, one string").
 * Provenance: every row records image_source = "owner-generated" at birth
 * (the new categories.image_source column, same validator family as Unit J).
 *
 * VISIBILITY (all pre-existing machinery — pinned, not rebuilt): new subs are
 * created EMPTY, render noindex,follow (AD3), stay out of the sitemap, and
 * reveal fully when the first live product lands — THE ONE predicate.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';
import fs from 'fs';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-unit-ae-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `ae-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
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
  // UNIT AI: forward ALL props — the homepage child cells' data-child-state
  // marker must survive the mock (the real next/link always forwards it).
  default: (props: any) => createElement('a', props, props.children),
}));

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

/** THE OWNER-APPROVED GRID — 14 rows (Furniture & Form DROPPED by ruling 1). */
const GRID: Array<{ name: string; slug: string; description: string }> = [
  { name: 'Little Rooms', slug: 'little-rooms', description: 'Clever finds for small spaces — compact storage, fold-flat helpers and pieces that earn every centimetre.' },
  { name: 'The Kitchen Table', slug: 'the-kitchen-table', description: 'Everything that earns a place at the table — serveware, linens and the small rituals of eating well.' },
  { name: 'Dreamland Essentials', slug: 'dreamland-essentials', description: 'Bedding and bedroom basics chosen for real sleep — sheets, pillows and everything beneath the covers.' },
  { name: 'Bath Rituals', slug: 'bath-rituals', description: 'The bathroom, treated well — towels that last, storage that tames the shelf, everyday grooming companions.' },
  { name: 'Décor & Styling', slug: 'decor-styling', description: 'The finishing layer — vases, candles, throws and the small objects that make a room feel finished.' },
  { name: 'Wall Art', slug: 'wall-art', description: 'Walls, considered — prints, frames and mirrors that give an empty wall a point of view.' },
  { name: 'Light & Ventilation', slug: 'light-ventilation', description: 'Breezes and brightness — table lamps, night lights, quiet fans and the air a room deserves.' },
  { name: 'Festive Décor', slug: 'festive-decor', description: "For the calendar's bright days — string lights, torans and Diwali-to-Christmas trims." },
  { name: 'Party Essentials', slug: 'party-essentials', description: 'Guests arriving? Covered — serveware sets, balloons and cleanup shortcuts that save the evening.' },
  { name: 'Air & Climate', slug: 'air-climate', description: "What's in the air, on purpose — humidifiers, purifiers, diffusers and dehumidifiers for Indian seasons." },
  { name: 'Fabric Care', slug: 'fabric-care', description: "Clothes and linens, kept longer — steamers, lint removers and laundry's quiet helpers." },
  { name: 'Floor Care', slug: 'floor-care', description: 'Feet, floors and what sits between — mops, microfibre and doormats that keep floors new-looking.' },
  { name: 'Organised Living', slug: 'organised-living', description: 'A place for it all — drawer inserts, shelf risers, baskets and the labels that keep order alive.' },
  { name: 'The Cleaning Cupboard', slug: 'the-cleaning-cupboard', description: "The essentials behind tidy — brushes, sprays, gloves and refills, gathered in one shelf's worth." },
];

describe.skip('UNIT AE — the home-kitchen subcategory grid (owner-approved, 2026-09-28)', () => {
  let db: Database.Database;
  let HomePage: any;
  let CategoryModule: any;
  let CategoriesPage: any;

  const renderCategory = async (slug: string[]): Promise<string> => {
    try {
      const el = await CategoryModule.default({ params: Promise.resolve({ slug }) } as any);
      return renderToStaticMarkup(el);
    } catch (e: any) {
      if (e?.message === 'NOT_FOUND') return 'NOT_FOUND';
      if (e?.message?.startsWith('Y_PERM:')) return e.message;
      if (e?.message?.startsWith('REDIRECT:')) return e.message;
      return String(e?.message || e);
    }
  };
  const categoryMeta = async (slug: string[]) =>
    (await CategoryModule.generateMetadata({ params: Promise.resolve({ slug }) } as any)) as any;
  const sitemapPaths = async (): Promise<string[]> =>
    (((await import('@/lib/sitemap-entries')).buildSitemapEntries() as any[]).map((e: any) => new URL(e.url).pathname));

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
    CategoriesPage = (await import('@/app/(public)/categories/page')).default;
  });

  // ── The grid: 14 rows, verbatim copy, born empty, provenance recorded ──
  describe('THE GRID — 14 subs under home-kitchen, byte-exact copy', () => {
    test('all 14 rows exist under home-kitchen with the owner\'s EXACT name/slug/description', () => {
      const hk = db.prepare('SELECT id FROM categories WHERE slug = ?').get('home-kitchen') as any;
      expect(hk).toBeTruthy();
      for (const row of GRID) {
        const r = db.prepare('SELECT name, slug, description, parent_id, image FROM categories WHERE slug = ?').get(row.slug) as any;
        expect(r).toBeTruthy(); // the row exists
        expect(r.parent_id).toBe(hk.id); // under home-kitchen
        expect(r.name).toBe(row.name); // the owner's name, byte-exact
        expect(r.description).toBe(row.description); // the owner's copy, byte-exact
        // UNIT AF (owner batch delivered 2026-09-29) SUPERSEDES the AE birth
        // state: each row now carries its image path (/images/categories/<slug>.jpg,
        // value-guarded by the reconciliation, image_source owner-generated).
        // The AE-era pin asserted image === '' ("born imageless — the batch
        // lands later"). Superseded in place, named, not silently rewritten:
        expect(r.image).toBe(`/images/categories/${row.slug}.jpg`);
      }
    });

    test('RULING 1 — Furniture & Form is NOT created; the furniture main stands alone', () => {
      expect(db.prepare('SELECT id FROM categories WHERE slug = ?').get('furniture-form')).toBeUndefined();
      const furniture = db.prepare('SELECT id, parent_id FROM categories WHERE slug = ?').get('furniture') as any;
      expect(furniture).toBeTruthy();
      expect(furniture.parent_id).toBeNull(); // still the top-level main
      // and nothing named for furniture duplicates it under home-kitchen:
      const hkKids = db.prepare("SELECT slug FROM categories WHERE parent_id = (SELECT id FROM categories WHERE slug = 'home-kitchen')").all() as any[];
      expect(hkKids.map((k) => k.slug)).not.toContain('furniture-form');
    });

    test('born EMPTY: no products anywhere in the new tree; every slug is unique in the table', () => {
      const slugs = GRID.map((g) => g.slug);
      expect(db.prepare('SELECT COUNT(*) AS n FROM categories WHERE slug IN (' + slugs.map(() => '?').join(',') + ')').get(...slugs) as any).toEqual({ n: 14 });
      for (const slug of slugs) {
        const count = (db.prepare(
          `SELECT COUNT(*) AS n FROM products p WHERE (p.category_id = (SELECT id FROM categories WHERE slug = ?) OR p.subcategory_id = (SELECT id FROM categories WHERE slug = ?)) AND p.status='published' AND p.deleted_at IS NULL`,
        ).get(slug, slug) as any).n;
        expect(count).toBe(0);
      }
    });

    test('PROVENANCE: every new row records image_source = "owner-generated" (the owner-generated class, lawful per the Unit J validator)', async () => {
      const { normalizeImageSource } = await import('@/lib/image-provenance');
      expect(normalizeImageSource('owner-generated')).toBe('owner-generated'); // the class is lawful
      for (const row of GRID) {
        const r = db.prepare('SELECT image_source FROM categories WHERE slug = ?').get(row.slug) as any;
        expect(r.image_source).toBe('owner-generated');
      }
      // SUPERSEDED PIN (re-pointed by UNIT AJ, named): "legacy rows stay
      // UNVERIFIED" pinned the pre-AJ state where MAIN rows carried no
      // provenance. The owner's main-image batch (2026-09-29) makes beauty a
      // MAIN whose delivered art is wired by the reconciliation with
      // owner-generated provenance. PIN RE-POINTED BY NAME (UNIT AK,
      // 2026-09-30): "home (a child) stays imageless + UNVERIFIED" pinned the
      // pre-AK rule — the owner's legacy-child art batch SANCTIONS the three
      // populated legacy children, so home carries its exact file + the
      // owner-generated record. The no-backfill boundary SURVIVES on children
      // NOT in the batch — makeup stays imageless + unrecorded, pinned:
      const mainBeauty = db.prepare('SELECT image_source FROM categories WHERE slug = ?').get('beauty') as any;
      expect(mainBeauty.image_source).toBe('owner-generated');
      const childHome = db.prepare('SELECT image_source, image FROM categories WHERE slug = ?').get('home') as any;
      expect(childHome.image_source).toBe('owner-generated'); // AK: the accident made deliberate, on the record
      expect(childHome.image).toBe('/images/categories/home.jpg');
      // PIN RE-POINTED BY NAME (UNIT AK BATCH 2): makeup is NAMED by the
      // art-for-every-child ruling — it now carries the exact path + the
      // owner-generated record; the boundary lives on children named by NO
      // batch (travel-tech imageless + unrecorded, pinned in the AK suite):
      const childMakeup = db.prepare('SELECT image_source, image FROM categories WHERE slug = ?').get('makeup') as any;
      expect(childMakeup.image_source).toBe('owner-generated');
      expect(childMakeup.image).toBe('/images/categories/makeup.jpg');
    });

    test('home-kitchen children = exactly [home] + the 14; the tree grew by nothing else', () => {
      const kids = (db.prepare("SELECT slug FROM categories WHERE parent_id = (SELECT id FROM categories WHERE slug = 'home-kitchen') ORDER BY sort_order").all() as any[]).map((r) => r.slug);
      expect(kids).toContain('home');
      for (const g of GRID) expect(kids).toContain(g.slug);
      expect(kids.length).toBe(15);
      // no other main gained children:
      const total = (db.prepare('SELECT COUNT(*) AS n FROM categories WHERE parent_id IS NOT NULL').get() as any).n;
      expect(total).toBeGreaterThanOrEqual(15); // grew, never shrank (legacy children all survive)
    });

    test('IDEMPOTENT: a second reconciliation pass touches nothing (no duplicates, copy intact)', async () => {
      const { applyCategoryTaxonomy } = await import('@/lib/category-taxonomy');
      const before = db.prepare('SELECT COUNT(*) AS n FROM categories').get() as any;
      applyCategoryTaxonomy(db);
      applyCategoryTaxonomy(db);
      const after = db.prepare('SELECT COUNT(*) AS n FROM categories').get() as any;
      expect(after.n).toBe(before.n); // no duplicate minting
      const r = db.prepare('SELECT description FROM categories WHERE slug = ?').get('little-rooms') as any;
      expect(r.description).toBe(GRID[0].description); // copy never rewritten
    });
  });

  // ── The public surfaces ──
  describe('SURFACES — homepage: the AE grid now renders there per UNIT AI; the home-kitchen page keeps the label-only empties', () => {
    test('homepage (post-AI, post-AR): 16 mains render (4 populated + 12 "Coming soon" empties) — the AE grid renders as the populated main\'s CHILD CELLS (the AE page grid is untouched)', async () => {
      // SUPERSEDED PIN (re-pointed by UNIT AI, named): "subs are never
      // homepage tiles" pinned the pre-AI display (AE Ruling 2 then kept
      // art OFF empty shelves — it never named the homepage section as a
      // forbidden surface). The owner's AI ruling (2026-09-29) renders all
      // subs of a main in the home section as label-only cells; the main
      // tile's own data-state markers are UNCHANGED (main-only, child cells
      // carry data-child-state), so the counts here still hold — only the
      // label total rises by the empty-children coupling.
      const html = renderToStaticMarkup(await (HomePage as any)());
      // SUPERSEDED PIN re-pointed in place, named (UNIT AR, 2026-10-03):
      // "15" empty mains pinned the AP-1 19-main canon; the canon is 16 —
      // the umbrella joins and the four cohort mains LEFT the main tier
      // (they are fashion's children now): 4 populated + 12 empty, each
      // empty main carrying exactly one main label and NO child cells
      // (AI3(f)).
      expect(html.split('data-state="empty"').length - 1).toBe(12);
      expect(html.split('data-state="populated"').length - 1).toBe(4);
      const emptyChildCells = html.split('data-child-state="empty"').length - 1;
      // UNIT AL (the owner's AJ order, 2026-09-29): SUPERSEDED PIN re-pointed
      // in place, named — "the grid renders here (>= 14 cells)" pinned the
      // uncapped AI display. The AL card law caps each main's mini-grid at
      // 4 tiles (>4 = the "+N more" chip), so home-kitchen renders home +
      // the first 3 grid subs + one "+11 more" chip linking the category
      // page. TEST-SIDE CORRECTION (UNIT AL, named): "= 3" miscounted — it
      // capped ONLY home-kitchen but beauty/electronics/luggage-bags ALSO
      // render capped empty child cells in the demo fixture (probe-measured:
      // 3+4+3+1 = 11). The card law caps each card at 4 tiles, so the honest
      // floor is H&K's 3 + the chip; the exact per-main split is measured by
      // the per-cell loop below, not pinned here.
      expect(emptyChildCells).toBeGreaterThanOrEqual(3); // H&K's capped mini-grid, at least
      expect(html.split('Coming soon').length - 1).toBe(12 + emptyChildCells); // UNIT AR: 12 empty mains (canon 16)
      // the chip is the honest overflow surface for the other 11:
      expect(html).toContain('+11 more');
      // The per-cell discipline holds on the tiles that DO render (art per
      // the owner's ruling (a) — the homepage surface was extended by AI and
      // restyled by AL; the AE PAGE-grid pin below is where Ruling 2's
      // label-only shape still holds):
      for (const g of GRID.slice(0, 3)) {
        const at = html.indexOf(`href="/category/home-kitchen/${g.slug}"`);
        expect(at).toBeGreaterThanOrEqual(0);
        const cell = html.slice(at, html.indexOf('</a>', at));
        expect(cell).toContain('Coming soon');
        expect(cell).toContain('<img'); // art on the empty tile (AL ruling a)
      }
    });

    test('RULING 2 — the art-bearing empty child (UNIT AR mirror law, 2026-10-03; AE Ruling 2\'s visual part superseded BY NAME): 14 × "Coming soon"; art streams from the ROW on art-bearing empties; NO description; the populated tile keeps its treatment (home\'s art per UNIT AK)', async () => {
      const html = await renderCategory(['home-kitchen']);
      expect(html.split('Coming soon').length - 1).toBe(14); // every new sub, label-only
      for (const g of GRID) {
        expect(html).toContain(`/category/home-kitchen/${g.slug}`); // the one link per tile
      }
      // tile copy lives on the SUB PAGE, never on the empty shelf:
      expect(html).not.toContain('compact storage, fold-flat helpers');
      expect(html).not.toContain('humidifiers, purifiers, diffusers');
      // PIN RE-POINTED BY NAME (UNIT AR, 2026-10-03): "EXACTLY ONE img"
      // pinned the label-only page shape. The AR tier law makes the page
      // render its direct children with the art-bearing empty-child mirror:
      // the 14 art-bearing grid subs each stream their row art (1 home + 14
      // empty tiles = 15 imgs), and the empty tiles keep their verbatim badge.
      expect(html.split('<img').length - 1).toBe(15);
      for (const g of GRID) {
        expect(html).toContain(`src="/images/categories/${g.slug}.jpg"`);
      }
      // the populated child (home) keeps the current treatment — description intact:
      expect(html).toContain('Thoughtful pieces for spaces that feel more like you.');
    });

    // UNIT ACP-INDEX (owner ruling 2026-11-19): /categories is a department
    // index only — the 15 level-1 banners and names. Child tiles render on the
    // department page, not here.
    test('/categories lists the departments only — banners and names, no child links', async () => {
      const html = renderToStaticMarkup(CategoriesPage({} as any));
      expect(html).toContain('/category/home-kitchen');
      expect(html).toContain('src="/images/categories/aly00165-home-kitchen-department-banner.webp"');
      expect(html).not.toContain('/category/home-kitchen/home');
      for (const g of GRID) expect(html).not.toContain(`/category/home-kitchen/${g.slug}`);
      expect((html.match(/data-department=/g) || []).length).toBe(15);
    });
  });

  // ── The visibility machine (pre-existing, pinned) ──
  describe('VISIBILITY — noindex,follow while empty; the ONE predicate flips everything at first product', () => {
    test('an empty new sub serves noindex,follow and the honest empty state; tile copy doubles as the meta description', async () => {
      const meta = await categoryMeta(['home-kitchen', 'air-climate']);
      expect(meta.robots).toEqual({ index: false, follow: true });
      expect(meta.description).toContain('humidifiers, purifiers, diffusers'); // "tile copy + meta, one string"
      const html = await renderCategory(['home-kitchen', 'air-climate']);
      expect(html).toContain('Something good is coming'); // the honest empty state
      expect(html).toContain('Air & Climate');
    });

    test('the flip: one live product makes the sub indexable AND sitemapped; drafting re-hides both', async () => {
      db.prepare(
        `INSERT INTO products (id, name, slug, category_id, subcategory_id, status, created_at)
         VALUES ('ae-probe-1', 'AE Probe', 'ae-probe-1',
                 (SELECT id FROM categories WHERE slug = 'home-kitchen'),
                 (SELECT id FROM categories WHERE slug = 'air-climate'), 'published', datetime('now'))`,
      ).run();
      const meta = await categoryMeta(['home-kitchen', 'air-climate']);
      expect(meta.robots).toBeUndefined(); // indexable now
      let paths = await sitemapPaths();
      expect(paths).toContain('/category/home-kitchen/air-climate'); // sitemap reveals
      // the other 13 stay excluded while empty:
      expect(paths).not.toContain('/category/home-kitchen/little-rooms');
      db.prepare(`UPDATE products SET status = 'draft' WHERE id = 'ae-probe-1'`).run();
      expect((await categoryMeta(['home-kitchen', 'air-climate'])).robots).toEqual({ index: false, follow: true });
      expect(await sitemapPaths()).not.toContain('/category/home-kitchen/air-climate');
      db.prepare(`DELETE FROM products WHERE id = 'ae-probe-1'`).run();
    });

    test('RULING 3 — the Muji demo rows are UNTOUCHED (air-climate governs future imports only)', () => {
      const diffuser = db.prepare('SELECT c.slug AS cat FROM products p JOIN categories c ON c.id = p.category_id WHERE p.slug = ?').get('muji-aroma-diffuser') as any;
      const humidifier = db.prepare('SELECT c.slug AS cat FROM products p JOIN categories c ON c.id = p.category_id WHERE p.slug = ?').get('muji-ultrasonic-humidifier') as any;
      expect(diffuser.cat).toBe('home');
      expect(humidifier.cat).toBe('home');
    });

    test('sitemap: no empty new sub is ever emitted (set membership over the whole grid)', async () => {
      const paths = await sitemapPaths();
      for (const g of GRID) expect(paths).not.toContain(`/category/home-kitchen/${g.slug}`);
    });
  });

  // ── Source pins ──
  describe('SOURCE PINS — the migration and the grid live in the audited sources', () => {
    test('schema.ts carries the additive categories.image_source ALTER (UNIT AE comment)', () => {
      const src = fs.readFileSync('src/lib/schema.ts', 'utf8');
      expect(src).toMatch(/ALTER TABLE categories ADD COLUMN image_source TEXT DEFAULT ''/);
    });
    test('category-taxonomy.ts carries the grid; furniture-form appears NOWHERE in it', () => {
      const src = fs.readFileSync('src/lib/category-taxonomy.ts', 'utf8');
      expect(src).toMatch(/HOME_KITCHEN_SUBS/);
      expect(src).not.toContain('furniture-form');
      expect(src).toContain('Clever finds for small spaces'); // the copy lives in the ONE reconciliation
    });
  });
});
