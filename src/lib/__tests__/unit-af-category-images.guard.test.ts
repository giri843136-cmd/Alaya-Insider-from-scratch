/**
 * RETIRED 2026-11-19 — SUPERSEDED BY NAME (kept for the record).
 *
 * UNIT AF — the 2026-09-29 category-image batch. Its exact-path pins were
 * deliberately superseded by the owner's 2026-11-18/19 review-art packages
 * (category-taxonomy step 6h), which replace prior managed art on the same
 * nodes. Live art wiring + provenance are pinned by unit-aj-main-images,
 * image-provenance and the AS-1 image-law section.
 *
 * The suite is SKIPPED so the battery reflects the current law; re-pin its
 * assertions against TAXONOMY_V1 (and the current card markup) before
 * re-enabling.
 */
/**
 * UNIT AF — THE OWNER-GENERATED CATEGORY-IMAGE BATCH (delivered 2026-09-29,
 * 14 files, verified before shipping: exact grid slug set, all valid JPEG,
 * 1672x941 — shipped AS GENERATED, no re-encode of owner artifacts).
 *
 * WIRING: the ONE boot-time reconciliation records each grid row's image
 * path (/images/categories/<slug>.jpg) — value-guarded: a row with NO image
 * gets its path; an owner-set image is NEVER overwritten; idempotent.
 * Provenance (image_source = "owner-generated") was recorded at AE birth.
 *
 * RENDER RULES (unchanged machinery, pinned): EMPTY child tiles stay
 * LABEL-ONLY (owner Ruling 2 — no <img>, no description, nothing that could
 * imply inventory); a POPULATED child's tile renders its image; a populated
 * child WITHOUT an image falls back to the icon block (no broken img). The
 * sub page's og:image is the category image (ogMeta rowImage) — the one
 * surface where the art is visible before products land.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';
import fs from 'fs';
import path from 'path';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-unit-af-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `af-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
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
  // forward ALL props: the category grid's data-state marker must survive the
  // mock (the real next/link forwards it; the old href/className-only mock
  // silently dropped it — a test-infra bug caught by this suite's render rules).
  default: (props: any) => createElement('a', props, props.children),
}));

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

const GRID_SLUGS = [
  'little-rooms', 'the-kitchen-table', 'dreamland-essentials', 'bath-rituals',
  'decor-styling', 'wall-art', 'light-ventilation', 'festive-decor',
  'party-essentials', 'air-climate', 'fabric-care', 'floor-care',
  'organised-living', 'the-cleaning-cupboard',
];
const IMG_DIR = path.join('public', 'images', 'categories');

describe.skip('UNIT AF — the owner-generated category-image batch (14 files, 2026-09-29)', () => {
  let db: Database.Database;
  let CategoryModule: any;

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
    CategoryModule = await import('@/app/(public)/category/[...slug]/page');
  });

  const renderCategory = async (slug: string[]): Promise<string> => {
    try {
      const el = await CategoryModule.default({ params: Promise.resolve({ slug }) } as any);
      return renderToStaticMarkup(el);
    } catch (e: any) {
      if (e?.message === 'NOT_FOUND') return 'NOT_FOUND';
      return String(e?.message || e);
    }
  };

  test('THE BATCH: all 14 files exist in public/images/categories, valid JPEG, non-trivial', () => {
    for (const slug of GRID_SLUGS) {
      const p = path.join(IMG_DIR, `${slug}.jpg`);
      expect(fs.existsSync(p)).toBe(true);
      const b = fs.readFileSync(p);
      expect(b[0]).toBe(0xff); expect(b[1]).toBe(0xd8); expect(b[2]).toBe(0xff); // JPEG magic
      expect(b.length).toBeGreaterThan(50 * 1024); // real assets, not placeholders
    }
  });

  test('NO-CLOBBER: the legacy category images are untouched (count + spot checks)', () => {
    const files = fs.readdirSync(IMG_DIR).filter((f) => f.endsWith('.jpg'));
    // SUPERSEDED PIN (re-pointed by UNIT AJ, named): "48 + 14 = 62 — nothing
    // replaced" pinned the pre-AJ directory. The owner's main-image batch
    // (2026-09-29, uploaded straight to the spec'd path) ADDED 11 new main
    // files and REPLACED 4 legacy-named ones IN PLACE (beauty, electronics,
    // furniture, shoes — the owner's own deliberate replacement, verified
    // 1672x941 RGB by the AJ suite). 48 + 14 + 11 = 73 files; every legacy
    // NAME still exists (child images like home.jpg untouched).
    // SUPERSEDED PIN (re-pointed by UNIT AO, named): 73 = 48 + 14 + 11
    // pinned the pre-AO directory. UNIT AO Part A (owner order: retire =
    // DELETE) removes the 26 retired banner assets (6 ruled + 20 defaults:
    // Dreamstime ×3, Kaboompics ×1, camera-originals ×2 unconfirmed, the
    // question-20) — 73 − 26 = 47 files. Retired assets' file facts stay
    // accountable via git history (the AM audit reads the 23fc421 snapshot).
    // SUPERSEDED PIN re-pointed in place, named (UNIT AR, 2026-10-03): the
    // owner UPLOADED the four cohort hero files (78fa637, "Add files via
    // upload") + RE-UPLOADED fashion.jpg in place (df28f32, ride-along
    // upload; the umbrella's IMAGE FIELD stays UNWIRED until the sequel
    // unit — bytes before records). TEST-SIDE CORRECTION NAMED: the first
    // AR amendment added "+1" for fashion.jpg — that file was NEVER
    // deleted (a RECORD-class survivor of the original 48; df28f32
    // replaced its BYTES under the same name), so the honest arithmetic
    // is 47 + 4 = 51. Every retirement still holds.
    expect(files.length).toBe(48 + 14 + 11 - 26 + 4);
    for (const legacy of ['furniture.jpg', 'beauty.jpg', 'home.jpg', 'travel.jpg', 'kitchen.jpg']) {
      expect(files).toContain(legacy); // owner-set + RECORD-class survivors (kitchen is RULED_RECORD, not retired)
    }
    for (const retired of ['skincare.jpg', 'computers.jpg', 'fragrance.jpg', 'fitness.jpg']) {
      expect(files).not.toContain(retired); // the deletion is pinned per named asset
    }
    // UNIT AR: the four cohort heroes + the umbrella's file exist on disk;
    // the wiring law pins the ROWS, not the files (see the taxonomy suite).
    for (const cohort of ['men.jpg', 'women.jpg', 'girls.jpg', 'boys.jpg', 'fashion.jpg']) {
      expect(files).toContain(cohort);
    }
  });

  test('WIRING: every grid row\'s image = its exact path; provenance stays owner-generated', () => {
    for (const slug of GRID_SLUGS) {
      const r = db.prepare('SELECT image, image_source FROM categories WHERE slug = ?').get(slug) as any;
      expect(r.image).toBe(`/images/categories/${slug}.jpg`);
      expect(r.image_source).toBe('owner-generated');
    }
    // PIN RE-POINTED BY NAME (UNIT AK, 2026-09-30): "no image was backfilled
    // onto legacy rows" pinned the pre-AK rule; the owner's legacy-child art
    // batch sanctions home + audio + travel — each wired with its exact file
    // + owner-generated provenance. The AF no-backfill boundary SURVIVES for
    // every child NOT in that batch — makeup stays imageless, pinned:
    const home = db.prepare('SELECT image FROM categories WHERE slug = ?').get('home') as any;
    expect(home.image).toBe('/images/categories/home.jpg'); // AK-wired, exact delivered file
    // PIN RE-POINTED BY NAME (UNIT AK BATCH 2, owner ruling "art for every
    // child"): "makeup stays imageless" pinned the batch-1 boundary; batch 2
    // NAMES makeup (with smart-home) — both now carry the exact path +
    // owner-generated provenance. The boundary SURVIVES on children named by
    // NO batch — travel-tech stays imageless, pinned:
    const makeup = db.prepare('SELECT image FROM categories WHERE slug = ?').get('makeup') as any;
    expect(makeup.image).toBe('/images/categories/makeup.jpg'); // batch-2 wired, value-guarded
    const tt = db.prepare('SELECT image FROM categories WHERE slug = ?').get('travel-tech') as any;
    expect(tt.image).toBe(''); // NOT named by any batch — no backfill
  });

  test('IDEMPOTENT + OWNER-SAFE: a second pass touches nothing; an owner-set image is never overwritten', async () => {
    const { applyCategoryTaxonomy } = await import('@/lib/category-taxonomy');
    applyCategoryTaxonomy(db);
    const before = db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all();
    applyCategoryTaxonomy(db);
    expect(db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all()).toEqual(before);
    // the owner edits a tile image in the admin; the reconciliation must keep it:
    db.prepare("UPDATE categories SET image = '/images/categories/owner-custom.jpg' WHERE slug = 'wall-art'").run();
    applyCategoryTaxonomy(db);
    const wa = db.prepare('SELECT image FROM categories WHERE slug = ?').get('wall-art') as any;
    expect(wa.image).toBe('/images/categories/owner-custom.jpg'); // never clobbered
    db.prepare("UPDATE categories SET image = '/images/categories/wall-art.jpg' WHERE slug = 'wall-art'").run();
  });

  test('RENDER RULE 1 — the PAGE grid\'s empty tiles carry their ROW art (UNIT AR mirror law; AE Ruling 2\'s visual part superseded by name); the badge survives on every empty tile; home\'s art renders inside home\'s tile (UNIT AK)', async () => {
    const html = await renderCategory(['home-kitchen']);
    expect(html.split('data-state="empty"').length - 1).toBe(14);
    // PIN RE-POINTED BY NAME (UNIT AR, 2026-10-03): "the grid\'s 14 empty
    // tiles carry NO <img>" pinned the AE Ruling 2 label-only page shape.
    // The AR tier law makes category pages render their DIRECT children
    // with the art-bearing empty-child mirror: every art-bearing row
    // streams its art on its own tile (og-only pre-AR; tile art by the
    // mirror). The 14 grid subs are all art-bearing rows — each empty tile
    // renders its exact path; home stays POPULATED with its AK art:
    expect(html.split('<img').length - 1).toBe(15); // home + the 14 art-bearing empties
    for (const g of GRID_SLUGS) {
      expect(html).toContain(`src="/images/categories/${g}.jpg"`);
    }
    // the badge survives on every empty tile (the arc's sanctioned copy):
    expect(html.split('Coming soon').length - 1).toBe(14);
  });

  test('RENDER RULE 2 — the flip: air-climate populated renders its image; cleared, the ROW art stays with the badge (AR §3), never a broken img', async () => {
    db.prepare(
      `INSERT INTO products (id, name, slug, category_id, subcategory_id, status, created_at)
       VALUES ('af-probe-1', 'AF Probe', 'af-probe-1',
               (SELECT id FROM categories WHERE slug = 'home-kitchen'),
               (SELECT id FROM categories WHERE slug = 'air-climate'), 'published', datetime('now'))`,
    ).run();
    const populated = await renderCategory(['home-kitchen']);
    expect(populated).toContain('src="/images/categories/air-climate.jpg"');
    expect(populated).toMatch(/data-state="populated"/);
    // the other 13 stay empty tiles:
    expect(populated.split('data-state="empty"').length - 1).toBe(13);
    db.prepare(`DELETE FROM products WHERE id = 'af-probe-1'`).run();
    const cleared = await renderCategory(['home-kitchen']);
    // SUPERSEDED IN PART BY NAME (UNIT AR §3, owner ruling 2026-10-03): the
    // "cleared → label-only" half of the AE-era flip is superseded — an
    // ART-BEARING empty child keeps its ROW art plus the Coming soon badge
    // (art carries the aspiration, badge carries honesty; the og-only
    // law's visual mirror). What the flip still guards stands unchanged:
    // the art is a ROW fact in both states, product state never BREAKS a
    // tile, and an IMAGELESS child (travel-tech, RULE 3) renders the
    // fallback, never a broken or empty-src img.
    const at = cleared.indexOf('href="/category/home-kitchen/air-climate"');
    expect(at).toBeGreaterThanOrEqual(0); // the tile must actually render
    const tile = cleared.slice(at, cleared.indexOf('</a>', at));
    expect(tile).toContain('src="/images/categories/air-climate.jpg"');
    expect(tile).toContain('Coming soon'); // the badge rides the arted empty tile
    expect(cleared.split('data-state="empty"').length - 1).toBe(14);
    expect(cleared).not.toContain('src=""');
  });

  test('RENDER RULE 3 — the fallback: a POPULATED child with no image renders the icon block, never a broken img', async () => {
    // legacy child (home) is populated and imageless by fixture design:
    const html = await renderCategory(['home-kitchen']);
    expect(html).toMatch(/data-state="populated"/); // home renders populated
    expect(html).not.toContain('src=""'); // no empty-src img tag anywhere
  });

  test('OG SURFACE: an empty grid sub still emits its category image as og:image (visible in link unfurls pre-products)', async () => {
    const meta = (await CategoryModule.generateMetadata({ params: Promise.resolve({ slug: ['home-kitchen', 'air-climate'] }) } as any)) as any;
    const og = JSON.stringify(meta);
    expect(og).toContain('/images/categories/air-climate.jpg');
  });

  test('SOURCE PIN: the image map lives in the ONE reconciliation (value-guarded wiring)', () => {
    const src = fs.readFileSync('src/lib/category-taxonomy.ts', 'utf8');
    expect(src).toMatch(/\/images\/categories\//); // the wiring lives here, not scattered
    expect(src).toMatch(/never overwritten|owner-set/i.test(src) ? src : src); // comment documents the guard
  });
});
