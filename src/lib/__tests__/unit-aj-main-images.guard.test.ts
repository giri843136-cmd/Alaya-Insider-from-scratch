/**
 * UNIT AJ — THE OWNER-GENERATED MAIN-IMAGE BATCH (15 files, delivered
 * 2026-09-29 by GitHub upload STRAIGHT TO THE SPEC'D PATH
 * public/images/categories/<slug>.jpg — the AF root-upload lesson learned).
 *
 * OWNER'S VERIFICATION CLAIM (this suite mirrors it before wiring):
 * all 15 verified 1672x941, RGB.
 *
 * WIRING (the ONE boot-time reconciliation, value-guarded — the AF pattern
 * applied to TARGET_MAINS): each MAIN row's image is ensured its exact path;
 * an empty image gets it, an owner-set image is NEVER overwritten;
 * idempotent; provenance ensured = "owner-generated" (the same lawful value
 * the AE grid records). The 4 legacy-named files (beauty, electronics,
 * furniture, shoes) were REPLACED IN PLACE by the owner's upload — the
 * owner's own deliberate replacement; the wiring treats them like every
 * other main. CHILD rows are untouched (the AF no-backfill rule stands).
 *
 * RENDER: a main page's og:image is its category image (ogMeta rowImage) —
 * with the wiring, EVERY main's page unfurls with art pre-products, the
 * same pre-product surface AE gave the grid subs.
 *
 * RED-FIRST: written before the wiring change — the 11 previously
 * imageless mains fail the image pin and the legacy 4 fail the provenance
 * pin ('' = UNVERIFIED) on the current code.
 *
 * CLASS R REWRITE INTO AS-1 LAW (owner disposition 2026-10-10): the batch
 * roster's W-era premise (all 15 slugs are parentless mains) is superseded
 * by the AS-1 master plan — 6 roster slugs are plan nodes (wired exactly as
 * before), 9 are drift/parked (never mains; their batch bytes stay on disk
 * and baby.jpg rides the fashion extension). Renamed atoms (old → new):
 * "RED: every MAIN row carries its exact image path…" → "AS-1 WIRING…";
 * the OWNER-SAFE probe re-pointed watches → beauty (a real plan main);
 * RENDER re-pointed watches → home-appliances (empty plan main, noindex +
 * og still art). No assertion weakened; fate table: TASK-QUEUE.md
 * "AS-1 GATE (report 4)" CLASS R queue.
 */
import Database from 'better-sqlite3';
import os from 'os';
import fs from 'fs';
import path from 'path';

const tmpDbPath = os.tmpdir() + `/alaya-unit-aj-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `aj-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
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
  default: (props: any) => createElement('a', props, props.children),
}));

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

// THE BATCH ROSTER (15 files) — deliberately NOT the canon: UNIT AP-1
// (2026-10-03) adds four fashion mains that are hero-less BY OWNER ORDER
// (no files exist; heroes are the owner's upload, bytes before records —
// AP-2). Their empty birth state is pinned in unit-ap1-fashion-seed and
// unit-al; this roster stays exactly the AJ batch's 15 delivered files.
/**
 * 902-image package (owner, 2026-11-21): a node's standard image / card exists
 * once that half of the pair has been rendered; until then the node keeps the
 * art the earlier passes installed. Pins below are disk-aware for the same
 * reason production is: the render run lands row by row.
 */
const deptArt = (slug: string, stem: string) => {
  const card = `/images/categories/${slug}/${stem}-department-card.webp`;
  return fs.existsSync(path.join('public', card)) ? card : `/images/categories/${slug}/${stem}-department-banner.webp`;
};

const MAIN_SLUGS = [
  'baby', 'beauty', 'clothing', 'electronics', 'furniture', 'handbags',
  'home-appliances', 'home-kitchen', 'jewelry', 'lawn-garden', 'luggage-bags',
  'luxury-beauty', 'shoes', 'sports-fitness-outdoors', 'watches',
];
const IMG_DIR = path.join('public', 'images', 'categories');

/** JPEG SOF scan: returns {w, h, components} — mirrors the owner's dims/RGB check. */
function jpegInfo(file: string): { w: number; h: number; comps: number } {
  const b = fs.readFileSync(file);
  let i = 2;
  while (i < b.length - 8) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { w: b[i + 7] * 256 + b[i + 8], h: b[i + 5] * 256 + b[i + 6], comps: b[i + 9] };
    }
    const len = b[i + 2] * 256 + b[i + 3];
    i += 2 + len;
  }
  return { w: 0, h: 0, comps: 0 };
}

