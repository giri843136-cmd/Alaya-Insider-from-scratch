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
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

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
    db.prepare('SELECT id, image, image_source FROM categories WHERE slug = ?').get(slug) as any;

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
      const p = path.join('public', 'images', 'categories', a.file);
      expect(fs.existsSync(p)).toBe(true);
      const buf = fs.readFileSync(p);
      expect(crypto.createHash('sha256').update(buf).digest('hex')).toBe(a.sha256);
      // PIN RE-POINTED BY NAME (2026-11-19 owner re-delivery): the Beauty
      // department banner is now the 1920x1080 webp that replaced the
      // 1663x946 png of the same artwork.
      const [w, h] = /aly00102-beauty-department-banner\.webp$/.test(a.file)
        ? [1920, 1080]
        : /department-banner/.test(a.file)
          ? a.file.endsWith('.png') ? [1663, 946] : [2400, 800]
          : /category-card/.test(a.file) ? [1200, 900] : [800, 800];
      expect(dims(buf)).toEqual({ w, h });
      expect(a.file).not.toMatch(/-category-banner\./);
    }
  });

  test('wiring covers all 63 rows with owner-generated provenance and no prior art', async () => {
    const { TAXONOMY_V1 } = await import('@/lib/taxonomy-v1');
    const all = [...beauty, ...health];
    for (const a of all) {
      const node = TAXONOMY_V1.find((n) => n.id === a.id)!;
      expect(node).toBeTruthy();
      const r = row(node.slug);
      expect(r).toBeTruthy();
      expect([node.slug, r.image]).toEqual([node.slug, '/images/categories/' + a.file]);
      expect(r.image_source).toBe('owner-generated');
      expect(r.image).not.toMatch(/alaya-insider-category-|-category-banner\./);
    }
    // PIN RE-POINTED BY NAME (2026-11-19 owner re-delivery): the webp is the
    // reviewed banner now.
    expect(row('beauty').image).toBe('/images/categories/aly00102-beauty-department-banner.webp');
    expect(row('skincare').image).toBe('/images/categories/aly00103-skincare-category-card.webp');
    expect(row('cleansers-makeup-removal').image).toBe(
      '/images/categories/aly00104-cleansers-makeup-removal-subcategory-thumb.webp',
    );
    expect(row('health-wellness').image).toBe(
      '/images/categories/aly00137-health-wellness-department-banner.webp',
    );
    expect(row('supplements-everyday-nutrition').image).toBe(
      '/images/categories/aly00138-supplements-everyday-nutrition-category-card.webp',
    );
    expect(row('vitamins-minerals').image).toBe(
      '/images/categories/aly00139-vitamins-minerals-subcategory-thumb.webp',
    );
  });

  test('reconciliation is idempotent and preserves an owner-set image', () => {
    const snapshot = db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all();
    apply(db);
    expect(db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all()).toEqual(snapshot);

    const custom = '/images/categories/beauty-owner-custom.webp';
    db.prepare("UPDATE categories SET image = ?, image_source = 'owner-photographed' WHERE slug = 'skincare'").run(custom);
    apply(db);
    const r = row('skincare');
    expect(r.image).toBe(custom);
    expect(r.image_source).toBe('owner-photographed');
  });

  test('the rendered department and subcategory pages stream the new art', async () => {
    db.prepare("UPDATE categories SET image = '/images/categories/aly00103-skincare-category-card.webp' WHERE slug = 'skincare'").run();
    const CategoryModule = await import('@/app/(public)/category/[...slug]/page');
    const render = async (slug: string[]) => {
      const el = await CategoryModule.default({ params: Promise.resolve({ slug }) } as any);
      return renderToStaticMarkup(el);
    };

    const beautyPage = await render(['beauty']);
    expect(beautyPage).toContain('src="/images/categories/aly00103-skincare-category-card.webp"');
    expect(beautyPage).toContain('src="/images/categories/aly00133-daily-grooming-oral-care-category-card.webp"');
    expect(beautyPage).not.toContain('/images/categories/alaya-insider-category-beauty-');

    const skin = await render(['beauty', 'skincare']);
    expect(skin).toContain('src="/images/categories/aly00104-cleansers-makeup-removal-subcategory-thumb.webp"');
    expect(skin).toContain('src="/images/categories/aly00108-masks-exfoliants-skincare-tools-subcategory-thumb.webp"');

    const healthPage = await render(['health-wellness']);
    expect(healthPage).toContain('src="/images/categories/aly00138-supplements-everyday-nutrition-category-card.webp"');
    expect(healthPage).toContain('src="/images/categories/aly00162-vision-hearing-comfort-category-card.webp"');
    expect(healthPage).not.toContain('/images/categories/alaya-insider-category-health-');

    const vitamins = await render(['health-wellness', 'supplements-everyday-nutrition']);
    expect(vitamins).toContain('src="/images/categories/aly00139-vitamins-minerals-subcategory-thumb.webp"');
  });
});
