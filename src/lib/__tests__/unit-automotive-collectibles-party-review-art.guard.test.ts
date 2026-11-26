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
import { artPath, artUrl, expectedDims, slotColumn } from '~/testing/art-slots';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// PERF 2026-11-26: page art is delivered through /_next/image, so the rendered
// src is an optimizer URL rather than the raw path. The claim these assertions
// make is unchanged — the right photograph reaches the right node — so the
// expected src is built the way next/image builds it.
const nextImageSrc = (u: string) => `/_next/image?url=${encodeURIComponent(u)}`;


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
    db.prepare('SELECT id, image, image_source, banner_image FROM categories WHERE slug = ?').get(slug) as any;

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
      expect([a.file, !!p]).toEqual([a.file, true]);
      const buf = fs.readFileSync(p as string);
      expect(crypto.createHash('sha256').update(buf).digest('hex')).toBe(a.sha256);
      const [w, h] = expectedDims(a.file); // department banners: 4800x1600
      expect(webpDims(buf)).toEqual({ w, h });
      expect(a.file).not.toMatch(/-category-banner\./);
    }
  });

  test('wiring puts all 196 entries in their lawful slot, with owner-generated provenance', async () => {
    const { TAXONOMY_V1 } = await import('@/lib/taxonomy-v1');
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
        expect(r.image).not.toMatch(/alaya-insider-category-|-category-banner\./);
      }
    }
    const pin = (slug: string, file: string) => {
      const r = row(slug);
      expect([slug, r[slotColumn(file)]]).toEqual([slug, artUrl(file)]);
    };
    pin('automotive-mobility', 'aly00256-automotive-mobility-department-banner.webp');
    pin('car-accessories-comfort', 'aly00257-car-accessories-comfort-category-card.webp');
    pin('interior-storage-seat-comfort', 'aly00258-interior-storage-seat-comfort-subcategory-thumb.webp');
  });

  test('reconciliation is idempotent and preserves an owner-set image', () => {
    const snapshot = db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all();
    apply(db);
    expect(db.prepare('SELECT slug, image, image_source FROM categories ORDER BY slug').all()).toEqual(snapshot);

    // a LIVE file: a path with nothing behind it is a ref the pass must replace
    const custom = artUrl('aly00257-car-accessories-comfort-category-card.webp')!;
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
    expect(auto).toContain(nextImageSrc(artUrl('aly00257-car-accessories-comfort-category-card.webp')));
    expect(auto).toContain(nextImageSrc(artUrl('aly00281-road-trips-garage-basics-category-card.webp')));
    expect(auto).not.toContain('/images/categories/alaya-insider-category-automotive');

    const carCare = await render(['automotive-mobility', 'car-care-detailing']);
    expect(carCare).toContain(nextImageSrc(artUrl('aly00266-wash-surface-care-subcategory-thumb.webp')));
    expect(carCare).toContain(nextImageSrc(artUrl('aly00268-fluids-maintenance-supplies-subcategory-thumb.webp')));

    const collect = await render(['collectibles-art-handmade']);
    expect(collect).toContain(nextImageSrc(artUrl('aly00401-original-art-prints-category-card.webp')));
    expect(collect).toContain(nextImageSrc(artUrl('aly00421-collecting-display-care-category-card.webp')));

    const art = await render(['collectibles-art-handmade', 'original-art-prints']);
    expect(art).toContain(nextImageSrc(artUrl('aly00402-original-paintings-works-on-paper-subcategory-thumb.webp')));
    expect(art).toContain(nextImageSrc(artUrl('aly00404-sculpture-art-objects-subcategory-thumb.webp')));

    const partyPage = await render(['party-seasonal-gifts']);
    expect(partyPage).toContain(nextImageSrc(artUrl('aly00425-party-essentials-category-card.webp')));
    expect(partyPage).toContain(nextImageSrc(artUrl('aly00449-cake-celebration-baking-category-card.webp')));

    const hosting = await render(['party-seasonal-gifts', 'party-essentials']);
    expect(hosting).toContain(nextImageSrc(artUrl('aly00426-party-kits-table-settings-subcategory-thumb.webp')));
    expect(hosting).toContain(nextImageSrc(artUrl('aly00428-party-favors-guest-gifts-subcategory-thumb.webp')));

    const gardenPage = await render(['lawn-garden']);
    expect(gardenPage).toContain(nextImageSrc(artUrl('aly00347-growing-plant-care-category-card.webp')));
    expect(gardenPage).toContain(nextImageSrc(artUrl('aly00371-pools-water-outdoor-storage-category-card.webp')));

    const growing = await render(['lawn-garden', 'growing-plant-care']);
    expect(growing).toContain(nextImageSrc(artUrl('aly00348-plants-seeds-bulbs-subcategory-thumb.webp')));
    expect(growing).toContain(nextImageSrc(artUrl('aly00350-pots-planters-greenhouse-basics-subcategory-thumb.webp')));

    const travelPage = await render(['travel']);
    expect(travelPage).toContain(nextImageSrc(artUrl('aly00376-luggage-suitcases-category-card.webp')));
    expect(travelPage).toContain(nextImageSrc(artUrl('aly00396-weekend-work-trips-category-card.webp')));

    const cabin = await render(['travel', 'luggage-suitcases']);
    expect(cabin).toContain(nextImageSrc(artUrl('aly00377-checked-luggage-suitcase-sets-subcategory-thumb.webp')));
    expect(cabin).toContain(nextImageSrc(artUrl('aly00379-luggage-covers-tags-locks-subcategory-thumb.webp')));

    const artsPage = await render(['arts-crafts-sewing']);
    expect(artsPage).toContain(nextImageSrc(artUrl('aly00286-drawing-painting-category-card.webp')));
    expect(artsPage).toContain(nextImageSrc(artUrl('aly00310-studio-tools-storage-category-card.webp')));

    const drawing = await render(['arts-crafts-sewing', 'drawing-painting']);
    expect(drawing).toContain(nextImageSrc(artUrl('aly00287-drawing-illustration-subcategory-thumb.webp')));
    expect(drawing).toContain(nextImageSrc(artUrl('aly00289-printmaking-mixed-media-subcategory-thumb.webp')));

    const toolsPage = await render(['tools-home-improvement-industrial']);
    expect(toolsPage).toContain(nextImageSrc(artUrl('aly00314-hand-tools-measuring-category-card.webp')));
    expect(toolsPage).toContain(nextImageSrc(artUrl('aly00342-safety-measuring-industrial-supplies-category-card.webp')));

    const handTools = await render(['tools-home-improvement-industrial', 'hand-tools-measuring']);
    expect(handTools).toContain(nextImageSrc(artUrl('aly00315-screwdrivers-pliers-wrenches-subcategory-thumb.webp')));
    expect(handTools).toContain(nextImageSrc(artUrl('aly00317-cutting-finishing-hand-tools-subcategory-thumb.webp')));
  });
});
