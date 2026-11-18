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
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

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
    db.prepare('SELECT id, image, image_source FROM categories WHERE slug = ?').get(slug) as any;

  test('the manifest is the accepted set: 40 node assets, both gates excluded', () => {
    expect(art.length).toBe(40);
    const ids = art.map((a) => a.id);
    expect(new Set(ids).size).toBe(40); // one asset per node
    expect(ids).not.toContain('ALY00089');
    expect(ids).not.toContain('ALY00097');
    expect(ids[0]).toBe(HERO_ID);
    // both gated files are absent from the public tree entirely
    expect(fs.existsSync(path.join(ART_DIR, 'aly00089-crossbody-bags-backpacks-subcategory-thumb.webp'))).toBe(false);
    expect(fs.existsSync(path.join(ART_DIR, 'aly00097-accessories-eyewear-category-card.webp'))).toBe(false);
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
    const artPaths = art.map((a) => '/images/categories/fashion/' + a.file);

    const wired = db.prepare(
      "SELECT slug, image, image_source FROM categories WHERE image LIKE '/images/categories/fashion/aly%'",
    ).all() as any[];
    expect(wired.length).toBe(40);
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

  test('the hero and all six category cards land on their canonical rows', () => {
    expect(row('fashion').image).toBe('/images/categories/fashion/aly00060-fashion-department-banner.webp');
    const cards: Array<[string, string]> = [
      ["women-s-wardrobe", "aly00061-women-s-wardrobe-category-card.webp"],
      ["men-s-wardrobe", "aly00069-men-s-wardrobe-category-card.webp"],
      ["girls-boys-clothing", "aly00077-girls-boys-clothing-category-card.webp"],
      ["footwear", "aly00082-footwear-category-card.webp"],
      ["handbags-leather-goods", "aly00087-handbags-leather-goods-category-card.webp"],
      ["jewellery-watches", "aly00092-jewellery-watches-category-card.webp"],
    ];
    for (const [slug, file] of cards) {
      expect(row(slug).image).toBe('/images/categories/fashion/' + file);
    }
  });

  test('the two gated rows honour the owner’s own upload state and never use the rejected v1 art', () => {
    // UNIT AS-1 sync: the owner later uploaded the flat v3 files to main
    // themselves, and the existing parent-art pass wires ALY00097. Fashion is
    // the owner's correct state — this suite only refuses to wire those two
    // itself, and never publishes on their behalf.
    const OWNER_UPLOADED: Record<string, string> = {
      'accessories-eyewear': '/images/categories/aly00097-accessories-eyewear-category-card.webp',
    };
    for (const [id, slug] of Object.entries(GATED)) {
      const r = row(slug);
      expect(r.image).not.toMatch(/v1|rejected/);
      const allowed = [OWNER_UPLOADED[slug], '', `/images/categories/alaya-insider-category-fashion-${slug}.webp`];
      expect(allowed).toContain(r.image);
      // the package never adopts these two: no file in the fashion/ folder
      const dir = 'public/images/categories/fashion';
      expect(fs.readdirSync(dir).filter((f) => f.includes(id.toLowerCase()))).toEqual([]);
    }
    // ALY00097 is the owner's own flat upload on main; ALY00089 remains unwired.
    expect(row('accessories-eyewear').image).toBe(OWNER_UPLOADED['accessories-eyewear']);
    expect(row('crossbody-bags-backpacks').image).not.toMatch(/aly00089/);
  });

  test('an unrecognised (owner-set) image is preserved, never overwritten', () => {
    const custom = '/images/categories/fashion-owner-custom.webp';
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
    expect(fashionPage).toContain('src="/images/categories/fashion/aly00082-footwear-category-card.webp"');
    expect(fashionPage).toContain('src="/images/categories/fashion/aly00087-handbags-leather-goods-category-card.webp"');

    const leafPage = await render(['fashion', 'footwear']);
    expect(leafPage).toContain('src="/images/categories/fashion/aly00083-women-s-shoes-sandals-subcategory-thumb.webp"');
    expect(leafPage).toContain('src="/images/categories/fashion/aly00086-trainers-everyday-sneakers-subcategory-thumb.webp"');
    // alt text is the neighbouring link label, never empty
    expect(leafPage).toMatch(/alt="Women&#x27;s Shoes &amp; Sandals"|alt="Women's Shoes &amp; Sandals"/);
  });
});
