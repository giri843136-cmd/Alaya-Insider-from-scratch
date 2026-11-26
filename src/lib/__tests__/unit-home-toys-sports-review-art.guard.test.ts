/**
 * UNIT DEPT-ART (Home/Toys/Sports) — the owner's reviewed Home, Furniture &
 * Kitchen (38 assets), Toys & Games (25) and Sports & Outdoors (28) image
 * sets, uploaded flat to main. Pins the accepted manifests to the delivered
 * bytes and their canonical taxonomy nodes, then verifies boot-pass wiring:
 *
 *   - every entry exists, matches its pinned SHA-256 and dimensions;
 *   - reconciliation wires exactly those 91 rows, records owner-generated
 *     provenance, supersedes the recognised prior art (supplier tiles and
 *     the earlier department webps), preserves an owner-set custom value,
 *     and is idempotent;
 *   - the rendered department, category and subcategory pages stream the
 *     new art;
 *   - the wide category-banner crops are not wired (the row model stores one
 *     image and every tile renders 4:3).
 */
import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { artPath, artUrl, expectedDims, isBanner, slotColumn, slugOf } from '~/testing/art-slots';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// PERF 2026-11-26: page art is delivered through /_next/image, so the rendered
// src is an optimizer URL rather than the raw path. The claim these assertions
// make is unchanged — the right photograph reaches the right node — so the
// expected src is built the way next/image builds it.
const nextImageSrc = (u: string) => `/_next/image?url=${encodeURIComponent(u)}`;


