/**
 * THE 902-IMAGE PACKAGE (owner order, 2026-11-21).
 *
 * The owner's batch spec (data/category-image-prompts/
 * alaya_master_prompts_taxonomy.csv) gives every one of the 451 taxonomy nodes
 * TWO images — a standard image and a wide banner — for 902 files, all saved
 * under per-department folders. This suite owns the parts of that order that
 * are wiring, not pixels:
 *
 *   A. THE MANIFEST is generated from the CSV and covers 451 nodes / 902 paths
 *      with the CSV's sha pinned, so the site can never drift from the spec.
 *   B. THE LAYOUT is per-department: every node path in the manifest resolves
 *      under /images/categories/<department-slug>/, and no package file is left
 *      duplicated at the flat root (the 99 originals were moved, not copied).
 *   C. THE BOOT PASS wires bytes-first: a node with a rendered standard image
 *      gets it in `image`, the same path in `card_image`, and its banner in
 *      `banner_image`; a node whose files are still pending keeps its previous
 *      art untouched; an owner-managed image is never overwritten.
 *   D. THE PAGES use the pairs: the category page header prefers the banner,
 *      the homepage reads the department card.
 */
import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-pkg-902-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({ v4: () => `pkg-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}` }));
jest.mock('next/headers', () => ({ headers: async () => ({ get: () => undefined }) }));
jest.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND'); },
  permanentRedirect: (url: string) => { throw new Error('Y_PERM:' + url); },
  redirect: (url: string) => { throw new Error('REDIRECT:' + url); },
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock('next/link', () => ({ __esModule: true, default: (props: any) => props.children }));

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

const IMG_ROOT = path.join('public', 'images', 'categories');
const DEPARTMENTS = [
  'electronics', 'home-appliances', 'fashion', 'beauty', 'health-wellness', 'home-kitchen',
  'toys-games', 'sports-fitness-outdoors', 'automotive-mobility', 'arts-crafts-sewing',
  'tools-home-improvement-industrial', 'lawn-garden', 'travel', 'collectibles-art-handmade',
  'party-seasonal-gifts',
];

