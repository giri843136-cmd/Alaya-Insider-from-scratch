/**
 * UNIT AK — THE LEGACY-CHILD ART BATCH, WIRED (owner order, 2026-09-30).
 *
 * THE OWNER'S PASTE (verbatim facts): three legacy GenAI-era category
 * banners sit in public/images/categories/ with provenance UNRECORDED —
 *   home.jpg   1408×768, 211 KB
 *   travel.jpg 1408×768, 188 KB
 *   audio.jpg   642×350,  19 KB
 * — and since UNIT AL's ruling (a) put art on ALL tiles, the three
 * POPULATED legacy children (home, audio, travel) render these files
 * "accidentally": the owner orders the accident SANCTIONED — the wiring
 * made deliberate, the provenance put on the record, zero visual change.
 *
 * NAMING: AK — the next free letter on the ledger (there is no AB row;
 * the AL row's "(AJ0)" note records the no-AB-rename ruling).
 *
 * PROD TRUTH (probed at the AL tip before this suite was written): the
 * served homepage carries EXACTLY three child tiles with art —
 * home-kitchen/home -> /images/categories/home.jpg,
 * electronics/audio  -> /images/categories/audio.jpg,
 * luggage-bags/travel -> /images/categories/travel.jpg — the owner's
 * list, complete, no fourth member (makeup renders imageless).
 *
 * RECORDING BASIS: the owner's paste IS the delivery evidence (dims + KB,
 * their own files, same verdict family as the AJ batch). The validator
 * trio (src/lib/image-provenance IMAGE_SOURCES) admits
 * owner-photographed | owner-generated | supplier-permissioned — this
 * batch records owner-generated (the AE-grid/AJ-batch lawful value).
 *
 * THE WIRING (category-taxonomy.ts step 5b): the AF/AJ value-guarded
 * pattern applied to the three named LEGACY children — each row's image
 * ensured its exact path IF EMPTY, an owner-set image NEVER overwritten,
 * provenance ensured = owner-generated; idempotent; every other child
 * row untouched (the AF no-backfill boundary holds for all non-named
 * children).
 *
 * OPEN FLAG FOR THE OWNER (reported, not resolved): the same GenAI-era
 * bucket also holds makeup.jpg (105×140 — NOT portrait) and
 * smart-home.jpg; neither is wired by this unit (makeup is imageless in
 * the DB and unpinned; smart-home's row state is not in the owner's
 * paste). Batching question: does the art-on-ALL-tiles law extend to
 * every populated child in a future unit? That is the owner's call.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';
import fs from 'fs';
import { normalizeImageSource } from '@/lib/image-provenance';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-unit-ak-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `ak-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));
jest.mock('next/headers', () => ({ headers: async () => ({ get: () => undefined }) }));
jest.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND'); },
  permanentRedirect: (url: string) => { throw new Error('Y_PERM:' + url); },
  redirect: (url: string) => { throw new Error('REDIRECT:' + url); },
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock('next/link', () => ({
  __esModule: true,
  // forward ALL props — the AL child-cell data-child-state markers must
  // survive the mock (the AF-era fidelity lesson).
  default: (props: any) => createElement('a', props, props.children),
}));

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

/** THE OWNER'S THREE — slug, parent, exact file, the owner's pasted dims (SOF orientation). */
const LEGACY = [
  { slug: 'home', parent: 'home-kitchen', file: 'home.jpg', ownerDims: '1408×768' },
  { slug: 'travel', parent: 'luggage-bags', file: 'travel.jpg', ownerDims: '1408×768' },
  { slug: 'audio', parent: 'electronics', file: 'audio.jpg', ownerDims: '642×350' },
];

/** The 14 AE grid subs — the OTHER lawful child-art class (never backfilled here). */
const GRID_SLUGS = ['little-rooms', 'the-kitchen-table', 'dreamland-essentials', 'bath-rituals', 'decor-styling', 'wall-art', 'light-ventilation', 'festive-decor', 'party-essentials', 'air-climate', 'fabric-care', 'floor-care', 'organised-living', 'the-cleaning-cupboard'];

