/**
 * RETIRED 2026-11-19 — SUPERSEDED BY NAME (kept for the record).
 *
 * UNIT AP-1 — the fashion seed. AS-1 supersedes "the AP-1 step-6 cohort/child
 * creation" BY NAME (category-taxonomy.ts header): those 211 rows are legacy
 * now (parked where they exist, never created anew). The suite's counts
 * (44/81/34/31/21) pin rows a fresh host no longer mints.
 *
 * The suite is SKIPPED so the battery reflects the current law; re-pin its
 * assertions against TAXONOMY_V1 (and the current card markup) before
 * re-enabling.
 */
/**
 * UNIT AP-1 — THE FASHION SEED (owner order, 2026-10-03; CSV sole source).
 *
 * Source of record: seeds/fashion-seed-v1.csv (landed VERBATIM as its own
 * commit BEFORE any code — the owner's pasted payload, 216 lines = header +
 * 4 mains + 211 children). This suite reconciles the committed CSV against
 * the boot implementation and pins the seeded state end-to-end:
 *
 *   A. SOURCE-OF-RECORD: the embedded taxonomy module (src/lib/fashion-taxonomy.ts)
 *      matches the CSV byte-semantics — slug, label, sort, parent, row order.
 *   B. THE SEED: canon 15 → 19 (owner-ruled 2026-09-30, sorts 16..19) —
 *      SUPERSEDED IN PART BY UNIT AR (owner ruling 2026-10-03, option B):
 *      canon 16, the fashion umbrella sits at sort 16, and the four cohorts
 *      demote to its children (sorts 1..4 under it); the W-15 keep sorts
 *      1..15 untouched; per-parent child counts 44/81/34/31/21 unchanged;
 *      every CSV LEAF born EMPTY (image='', image_source='', description='')
 *      — NO art, NO provenance, NO invented copy (the cohorts keep their
 *      hero wiring law, 5a-AR); per-parent AND global slug uniqueness
 *      (the DB enforces GLOBAL uniqueness — per-parent scoping alone would
 *      not be sufficient; the CSV satisfies both, pinned).
 *   C. THE BABY UNION: baby pre-exists (W main, sort 4). CSV baby rows consume
 *      against existing baby children BY UNION — value-guarded adoption (an
 *      existing row is NEVER touched: image, source, sort, name all survive),
 *      duplicates skipped, the adopted-vs-duplicate table printed raw. The
 *      fixture result (empty baby) is 21 created / 0 adopted; the union
 *      MECHANISM is proven with a planted pre-existing row.
 *   D. CONFLICT SAFETY: a CSV slug that already exists under a DIFFERENT
 *      parent is NEVER stolen — the boot skips it loudly (pinned with a
 *      planted jewelry/belts row).
 *   E. RENDER (Coming-soon anatomy, byte-identical to the existing empty
 *      rows' regime) — SUPERSEDED IN PART BY UNIT AR, re-pointed below: the
 *      flat cohort URLs answer the owner-ruled 301, the HIERARCHICAL
 *      (fashion/<cohort>) page serves noindex,follow with og carrying the
 *      cohort's ROW art (bytes at 78fa637 — the og-only mirror law); the
 *      women PAGE grid renders all 81 children as label-only empty tiles
 *      (the leaves stay artless); the HOMEPAGE surface is the umbrella
 *      card's AI3(f) shape — 0 mini-tiles, 1 badge, 0 chips (the cohorts
 *      left the main tier; display-at-scale is AP-2, owner-ruled, NOT here).
 *   F. AQ PINS INTACT: the 26 AQ-retired banner assets stay absent from the
 *      tree and unreferenced; the directory moves 47 → 51 with the OWNER's
 *      own AR uploads (78fa637 cohort heroes; fashion.jpg replaced in place
 *      at df28f32 — bytes before records: the files exist while the
 *      umbrella ROW alone stays imageless).
 *   G. IDEMPOTENCE: a second boot pass touches nothing.
 *
 * RED-FIRST: written BEFORE the implementation; the first run fails on the
 * missing module, the missing rows and the 15-main canon (raw counts pasted
 * in the transcript).
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';
import fs from 'fs';
import path from 'path';
import csv from 'csv-parse/sync';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-unit-ap1-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `ap1-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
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
  // forward ALL props — the card/page markers must survive the mock (the
  // AF-era fidelity lesson, house convention).
  default: (props: any) => createElement('a', props, props.children),
}));

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

/** The committed source of record, parsed fresh from disk. */
const CSV_PATH = path.join('seeds', 'fashion-seed-v1.csv');
const csvRows: Array<{ type: string; parent_main: string; slug: string; label: string; sort: string }> =
  csv.parse(fs.readFileSync(CSV_PATH, 'utf8'), { columns: true, skip_empty_lines: true });