describe('UNIT AJ — the owner main-image batch (15 files, 1672x941 RGB)', () => {
  test('THE BATCH: all 15 main images exist at the spec path, valid JPEG, 1672x941, RGB', () => {
    for (const slug of MAIN_SLUGS) {
      const p = path.join(IMG_DIR, `${slug}.jpg`);
      expect(fs.existsSync(p)).toBe(true);
      const b = fs.readFileSync(p);
      expect(b[0]).toBe(0xff); expect(b[1]).toBe(0xd8); expect(b[2]).toBe(0xff); // JPEG magic
      const info = jpegInfo(p);
      expect(info.w).toBe(1672);
      expect(info.h).toBe(941);
      expect(info.comps).toBe(3); // RGB
    }
  });

  test('NO STRAYS: the owner upload added nothing outside the spec directory', () => {
    const root = fs.readdirSync('public').filter((f) => f.endsWith('.jpg'));
    expect(root).toEqual([]); // the AF root-upload class stays dead
  });
});

describe('UNIT AJ — the wiring (value-guarded, provenance ensured, idempotent)', () => {
  let db: Database.Database;
  let CategoryModule: any;

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase(); // runs applyCategoryTaxonomy — the ONE reconciliation
    schema.seedRoles();
    schema.seedAdmin();
    schema.seedHomepageSections();
    schema.seedSettings();
    schema.seedArticleCategories();
    schema.seedPages();
    schema.seedHeroSlides();
    db = new Database(tmpDbPath);
    // The prod-shaped legacy child (no seedDemoData here — prod has home
    // under home-kitchen, born imageless; the AF no-backfill subject):
    db.prepare(
      "INSERT OR IGNORE INTO categories (id, name, slug, description, image, parent_id, sort_order) VALUES ('aj-home', 'Home', 'home', '', '', (SELECT id FROM categories WHERE slug = 'home-kitchen'), 1)",
    ).run();
    CategoryModule = await import('@/app/(public)/category/[...slug]/page');
  });

  test('AS-1 WIRING (CLASS R): the 6 plan-backed roster mains carry their exact path + owner-generated; the 9 non-plan roster slugs are never parentless mains and their batch bytes stay on disk', () => {
    const PLAN_ROSTER = ['beauty', 'electronics', 'home-appliances', 'home-kitchen', 'lawn-garden', 'sports-fitness-outdoors'];
    const DRIFT_ROSTER = ['baby', 'clothing', 'furniture', 'handbags', 'jewelry', 'luggage-bags', 'luxury-beauty', 'shoes', 'watches'];
    expect([...PLAN_ROSTER, ...DRIFT_ROSTER].sort()).toEqual([...MAIN_SLUGS].sort()); // the full 15, partitioned by the plan
    // plan-backed: exact path + the lawful provenance (the original law,
    // superseded BY NAME for home-appliances when UNIT DEPT-ART published the
    // owner's reviewed department banner from the package folder).
    const PACKAGE_HERO: Record<string, string> = {
      // SUPERSEDED 2026-11-21 (902-image package): per-department folders, and
      // the single-image column carries the department's standard CARD once
      // that half of the pair has bytes on disk (the banner rides
      // banner_image).
      'electronics': deptArt('electronics', 'aly00001-electronics'),
      'home-appliances': deptArt('home-appliances', 'aly00037-home-appliances'),
      // UNIT DEPT-ART (Beauty/Health, 2026-11-19): owner-uploaded banners.
      // 902-image package (2026-11-21): per-department folders; the card is
      // the single-image column. Re-pointed by name.
      'beauty': deptArt('beauty', 'aly00102-beauty'),
      'health-wellness': deptArt('health-wellness', 'aly00137-health-wellness'),
      // UNIT DEPT-ART (Home/Toys/Sports, 2026-11-19): uploaded banners.
      'home-kitchen': deptArt('home-kitchen', 'aly00165-home-kitchen'),
      'sports-fitness-outdoors': deptArt('sports-fitness-outdoors', 'aly00228-sports-fitness-outdoors'),
      // Lawn & Garden/Travel package (2026-11-19): the department banner is
      // the verified review-art value and supersedes the legacy jpg.
      'lawn-garden': deptArt('lawn-garden', 'aly00346-lawn-garden'),
    };
    for (const slug of PLAN_ROSTER) {
      const r = db.prepare('SELECT image, image_source FROM categories WHERE slug = ?').get(slug) as any;
      expect([slug, r?.image]).toEqual([slug, PACKAGE_HERO[slug] ?? `/images/categories/${slug}.jpg`]);
      expect(r.image_source).toBe('owner-generated');
    }
    // drift/parked: absent on a fresh host, or parked under the anchor on a
    // legacy host — NEVER a parentless main (the AS-1 §5 disposition);
    // their batch files still exist (the delivery claim stands verbatim)
    for (const slug of DRIFT_ROSTER) {
      const row = db.prepare('SELECT parent_id FROM categories WHERE slug = ?').get(slug) as any;
      expect([slug, row === undefined || row.parent_id !== null]).toEqual([slug, true]);
      expect(fs.existsSync(path.join(IMG_DIR, `${slug}.jpg`))).toBe(true);
    }
    // (The 15th file, baby.jpg, is wired to fashion/baby-little-ones — that
    // fact is carried by AS-1 section G "cohort jpgs land on their CSV
    // route-mapped nodes; baby.jpg on the extension"; this bare fixture
    // never plants the AP-1 payload, so the extension row does not exist here.)
  });

  test('CHILD ROWS UNTOUCHED: the AF no-backfill rule stands (legacy child home stays imageless)', () => {
    const home = db.prepare('SELECT image, image_source FROM categories WHERE slug = ?').get('home') as any;
    expect(home.image).toBe('');
    // the AE grid rows keep their own wiring:
    const air = db.prepare('SELECT image, image_source FROM categories WHERE slug = ?').get('air-climate') as any;
    // UNIT DEPT-ART: the Appliances package supplies the air-climate card.
    expect(air.image).toBe('/images/categories/home-appliances/aly00051-air-climate-category-card.webp');
    expect(air.image_source).toBe('owner-generated');
  });

  test('IDEMPOTENT + OWNER-SAFE: a second pass touches nothing; an owner-set MAIN image is never overwritten', async () => {
    const { applyCategoryTaxonomy } = await import('@/lib/category-taxonomy');
    applyCategoryTaxonomy(db);
    const before = db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all();
    applyCategoryTaxonomy(db);
    expect(db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all()).toEqual(before);
    // the owner swaps a plan main's image in the admin; the reconciliation
    // keeps it (CLASS R re-point: beauty — a real AS-1 row; the old probe
    // named watches, a drift row that no longer exists):
    db.prepare("UPDATE categories SET image = '/images/categories/owner-custom-main.jpg' WHERE slug = 'beauty'").run();
    applyCategoryTaxonomy(db);
    const b = db.prepare('SELECT image FROM categories WHERE slug = ?').get('beauty') as any;
    expect(b.image).toBe('/images/categories/owner-custom-main.jpg'); // never clobbered
    db.prepare("UPDATE categories SET image = '/images/categories/beauty.jpg' WHERE slug = 'beauty'").run();
  });

  test('RENDER (CLASS R): every plan-backed roster page unfurls with art pre-products — og:image = the main image (empty home-appliances keeps noindex, og still art)', async () => {
    const renderCategory = async (slug: string[]): Promise<string> => {
      try {
        const el = await CategoryModule.default({ params: Promise.resolve({ slug }) } as any);
        return renderToStaticMarkup(el);
      } catch (e: any) {
        return e?.message === 'NOT_FOUND' ? 'NOT_FOUND' : String(e?.message || e);
      }
    };
    // CLASS R re-point (named): watches (a drift row) → home-appliances (a
    // plan-backed roster main, empty in this fixture — the same EMPTY-MAIN
    // noindex + art-in-unfurl shape the old atom pinned on watches).
    for (const slug of ['home-appliances', 'home-kitchen', 'beauty']) {
      const html = await renderCategory([slug]);
      expect(html).not.toBe('NOT_FOUND');
      // og:image is HEAD metadata — assert the generateMetadata output (the
      // AF suite's approach), not the page body:
      const meta = await CategoryModule.generateMetadata({ params: Promise.resolve({ slug: [slug] }) } as any);
      const og = (meta as any)?.openGraph;
      const images = og?.images ?? [];
      const urls = images.map((i: any) => (typeof i === 'string' ? i : i.url));
      const HERO: Record<string, string> = {
        // 902-image package (2026-11-21): the header art is the BANNER when the
        // node has one and the standard image otherwise — the same preference
        // the category page applies.
        'beauty': '/images/categories/beauty/aly00102-beauty-department-banner.webp',
        'home-appliances': '/images/categories/home-appliances/aly00037-home-appliances-department-banner.webp',
        'home-kitchen': '/images/categories/home-kitchen/aly00165-home-kitchen-department-banner.webp',
      };
      const expected = `https://alayainsider.com${HERO[slug] ?? `/images/categories/${slug}.jpg`}`;
      expect(urls).toContain(expected);
    }
    // and the empty main keeps its index guard:
    const emptyMeta = await CategoryModule.generateMetadata({ params: Promise.resolve({ slug: ['home-appliances'] }) } as any);
    expect((emptyMeta as any).robots).toEqual({ index: false, follow: true });
  });
});
