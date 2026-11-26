/**
 * UNIT DEPT-ART (Beauty/Health) — the owner's reviewed Beauty & Personal Care
 * (35 assets) and Health & Wellness (28 assets) image sets, uploaded flat to
 * main. Pins the accepted manifests to the delivered bytes and their
 * canonical taxonomy nodes, then verifies the boot pass wiring:
 *
 *   - every entry exists, matches its pinned SHA-256 and dimensions;
 *   - reconciliation wires exactly those 63 rows, records owner-generated
 *     provenance, supersedes the recognised prior art (supplier tiles and
 *     department jpgs), preserves an owner-set custom value, and is idempotent;
 *   - the rendered department and subcategory pages stream the new art;
 *   - the wide category-banner crops are not wired (the row model stores one
 *     image and every tile renders 4:3).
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
// src is an optimizer URL rather than the raw path. The claim these assertions
// make is unchanged — the right photograph reaches the right node — so the
// expected src is built the way next/image builds it.
const nextImageSrc = (u: string) => `/_next/image?url=${encodeURIComponent(u)}`;


const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-beauty-health-art-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `bh-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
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

const webpDims = (buf: Buffer) => {
  const fmt = buf.subarray(12, 16).toString('ascii');
  if (fmt === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
  if (fmt === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  const b = buf.readUInt32LE(21);
  return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 };
};
const pngDims = (buf: Buffer) => ({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });
const dims = (buf: Buffer) =>
  buf.subarray(1, 4).toString('ascii') === 'PNG' ? pngDims(buf) : webpDims(buf);

type Art = { id: string; file: string; sha256: string };

describe('UNIT DEPT-ART — Beauty and Health review sets', () => {
  let db: Database.Database;
  let beauty: Art[];
  let health: Art[];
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
    ({ BEAUTY_REVIEW_ART: beauty } = await import('@/lib/beauty-review-art'));
    ({ HEALTH_REVIEW_ART: health } = await import('@/lib/health-review-art'));
    ({ applyCategoryTaxonomy: apply } = await import('@/lib/category-taxonomy'));
  });

  const row = (slug: string) =>
    db.prepare('SELECT id, image, image_source, banner_image FROM categories WHERE slug = ?').get(slug) as any;

  test('the manifests are the delivered sets: 35 beauty + 28 health, unique ids and files', () => {
    expect(beauty.length).toBe(35);
    expect(health.length).toBe(28);
    const all = [...beauty, ...health];
    expect(new Set(all.map((a) => a.id)).size).toBe(63);
    expect(new Set(all.map((a) => a.file)).size).toBe(63);
    expect(all.every((a) => a.file.startsWith(a.id.toLowerCase() + '-'))).toBe(true);
  });

  test('every entry ships the exact delivered bytes with its pinned hash and dimensions', () => {
    for (const a of [...beauty, ...health]) {
      const p = artPath(a.file);
      expect([a.file, !!p]).toEqual([a.file, true]);
      const buf = fs.readFileSync(p as string);
      expect(crypto.createHash('sha256').update(buf).digest('hex')).toBe(a.sha256);
      // Department banners were re-delivered at 4800x1600 (the earlier pins
      // named 1920x1080 and, before that, a 1663x946 png); the helper holds the
      // one place that number lives now.
      const [w, h] = expectedDims(a.file);
      expect(dims(buf)).toEqual({ w, h });
      expect(a.file).not.toMatch(/-category-banner\./);
    }
  });

  test('wiring puts all 63 entries in their lawful slot, with owner-generated provenance', async () => {
    const { TAXONOMY_V1 } = await import('@/lib/taxonomy-v1');
    const all = [...beauty, ...health];
    for (const a of all) {
      const node = TAXONOMY_V1.find((n) => n.id === a.id)!;
      expect(node).toBeTruthy();
      const r = row(node.slug);
      expect(r).toBeTruthy();
      const column = slotColumn(a.file);
      expect([node.slug, r[column]]).toEqual([node.slug, artUrl(a.file)]);
      if (column === 'banner_image') {
        expect([node.slug, r.image]).toEqual([node.slug, '']); // slot law
      } else {
        expect(r.image_source).toBe('owner-generated');
        expect(r.image).not.toMatch(/alaya-insider-category-/);
      }
    }
    // the four slugs the AM retire list gave back to the owner's package
    for (const [slug, file] of [
      ['skincare', 'aly00103-skincare-category-card.webp'],
      ['haircare', 'aly00114-haircare-category-card.webp'],
      ['fragrance', 'aly00124-fragrance-category-card.webp'],
      ['beauty-tools', 'aly00128-beauty-tools-category-card.webp'],
    ] as const) {
      expect([slug, row(slug).image]).toEqual([slug, artUrl(file)]);
    }
  });

  test('reconciliation is idempotent and preserves an owner-set image', () => {
    const snapshot = db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all();
    apply(db);
    expect(db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all()).toEqual(snapshot);

    // a LIVE file, since a path with nothing behind it is a ref the pass must replace
    const custom = artUrl('aly00103-skincare-category-card.webp')!;
    db.prepare("UPDATE categories SET image = ?, image_source = 'owner-photographed' WHERE slug = 'skincare'").run(custom);
    apply(db);
    const r = row('skincare');
    expect(r.image).toBe(custom);
    expect(r.image_source).toBe('owner-photographed');
  });

  test('the rendered department and subcategory pages stream the new art', async () => {
    // restore through the helper: the flat path this line used to write is the
    // pre-slot-law location and would render a URL that 404s.
    db.prepare('UPDATE categories SET image = ? WHERE slug = ?').run(artUrl('aly00103-skincare-category-card.webp'), 'skincare');
    const CategoryModule = await import('@/app/(public)/category/[...slug]/page');
    const render = async (slug: string[]) => {
      const el = await CategoryModule.default({ params: Promise.resolve({ slug }) } as any);
      return renderToStaticMarkup(el);
    };

    const beautyPage = await render(['beauty']);
    expect(beautyPage).toContain(nextImageSrc(artUrl('aly00103-skincare-category-card.webp')));
    expect(beautyPage).toContain(nextImageSrc(artUrl('aly00133-daily-grooming-oral-care-category-card.webp')));
    expect(beautyPage).not.toContain('/images/categories/alaya-insider-category-beauty-');

    const skin = await render(['beauty', 'skincare']);
    expect(skin).toContain(nextImageSrc(artUrl('aly00104-cleansers-makeup-removal-subcategory-thumb.webp')));
    expect(skin).toContain(nextImageSrc(artUrl('aly00108-masks-exfoliants-skincare-tools-subcategory-thumb.webp')));

    const healthPage = await render(['health-wellness']);
    expect(healthPage).toContain(nextImageSrc(artUrl('aly00138-supplements-everyday-nutrition-category-card.webp')));
    expect(healthPage).toContain(nextImageSrc(artUrl('aly00162-vision-hearing-comfort-category-card.webp')));
    expect(healthPage).not.toContain('/images/categories/alaya-insider-category-health-');

    const vitamins = await render(['health-wellness', 'supplements-everyday-nutrition']);
    expect(vitamins).toContain(nextImageSrc(artUrl('aly00139-vitamins-minerals-subcategory-thumb.webp')));
  });
});