const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-home-toys-sports-art-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `hts-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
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

type Art = { id: string; file: string; sha256: string };

describe('UNIT DEPT-ART — Home, Toys and Sports review sets', () => {
  let db: Database.Database;
  let home: Art[];
  let toys: Art[];
  let sports: Art[];
  let all: Art[];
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
    ({ HOME_REVIEW_ART: home } = await import('@/lib/home-review-art'));
    ({ TOYS_REVIEW_ART: toys } = await import('@/lib/toys-review-art'));
    ({ SPORTS_REVIEW_ART: sports } = await import('@/lib/sports-review-art'));
    ({ applyCategoryTaxonomy: apply } = await import('@/lib/category-taxonomy'));
    all = [...home, ...toys, ...sports];
  });

  const row = (slug: string) =>
    db.prepare('SELECT id, image, image_source, banner_image FROM categories WHERE slug = ?').get(slug) as any;

  test('the manifests are the delivered sets: 38 home + 25 toys + 28 sports, unique ids and files', () => {
    expect(home.length).toBe(38);
    expect(toys.length).toBe(25);
    expect(sports.length).toBe(28);
    expect(all.length).toBe(91);
    expect(new Set(all.map((a) => a.id)).size).toBe(91);
    expect(new Set(all.map((a) => a.file)).size).toBe(91);
    expect(all.every((a) => a.file.startsWith(a.id.toLowerCase() + '-'))).toBe(true);
  });

  test('every entry ships the exact delivered bytes with its pinned hash and dimensions', () => {
    for (const a of all) {
      const p = artPath(a.file);
      expect([a.file, !!p]).toEqual([a.file, true]);
      const buf = fs.readFileSync(p as string);
      expect(crypto.createHash('sha256').update(buf).digest('hex')).toBe(a.sha256);
      const [w, h] = expectedDims(a.file);
      expect(webpDims(buf)).toEqual({ w, h });
      expect(a.file).not.toMatch(/-category-banner\./);
    }
  });

  test('wiring puts all 91 entries in their lawful slot, with owner-generated provenance', async () => {
    const { TAXONOMY_V1 } = await import('@/lib/taxonomy-v1');
    for (const a of all) {
      const node = TAXONOMY_V1.find((n) => n.id === a.id)!;
      expect(node).toBeTruthy();
      const r = row(node.slug);
      expect(r).toBeTruthy();
      const column = slotColumn(a.file);
      expect([node.slug, r[column]]).toEqual([node.slug, artUrl(a.file)]);
      if (column === 'banner_image') {
        // the slot law: a banner never occupies the tile column
        expect([node.slug, r.image]).toEqual([node.slug, '']);
      } else {
        expect(r.image_source).toBe('owner-generated');
        expect(r.image).not.toMatch(/alaya-insider-category-|-category-banner\./);
      }
    }
    // spot pins, addressed by the delivered file rather than a guessed folder
    const pin = (slug: string, file: string) => {
      const r = row(slug);
      expect([slug, r[slotColumn(file)]]).toEqual([slug, artUrl(file)]);
    };
    pin('home-kitchen', 'aly00165-home-kitchen-department-banner.webp');
    pin('home-decor', 'aly00166-home-decor-category-card.webp');
    pin('decor-styling', 'aly00167-decor-styling-subcategory-thumb.webp');
    pin('toys-games', 'aly00203-toys-games-department-banner.webp');
    pin('games-puzzles', 'aly00208-games-puzzles-category-card.webp');
    pin('board-family-games', 'aly00209-board-family-games-subcategory-thumb.webp');
    pin('sports-fitness-outdoors', 'aly00228-sports-fitness-outdoors-department-banner.webp');
    pin('fitness-training', 'aly00229-fitness-training-category-card.webp');
    pin('cardio-home-training', 'aly00230-cardio-home-training-subcategory-thumb.webp');
  });

  test('reconciliation is idempotent and preserves an owner-set image', () => {
    const snapshot = db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all();
    apply(db);
    expect(db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all()).toEqual(snapshot);

    // a LIVE file the owner could plausibly have chosen: a dead path is a ref
    // the pass is obliged to replace, so it cannot demonstrate preservation.
    const custom = artUrl('aly00166-home-decor-category-card.webp')!;
    db.prepare("UPDATE categories SET image = ?, image_source = 'owner-photographed' WHERE slug = 'wall-art-mirrors'").run(custom);
    apply(db);
    const r = row('wall-art-mirrors');
    expect(r.image).toBe(custom);
    expect(r.image_source).toBe('owner-photographed');
  });

  test('the rendered department, category and subcategory pages stream the new art', async () => {
    const CategoryModule = await import('@/app/(public)/category/[...slug]/page');
    const render = async (slug: string[]) => {
      const el = await CategoryModule.default({ params: Promise.resolve({ slug }) } as any);
      return renderToStaticMarkup(el);
    };

    const homePage = await render(['home-kitchen']);
    expect(homePage).toContain(nextImageSrc(artUrl('aly00166-home-decor-category-card.webp')));
    expect(homePage).toContain(nextImageSrc(artUrl('aly00199-light-ventilation-category-card.webp')));
    expect(homePage).not.toContain('/images/categories/alaya-insider-category-home');

    const decor = await render(['home-kitchen', 'home-decor']);
    expect(decor).toContain(nextImageSrc(artUrl('aly00167-decor-styling-subcategory-thumb.webp')));
    expect(decor).toContain(nextImageSrc(artUrl('aly00170-rugs-soft-flooring-subcategory-thumb.webp')));

    const toysPage = await render(['toys-games']);
    expect(toysPage).toContain(nextImageSrc(artUrl('aly00204-building-making-play-category-card.webp')));
    expect(toysPage).toContain(nextImageSrc(artUrl('aly00224-outdoor-play-ride-ons-category-card.webp')));

    const games = await render(['toys-games', 'games-puzzles']);
    expect(games).toContain(nextImageSrc(artUrl('aly00209-board-family-games-subcategory-thumb.webp')));
    expect(games).toContain(nextImageSrc(artUrl('aly00211-jigsaw-brain-puzzles-subcategory-thumb.webp')));

    const sportsPage = await render(['sports-fitness-outdoors']);
    expect(sportsPage).toContain(nextImageSrc(artUrl('aly00229-fitness-training-category-card.webp')));
    expect(sportsPage).toContain(nextImageSrc(artUrl('aly00253-sports-lifestyle-fan-gear-category-card.webp')));

    const fitness = await render(['sports-fitness-outdoors', 'fitness-training']);
    expect(fitness).toContain(nextImageSrc(artUrl('aly00230-cardio-home-training-subcategory-thumb.webp')));
    expect(fitness).toContain(nextImageSrc(artUrl('aly00232-fitness-accessories-tracking-subcategory-thumb.webp')));
  });
});
