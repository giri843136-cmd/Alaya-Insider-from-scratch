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

  test('RED: every MAIN row carries its exact image path + owner-generated provenance', () => {
    for (const slug of MAIN_SLUGS) {
      const r = db.prepare('SELECT image, image_source FROM categories WHERE slug = ?').get(slug) as any;
      expect(r.image).toBe(`/images/categories/${slug}.jpg`);
      expect(r.image_source).toBe('owner-generated');
    }
  });

  test('CHILD ROWS UNTOUCHED: the AF no-backfill rule stands (legacy child home stays imageless)', () => {
    const home = db.prepare('SELECT image, image_source FROM categories WHERE slug = ?').get('home') as any;
    expect(home.image).toBe('');
    // the AE grid rows keep their own wiring:
    const air = db.prepare('SELECT image, image_source FROM categories WHERE slug = ?').get('air-climate') as any;
    expect(air.image).toBe('/images/categories/air-climate.jpg');
    expect(air.image_source).toBe('owner-generated');
  });

  test('IDEMPOTENT + OWNER-SAFE: a second pass touches nothing; an owner-set MAIN image is never overwritten', async () => {
    const { applyCategoryTaxonomy } = await import('@/lib/category-taxonomy');
    applyCategoryTaxonomy(db);
    const before = db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all();
    applyCategoryTaxonomy(db);
    expect(db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all()).toEqual(before);
    // the owner swaps a main's image in the admin; the reconciliation keeps it:
    db.prepare("UPDATE categories SET image = '/images/categories/owner-custom-main.jpg' WHERE slug = 'watches'").run();
    applyCategoryTaxonomy(db);
    const w = db.prepare('SELECT image FROM categories WHERE slug = ?').get('watches') as any;
    expect(w.image).toBe('/images/categories/owner-custom-main.jpg'); // never clobbered
    db.prepare("UPDATE categories SET image = '/images/categories/watches.jpg' WHERE slug = 'watches'").run();
  });

  test('RENDER: every MAIN page unfurls with art pre-products — og:image = the main image (watches: empty main, noindex, og still art)', async () => {
    const renderCategory = async (slug: string[]): Promise<string> => {
      try {
        const el = await CategoryModule.default({ params: Promise.resolve({ slug }) } as any);
        return renderToStaticMarkup(el);
      } catch (e: any) {
        return e?.message === 'NOT_FOUND' ? 'NOT_FOUND' : String(e?.message || e);
      }
    };
    for (const slug of ['watches', 'home-kitchen', 'beauty']) {
      const html = await renderCategory([slug]);
      expect(html).not.toBe('NOT_FOUND');
      // og:image is HEAD metadata — assert the generateMetadata output (the
      // AF suite's approach), not the page body:
      const meta = await CategoryModule.generateMetadata({ params: Promise.resolve({ slug: [slug] }) } as any);
      const og = (meta as any)?.openGraph;
      const images = og?.images ?? [];
      const urls = images.map((i: any) => (typeof i === 'string' ? i : i.url));
      expect(urls).toContain(`https://alayainsider.com/images/categories/${slug}.jpg`);
    }
    // and the empty main keeps its index guard:
    const watchesMeta = await CategoryModule.generateMetadata({ params: Promise.resolve({ slug: ['watches'] }) } as any);
    expect((watchesMeta as any).robots).toEqual({ index: false, follow: true });
  });
});
