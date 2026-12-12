/**
 * UNIT DEPT-ART — the owner's reviewed Electronics & Computing (35 assets) and
 * Appliances & Climate (23 assets) image sets. Pins the accepted manifests to
 * the delivered bytes and their canonical taxonomy nodes, then verifies the
 * boot pass wiring:
 *
 *   - every entry exists, is WebP, and matches its pinned SHA-256 and size;
 *   - reconciliation wires exactly those 58 rows, records owner-generated
 *     provenance, supersedes the recognised prior art (supplier tiles, flat
 *     alyNNNNN-* uploads for the same node, department jpgs), preserves an
 *     owner-set custom value, and is idempotent;
 *   - the rendered pages stream the new department art.
 */
import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// PERF 2026-11-26: page art is delivered through /_next/image, so the rendered
// src is an optimizer URL rather than the raw path. The claim is unchanged — the
// right photograph reaches the right node — so the expectation is built the way
// next/image builds it.
const nextImageSrc = (u: string) => `/_next/image?url=${encodeURIComponent(u)}`;


const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-dept-art-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `da-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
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

const dims = (buf: Buffer) => {
  const fmt = buf.subarray(12, 16).toString('ascii');
  if (fmt === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
  if (fmt === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  const b = buf.readUInt32LE(21);
  return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 };
};
// SPEC RE-CUT twice: 2400x800 -> 4800x1600 (owner re-delivery) -> 1920x640
// (2026-12-11). The 4800px originals were 233 MB of repository and no visitor
// ever received more than 1920px (the hero band is sizes="100vw" and
// deviceSizes top out at 1920), which is why hPanel's clone timed out and every
// deploy failed. The bytes on disk are still the delivered bytes — re-pinned
// with scripts/repin-art-manifests.mjs — and the test pins what renders.
const expectedDims = (file: string) =>
  /department-banner/.test(file) ? [1920, 640] : /category-card/.test(file) ? [1200, 900] : [800, 800];
const isBanner = (file: string) => /-department-banner|-banner(-phone)?\.webp$/.test(file);
/** `aly00029-gaming-play-category-card.webp` → `gaming-play`. */
const slugOf = (file: string) => file.replace(/^aly\d{5}-/, '').replace(/-department-banner\.webp$|-banner-phone\.webp$|-banner\.webp$|-category-card\.webp$|-subcategory-thumb\.webp$/, '');

describe('UNIT DEPT-ART — Electronics and Appliances review sets', () => {
  let db: Database.Database;
  let electronic: Array<{ id: string; file: string; sha256: string }>;
  let appliance: Array<{ id: string; file: string; sha256: string }>;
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
    ({ ELECTRONICS_REVIEW_ART: electronic } = await import('@/lib/electronics-review-art'));
    ({ APPLIANCES_REVIEW_ART: appliance } = await import('@/lib/appliances-review-art'));
    ({ applyCategoryTaxonomy: apply } = await import('@/lib/category-taxonomy'));
  });

  const row = (slug: string) =>
    db.prepare('SELECT id, image, image_source, banner_image FROM categories WHERE slug = ?').get(slug) as any;

  // SUPERSEDED 2026-11-21 (owner upload): Electronics now ships a department
  // banner (ALY00001), so the set is 36 + 23 = 59 entries.
  test('the manifests are the delivered sets: 36 electronics + 23 appliances, unique ids', () => {
    expect(electronic.length).toBe(36);
    expect(appliance.length).toBe(23);
    const ids = [...electronic, ...appliance].map((a) => a.id);
    expect(new Set(ids).size).toBe(59);
    expect(new Set([...electronic, ...appliance].map((a) => a.file)).size).toBe(59);
  });

  test('every entry ships the exact delivered bytes as WebP with the specified dimensions', () => {
    for (const [dir, list] of [['electronics', electronic], ['home-appliances', appliance]] as const) {
      for (const a of list) {
        const p = path.join('public', 'images', 'categories', dir, a.file);
        expect(fs.existsSync(p)).toBe(true);
        const buf = fs.readFileSync(p);
        expect(crypto.createHash('sha256').update(buf).digest('hex')).toBe(a.sha256);
        expect(buf.subarray(8, 12).toString('ascii')).toBe('WEBP');
        const [w, h] = expectedDims(a.file);
        expect(dims(buf)).toEqual({ w, h });
      }
    }
  });

  test('wiring puts every entry in its lawful slot: tiles in `image`, banners in `banner_image`', () => {
    // SLOT LAW (owner ruling 2026-11-23, now enforced by the single wiring
    // pass): a 3:1 department banner may not sit in the 4:3 tile column and a
    // card may not sit in the banner slot. The old assertion counted only
    // `image LIKE …/aly%`, so it read the 2 banners as 2 missing rows and
    // called 57 of 59 a failure — the pass was right and the pin was counting
    // the wrong column.
    for (const [dir, set] of [['electronics', electronic], ['home-appliances', appliance]] as const) {
      for (const a of set) {
        const slug = slugOf(a.file);
        const r = row(slug);
        expect([slug, !!r]).toEqual([slug, true]);
        const expected = `/images/categories/${dir}/${a.file}`;
        if (isBanner(a.file)) {
          expect([slug, (r as any).banner_image]).toEqual([slug, expected]);
          // a banner never enters the tile column
          expect([slug, r.image]).toEqual([slug, '']);
        } else {
          expect([slug, r.image]).toEqual([slug, expected]);
          expect(r.image_source).toBe('owner-generated');
          expect(r.image).not.toMatch(/alaya-insider-category-/);
        }
      }
    }
    // canonical rows keep their verified values
    expect(row('electronics').banner_image).toBe('/images/categories/electronics/aly00001-electronics-department-banner.webp');
    expect(row('personal-tech-mobile').image).toBe('/images/categories/electronics/aly00002-personal-tech-mobile-category-card.webp');
    expect(row('smart-home-wi-fi').image).toBe('/images/categories/electronics/aly00019-smart-home-wi-fi-subcategory-thumb.webp');
    expect(row('home-appliances').banner_image).toBe('/images/categories/home-appliances/aly00037-home-appliances-department-banner.webp');
    expect(row('air-climate').image).toBe('/images/categories/home-appliances/aly00051-air-climate-category-card.webp');
    expect(row('heating-room-climate').image).toBe('/images/categories/home-appliances/aly00054-heating-room-climate-subcategory-thumb.webp');
  });

  test('reconciliation is idempotent and preserves an owner-set image', () => {
    const snapshot = db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all();
    apply(db);
    expect(db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all()).toEqual(snapshot);

    // The fixture must point at a file that EXISTS. The first version of this
    // test used `/images/categories/electronics-owner-custom.webp`, a path with
    // nothing behind it: the pass treats a dead ref as a 404 to be replaced
    // (its `mayReplace` law), so "overwritten" was the correct behaviour and
    // the assertion was testing an impossible state. A live file the owner
    // really chose — another node's card — is what "owner-set" means.
    const custom = '/images/categories/electronics/aly00002-personal-tech-mobile-category-card.webp';
    db.prepare("UPDATE categories SET image = ?, image_source = 'owner-photographed' WHERE slug = 'gaming-play'").run(custom);
    apply(db);
    const r = row('gaming-play');
    expect(r.image).toBe(custom);
    expect(r.image_source).toBe('owner-photographed');
  });

  test('the rendered pages stream the new department art', async () => {
    // restore gaming-play for the render assertion
    db.prepare("UPDATE categories SET image = '/images/categories/electronics/aly00029-gaming-play-category-card.webp' WHERE slug = 'gaming-play'").run();
    const CategoryModule = await import('@/app/(public)/category/[...slug]/page');
    const render = async (slug: string[]) => {
      const el = await CategoryModule.default({ params: Promise.resolve({ slug }) } as any);
      return renderToStaticMarkup(el);
    };

    const electronics = await render(['electronics']);
    expect(electronics).toContain(nextImageSrc('/images/categories/electronics/aly00002-personal-tech-mobile-category-card.webp'));
    expect(electronics).toContain(nextImageSrc('/images/categories/electronics/aly00033-power-connectivity-category-card.webp'));
    expect(electronics).not.toContain('/images/categories/alaya-insider-category-electronics-');

    const air = await render(['home-appliances', 'air-climate']);
    expect(air).toContain(nextImageSrc('/images/categories/home-appliances/aly00052-air-conditioners-subcategory-thumb.webp'));
    expect(air).toContain(nextImageSrc('/images/categories/home-appliances/aly00055-air-purifiers-filters-subcategory-thumb.webp'));
  });
});
