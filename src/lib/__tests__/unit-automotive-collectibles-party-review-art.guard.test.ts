/**
 * UNIT DEPT-ART (Automotive/Collectibles/Party/Garden/Travel/Arts/Tools) —
 * the owner's reviewed Automotive & Mobility (29 assets), Collectibles, Art &
 * Handmade (24), Party, Seasonal & Gifts (28), Garden, Patio & Outdoor Living
 * (29), Luggage & Travel (25), Arts, Crafts & Sewing (28) and Tools, Home
 * Improvement & Industrial (33) image sets, uploaded flat to main. Pins the
 * accepted manifests to the delivered bytes and their canonical taxonomy
 * nodes, then verifies boot-pass wiring:
 *
 *   - every entry exists, matches its pinned SHA-256 and dimensions;
 *   - reconciliation wires exactly those 196 rows, records owner-generated
 *     provenance, supersedes recognised prior art (party-essentials.jpg),
 *     preserves an owner-set custom value, and is idempotent;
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
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-acp-art-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `acp-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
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


/**
 * 902-image package (owner, 2026-11-21): every package asset now lives in its
 * department folder (the CSV's own save_path), so a manifest filename resolves
 * to a path by looking in the department folders first and the flat root last.
 * Pins derive from the bytes on disk instead of hard-coding a layout.
 */
const artPath = (file: string): string => {
  const base = path.join('public', 'images', 'categories');
  let found = path.join(base, file);
  if (!fs.existsSync(found)) {
    for (const dir of fs.readdirSync(base)) {
      const cand = path.join(base, dir, file);
      if (fs.statSync(path.join(base, dir)).isDirectory() && fs.existsSync(cand)) { found = cand; break; }
    }
  }
  return found;
};
const artExpected = (file: string): string => {
  const p = artPath(file);
  const card = p.replace(/-department-banner\.webp$/, '-department-card.webp');
  if (/-department-banner\.webp$/.test(p) && fs.existsSync(card)) return card.slice('public'.length).split(path.sep).join('/');
  return artUrl(file);
};

const artUrl = (file: string) => artPath(file).slice('public'.length).split(path.sep).join('/');

