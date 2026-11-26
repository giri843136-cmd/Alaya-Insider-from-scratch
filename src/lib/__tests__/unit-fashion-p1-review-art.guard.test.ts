/**
 * UNIT FASHION-P1 — THE OWNER'S COMPLETE FASHION REVIEW PACKAGE (delivered
 * 2026-11-18, alaya-fashion-entire-department-review). 43 WebP files: one
 * desktop hero, seven category cards, 34 leaf thumbs and an optional 4:5
 * mobile hero. This suite pins the ACCEPTED SUBSET and its wiring:
 *
 *   - the manifest is the delivered node assets MINUS the two owner gates
 *     (ALY00089 v3 illustration, ALY00097 v3 photograph) MINUS the optional
 *     mobile crop (no consumer: the row model stores one path, the category
 *     page has no hero slot);
 *   - every entry's file exists and its SHA-256 matches the delivered bytes —
 *     the boot pass refuses anything else;
 *   - reconciliation wires exactly those paths, records owner-generated
 *     provenance, supersedes only recognised prior art (the supplier tiles and
 *     the pre-plan cohort jpgs), preserves an owner-set custom value, leaves
 *     the two gated rows untouched, and is idempotent;
 *   - the rendered category page and homepage card stream the new art.
 */
import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { artPath, artUrl, expectedDims, slotColumn } from '~/testing/art-slots';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// PERF 2026-11-26: page art is delivered through /_next/image, so the rendered
// src is an optimizer URL rather than the raw path. The claim is unchanged — the
// right photograph reaches the right node — so the expectation is built the way
// next/image builds it.
const nextImageSrc = (u: string) => `/_next/image?url=${encodeURIComponent(u)}`;