/** The AL card-isolation helper: one main's <section> slice of the homepage HTML. */
const cardOf = (h: string, slug: string) => {
  const at = h.indexOf(`href="/category/${slug}"`);
  if (at < 0) return '';
  return h.slice(h.lastIndexOf('<section', at), h.indexOf('</section>', at));
};

describe('UNIT AK — the legacy-child art batch (owner order, 2026-09-30)', () => {
  let db: Database.Database;
  let HomePage: any;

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
    // FIXTURE-SHAPE CORRECTION (named, AI-suite precedent for the home row):
    // fresh test DBs mint the legacy rows IMAGELESS (the X-era resolve-first
    // seed skips existing rows without setting images), while the PROD rows
    // carry the exact paths (owner-verified rendering — the accident is
    // live). The suite mirrors the prod shape BEFORE pinning the premise,
    // so the genuine red is provenance-UNRECORDED + wiring-absent, not a
    // fixture artifact.
    db = new Database(tmpDbPath);
    const mirror = db.prepare("UPDATE categories SET image = ? WHERE slug = ? AND (image IS NULL OR image = '')");
    for (const l of LEGACY) mirror.run(`/images/categories/${l.file}`, l.slug);
    HomePage = (await import('@/app/(public)/page')).default;
  });

  const rowOf = (slug: string) =>
    db.prepare('SELECT slug, image, image_source FROM categories WHERE slug = ?').get(slug) as any;

  test('FILE REPORT: the three repo files measured (JPEG SOF) + the owner\'s pasted dims/KB, verbatim on the record', () => {
    const lines = LEGACY.map((l) => {
      const p = `public/images/categories/${l.file}`;
      const b = fs.readFileSync(p);
      let i = 2, dims = '?';
      while (i < b.length - 9) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
          dims = `${b[i + 5] * 256 + b[i + 6]}x${b[i + 7] * 256 + b[i + 8]}`;
          break;
        }
        i += 2 + b[i + 2] * 256 + b[i + 3];
      }
      return `${l.slug.padEnd(8)} ${dims.padEnd(10)} ${String(b.length).padStart(7)} bytes (owner pasted: ${l.ownerDims})`;
    });
    console.log('AK FILE REPORT (repo bytes vs owner paste) —\n' + lines.join('\n'));
    for (const l of LEGACY) expect(fs.existsSync(`public/images/categories/${l.file}`)).toBe(true);
  });

  test('PREMISE → WIRE (named transition): the same files stand, now with provenance owner-generated', () => {
    // SUPERSEDED PIN (re-pointed in place, named): this test was the RED
    // premise — "the rows carry the files with provenance UNRECORDED" — and
    // passed pre-implementation (red run: provenance '' green, raw pasted).
    // The wiring lives in THE ONE boot reconciliation, so a green
    // implementation makes the defect unobservable at test time; the pin
    // moves to the post-AK truth: the files UNCHANGED (zero visual change —
    // the accident sanctioned, not altered), the record ADDED.
    for (const l of LEGACY) {
      const r = rowOf(l.slug);
      expect(r).toBeTruthy();
      expect(r.image).toBe(`/images/categories/${l.file}`); // the same bytes the pixels always served
      expect(normalizeImageSource(r.image_source)).toBe('owner-generated'); // pre-AK this was '' — the defect, closed
    }
  });

  test('RED (rendering): the AL card grid surfaces exactly these three as child art — the owner\'s screenshot state', async () => {
    const html = renderToStaticMarkup(await (HomePage as any)());
    for (const l of LEGACY) {
      const card = cardOf(html, l.parent);
      const at = card.indexOf(`href="/category/${l.parent}/${l.slug}"`);
      expect(at).toBeGreaterThanOrEqual(0); // the tile renders
      const tile = card.slice(at, card.indexOf('</a>', at));
      expect(tile).toContain(`src="/images/categories/${l.file}"`); // ...with the legacy file
    }
    // the other populated child (makeup) stays imageless — the owner listed three, not four:
    const beautyCard = cardOf(html, 'beauty');
    const atMakeup = beautyCard.indexOf('/category/beauty/makeup"');
    expect(atMakeup).toBeGreaterThanOrEqual(0);
    expect(beautyCard.slice(atMakeup, beautyCard.indexOf('</a>', atMakeup))).not.toContain('<img');
  });

  test('RED (wiring): step 5b lives in THE ONE reconciliation — LEGACY_CHILDREN table + owner-generated backfill in category-taxonomy.ts', async () => {
    const src = fs.readFileSync('src/lib/category-taxonomy.ts', 'utf8');
    expect(src).toMatch(/LEGACY_CHILDREN/);
    expect(src).toMatch(/owner-generated/);
  });

  test('THE BATCH WIRED: all three rows carry the exact file + provenance owner-generated; zero visual change', async () => {
    const taxonomy = await import('@/lib/category-taxonomy');
    taxonomy.applyCategoryTaxonomy(db);
    for (const l of LEGACY) {
      const r = rowOf(l.slug);
      expect(r.image).toBe(`/images/categories/${l.file}`); // the same file the pixels already serve
      expect(normalizeImageSource(r.image_source)).toBe('owner-generated'); // the record, on the ledger
    }
  });

  test('RENDER (sanctioned): the three tiles serve the same art — now deliberate, recorded, and named', async () => {
    const html = renderToStaticMarkup(await (HomePage as any)());
    for (const l of LEGACY) {
      const card = cardOf(html, l.parent);
      const at = card.indexOf(`href="/category/${l.parent}/${l.slug}"`);
      const tile = card.slice(at, card.indexOf('</a>', at));
      expect(tile).toContain(`src="/images/categories/${l.file}"`);
      expect(tile).toContain(`alt="${l.slug === 'home' ? 'Home' : l.slug === 'travel' ? 'Travel' : 'Audio'}"`); // alt = exact name, the AL law
    }
  });

  test('NO FOURTH CHILD: the child-art set is exactly the 14 grid subs + the 3 named legacy children — the AF no-backfill boundary holds', () => {
    const kids = db.prepare('SELECT slug, image FROM categories WHERE parent_id IS NOT NULL').all() as any[];
    const withArt = kids.filter((k) => k.image && k.image !== '').map((k) => k.slug).sort();
    const expected = [...GRID_SLUGS, ...LEGACY.map((l) => l.slug)].sort();
    expect(withArt).toEqual(expected); // makeup and every other child stay imageless
  });

  test('IDEMPOTENT: a second reconciliation pass touches nothing (values + provenance stable)', async () => {
    const before = LEGACY.map((l) => rowOf(l.slug));
    (await import('@/lib/category-taxonomy')).applyCategoryTaxonomy(db);
    const after = LEGACY.map((l) => rowOf(l.slug));
    expect(after).toEqual(before);
  });

  test('OWNER-SAFE: an owner-set image on a legacy child is NEVER overwritten', async () => {
    db.prepare("UPDATE categories SET image = '/images/owner-custom.jpg', image_source = 'owner-generated' WHERE slug = 'home'").run();
    (await import('@/lib/category-taxonomy')).applyCategoryTaxonomy(db);
    const r = rowOf('home');
    expect(r.image).toBe('/images/owner-custom.jpg'); // the owner's own image stands
    expect(normalizeImageSource(r.image_source)).toBe('owner-generated');
    // restore the wired state for any later reader:
    db.prepare("UPDATE categories SET image = '/images/categories/home.jpg', image_source = 'owner-generated' WHERE slug = 'home'").run();
  });

  test('FRESH-HOST BRANCH: an imageless legacy row gets its exact path at boot (a new host is born matching prod)', async () => {
    db.prepare("UPDATE categories SET image = '' WHERE slug = 'audio'").run();
    (await import('@/lib/category-taxonomy')).applyCategoryTaxonomy(db);
    const r = rowOf('audio');
    expect(r.image).toBe('/images/categories/audio.jpg'); // the exact path, value-guarded fill
    expect(normalizeImageSource(r.image_source)).toBe('owner-generated');
  });
});