describe('902-IMAGE PACKAGE — manifest, layout, wiring, pages', () => {
  let db: Database.Database;
  let NODE_ART: any[];
  let manifestSha: string;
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
    ({ NODE_ART, NODE_ART_MANIFEST_SHA256: manifestSha } = await import('@/lib/category-image-manifest'));
    ({ applyCategoryTaxonomy: apply } = await import('@/lib/category-taxonomy'));
  });

  const row = (slug: string) =>
    db.prepare('SELECT id, image, card_image, banner_image, image_source FROM categories WHERE slug = ?').get(slug) as any;

  // A. ── THE MANIFEST ──────────────────────────────────────────────────────
  describe('A — the manifest is the batch spec', () => {
    test('451 nodes, two image paths each, sha pinned to the CSV', () => {
      expect(NODE_ART.length).toBe(451);
      expect(NODE_ART.filter((n) => n.level === 1).length).toBe(15);
      expect(NODE_ART.filter((n) => n.level === 2).length).toBe(103);
      expect(NODE_ART.filter((n) => n.level === 3).length).toBe(333);
      expect(new Set(NODE_ART.map((n) => n.id)).size).toBe(451);
      for (const n of NODE_ART) {
        expect(n.card).toMatch(/^\/images\/categories\/[a-z-]+\/aly\d{5}-[a-z0-9-]+\.webp$/);
        expect(n.banner).toMatch(/-department-banner|-category-banner|-subcategory-banner/);
      }
      const paths = new Set(NODE_ART.flatMap((n) => [n.card, n.banner]));
      expect(paths.size).toBe(902);
      expect(manifestSha).toMatch(/^[0-9a-f]{64}$/);
      const csv = fs.readFileSync('data/category-image-prompts/alaya_master_prompts_taxonomy.csv');
      expect(require('crypto').createHash('sha256').update(csv).digest('hex')).toBe(manifestSha);
    });

    test('asset types keep the spec sizes (cards 4:3, banners per level)', () => {
      const ratio = (n: any) => (n.card.includes('subcategory-thumb') ? '1:1' : '4:3');
      expect(NODE_ART.filter((n) => n.level === 1).every((n) => ratio(n) === '4:3')).toBe(true);
      expect(NODE_ART.filter((n) => n.level === 3).every((n) => ratio(n) === '1:1')).toBe(true);
      expect(NODE_ART.filter((n) => n.level === 1).every((n) => n.banner.includes('department-banner'))).toBe(true);
      expect(NODE_ART.filter((n) => n.level > 1).every((n) => !n.banner.includes('department-banner'))).toBe(true);
    });
  });

  // B. ── THE LAYOUT ────────────────────────────────────────────────────────
  describe('B — per-department folders (the CSV save_path)', () => {
    test('every manifest path sits under a known department folder', () => {
      for (const n of NODE_ART) {
        for (const p of [n.card, n.banner]) {
          const dept = p.split('/')[3];
          expect(DEPARTMENTS).toContain(dept);
        }
      }
      for (const d of DEPARTMENTS) {
        expect(fs.existsSync(path.join(IMG_ROOT, d))).toBe(true);
      }
    });

    test('no package file is duplicated at the flat root', () => {
      const names = new Set<string>();
      for (const d of DEPARTMENTS) {
        for (const f of fs.readdirSync(path.join(IMG_ROOT, d))) names.add(f);
      }
      const root = fs.readdirSync(IMG_ROOT).filter((f) => fs.statSync(path.join(IMG_ROOT, f)).isFile());
      expect(root.filter((f) => names.has(f))).toEqual([]);
    });
  });

  // C. ── THE BOOT PASS ─────────────────────────────────────────────────────
  describe('C — bytes-first wiring onto the three columns', () => {
    test('rendered nodes carry their card in image+card_image and their banner in banner_image', () => {
      apply(db);
      let wired = 0;
      for (const n of NODE_ART) {
        const cardOnDisk = fs.existsSync(path.join('public', n.card));
        if (!cardOnDisk) continue;
        const node = (await0(n, db, row));
        if (!node) continue;
        wired++;
        expect(node.image).toBe(n.card);
        expect(node.card_image).toBe(n.card);
        expect(node.image_source).toBe('owner-generated');
        if (fs.existsSync(path.join('public', n.banner))) expect(node.banner_image).toBe(n.banner);
      }
      expect(wired).toBeGreaterThan(0);
    });

    test('a node whose files are still pending keeps its previous art', () => {
      apply(db);
      for (const n of NODE_ART) {
        if (fs.existsSync(path.join('public', n.card))) continue;
        const r = db.prepare('SELECT image FROM categories WHERE slug = ?').get(slugFor(n.id)) as any;
        if (r) expect(r.image).not.toBe(n.card);
      }
    });

    test('idempotent, and an owner-managed image is never overwritten', () => {
      const snapshot = db.prepare('SELECT slug, image, card_image, banner_image, image_source FROM categories ORDER BY slug').all();
      apply(db);
      expect(db.prepare('SELECT slug, image, card_image, banner_image, image_source FROM categories ORDER BY slug').all()).toEqual(snapshot);

      const custom = '/images/categories/owner-upload.webp';
      db.prepare("UPDATE categories SET image = ?, image_source = 'owner-photographed' WHERE slug = 'electronics'").run(custom);
      apply(db);
      const r = row('electronics');
      expect(r.image).toBe(custom);
      expect(r.image_source).toBe('owner-photographed');
      // the package columns still describe the package
      expect(r.card_image).toMatch(/aly00001-electronics-department-card\.webp$/);
    });
  });

  // D. ── THE PAGES ──────────────────────────────────────────────────────────
  describe('D — pages use the pair', () => {
    test('the category page header prefers the banner, the standard image is the fallback', async () => {
      apply(db);
      const CategoryModule = await import('@/app/(public)/category/[...slug]/page');
      const html = await renderPage(CategoryModule, ['fashion']);
      const r = row('fashion');
      const expected = r.banner_image || r.image;
      expect(html).toContain(`src="${expected}"`);
      const meta = await CategoryModule.generateMetadata({ params: Promise.resolve({ slug: ['fashion'] }) } as any);
      const urls = ((meta as any)?.openGraph?.images ?? []).map((i: any) => (typeof i === 'string' ? i : i.url));
      expect(urls.join(' ')).toContain(expected);
    });

    test('the homepage department grid renders the card image', async () => {
      apply(db);
      const HomePage = (await import('@/app/(public)/page')).default;
      const html = await renderPage({ default: HomePage }, undefined);
      const r = row('fashion');
      expect(html).toContain(r.card_image || r.image);
    });
  });
});

/** Map a node id to its plan slug without re-reading the plan file. */
let planById: Map<string, any> | null = null;
function slugFor(id: string): string {
  if (!planById) {
    const { TAXONOMY_V1 } = require('@/lib/taxonomy-v1');
    planById = new Map(TAXONOMY_V1.map((n: any) => [n.id, n]));
  }
  return planById!.get(id)?.slug ?? '';
}
function await0(n: any, _db: any, read: (slug: string) => any) {
  const slug = slugFor(n.id);
  return slug ? read(slug) : null;
}
/**
 * Render a page component the way Next calls it: a category page takes
 * `{ params: Promise<{ slug }> }`, the homepage takes nothing.
 */
async function renderPage(mod: any, slug: string[] | undefined): Promise<string> {
  const { renderToStaticMarkup } = await import('react-dom/server');
  const el = slug ? await mod.default({ params: Promise.resolve({ slug }) }) : await mod.default();
  return renderToStaticMarkup(el);
}