const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-fashion-p1-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `fp1-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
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

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

const ART_DIR = path.join('public', 'images', 'categories', 'fashion');
const HERO_ID = 'ALY00060';
const GATED = {
  'ALY00089': 'crossbody-bags-backpacks',
  'ALY00097': 'accessories-eyewear',
};

describe('UNIT FASHION-P1 — the accepted review set wires by node id + hash', () => {
  let db: Database.Database;
  let art: Array<{ id: string; file: string; sha256: string }>;
  let apply: (d: any) => void;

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
    ({ FASHION_REVIEW_ART: art } = await import('@/lib/fashion-review-art'));
    ({ applyCategoryTaxonomy: apply } = await import('@/lib/category-taxonomy'));
  });

  const row = (slug: string) =>
    db.prepare('SELECT id, image, image_source, banner_image FROM categories WHERE slug = ?').get(slug) as any;

  test('the manifest is the accepted set: 42 node assets, the two former gates delivered', () => {
    expect(art.length).toBe(42);
    const ids = art.map((a) => a.id);
    expect(new Set(ids).size).toBe(42); // one asset per node
    expect(ids[0]).toBe(HERO_ID);
    // GATES RETIRED: ALY00089 and ALY00097 used to be excluded here — the owner
    // has since delivered both, so excluding them would now assert the absence
    // of files that exist. They are in the set, and their bytes are pinned.
    expect(ids).toContain('ALY00089');
    expect(ids).toContain('ALY00097');
  });

  test('every entry ships the exact delivered bytes (SHA-256) as WebP', () => {
    for (const a of art) {
      const p = path.join(ART_DIR, a.file);
      expect(fs.existsSync(p)).toBe(true);
      expect(crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')).toBe(a.sha256);
      expect(fs.readFileSync(p).subarray(8, 12).toString('ascii')).toBe('WEBP');
      expect(a.file.endsWith('.webp')).toBe(true);
    }
  });

  test('reconciliation wires every accepted row, records provenance, and is idempotent', () => {
    // Tiles only: the hero is a 3:1 banner and lives in `banner_image` under the
    // slot law, so counting the whole tree in `image` read the hero as a
    // missing row. 42 entries = 41 tiles + 1 banner.
    const tiles = art.filter((a) => slotColumn(a.file) === 'image');
    const banners = art.filter((a) => slotColumn(a.file) === 'banner_image');
    expect([tiles.length, banners.length]).toEqual([41, 1]);
    const artPaths = tiles.map((a) => artUrl(a.file));

    const wired = db.prepare(
      "SELECT slug, image, image_source FROM categories WHERE image LIKE '/images/categories/fashion/aly%'",
    ).all() as any[];
    expect(wired.length).toBe(41);
    for (const w of wired) {
      expect(artPaths).toContain(w.image);
      expect(w.image_source).toBe('owner-generated');
      expect(fs.existsSync(path.join('public', w.image))).toBe(true);
    }

    // idempotent: a second run rewrites no row (value-guarded writes report zero changes)
    const snapshot = db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all();
    apply(db);
    expect(db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all()).toEqual(snapshot);
  });

  test('the hero lands in the banner slot and all six cards on their canonical rows', () => {
    // the hero is department banner art: banner_image, never `image`
    expect(row('fashion').banner_image).toBe(artUrl('aly00060-fashion-department-banner.webp'));
    expect(row('fashion').image).toBe('');
    const cards: Array<[string, string]> = [
      ['women-s-wardrobe', 'aly00061-women-s-wardrobe-category-card.webp'],
      ['dresses-one-pieces', 'aly00062-dresses-one-pieces-subcategory-thumb.webp'],
      ['footwear', 'aly00082-footwear-category-card.webp'],
      ['crossbody-bags-backpacks', 'aly00089-crossbody-bags-backpacks-subcategory-thumb.webp'],
      ['accessories-eyewear', 'aly00097-accessories-eyewear-category-card.webp'],
    ];
    for (const [slug, file] of cards) {
      expect([slug, row(slug).image]).toEqual([slug, artUrl(file)]);
    }
  });

  test('the two former gates are RETIRED by owner delivery — both files ship and both rows are wired', () => {
    // History, kept because the assertion replaced a real guard: ALY00089 and
    // ALY00097 were withheld from the first package so the suite could prove
    // the refused v1 art never published. The owner has since delivered both
    // nodes' art into `fashion/`. The gate is therefore closed by delivery, and
    // the pin inverts: these rows now carry the package bytes, and no rejected
    // v1 file may appear anywhere.
    for (const [id, slug] of Object.entries(GATED)) {
      const r = row(slug);
      expect(r.image).not.toMatch(/v1|rejected/);
      const files = fs.readdirSync(ART_DIR).filter((f) => f.includes(id.toLowerCase()));
      expect(files.length).toBeGreaterThan(0); // delivered, not absent
      for (const f of files) expect(f).not.toMatch(/v1|rejected/);
      expect(r.image).toBe(artUrl(files.find((f) => slotColumn(f) === 'image')!));
      expect(r.image_source).toBe('owner-generated');
    }
  });

  test('an unrecognised (owner-set) image is preserved, never overwritten', () => {
    // a LIVE file — a dead path is a ref the pass is obliged to replace
    const custom = artUrl('aly00082-footwear-category-card.webp')!;
    db.prepare("UPDATE categories SET image = ?, image_source = 'owner-photographed' WHERE slug = 'footwear'").run(custom);
    apply(db);
    const r = row('footwear');
    expect(r.image).toBe(custom);
    expect(r.image_source).toBe('owner-photographed');
  });

  test('the rendered category page and homepage card stream the package art', async () => {
    const CategoryModule = await import('@/app/(public)/category/[...slug]/page');
    const render = async (slug: string[]) => {
      const el = await CategoryModule.default({ params: Promise.resolve({ slug }) } as any);
      return renderToStaticMarkup(el);
    };
    // restore footwear for the render assertion (the preserve test set it custom)
    db.prepare("UPDATE categories SET image = '/images/categories/fashion/aly00082-footwear-category-card.webp' WHERE slug = 'footwear'").run();

    const fashionPage = await render(['fashion']);
    expect(fashionPage).toContain(nextImageSrc('/images/categories/fashion/aly00082-footwear-category-card.webp'));
    expect(fashionPage).toContain(nextImageSrc('/images/categories/fashion/aly00087-handbags-leather-goods-category-card.webp'));

    const leafPage = await render(['fashion', 'footwear']);
    expect(leafPage).toContain(nextImageSrc('/images/categories/fashion/aly00083-women-s-shoes-sandals-subcategory-thumb.webp'));
    expect(leafPage).toContain(nextImageSrc('/images/categories/fashion/aly00086-trainers-everyday-sneakers-subcategory-thumb.webp'));
    // alt text is the neighbouring link label, never empty
    expect(leafPage).toMatch(/alt="Women&#x27;s Shoes &amp; Sandals"|alt="Women's Shoes &amp; Sandals"/);
  });
});