describe('UNIT DEPT-ART — Automotive, Collectibles and Party review sets', () => {
  let db: Database.Database;
  let automotive: Art[];
  let collectibles: Art[];
  let party: Art[];
  let garden: Art[];
  let travel: Art[];
  let arts: Art[];
  let tools: Art[];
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
    ({ AUTOMOTIVE_REVIEW_ART: automotive } = await import('@/lib/automotive-review-art'));
    ({ COLLECTIBLES_REVIEW_ART: collectibles } = await import('@/lib/collectibles-review-art'));
    ({ PARTY_REVIEW_ART: party } = await import('@/lib/party-review-art'));
    ({ LAWN_GARDEN_REVIEW_ART: garden } = await import('@/lib/lawn-garden-review-art'));
    ({ TRAVEL_REVIEW_ART: travel } = await import('@/lib/travel-review-art'));
    ({ ARTS_CRAFTS_SEWING_REVIEW_ART: arts } = await import('@/lib/arts-crafts-sewing-review-art'));
    ({ TOOLS_HOME_IMPROVEMENT_INDUSTRIAL_REVIEW_ART: tools } = await import('@/lib/tools-home-improvement-industrial-review-art'));
    ({ applyCategoryTaxonomy: apply } = await import('@/lib/category-taxonomy'));
    all = [...automotive, ...collectibles, ...party, ...garden, ...travel, ...arts, ...tools];
  });

  const row = (slug: string) =>
    db.prepare('SELECT id, image, image_source FROM categories WHERE slug = ?').get(slug) as any;

  test('the manifests are the delivered sets: 29 + 24 + 28 + 29 + 25 + 28 + 33, unique ids and files', () => {
    expect(automotive.length).toBe(29);
    expect(collectibles.length).toBe(24);
    expect(party.length).toBe(28);
    expect(garden.length).toBe(29);
    expect(travel.length).toBe(25);
    expect(arts.length).toBe(28);
    expect(tools.length).toBe(33);
    expect(all.length).toBe(196);
    expect(new Set(all.map((a) => a.id)).size).toBe(196);
    expect(new Set(all.map((a) => a.file)).size).toBe(196);
    expect(all.every((a) => a.file.startsWith(a.id.toLowerCase() + '-'))).toBe(true);
  });

  test('every entry ships the exact delivered bytes with its pinned hash and dimensions', () => {
    for (const a of all) {
      const p = artPath(a.file);
      expect(fs.existsSync(p)).toBe(true);
      const buf = fs.readFileSync(p);
      expect(crypto.createHash('sha256').update(buf).digest('hex')).toBe(a.sha256);
      const [w, h] = /department-banner/.test(a.file)
        ? [2400, 800]
        : /category-card/.test(a.file) ? [1200, 900] : [800, 800];
      expect(webpDims(buf)).toEqual({ w, h });
      expect(a.file).not.toMatch(/-category-banner\./);
    }
  });

  test('wiring covers all 196 rows with owner-generated provenance and no prior art', async () => {
    const { TAXONOMY_V1 } = await import('@/lib/taxonomy-v1');
    for (const a of all) {
      const node = TAXONOMY_V1.find((n) => n.id === a.id)!;
      expect(node).toBeTruthy();
      const r = row(node.slug);
      expect(r).toBeTruthy();
      expect([node.slug, r.image]).toEqual([node.slug, artExpected(a.file)]);
      expect(r.image_source).toBe('owner-generated');
      expect(r.image).not.toMatch(/alaya-insider-category-|-category-banner\./);
    }
    expect(row('automotive-mobility').image).toBe(
      artExpected('aly00256-automotive-mobility-department-banner.webp'),
    );
    expect(row('car-accessories-comfort').image).toBe(
      artExpected('aly00257-car-accessories-comfort-category-card.webp'),
    );
    expect(row('interior-storage-seat-comfort').image).toBe(
      artExpected('aly00258-interior-storage-seat-comfort-subcategory-thumb.webp'),
    );
    expect(row('collectibles-art-handmade').image).toBe(
      artExpected('aly00400-collectibles-art-handmade-department-banner.webp'),
    );
    expect(row('original-art-prints').image).toBe(
      artExpected('aly00401-original-art-prints-category-card.webp'),
    );
    expect(row('original-paintings-works-on-paper').image).toBe(
      artExpected('aly00402-original-paintings-works-on-paper-subcategory-thumb.webp'),
    );
    expect(row('party-seasonal-gifts').image).toBe(
      artExpected('aly00424-party-seasonal-gifts-department-banner.webp'),
    );
    // party-essentials.jpg is recognised prior art: the owner's card supersedes it.
    expect(row('party-essentials').image).toBe(
      artExpected('aly00425-party-essentials-category-card.webp'),
    );
    expect(row('party-kits-table-settings').image).toBe(
      artExpected('aly00426-party-kits-table-settings-subcategory-thumb.webp'),
    );
    expect(row('lawn-garden').image).toBe(
      artExpected('aly00346-lawn-garden-department-banner.webp'),
    );
    expect(row('growing-plant-care').image).toBe(
      artExpected('aly00347-growing-plant-care-category-card.webp'),
    );
    expect(row('plants-seeds-bulbs').image).toBe(
      artExpected('aly00348-plants-seeds-bulbs-subcategory-thumb.webp'),
    );
    // travel.jpg is recognised prior art: the owner's banner supersedes it.
    expect(row('travel').image).toBe(
      artExpected('aly00375-travel-department-banner.webp'),
    );
    expect(row('luggage-suitcases').image).toBe(
      artExpected('aly00376-luggage-suitcases-category-card.webp'),
    );
    expect(row('checked-luggage-suitcase-sets').image).toBe(
      artExpected('aly00377-checked-luggage-suitcase-sets-subcategory-thumb.webp'),
    );
    expect(row('arts-crafts-sewing').image).toBe(
      artExpected('aly00285-arts-crafts-sewing-department-banner.webp'),
    );
    expect(row('drawing-painting').image).toBe(
      artExpected('aly00286-drawing-painting-category-card.webp'),
    );
    expect(row('drawing-illustration').image).toBe(
      artExpected('aly00287-drawing-illustration-subcategory-thumb.webp'),
    );
    expect(row('tools-home-improvement-industrial').image).toBe(
      artExpected('aly00313-tools-home-improvement-industrial-department-banner.webp'),
    );
    expect(row('hand-tools-measuring').image).toBe(
      artExpected('aly00314-hand-tools-measuring-category-card.webp'),
    );
    expect(row('screwdrivers-pliers-wrenches').image).toBe(
      artExpected('aly00315-screwdrivers-pliers-wrenches-subcategory-thumb.webp'),
    );
  });

  test('reconciliation is idempotent and preserves an owner-set image', () => {
    const snapshot = db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all();
    apply(db);
    expect(db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all()).toEqual(snapshot);

    const custom = '/images/categories/acp-owner-custom.webp';
    db.prepare("UPDATE categories SET image = ?, image_source = 'owner-photographed' WHERE slug = 'display-cases-stands'").run(custom);
    apply(db);
    const r = row('display-cases-stands');
    expect(r.image).toBe(custom);
    expect(r.image_source).toBe('owner-photographed');
  });

  test('the rendered department, category and subcategory pages stream the new art', async () => {
    const CategoryModule = await import('@/app/(public)/category/[...slug]/page');
    const render = async (slug: string[]) => {
      const el = await CategoryModule.default({ params: Promise.resolve({ slug }) } as any);
      return renderToStaticMarkup(el);
    };

    const auto = await render(['automotive-mobility']);
    expect(auto).toContain('src="' + artExpected('aly00257-car-accessories-comfort-category-card.webp') + '"');
    expect(auto).toContain('src="' + artExpected('aly00281-road-trips-garage-basics-category-card.webp') + '"');
    expect(auto).not.toContain('/images/categories/alaya-insider-category-automotive');

    const carCare = await render(['automotive-mobility', 'car-care-detailing']);
    expect(carCare).toContain('src="' + artExpected('aly00266-wash-surface-care-subcategory-thumb.webp') + '"');
    expect(carCare).toContain('src="' + artExpected('aly00268-fluids-maintenance-supplies-subcategory-thumb.webp') + '"');

    const collect = await render(['collectibles-art-handmade']);
    expect(collect).toContain('src="' + artExpected('aly00401-original-art-prints-category-card.webp') + '"');
    expect(collect).toContain('src="' + artExpected('aly00421-collecting-display-care-category-card.webp') + '"');

    const art = await render(['collectibles-art-handmade', 'original-art-prints']);
    expect(art).toContain('src="' + artExpected('aly00402-original-paintings-works-on-paper-subcategory-thumb.webp') + '"');
    expect(art).toContain('src="' + artExpected('aly00404-sculpture-art-objects-subcategory-thumb.webp') + '"');

    const partyPage = await render(['party-seasonal-gifts']);
    expect(partyPage).toContain('src="' + artExpected('aly00425-party-essentials-category-card.webp') + '"');
    expect(partyPage).toContain('src="' + artExpected('aly00449-cake-celebration-baking-category-card.webp') + '"');

    const hosting = await render(['party-seasonal-gifts', 'party-essentials']);
    expect(hosting).toContain('src="' + artExpected('aly00426-party-kits-table-settings-subcategory-thumb.webp') + '"');
    expect(hosting).toContain('src="' + artExpected('aly00428-party-favors-guest-gifts-subcategory-thumb.webp') + '"');

    const gardenPage = await render(['lawn-garden']);
    expect(gardenPage).toContain('src="' + artExpected('aly00347-growing-plant-care-category-card.webp') + '"');
    expect(gardenPage).toContain('src="' + artExpected('aly00371-pools-water-outdoor-storage-category-card.webp') + '"');

    const growing = await render(['lawn-garden', 'growing-plant-care']);
    expect(growing).toContain('src="' + artExpected('aly00348-plants-seeds-bulbs-subcategory-thumb.webp') + '"');
    expect(growing).toContain('src="' + artExpected('aly00350-pots-planters-greenhouse-basics-subcategory-thumb.webp') + '"');

    const travelPage = await render(['travel']);
    expect(travelPage).toContain('src="' + artExpected('aly00376-luggage-suitcases-category-card.webp') + '"');
    expect(travelPage).toContain('src="' + artExpected('aly00396-weekend-work-trips-category-card.webp') + '"');

    const cabin = await render(['travel', 'luggage-suitcases']);
    expect(cabin).toContain('src="' + artExpected('aly00377-checked-luggage-suitcase-sets-subcategory-thumb.webp') + '"');
    expect(cabin).toContain('src="' + artExpected('aly00379-luggage-covers-tags-locks-subcategory-thumb.webp') + '"');

    const artsPage = await render(['arts-crafts-sewing']);
    expect(artsPage).toContain('src="' + artExpected('aly00286-drawing-painting-category-card.webp') + '"');
    expect(artsPage).toContain('src="' + artExpected('aly00310-studio-tools-storage-category-card.webp') + '"');

    const drawing = await render(['arts-crafts-sewing', 'drawing-painting']);
    expect(drawing).toContain('src="' + artExpected('aly00287-drawing-illustration-subcategory-thumb.webp') + '"');
    expect(drawing).toContain('src="' + artExpected('aly00289-printmaking-mixed-media-subcategory-thumb.webp') + '"');

    const toolsPage = await render(['tools-home-improvement-industrial']);
    expect(toolsPage).toContain('src="' + artExpected('aly00314-hand-tools-measuring-category-card.webp') + '"');
    expect(toolsPage).toContain('src="' + artExpected('aly00342-safety-measuring-industrial-supplies-category-card.webp') + '"');

    const handTools = await render(['tools-home-improvement-industrial', 'hand-tools-measuring']);
    expect(handTools).toContain('src="' + artExpected('aly00315-screwdrivers-pliers-wrenches-subcategory-thumb.webp') + '"');
    expect(handTools).toContain('src="' + artExpected('aly00317-cutting-finishing-hand-tools-subcategory-thumb.webp') + '"');
  });
});
