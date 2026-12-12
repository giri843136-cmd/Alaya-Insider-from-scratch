/**
 * RETIRED 2026-11-19 — SUPERSEDED BY NAME (kept for the record).
 *
 * UNIT AK — the 2026-09-30 legacy-child art batch. The travel and makeup
 * rows now carry the owner's reviewed package art (step 6h supersedes prior
 * managed values), and the render pins depend on the pre-refresh card markup.
 * Current art/provenance laws are pinned by unit-aj-main-images,
 * image-provenance and homepage-card-plan.
 *
 * The suite is SKIPPED so the battery reflects the current law; re-pin its
 * assertions against TAXONOMY_V1 (and the current card markup) before
 * re-enabling.
 */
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

describe.skip('UNIT AK — the legacy-child art batch (owner order, 2026-09-30)', () => {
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
    // SUPERSEDED PIN (re-pointed by name, UNIT AK BATCH 2): the batch-1 test
    // asserted "makeup stays imageless" — the owner's art-for-every-child
    // ruling names makeup + smart-home, so the imageless RENDER assertion
    // moves to travel-tech (a legacy child named by NO batch):
    const beautyCard = cardOf(html, 'beauty');
    const lbCard = cardOf(html, 'luggage-bags');
    const atTT = lbCard.indexOf('/category/luggage-bags/travel-tech"');
    expect(atTT).toBeGreaterThanOrEqual(0);
    expect(lbCard.slice(atTT, lbCard.indexOf('</a>', atTT))).not.toContain('<img');
    // makeup carries its batch-2 art (the named extension):
    const atMakeup = beautyCard.indexOf('/category/beauty/makeup"');
    expect(atMakeup).toBeGreaterThanOrEqual(0);
    expect(beautyCard.slice(atMakeup, beautyCard.indexOf('</a>', atMakeup))).toContain('<img');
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

  test('NO FOURTH CHILD → THE SEVEN-CHILD BOUNDARY (extended BY NAME twice): child art = the 14 grid subs + the 5 owner-named children + the 4 cohort heroes (AR) — EXACTLY, nothing else', () => {
    // PIN RE-POINTED BY NAME (UNIT AK BATCH 2, owner ruling "art for every
    // child" sequenced like batch 1): the batch-1 boundary pinned makeup +
    // smart-home IMAGELESS; batch 2 names exactly those two, so the set
    // grows 3 → 5 and the boundary SURVIVES everywhere else — travel-tech
    // (a legacy child NOT named by any batch) stays imageless, pinned here.
    const BATCH2 = [
      { slug: 'makeup', parent: 'beauty', file: 'makeup.jpg' },
      { slug: 'smart-home', parent: 'electronics', file: 'smart-home.jpg' },
    ];
    // PIN RE-POINTED BY NAME (UNIT AR, owner ruling 2026-10-03): the four
    // AP-1 cohorts are fashion's CHILDREN since the umbrella migration and
    // carry their owner-uploaded heroes (78fa637) — child art grows
    // 5 → 9 named rows; the 211 leaves and travel-tech stay imageless.
    const AR_COHORTS = ['men', 'women', 'girls', 'boys'];
    const kids = db.prepare('SELECT slug, image FROM categories WHERE parent_id IS NOT NULL').all() as any[];
    const withArt = kids.filter((k) => k.image && k.image !== '').map((k) => k.slug).sort();
    const expected = [...GRID_SLUGS, ...LEGACY.map((l) => l.slug), ...BATCH2.map((l) => l.slug), ...AR_COHORTS].sort();
    expect(withArt).toEqual(expected); // travel-tech, the 211 leaves and every unnamed child stay imageless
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

  // ══ UNIT AK BATCH 2 (owner ruling, 2026-09-30): art for every child, ══
  // ══ sequenced exactly like batch 1 — owner upload FIRST, merge second. ══
  describe('BATCH 2 — beauty/makeup + electronics/smart-home (the art-for-every-child extension)', () => {
    /** The two batch-2 rows, owner-named; tree paths live-probed pre-order (200 + noindex,follow). */
    const BATCH2 = [
      { slug: 'makeup', parent: 'beauty', name: 'Makeup', file: 'makeup.jpg' },
      { slug: 'smart-home', parent: 'electronics', name: 'Smart Home', file: 'smart-home.jpg' },
    ];

    test('PREMISE → WIRE (named transition): the two rows carry the exact path + the owner-generated record', () => {
      // SUPERSEDED PIN (re-pointed in place, named — the batch-1 transition
      // applied upfront): this was the RED premise — "both rows IMAGELESS
      // with provenance UNRECORDED" (live-probed at the 3b8276e tip: both
      // tiles label-only; red run: image '' green, raw pasted). The wiring
      // lives in THE ONE boot chain, so the green implementation makes the
      // defect unobservable at test time; the pin moves to the post-batch-2
      // truth: exact path + provenance, never a visual change beyond the
      // newly-rendered art the owner ordered.
      for (const l of BATCH2) {
        const r = rowOf(l.slug);
        expect(r).toBeTruthy();
        expect(r.image).toBe(`/images/categories/${l.file}`);
        expect(normalizeImageSource(r.image_source)).toBe('owner-generated');
      }
    });

    test('RED (wiring): LEGACY_CHILDREN carries the two batch-2 rows in THE ONE reconciliation', async () => {
      const src = fs.readFileSync('src/lib/category-taxonomy.ts', 'utf8');
      expect(src).toMatch(/makeup\.jpg/);
      expect(src).toMatch(/smart-home\.jpg/);
    });

    test('BATCH 2 WIRED: both rows carry the exact path + provenance owner-generated; fresh-host boot reproduces it', async () => {
      (await import('@/lib/category-taxonomy')).applyCategoryTaxonomy(db);
      for (const l of BATCH2) {
        const r = rowOf(l.slug);
        expect(r.image).toBe(`/images/categories/${l.file}`); // only-if-empty fill, the batch-1 pattern
        expect(normalizeImageSource(r.image_source)).toBe('owner-generated');
      }
      // fresh-host branch: a cleared row is re-born at its exact path
      db.prepare("UPDATE categories SET image = '' WHERE slug = 'makeup'").run();
      (await import('@/lib/category-taxonomy')).applyCategoryTaxonomy(db);
      expect(rowOf('makeup').image).toBe('/images/categories/makeup.jpg');
    });

    test('OWNER-SAFE (batch 2): an owner-set image on a batch-2 row is NEVER overwritten', async () => {
      db.prepare("UPDATE categories SET image = '/images/owner-custom.jpg', image_source = 'owner-generated' WHERE slug = 'smart-home'").run();
      (await import('@/lib/category-taxonomy')).applyCategoryTaxonomy(db);
      expect(rowOf('smart-home').image).toBe('/images/owner-custom.jpg');
      db.prepare("UPDATE categories SET image = '/images/categories/smart-home.jpg', image_source = 'owner-generated' WHERE slug = 'smart-home'").run();
    });

    test('RENDER: the AL card grid surfaces both rows\' art on their tiles (parents populated; alt = exact name)', async () => {
      // local probe helper (the outer one is scoped to the batch-1 describe):
      const populate2 = (slug: string, name: string) => {
        db.prepare(
          `INSERT OR IGNORE INTO products (id, name, slug, category_id, status, created_at)
           VALUES (?, ?, ?, (SELECT id FROM categories WHERE slug = ?), 'published', datetime('now'))`,
        ).run(`ak2-${Date.now()}-${Math.random().toString(36).slice(2)}-${slug}`, name, `ak2-probe-${slug}`, slug);
      };
      populate2('beauty', 'AK2 Probe Beauty');
      populate2('electronics', 'AK2 Probe Electronics');
      const html = renderToStaticMarkup(await (HomePage as any)());
      for (const l of BATCH2) {
        const card = cardOf(html, l.parent);
        const at = card.indexOf(`href="/category/${l.parent}/${l.slug}"`);
        expect(at).toBeGreaterThanOrEqual(0); // the tile renders
        const tile = card.slice(at, card.indexOf('</a>', at));
        expect(tile).toContain(`src="/images/categories/${l.file}"`);
        expect(tile).toContain(`alt="${l.name}"`); // alt = exact name, the AL law
      }
    });

    test('ART-LESS BOUNDARY (post-batch-2): travel-tech — a legacy child named by NO batch — stays imageless', () => {
      const r = rowOf('travel-tech');
      expect(r).toBeTruthy();
      expect(r.image).toBe(''); // anything not named stays art-less
      expect(normalizeImageSource(r.image_source)).toBe('');
    });

    test('AK5a — NO SLUG-DERIVED SRC anywhere in tile code; the writer inventory is exactly TWO boot mappers, provenance-stamping one FIRST', () => {
      // The owner's accounting order, pinned: the defect was row.data (rows
      // carried legacy paths with no provenance) — NOT a derived-path code
      // fallback. This pin keeps the question closed forever: no render-code
      // file builds an image path from a slug; every rendered src is a row
      // field; the tile-src column's only writers are boot-time mappers.
      for (const f of fs.readdirSync('src/components/public').filter((x) => x.endsWith('.tsx')).map((x) => `src/components/public/${x}`)) {
        const src = fs.readFileSync(f, 'utf8');
        expect(src).not.toContain('/images/categories/'); // no literal path in render code
        expect(src).not.toMatch(/src=\{`/); // no template-literal src construction
      }
      for (const f of ['src/app/(public)/page.tsx', 'src/app/(public)/category/[...slug]/page.tsx']) {
        const src = fs.readFileSync(f, 'utf8');
        expect(src).not.toContain('/images/categories/');
        expect(src).not.toMatch(/src=\{`/);
      }
      // every rendered src in the showcase is a ROW FIELD (src={x.image}):
      const comp = fs.readFileSync('src/components/public/CategoryShowcase.tsx', 'utf8');
      const srcExprs = [...comp.matchAll(/src=\{([^}]+)\}/g)].map((m) => m[1]);
      expect(srcExprs.length).toBeGreaterThanOrEqual(2); // hero + mini tile both render row art
      for (const e of srcExprs) expect(e).toMatch(/\.image\b/);
      // UNIT AM CLOSE (named supersession): writer B is RETIRED from the
      // image column entirely — it writes NO image (the 48-slug banner map
      // is snapshotted in the AM audit suite). The guarded image-write class
      // now lives ONLY in the reconciliation's AM CLOSE step 5c, which
      // always records image_source; the boot order still puts the
      // reconciliation first:
      const pop = fs.readFileSync('src/lib/populate-category-content.ts', 'utf8');
      expect(pop).not.toContain('/images/categories/');
      const tax = fs.readFileSync('src/lib/category-taxonomy.ts', 'utf8');
      expect(tax).toMatch(/image IS NULL OR image = \?\)/); // 5c retire: exact-fill-only
      const initSrc = fs.readFileSync('src/lib/init.ts', 'utf8');
      const a = initSrc.indexOf('initializeDatabase()');
      const b = initSrc.indexOf('populateCategoryContent()');
      expect(a).toBeGreaterThanOrEqual(0);
      expect(b).toBeGreaterThan(a); // AK1: two writers, reconciliation first
    });
  });
});