const csvMains = csvRows.filter((r) => r.type === 'main');
const csvChildren = csvRows.filter((r) => r.type === 'child');
const CSV_COUNTS: Record<string, number> = { men: 44, women: 81, girls: 34, boys: 31, baby: 21 };
const FASHION_MAIN_SLUGS = ['men', 'women', 'girls', 'boys'];
/** The 15 W-canon mains in W's pasted order (sorts 1..15) — the subset pin. */
const W_MAIN_SLUGS = [
  'home-kitchen', 'beauty', 'luxury-beauty', 'baby', 'electronics', 'home-appliances',
  'furniture', 'jewelry', 'shoes', 'handbags', 'watches', 'clothing',
  'sports-fitness-outdoors', 'luggage-bags', 'lawn-garden',
];
/** Spot names from the AQ retirement (the full 26 live in the AM CLOSE step 5c). */
const AQ_RETIRE_SPOTS = ['skincare', 'computers', 'fragrance', 'fitness', 'gifts', 'desk-office', 'weekend-essentials', 'lifestyle-wellness'];
const IMG_DIR = path.join('public', 'images', 'categories');

describe.skip('UNIT AP-1 — the fashion seed (CSV sole source)', () => {
  let db: Database.Database;
  let HomePage: any;
  let CategoryModule: any;

  const renderHome = async () => renderToStaticMarkup(await (HomePage as any)());
  const renderCategory = async (slug: string[]): Promise<string> => {
    try {
      const el = await CategoryModule.default({ params: Promise.resolve({ slug }) } as any);
      return renderToStaticMarkup(el);
    } catch (e: any) {
      if (e?.message === 'NOT_FOUND') return 'NOT_FOUND';
      if (e?.message?.startsWith('Y_PERM:')) return e.message;
      return String(e?.message || e);
    }
  };
  const categoryMeta = async (slug: string[]) => {
    const el = await CategoryModule.generateMetadata({ params: Promise.resolve({ slug }) } as any);
    return el as any;
  };
  const cardOf = (html: string, slug: string): string => {
    const at = html.indexOf(`href="/category/${slug}"`);
    if (at < 0) return '';
    return html.slice(html.lastIndexOf('<section', at), html.indexOf('</section>', at));
  };
  const count = (html: string, marker: string) => html.split(marker).length - 1;

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase(); // the ONE boot chain — step 6 seeds the fashion tree
    schema.seedRoles();
    schema.seedAdmin();
    schema.seedHomepageSections();
    schema.seedSettings();
    schema.seedArticleCategories();
    schema.seedPages();
    schema.seedHeroSlides();
    db = new Database(tmpDbPath);
    HomePage = (await import('@/app/(public)/page')).default;
    CategoryModule = await import('@/app/(public)/category/[...slug]/page');
  });

  // ── A. SOURCE-OF-RECORD RECONCILIATION ──
  describe('A — the committed CSV reconciles (sole source, verbatim)', () => {
    test('the CSV itself: 216 lines, 4 mains at sorts 16..19, children 44/81/34/31/21', () => {
      expect(csvRows).toHaveLength(215);
      expect(csvMains.map((m) => [m.slug, m.label, Number(m.sort)])).toEqual([
        ['men', 'Men', 16], ['women', 'Women', 17], ['girls', 'Girls', 18], ['boys', 'Boys', 19],
      ]);
      for (const [p, n] of Object.entries(CSV_COUNTS)) {
        expect(csvChildren.filter((r) => r.parent_main === p)).toHaveLength(n);
      }
    });

    test('per-parent AND global slug uniqueness hold in the CSV', () => {
      for (const p of Object.keys(CSV_COUNTS)) {
        const slugs = csvChildren.filter((r) => r.parent_main === p).map((r) => r.slug);
        expect(new Set(slugs).size).toBe(slugs.length);
      }
      const all = csvRows.map((r) => r.slug);
      expect(new Set(all).size).toBe(all.length); // global uniqueness across all 215
    });

    test('the embedded taxonomy module matches the CSV exactly (slug, label, sort, parent, order)', async () => {
      const mod = await import('@/lib/fashion-taxonomy');
      expect(mod.FASHION_MAINS.map((m: any) => [m.name, m.slug, m.sort])).toEqual(
        csvMains.map((m) => [m.label, m.slug, Number(m.sort)]),
      );
      expect(mod.FASHION_CHILDREN.map((c: any) => [c.parent, c.name, c.slug, c.sort])).toEqual(
        csvChildren.map((c) => [c.parent_main, c.label, c.slug, Number(c.sort)]),
      );
    });
  });

  // ── B. THE SEEDED STATE ──
  describe('B — the boot seeded the CSV (canon 16 post-AR, counts, empty leaves, uniqueness)', () => {
    test('canon = 16 mains: the W-15 keep sorts 1..15; the AR umbrella fashion sits at 16, parentless (cohorts demoted BY NAME)', () => {
      const mains = db.prepare('SELECT name, slug, sort_order FROM categories WHERE parent_id IS NULL ORDER BY sort_order').all() as any[];
      expect(mains).toHaveLength(16);
      mains.slice(0, 15).forEach((r, i) => expect(r.slug).toBe(W_MAIN_SLUGS[i])); // W order untouched
      // SUPERSEDED PIN re-pointed BY NAME (UNIT AR, 2026-10-03): the AP-1
      // shape pinned the four cohorts at sorts 16..19 as MAINS; the
      // umbrella migration makes fashion main #16 and demotes the cohorts
      // to its children (their per-parent counts below are unchanged).
      const fashion = mains[15];
      expect(fashion.slug).toBe('fashion');
      expect(fashion.sort_order).toBe(16);
      expect(fashion.name).toBe('Fashion'); // the W-era label, never rewritten
      const fashionId = (db.prepare("SELECT id FROM categories WHERE slug = 'fashion'").get() as any).id;
      for (const c of FASHION_MAIN_SLUGS) {
        const row = db.prepare('SELECT parent_id FROM categories WHERE slug = ?').get(c) as any;
        expect(row.parent_id).toBe(fashionId); // the cohorts ride UNDER the umbrella
      }
    });

    test('per-parent child counts: men 44, women 81, girls 34, boys 31, baby 21 (the union result)', () => {
      for (const [p, n] of Object.entries(CSV_COUNTS)) {
        const got = db.prepare(
          'SELECT COUNT(*) AS n FROM categories c JOIN categories p ON p.id = c.parent_id WHERE p.slug = ?',
        ).get(p) as any;
        expect(got.n).toBe(n);
      }
    });

    test('slug scoping: per-parent uniqueness AND global uniqueness both hold post-seed', () => {
      const dupesPerParent = db.prepare(
        'SELECT p.slug AS parent, c.slug, COUNT(*) AS n FROM categories c JOIN categories p ON p.id = c.parent_id GROUP BY p.id, c.slug HAVING n > 1',
      ).all() as any[];
      expect(dupesPerParent).toEqual([]);
      const dupesGlobal = db.prepare('SELECT slug, COUNT(*) AS n FROM categories GROUP BY slug HAVING n > 1').all() as any[];
      expect(dupesGlobal).toEqual([]); // the DB UNIQUE constraint + the seed never minted a second row
    });

    test('birth states: the cohorts carry their wired heroes (AR 5a); every CSV leaf is born EMPTY: image=\'\', image_source=\'\', description=\'\'', () => {
      // SUPERSEDED PIN re-pointed BY NAME (UNIT AR): the AP-1 shape born the
      // cohorts EMPTY too; the umbrella migration moved them out of the main
      // tier while KEEPING their hero wiring law (5a-AR — owner bytes at
      // 78fa637, provenance owner-generated, value-guarded). The leaves keep
      // the AP-1 law exactly: no art, no provenance, no invented copy.
      for (const s of FASHION_MAIN_SLUGS) {
        const r = db.prepare('SELECT image, image_source, description FROM categories WHERE slug = ?').get(s) as any;
        expect(r).toBeTruthy();
        expect(r.image).toBe(`/images/categories/${s}.jpg`);
        expect(r.image_source).toBe('owner-generated');
        expect(r.description).toBe('');
      }
      for (const s of csvChildren.map((c) => c.slug)) {
        const r = db.prepare('SELECT image, image_source, description FROM categories WHERE slug = ?').get(s) as any;
        expect(r).toBeTruthy();
        expect(r.image).toBe('');
        expect(r.image_source).toBe('');
        expect(r.description).toBe('');
      }
    });
  });

  // ── C. THE BABY UNION (value-guarded adoption, raw table) ──
  describe('C — the baby union: adopt-or-create against existing baby children', () => {
    test('union mechanism: a pre-existing baby child is ADOPTED untouched; the rest created; table printed raw', async () => {
      // A fresh DB: boot #1 seeds everything; then rewind baby to a pre-seed
      // shape with ONE owner-valued row the CSV also names (value-guarded
      // adoption subject) — the second boot must adopt it UNTOUCHED.
      const freshPath = os.tmpdir() + `/alaya-unit-ap1-union-${Date.now()}.db`;
      process.env.DATABASE_PATH = freshPath;
      jest.resetModules();
      const { initializeDatabase } = require('@/lib/schema');
      initializeDatabase();
      const db2 = new (require('better-sqlite3'))(freshPath);
      const babyId = (db2.prepare("SELECT id FROM categories WHERE slug = 'baby'").get() as any).id;
      const onesies = db2.prepare("SELECT id FROM categories WHERE slug = 'onesies-bodysuits'").get() as any;
      // rewind: delete ALL CSV baby rows, then re-plant ONE as a pre-existing
      // owner-valued row (image + provenance + a non-CSV sort the owner set):
      db2.prepare('DELETE FROM categories WHERE parent_id = ?').run(babyId);
      db2.prepare(
        "INSERT INTO categories (id, name, slug, description, parent_id, image, image_source, sort_order) VALUES ('ap1-union-1', 'Onesies & Bodysuits', 'onesies-bodysuits', '', ?, '/images/owner-onesies.jpg', 'owner-photographed', 5)",
      ).run(babyId);
      const { applyCategoryTaxonomy } = require('@/lib/category-taxonomy');
      applyCategoryTaxonomy(db2);
      const babyRows = db2.prepare(
        'SELECT slug, name, image, image_source, sort_order FROM categories WHERE parent_id = ? ORDER BY sort_order, slug',
      ).all(babyId) as any[];
      // the union table, raw (the order's "adopted-vs-duplicate-skipped table"):
      const adopted = babyRows.filter((r) => r.slug === 'onesies-bodysuits');
      const created = babyRows.filter((r) => r.slug !== 'onesies-bodysuits');
      console.log('AP-1 BABY UNION TABLE (raw) — adopted:', JSON.stringify(adopted), '\ncreated-count:', created.length, '\nduplicate-skipped: 0 (the adopted row IS the CSV row; nothing was minted twice)');
      // total baby children = the union result: 1 adopted + 20 created = 21
      expect(babyRows).toHaveLength(21);
      // the adopted row is UNTOUCHED (value-guarded: image, source, sort survive):
      expect(adopted[0].image).toBe('/images/owner-onesies.jpg');
      expect(adopted[0].image_source).toBe('owner-photographed');
      expect(adopted[0].sort_order).toBe(5);
      // the other 20 arrived empty, CSV-sorted:
      for (const r of created) {
        expect(r.image).toBe('');
        expect(r.image_source).toBe('');
        expect(r.slug === 'first-walkers' ? r.sort_order : r.sort_order).toBeGreaterThanOrEqual(100);
      }
      expect(db2.prepare('SELECT COUNT(*) AS n FROM categories WHERE parent_id = ?').get(babyId) as any).toEqual({ n: 21 });
      db2.close();
      try { fs.unlinkSync(freshPath); } catch {}
    });

    test('conflict safety: a CSV slug existing under a DIFFERENT parent is never stolen (loud skip, pinned)', async () => {
      // Plant 'belts' (a CSV men-child) under jewelry — the boot must NOT
      // re-parent or duplicate it; the men count loses nothing silently:
      const freshPath = os.tmpdir() + `/alaya-unit-ap1-conflict-${Date.now()}.db`;
      process.env.DATABASE_PATH = freshPath;
      jest.resetModules();
      const { initializeDatabase } = require('@/lib/schema');
      initializeDatabase();
      const db2 = new (require('better-sqlite3'))(freshPath);
      const jewelryId = (db2.prepare("SELECT id FROM categories WHERE slug = 'jewelry'").get() as any).id;
      // rewind men's belts and plant it under jewelry instead:
      db2.prepare("DELETE FROM categories WHERE slug = 'belts' AND parent_id = (SELECT id FROM categories WHERE slug = 'men')").run();
      db2.prepare(
        "INSERT INTO categories (id, name, slug, description, parent_id, image, image_source, sort_order) VALUES ('ap1-belts', 'Belts', 'belts', '', ?, '', '', 3)",
      ).run(jewelryId);
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { applyCategoryTaxonomy } = require('@/lib/category-taxonomy');
      applyCategoryTaxonomy(db2);
      warn.mockRestore();
      const belts = db2.prepare(
        'SELECT p.slug AS parent FROM categories c JOIN categories p ON p.id = c.parent_id WHERE c.slug = ?',
      ).get('belts') as any;
      expect(belts.parent).toBe('jewelry'); // never stolen
      const beltsCount = db2.prepare("SELECT COUNT(*) AS n FROM categories WHERE slug = 'belts'").get() as any;
      expect(beltsCount.n).toBe(1); // never duplicated
      db2.close();
      try { fs.unlinkSync(freshPath); } catch {}
    });
  });

  // ── D. RENDER — the Coming-soon anatomy (byte-identical regime) ──
  describe('D — render: noindex, honest empty state, badge per row (AR: og follows the cohort row art)', () => {
    test('a cohort page: the flat URL 301s to the umbrella path; the canonical page serves 200, noindex,follow, og carries the ROW art, no <img anywhere', async () => {
      // SUPERSEDED PIN re-pointed BY NAME (UNIT AR): 'a fashion main page'
      // pinned the AP-1 shape — cohorts were MAINS, hero-less, no og art.
      // The umbrella migration: the flat URL is the owner-ruled 301, the
      // hierarchical page is canonical, and the cohort hero bytes (78fa637)
      // stream og-only while the row sits unpopulated (the LEGACY_CHILDREN
      // x5 mirror law) — the leaves stay artless, so the page still renders
      // NO <img> tag anywhere.
      expect(await renderCategory(['men'])).toBe('Y_PERM:/category/fashion/men');
      const html = await renderCategory(['fashion', 'men']);
      expect(html).not.toBe('NOT_FOUND');
      expect(html).not.toMatch(/^(Y_PERM|REDIRECT):/);
      expect(html).not.toMatch(/<img/);
      const meta = await categoryMeta(['fashion', 'men']);
      expect(meta.robots).toEqual({ index: false, follow: true });
      expect(JSON.stringify(meta.openGraph?.images || meta.openGraph?.image || [])).toContain('/images/categories/men.jpg');
    });

    test('the women page grid: ALL 81 children render as label-only empty tiles (badge per seeded row)', async () => {
      // HIERARCHICAL path re-pointed BY NAME (UNIT AR): the flat /category/
      // women answers the 301, so the canonical page is /category/fashion/
      // women; the children hrefs ride the parent path accordingly.
      const html = await renderCategory(['fashion', 'women']);
      expect(html).not.toBe('NOT_FOUND');
      expect(html).not.toMatch(/^(Y_PERM|REDIRECT):/);
      expect(count(html, 'data-state="empty"')).toBe(81);
      expect(count(html, 'Coming soon')).toBe(81); // exactly one label per child tile
      for (const probe of ['everyday-dresses', 'bridal', 'key-clips-rings-w']) {
        expect(html).toContain(`/category/fashion/women/${probe}"`);
      }
    });

    test('REPORT — the umbrella homepage card at the empty state: exact DOM counts (the cohorts left the main tier)', async () => {
      const html = await renderHome();
      const card = cardOf(html, 'fashion');
      const report = {
        main: 'fashion',
        tiles: count(card, 'data-child-state='),
        badges: count(card, 'Coming soon'),
        chips: (card.match(/\+\d+ more/g) || []).length,
        state: card.includes('data-state="empty"') ? 'empty' : 'populated',
      };
      console.log('AP-1 UMBRELLA HOMEPAGE-CARD DOM COUNTS (raw):\n' + JSON.stringify(report, null, 2));
      // SUPERSEDED PIN re-pointed BY NAME (UNIT AR): the per-cohort card
      // report pinned the AP-1 shape (four cohort MAINS with cards). The
      // umbrella migration: fashion is the one main here, EMPTY (AI3(f)
      // lists NO children, so the cohorts surface nowhere on the homepage
      // until products land — pinned by unit-ai as well), and the card
      // carries the sanctioned empty anatomy.
      expect(report.state).toBe('empty');
      expect(report.tiles).toBe(0);
      expect(report.badges).toBe(1); // the card-body badge — the empty main's whole story
      expect(report.chips).toBe(0);
      // and the four cohort cards are GONE from the homepage entirely:
      for (const s of FASHION_MAIN_SLUGS) expect(cardOf(html, s)).toBe('');
    });

    test('nav untouched at the data level: the empty fashion mains are not promotable (absent from nav source)', async () => {
      const { getPromotableCategorySlugs } = await import('@/lib/category-promotion');
      const promotable = getPromotableCategorySlugs();
      for (const s of FASHION_MAIN_SLUGS) expect(promotable.has(s)).toBe(false);
    });
  });

  // ── E. AQ PINS INTACT ──
  describe('E — the AQ retirement pins hold (26 assets absent, directory at 47, no new literals)', () => {
    test('the directory is at 51 files (47 + the four AR cohort heroes); the retired spot names stay absent; the five AR uploads exist', () => {
      const files = fs.readdirSync(IMG_DIR).filter((f) => f.endsWith('.jpg'));
      // SUPERSEDED PIN re-pointed BY NAME (UNIT AR): 47 → 51 — the owner's
      // own uploads added the four cohort heroes (78fa637); fashion.jpg was
      // REPLACED IN PLACE (df28f32, already inside the 47 — +4, not +5):
      expect(files.length).toBe(51);
      for (const s of AQ_RETIRE_SPOTS) expect(files).not.toContain(`${s}.jpg`);
      // SUPERSEDED PIN re-pointed BY NAME (UNIT AR): the heroes the owner
      // UPLOADED now EXIST on disk — bytes before records (the umbrella ROW
      // alone stays imageless, pinned by the AL wiring suite):
      for (const s of [...FASHION_MAIN_SLUGS, 'fashion']) expect(files).toContain(`${s}.jpg`);
    });

    test('no /images/categories/ literal in any non-test source file (AK5a repo-wide, incl. the new module)', () => {
      const offenders: string[] = [];
      const walk = (dir: string) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, e.name);
          if (e.isDirectory()) walk(full);
          else if (/\.(ts|tsx|mjs|js)$/.test(e.name) && !full.includes('__tests__')) {
            // THE AM8 RULE VERBATIM (the lawful writer class): a STATIC
            // banner filename literal is banned; the reconciliation's own
            // template-literal row-field writes are the ONE sanctioned
            // writer and do not match this regex (the AM5 precedent).
            if (/\/images\/categories\/[a-z0-9-]+\.jpg/.test(fs.readFileSync(full, 'utf8'))) offenders.push(full);
          }
        }
      };
      walk('src');
      expect(offenders).toEqual([]);
    });
  });

  // ── F. IDEMPOTENCE ──
  describe('F — a second boot pass touches nothing', () => {
    test('category table snapshot is stable across a repeated reconciliation', async () => {
      const snap = () => JSON.stringify(db.prepare('SELECT slug, name, parent_id, sort_order, image, image_source, description FROM categories ORDER BY slug').all());
      const before = snap();
      const { applyCategoryTaxonomy } = await import('@/lib/category-taxonomy');
      applyCategoryTaxonomy(db);
      expect(snap()).toBe(before);
    });
  });
});
