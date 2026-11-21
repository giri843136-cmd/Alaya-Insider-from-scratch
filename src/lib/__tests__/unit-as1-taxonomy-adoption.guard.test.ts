/**
 * UNIT AS-1 — SITE-WIDE TAXONOMY ADOPTION (owner master plan, 2026-10-03).
 *
 * THE ORDER: the uploaded CSV is the SOLE SOURCE — seeds/alaya-taxonomy-v1.csv
 * (451 nodes = 15 L1 + 103 L2 + 333 L3) lands verbatim and the boot
 * reconciliation adopts-or-creates every node value-guarded, parks the
 * legacy rows off the live tree under the owner's `__parked-legacy__`
 * anchor (ruling this unit: level-0 storage, never routed, never rendered;
 * chains intact — one parent-pointer edit per subtree root; the live tree
 * renders plan nodes only, per-parent tile counts equal plan child counts
 * exactly, the baby-fold 21 the ONLY named extras), and every retired URL
 * answers the static fate table in exactly one hop.
 *
 * What THIS suite owns:
 *   A. PLAN MODULE ↔ CSV — counts gate (451 = 15/103/333, L2 list
 *      8/5/7/7/7/8/6/7/7/7/8/7/6/6/7), sha, parent chains, the ONE
 *      owner-ruled slug override by name.
 *   B. BOOT STRUCTURE — parentless set = 15 depts + the anchor (never orphans);
 *      all 451 under their plan parents at plan sorts; per-parent child
 *      counts exact (fashion +1 baby-ext and baby-little-ones=21 named);
 *      fresh first-boot snapshot.
 *   C. FATES — cohorts parked to the anchor with their 190 children's chains
 *      INTACT (zero leaf re-parenting); the baby-fold 21 reparented 1:1;
 *      parked roots; adopted rows in plan slots; label updates from CSV;
 *      drift rows never resurrected (luxury-beauty/luggage-bags).
 *   D. REDIRECT FATE TABLE — every parked slug's flat + legacy-nested URL
 *      answers one hop to a live plan path; named routes win, else the
 *      mapped L2 home; no chains, no self-points, no dup keys, no plan
 *      path ever a key.
 *   E. 200-PARITY — every one of the 451 suggested paths renders as an
 *      empty-regime page (noindex, honest empty state); the extension
 *      node renders; cohort L2 pages carry ZERO parked tiles.
 *   F. SURFACES — homepage dept cards = 15 (no anchor card, no parked
 *      hrefs); sitemap/index/nav exclude the anchor AND its subtree.
 *   G. IMAGE LAW — file-backed hero pass wires exactly the 21 on-disk plan
 *      heroes (fashion RELEASED by owner upload; the 7 new-dept jpgs absent
 *      from this checkout stay hero-less until AS-3 delivers them); cohort
 *      jpgs land on their route-mapped nodes; baby.jpg on baby-little-ones;
 *      directory 51.
 *   H. IDEMPOTENCY — a second pass writes nothing.
 *   I. AQ retirement samples hold (files absent, rows artless).
 *   J. AR FIVE-FIX SURVIVAL (order step 0) — per-fix probes.
 *
 * RED-FIRST: written BEFORE the implementation and run against the
 * pre-adoption tree (AR cherry-pick tip + seed commit). RAW COUNTS PASTED
 * INTO THE LEDGER ROW per house law.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';
import fs from 'fs';
import path from 'path';
import csv from 'csv-parse/sync';
import { lookupCategoryRedirect, CATEGORY_REDIRECTS, RELOCATION_308S, AR_FASHION_308S } from '@/lib/category-redirects';
import { TAXONOMY_V1, TAXONOMY_COUNTS, TAXONOMY_CSV_SHA256 } from '@/lib/taxonomy-v1';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-unit-as1-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `as1-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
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
  // forward ALL props — the data-state / data-child-state markers must
  // survive the mock (house convention, the AF-era fidelity lesson).
  default: (props: any) => createElement('a', props, props.children),
}));

const freshPaths: string[] = [];
afterAll(() => {
  for (const p of [tmpDbPath, ...freshPaths]) { try { fs.unlinkSync(p); } catch {} }
});

// ── Plan facts (from the generated module; CSV re-read for reconciliation) ──
const PARKED = '__parked-legacy__';
const BABY_L2 = 'baby-little-ones';
const EXPECTED_L2 = '8/5/7/7/7/8/6/7/7/7/8/7/6/6/7'.split('/').map(Number);
const EXPECTED_L3 = '27/17/34/27/20/29/18/20/21/20/24/21/18/17/20'.split('/').map(Number);
const CSV_PATH = path.join('seeds', 'alaya-taxonomy-v1.csv');
const csvRows: any[] = csv.parse(fs.readFileSync(CSV_PATH, 'utf8'), { columns: true, skip_empty_lines: true, bom: true });
const planBySlug = new Map(TAXONOMY_V1.map((n) => [n.slug, n]));
const planSlugs = new Set(planBySlug.keys());
// AS-1 GREEN FIXTURE CORRECTION (named): the D target-walk map also carries
// the baby-fold extension — /category/baby's fate target
// fashion/baby-little-ones is a boot-created node OUTSIDE the 451.
planBySlug.set(BABY_L2, { id: 'as1-baby-ext', parent: 'fashion', level: 2, slug: BABY_L2 } as any);
const DEPT_SLUGS = TAXONOMY_V1.filter((n) => n.level === 1).map((n) => n.slug); // 15, file order
const COHORT_ROW_SLUG_SORTS: Record<string, number> = { men: 16, women: 17, girls: 18, boys: 19 };
// Derived plan facts for the fresh-walk probe (no magic numbers): fashion's
// plan id and the count of plan L3 nodes hanging under its plan L2s.
const planById = new Map(TAXONOMY_V1.map((n) => [n.id, n]));
const FASHION_ID = TAXONOMY_V1.find((n) => n.slug === 'fashion')!.id;
const FASHION_L3 = TAXONOMY_V1.filter((n) => n.level === 3 && planById.get(n.parent)!.parent === FASHION_ID).length;
/** Direct children of fashion's L2s, as (slug) rows — the walk the fix-2 probe measures. */
const fashionL2Children = (d: Database.Database): Array<{ slug: string }> => d.prepare(`
  SELECT c.slug FROM categories c
  JOIN categories p ON p.id = c.parent_id
  JOIN categories f ON f.id = (SELECT id FROM categories WHERE slug='fashion')
  WHERE p.parent_id = f.id
`).all() as any[];
const IMG_DIR = path.join('public', 'images', 'categories');

/**
 * 902-image package (owner, 2026-11-21): a department row carries the package's
 * standard CARD once its bytes exist, and keeps the wide banner the earlier
 * passes installed until then. The render run is incremental, so the pin is
 * disk-aware by construction instead of hard-coding one half of the pair.
 */
const deptArt = (slug: string, stem: string) => {
  const card = `/images/categories/${slug}/${stem}-department-card.webp`;
  return fs.existsSync(path.join('public', card)) ? card : `/images/categories/${slug}/${stem}-department-banner.webp`;
};

/** The 21 on-disk plan heroes (20 plan heroes + fashion).
 * AS-1 GREEN FIXTURE CORRECTION (named, ledger): computed level-by-level
 * (L1, then L2, then L3 — CSV row order within each).
 * ITEM-5 WIRING (owner release fired): fashion's hold is lifted — its bytes
 * are on disk, so the file-backed pass wires it (position 3, L1 order).
 * CORRECT COUNT IS 21 (20+1), NOT 28: fashion.jpg is the only one of the
 * 8 owner-confirmed files present in this checkout — the 7 new-dept jpgs
 * (health-wellness, toys-games, automotive-mobility, arts-crafts-sewing,
 * tools-home-improvement-industrial, collectibles-art-handmade,
 * party-seasonal-gifts) are ABSENT from public/images/categories/, so their
 * nodes stay hero-less and join FILE_BACKED automatically when their bytes
 * land (AS-3's upload). */
const FILE_BACKED = [1, 2, 3].flatMap((lvl) =>
  csvRows.filter((r) => r.level === String(lvl) && fs.existsSync(path.join(IMG_DIR, r.slug + '.jpg'))),
).map((r) => r.slug);
const FILE_BACKED_EXPECTED = [
  'electronics', 'home-appliances', 'fashion', 'beauty', 'home-kitchen', 'sports-fitness-outdoors',
  'lawn-garden', 'travel', 'air-climate', 'makeup', 'dreamland-essentials', 'the-kitchen-table',
  'bath-rituals', 'organised-living', 'light-ventilation', 'party-essentials',
  'decor-styling', 'little-rooms', 'the-cleaning-cupboard', 'fabric-care', 'floor-care',
]; // 21 = 20 plan heroes + fashion (owner release upload, hold lifted by name)
/** The four cohort jpgs → their CSV route-mapped nodes (Q2: their plan homes). */
const COHORT_HEROES: Array<[string, string]> = [
  ['women', 'women-s-wardrobe'],
  ['men', 'men-s-wardrobe'],
  ['girls', 'girls-clothing'],
  ['boys', 'boys-clothing'],
];

const renderCategory = async (CategoryModule: any, slug: string[]): Promise<string> => {
  try {
    const el = await CategoryModule.default({ params: Promise.resolve({ slug }) } as any);
    return renderToStaticMarkup(el);
  } catch (e: any) {
    if (e?.message === 'NOT_FOUND') return 'NOT_FOUND';
    if (e?.message?.startsWith('Y_PERM:')) return e.message;
    if (e?.message?.startsWith('REDIRECT:')) return e.message;
    return String(e?.message || e);
  }
};
const count = (html: string, marker: string) => html.split(marker).length - 1;

describe('UNIT AS-1 — SITE-WIDE TAXONOMY ADOPTION (owner master plan)', () => {
  let db: Database.Database;
  let HomePage: any;
  let CategoryModule: any;
  let applyCategoryTaxonomy: (db: any) => void;
  /** first-boot snapshot taken right after initializeDatabase(), before seed/plant */
  let fresh: { parentless: string[]; rows: number; anchorCensus: number; cohortPresent: string[]; walkUnderPlanLeaf: number; fashionL2Kids: number };

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase(); // the ONE boot chain — applyCategoryTaxonomy inside
    // FIRST-BOOT SNAPSHOT (before the demo seed mints anything):
    db = new Database(tmpDbPath);
    const freshAnchorId = (db.prepare('SELECT id FROM categories WHERE slug = ?').get(PARKED) as any)?.id;
    const freshWalk = fashionL2Children(db);
    fresh = {
      parentless: (db.prepare('SELECT slug FROM categories WHERE parent_id IS NULL ORDER BY sort_order').all() as any[]).map((r) => r.slug),
      rows: (db.prepare('SELECT COUNT(*) AS n FROM categories').get() as any).n,
      // anchor census AT FIRST BOOT: a fresh host parks nothing (census 0)
      anchorCensus: freshAnchorId
        ? (db.prepare('SELECT COUNT(*) AS n FROM categories WHERE parent_id = ?').get(freshAnchorId) as any).n
        : -1,
      // cohort rows AT FIRST BOOT: migration sources only — never fabricated
      cohortPresent: ['men', 'women', 'girls', 'boys'].filter((s) => !!db.prepare('SELECT id FROM categories WHERE slug = ?').get(s)),
      // the walk at the fresh snapshot: children under fashion's L2s that are
      // NOT plan nodes (stale orphan leaves) — the true fresh-boot contract = 0
      walkUnderPlanLeaf: freshWalk.filter((r) => !planSlugs.has(r.slug)).length,
      fashionL2Kids: freshWalk.length,
    };
    schema.seedRoles();
    schema.seedAdmin();
    schema.seedHomepageSections();
    schema.seedSettings();
    schema.seedArticleCategories();
    schema.seedPages();
    schema.seedHeroSlides();
    // The prod-shaped chain: the demo seed mints the legacy rows the plan
    // does not own and re-runs the taxonomy — the same order ensureDbReady
    // runs on a fresh host. Writer B stays out (fixtures never run it).
    (await import('@/lib/seed-demo')).seedDemoData();
    // PLANT THE AP-1 PAYLOAD (the state prod is actually in at df28f32):
    // the four cohort mains parentless at sorts 16..19 + baby as a parentless
    // main + the 211 CSV children, then one more taxonomy pass — exactly the
    // boot a prod DB takes when the AS-1 reconciliation lands.
    const { FASHION_MAINS, FASHION_CHILDREN } = await import('@/lib/fashion-taxonomy');
    const plantMain = db.prepare(
      "INSERT INTO categories (id, name, slug, parent_id, sort_order, is_featured, image, image_source) VALUES (?, ?, ?, NULL, ?, 0, '', '')",
    );
    for (const m of FASHION_MAINS) {
      if (!(db.prepare('SELECT id FROM categories WHERE slug = ?').get(m.slug) as any)) plantMain.run(`pl-${m.slug}`, m.name, m.slug, m.sort);
    }
    if (!(db.prepare("SELECT id FROM categories WHERE slug = 'baby'").get() as any)) plantMain.run('pl-baby', 'Baby', 'baby', 20);
    const plantChild = db.prepare(
      "INSERT INTO categories (id, name, slug, description, parent_id, image, image_source, sort_order) VALUES (?, ?, ?, '', ?, '', '', ?)",
    );
    for (const c of FASHION_CHILDREN) {
      if (!(db.prepare('SELECT id FROM categories WHERE slug = ?').get(c.slug) as any)) {
        const parentId = (db.prepare('SELECT id FROM categories WHERE slug = ?').get(c.parent) as any).id;
        plantChild.run(`pl-${c.slug}`, c.name, c.slug, parentId, c.sort);
      }
    }
    ({ applyCategoryTaxonomy } = await import('@/lib/category-taxonomy'));
    applyCategoryTaxonomy(db); // the AS-1 pass over the planted prod shape
    db.close();
    db = new Database(tmpDbPath);

    HomePage = (await import('@/app/(public)/page')).default;
    CategoryModule = await import('@/app/(public)/category/[...slug]/page');
  });

  afterAll(() => { try { db.close(); } catch {} });

  const idOf = (slug: string): string | undefined => (db.prepare('SELECT id FROM categories WHERE slug = ?').get(slug) as any)?.id;
  const rowOf = (slug: string): any => db.prepare('SELECT * FROM categories WHERE slug = ?').get(slug);
  const kidsOf = (slug: string): any[] =>
    db.prepare('SELECT c.slug FROM categories c JOIN categories p ON p.id = c.parent_id WHERE p.slug = ? ORDER BY c.sort_order, c.slug').all(slug);

  // ── A. plan module ↔ CSV ──
  describe('A — plan module vs the CSV (the seed gate)', () => {
    test('counts: 451 = 15/103/333 and the per-dept L2 + L3 lists match the order', () => {
      expect(TAXONOMY_COUNTS.rows).toBe(451);
      expect([TAXONOMY_COUNTS.l1, TAXONOMY_COUNTS.l2, TAXONOMY_COUNTS.l3]).toEqual([15, 103, 333]);
      expect([...TAXONOMY_COUNTS.l2ByDept]).toEqual(EXPECTED_L2);
      expect([...TAXONOMY_COUNTS.l3ByDept]).toEqual(EXPECTED_L3);
      // same facts computed from the raw CSV (module ↔ CSV reconciliation)
      const l1 = csvRows.filter((r) => r.level === '1');
      const deptOrder = l1.map((r) => r.department_name);
      expect(deptOrder).toEqual([...TAXONOMY_COUNTS.deptOrder]);
      const l2 = deptOrder.map((d) => csvRows.filter((r) => r.level === '2' && r.department_name === d).length);
      const l3 = deptOrder.map((d) => csvRows.filter((r) => r.level === '3' && r.department_name === d).length);
      expect(l2).toEqual(EXPECTED_L2);
      expect(l3).toEqual(EXPECTED_L3);
      expect(csvRows.length).toBe(451);
    });

    test('sha + verbatim values + unique slug/path + level-1 parent chains', () => {
      expect(TAXONOMY_CSV_SHA256).toBe('bf15b1d6f21d96f581358e21f2551ceaf9e5c3e5492a845a35bdd277bc800e2a');
      expect(new Set(TAXONOMY_V1.map((n) => n.slug)).size).toBe(451);
      expect(new Set(TAXONOMY_V1.map((n) => n.path)).size).toBe(451);
      const byId = new Map(TAXONOMY_V1.map((n) => [n.id, n]));
      for (const n of TAXONOMY_V1) {
        if (n.level === 1) { expect(n.parent).toBe('ROOT'); continue; }
        const p = byId.get(n.parent)!;
        expect(p).toBeTruthy();
        expect(n.level - p.level).toBe(1);
      }
      // verbatim spot-pins from the CSV
      const csvSmart = csvRows.find((r) => r.slug === 'smartphones-feature-phones');
      const modSmart = planBySlug.get('smartphones-feature-phones')!;
      expect(modSmart.name).toBe(csvSmart.category_name);
      expect(modSmart.seoTitle).toBe(csvSmart.meta_title);
      expect(modSmart.seoDescription).toBe(csvSmart.meta_description);
      expect(modSmart.description).toBe(csvSmart.editorial_intro);
      expect(modSmart.route).toBe(csvSmart.current_site_route);
    });

    test('the ONE owner-ruled slug override, by name (Collectibles keeps the base slug)', () => {
      const toys = TAXONOMY_V1.find((n) => n.id === 'ALY00222')!;
      const coll = TAXONOMY_V1.find((n) => n.id === 'ALY00418')!;
      expect(toys.slug).toBe('collectible-figures-miniatures-play');
      expect(toys.dept).toBe('Toys & Games');
      expect(coll.slug).toBe('collectible-figures-miniatures');
      expect(coll.dept).toBe('Collectibles, Art & Handmade');
      // the CSV file itself stays byte-verbatim: BOTH rows still carry the base slug
      expect(csvRows.filter((r) => r.slug === 'collectible-figures-miniatures').length).toBe(2);
    });
  });

  // ── B. boot structure ──
  describe('B — structure: 15 depts + anchor, all 451 in plan slots, counts exact', () => {
    test('first boot (GUARD A, fresh EMPTY boot): 451 plan nodes + anchor + aliases; anchor census = 0; no parked rows fabricated', () => {
      // GUARD A — ruler split: a fresh first boot is the plan tree + an EMPTY anchor (no parked migration artifacts).
      // The 4 cohort rows are LEGACY LIVE-DB MIGRATION SOURCES; they are NOT fabricated by first boot.
      // Therefore 456/4-cohort is INVALID at this snapshot.
      expect(fresh.rows).toBe(452); // 451 plan nodes + the __parked-legacy__ anchor
      expect(fresh.parentless).toEqual([...DEPT_SLUGS, PARKED]);
      // anchor census = 0: no parked rows exist on a fresh empty host (snapshot AT FIRST BOOT)
      expect(fresh.anchorCensus).toBe(0);
      // cohort rows absent on fresh boot (they arrive only via legacy-host migration)
      expect(fresh.cohortPresent).toEqual([]);
    });

    test('parentless after the full prod-shaped chain is still exactly 15 depts + anchor', () => {
      const parentless = (db.prepare('SELECT slug FROM categories WHERE parent_id IS NULL ORDER BY sort_order').all() as any[]).map((r) => r.slug);
      expect(parentless).toEqual([...DEPT_SLUGS, PARKED]);
      // depts carry CSV labels/sorts 1..15 (label updates FROM CSV happen)
      const depts = db.prepare('SELECT slug, name, sort_order FROM categories WHERE parent_id IS NULL AND slug != ? ORDER BY sort_order').all(PARKED) as any[];
      expect(depts.map((d) => d.slug)).toEqual(DEPT_SLUGS);
      expect(depts.map((d) => d.sort_order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
      expect(depts.find((d) => d.slug === 'home-kitchen')!.name).toBe('Home, Furniture & Kitchen');
      expect(depts.find((d) => d.slug === 'sports-fitness-outdoors')!.name).toBe('Sports & Outdoors');
      expect(depts.find((d) => d.slug === 'travel')!.name).toBe('Luggage & Travel');
      expect(depts.find((d) => d.slug === 'lawn-garden')!.name).toBe('Garden, Patio & Outdoor Living');
    });

    test('the anchor: parentless level-0 storage, sort behind the depts', () => {
      const a = rowOf(PARKED)!;
      expect(a).toBeTruthy();
      expect(a.parent_id).toBeNull();
      expect(a.sort_order).toBeGreaterThanOrEqual(16);
    });

    test('all 451 exist under their plan parents at plan sorts (walk module → db)', () => {
      const byId = new Map(TAXONOMY_V1.map((n) => [n.id, n]));
      let checked = 0;
      for (const n of TAXONOMY_V1) {
        const row = rowOf(n.slug);
        expect(row).toBeTruthy();
        expect(row.name).toBe(n.name);
        expect(row.sort_order).toBe(n.sort);
        if (n.level === 1) expect(row.parent_id).toBeNull();
        else {
          const parent = byId.get(n.parent)!;
          expect(row.parent_id).toBe(idOf(parent.slug));
        }
        checked++;
      }
      expect(checked).toBe(451);
    });

    test('per-parent child counts: plan counts EXACTLY (baby-fold 21 named; fashion +1 extension named)', () => {
      const extras: Record<string, number> = { fashion: 1, [BABY_L2]: 21 }; // THE named extras
      let checked = 0;
      for (const n of TAXONOMY_V1) {
        if (n.level === 3) {
          expect(kidsOf(n.slug)).toEqual([]); // L3 = leaves, zero parked leakage
          checked++;
          continue;
        }
        const kids = kidsOf(n.slug);
        const expected = n.childCount + (extras[n.slug] ?? 0);
        expect([n.slug, kids.length]).toEqual([n.slug, expected]);
        if (!extras[n.slug]) {
          // no extras: every child is a plan child (render law)
          expect(kids.every((k) => planSlugs.has(k.slug))).toBe(true);
        }
        checked++;
      }
      expect(checked).toBe(451); // AS-1 GREEN FIXTURE CORRECTION (named): the loop counts ALL 451 (L3 included); red-phase "118" counted levels 1–2 only
      // the named extras specifically
      expect(kidsOf(BABY_L2).length).toBe(21);
      // AS-1 GREEN FIXTURE CORRECTION (named): sorted-SET compare — kidsOf
      // orders by plan sort (women, men, girls, footwear, handbags,
      // jewellery, accessories, extension at sort 8); the red-phase line
      // compared against a pure alpha array (and rows against strings).
      expect(kidsOf('fashion').map((k) => k.slug).sort()).toEqual(
        TAXONOMY_V1.filter((n) => n.level === 2 && n.dept === 'Fashion & Apparel').map((n) => n.slug).concat([BABY_L2]).sort()
      );
      // total structure: NOTHING outside the plan lives in the LIVE tree —
      // every other row hangs under the anchor (parked), chains intact.
      // AS-1 GREEN FIXTURE CORRECTION (named): the red-phase query asserted
      // GLOBAL slug absence, which contradicts C (parked rows exist by
      // ruling); the law is live-tree purity — walk each non-plan row up.
      const babySlugs = new Set(require('@/lib/fashion-taxonomy').FASHION_CHILDREN.filter((c: any) => c.parent === 'baby').map((c: any) => c.slug));
      const allRowsById = new Map((db.prepare('SELECT id, slug, parent_id FROM categories').all() as any[]).map((r: any) => [r.id, r]));
      const liveStrays: string[] = [];
      for (const r of allRowsById.values() as any[]) {
        if (r.slug === PARKED || planSlugs.has(r.slug) || r.slug === BABY_L2 || babySlugs.has(r.slug)) continue;
        let cur = r;
        while (cur.parent_id) cur = allRowsById.get(cur.parent_id);
        if (cur.slug !== PARKED) liveStrays.push(r.slug);
      }
      expect(liveStrays).toEqual([]);
    });

    test('idempotency: a second pass writes nothing (full-table byte compare)', () => {
      const dump = () => JSON.stringify(db.prepare('SELECT id, name, slug, parent_id, sort_order, image, image_source, description, seo_title, seo_description, is_featured FROM categories ORDER BY id').all());
      const before = dump();
      applyCategoryTaxonomy(db);
      expect(dump()).toBe(before);
    });
  });

  // ── C. fates ──
  describe('C — fates: parks under the anchor, chains intact, adoption, drift', () => {
    test('the four cohort rows park at the anchor — sorts kept, children NEVER re-parented', () => {
      const anchorId = idOf(PARKED)!;
      // AS-1 GREEN FIXTURE CORRECTION (named): men = 41, not 44 — three of
      // the AP-1 men's children are PLAN nodes (shirts-button-ups and
      // jackets-coats → fashion/men-s-wardrobe; wallets-card-cases →
      // fashion/handbags-leather-goods) and adopt into their plan slots
      // (B pins them there), so they are never planted under men. Women,
      // girls, boys have zero plan overlap.
      for (const [slug, n] of Object.entries({ men: 41, women: 81, girls: 34, boys: 31 })) {
        const row = rowOf(slug)!;
        expect(row.parent_id).toBe(anchorId); // subtree root edit (one pointer)
        const kids = kidsOf(slug);
        expect(kids.length).toBe(n); // chains intact — zero leaf re-parenting
        // and the children's ids/sorts are the planted ones (never touched)
        const planted = db.prepare('SELECT COUNT(*) AS n FROM categories c JOIN categories p ON p.id = c.parent_id WHERE p.slug = ? AND c.id LIKE ?').get(slug, 'pl-%') as any;
        expect(planted.n).toBe(n);
      }
    });

    test('the baby-fold: 21 children reparented 1:1 under baby-little-ones (names/slugs preserved), baby row parks', () => {
      const babyL2 = idOf(BABY_L2)!;
      const kids = kidsOf(BABY_L2);
      expect(kids.length).toBe(21);
      const { FASHION_CHILDREN } = require('@/lib/fashion-taxonomy');
      const babyRows = FASHION_CHILDREN.filter((c: any) => c.parent === 'baby');
      for (const c of babyRows) {
        const row = rowOf(c.slug)!;
        expect(row.parent_id).toBe(babyL2);
        expect(row.name).toBe(c.name);
      }
      expect(rowOf('baby')!.parent_id).toBe(idOf(PARKED)); // the husk parks
      // its legacy nested URLs 301 to the extension node
      expect(lookupCategoryRedirect('/category/baby')).toBe('/category/fashion/baby-little-ones');
    });

    test('parked roots: every non-plan row under a live parent moves to the anchor; non-plan chains stay intact', () => {
      const anchorId = idOf(PARKED)!;
      // seed-legacy roots whose parent was a plan node or null:
      // AS-1 GREEN FIXTURE CORRECTION (named): wall-art / festive-decor are
      // ABSENT from the fixture — the AS-1 boot never mints them (retired by
      // the CSV into plan nodes home-decor/wall-art-mirrors and
      // party-seasonal-gifts/festive-seasonal-decor; fresh hosts are born
      // plan-only). On prod they exist and park via this same generic pass.
      for (const slug of ['home', 'lifestyle', 'dresses', 'tops', 'co-ords', 'workwear', 'shoes', 'bags', 'accessories',
        'body-care', 'beauty-wellness', 'headphones', 'smart-home', 'computers',
        'phone-accessories', 'wearables', 'home-tech', 'audio']) {
        expect([slug, rowOf(slug)?.parent_id]).toEqual([slug, anchorId]);
      }
      // chains intact: home's children still hang off home (which hangs off the anchor)
      expect(rowOf('kitchen')!.parent_id).toBe(idOf('home'));
      expect(rowOf('decor')!.parent_id).toBe(idOf('home'));
      // furniture: planted under home by the demo seed — rides the home chain (never a main)
      expect(rowOf('furniture')!.parent_id).toBe(idOf('home'));
      expect(rowOf('travel')!.parent_id).toBeNull(); // travel is DEPT 13 now
      // AS-1 GREEN FIXTURE CORRECTION (named): travel's PLAN L2s are its
      // children now; the red-phase line expected zero children, but the
      // ones parked off travel are the LEGACY travel children (pinned below).
      expect(kidsOf('travel').map((k) => k.slug)).toEqual(
        TAXONOMY_V1.filter((n) => n.level === 2 && n.dept === 'Luggage & Travel').map((n) => n.slug)
      );
      for (const legacy of ['luggage', 'carry-on', 'travel-bags', 'travel-accessories', 'packing', 'travel-tech', 'weekend-essentials']) {
        expect(rowOf(legacy)!.parent_id).toBe(idOf(PARKED));
      }
    });

    test('adoption: plan slugs land in their plan slots; label updates come FROM the CSV', () => {
      expect(rowOf('skincare')!.parent_id).toBe(idOf('beauty'));
      expect(rowOf('makeup')!.sort_order).toBe(2);
      expect(rowOf('little-rooms')!.parent_id).toBe(idOf('furniture-by-room'));
      expect(rowOf('party-essentials')!.parent_id).toBe(idOf('party-seasonal-gifts'));
      expect(rowOf('air-climate')!.parent_id).toBe(idOf('home-appliances'));
      expect(rowOf('decor-styling')!.parent_id).toBe(idOf('home-decor'));
      // fashion's own shape: 7 CSV L2s + the extension
      expect(kidsOf('fashion').length).toBe(8);
      // the drift rows are never resurrected (plan-consistent absence)
      expect(rowOf('luxury-beauty')).toBeUndefined();
      expect(rowOf('luggage-bags')).toBeUndefined();
    });

    test('product rows are untouched (never read/written by the reconciliation)', () => {
      const n = (db.prepare("SELECT COUNT(*) AS n FROM products WHERE status='published'").get() as any).n;
      expect(n).toBe(20); // the demo set still stands
    });

    test('MERGE-EVE (1): the boot chain is ADDITIVE against a POPULATED DB — planted product + user survive a full re-boot; the boot path carries no products/users wipe statement', async () => {
      // The Oct-8 dev-DB signature (452 categories / 0 products / 0 users)
      // is only reachable against a FRESH file. Against a POPULATED DB the
      // chain must be provably non-destructive — planted rows byte-survive
      // a full initializeDatabase() re-run plus a bare reconciliation pass.
      db.prepare("INSERT OR IGNORE INTO roles (id, name, permissions) VALUES ('meve-role', 'merge_eve', '{}')").run();
      db.prepare("INSERT INTO products (id, name, slug, status, created_at) VALUES ('meve-probe-p', 'Merge Eve Probe', 'merge-eve-probe', 'draft', datetime('now'))").run();
      db.prepare("INSERT INTO users (id, email, username, password_hash, role_id) VALUES ('meve-probe-u', 'merge-eve@example.com', 'merge-eve', 'x', 'meve-role')").run();
      const dump = () => JSON.stringify([
        db.prepare("SELECT * FROM products WHERE id = 'meve-probe-p'").get(),
        db.prepare("SELECT * FROM users WHERE id = 'meve-probe-u'").get(),
      ]);
      try {
        const before = dump();
        const schema = await import('@/lib/schema');
        schema.initializeDatabase(); // migrations + the ONE reconciliation, re-run
        applyCategoryTaxonomy(db);   // and a bare second pass
        expect(dump()).toBe(before); // byte-identical: additive, never destructive
        // SOURCE PIN: no DELETE/DROP over products or users anywhere in the boot path
        const bootPath = [
          'src/lib/schema.ts', 'src/lib/init.ts', 'src/lib/seed-demo.ts',
          'src/lib/category-taxonomy.ts', 'src/lib/populate-category-content.ts',
          'src/lib/populate-product-content.ts',
        ];
        for (const f of bootPath) {
          const src = fs.readFileSync(f, 'utf8');
          const wipes = /(?:DELETE\s+FROM|DROP\s+TABLE(?:\s+IF\s+EXISTS)?)\s+`?(?:products|users)`?\b/i.test(src);
          expect([f, wipes]).toEqual([f, false]);
        }
      } finally {
        db.prepare("DELETE FROM products WHERE id = 'meve-probe-p'").run(); // probe cleanup (test-side only)
        db.prepare("DELETE FROM users WHERE id = 'meve-probe-u'").run();
        db.prepare("DELETE FROM roles WHERE id = 'meve-role'").run();
      }
    });
  });

  // ── D. redirect fate table ──
  describe('D — the static fate table: one hop, live targets, no chains', () => {
    const ALL: Array<[string, string]> = [...CATEGORY_REDIRECTS, ...RELOCATION_308S, ...AR_FASHION_308S];
    test('named routes win (CSV current_site_route → suggested_url_path), sampled by the order', () => {
      const named = (k: string, v: string) => expect([k, lookupCategoryRedirect(k)]).toEqual([k, v]);
      // cohort flats + the exact pre-mapped leaf
      named('/category/men', '/category/fashion/men-s-wardrobe');
      named('/category/women', '/category/fashion/women-s-wardrobe');
      named('/category/girls', '/category/fashion/girls-boys-clothing/girls-clothing');
      named('/category/boys', '/category/fashion/girls-boys-clothing/boys-clothing');
      named('/category/men/shirts-button-ups', '/category/fashion/men-s-wardrobe/shirts-button-ups');
      // fashion legacy subs
      named('/category/fashion/dresses', '/category/fashion/women-s-wardrobe/dresses-one-pieces');
      named('/category/dresses', '/category/fashion/women-s-wardrobe/dresses-one-pieces');
      // travel/electronics/beauty named routes
      named('/category/travel/luggage', '/category/travel/luggage-suitcases');
      named('/category/electronics/headphones', '/category/electronics/audio-listening/headphones-earbuds');
      named('/category/beauty/body-care', '/category/beauty/body-care-bath');
      named('/category/home-kitchen/party-essentials', '/category/party-seasonal-gifts/party-essentials');
      // the class homes named by the CSV prose (fashion dept names its legacy root)
      named('/category/clothing', '/category/fashion');
      named('/category/baby', '/category/fashion/baby-little-ones');
    });

    test('unnamed parked slugs fall to the mapped L2 home (parent-mapped), sampled', () => {
      const named = (k: string, v: string) => expect([k, lookupCategoryRedirect(k)]).toEqual([k, v]);
      named('/category/home', '/category/home-kitchen/home-decor');
      named('/category/home/kitchen', '/category/home-kitchen/home-decor');
      named('/category/kitchen', '/category/home-kitchen/home-decor');
      named('/category/lifestyle', '/category/sports-fitness-outdoors/sports-lifestyle-fan-gear');
      named('/category/lifestyle/desk-office', '/category/sports-fitness-outdoors/sports-lifestyle-fan-gear');
      named('/category/women/night-out-dresses', '/category/fashion/women-s-wardrobe'); // vibe → cohort L2 home
      named('/category/night-out-dresses', '/category/fashion/women-s-wardrobe'); // flat twin
      // class-unique homes (basis named in the table comments)
      named('/category/shoes', '/category/fashion/footwear');
      named('/category/jewelry', '/category/fashion/jewellery-watches');
      named('/category/watches', '/category/fashion/jewellery-watches');
      named('/category/luggage-bags', '/category/travel/luggage-suitcases');
      named('/category/travel/travel-tech', '/category/travel/travel-tech-security');
      named('/category/travel-bags', '/category/travel/travel-bags-backpacks');
      // the dead Y-era targets are gone (retargeted in place, one hop)
      named('/category/travel/packing', '/category/travel/packing-organisation');
      named('/category/lifestyle/fitness', '/category/sports-fitness-outdoors/fitness-training');
    });

    test('table law: unique keys across all three sets, targets live & never keys, no plan path is a key', () => {
      const keys = new Set<string>();
      for (const [k] of ALL) {
        expect(keys.has(k)).toBe(false); // no dup keys anywhere
        keys.add(k);
      }
      for (const [k, v] of ALL) {
        expect(v.startsWith('/category/')).toBe(true);
        expect(keys.has(v)).toBe(false); // no chain: target is never itself a key
        expect(v).not.toBe(k); // no self-point
        // target resolves as a live plan path (dept/L2/L3 chain in the module)
        const segs = v.replace('/category/', '').split('/');
        expect(segs.length).toBeLessThanOrEqual(3);
        let node = planBySlug.get(segs[0]);
        if (segs[0] === BABY_L2) node = planBySlug.get(BABY_L2);
        expect([k, !!node]).toEqual([k, true]);
        for (let i = 1; i < segs.length; i++) {
          // AS-1 GREEN FIXTURE CORRECTION (named): the red-phase middle
          // assertion compared the PARENT node's slug against the child
          // segment (false for any real chain — electronics/
          // personal-tech-mobile failed it); the chain proof is the find +
          // !!node below: a child named segs[i] under the previous node must
          // exist, with the baby extension resolving by name.
          node = segs[i] === BABY_L2 ? planBySlug.get(BABY_L2) : TAXONOMY_V1.find((n) => n.slug === segs[i] && n.parent === node!.id);
          expect([k, !!node]).toEqual([k, true]);
        }
      }
      // no live plan path may be a map key (self-point / live-200 ban)
      for (const n of TAXONOMY_V1) {
        expect(keys.has(n.path)).toBe(false);
      }
      expect(keys.has('/category/fashion')).toBe(false);
      expect(keys.has('/category/beauty/skincare')).toBe(false); // Y-era key retired: live plan path now
    });
  });

  // ── E. 200-parity ──
  describe('E — 200-parity: every suggested path renders as an empty-regime page', () => {
    test('all 451 plan paths + the extension render (never NOT_FOUND, never a redirect)', async () => {
      const dead: string[] = [];
      for (const n of TAXONOMY_V1) {
        const segs = n.path.replace('/category/', '').split('/');
        const out = await renderCategory(CategoryModule, segs);
        if (out === 'NOT_FOUND' || out.startsWith('Y_PERM:') || out.startsWith('REDIRECT:')) dead.push(`${n.path} → ${out.slice(0, 80)}`);
      }
      expect(dead).toEqual([]);
      const ext = await renderCategory(CategoryModule, ['fashion', BABY_L2]);
      expect(ext === 'NOT_FOUND' || ext.startsWith('Y_PERM:') || ext.startsWith('REDIRECT:')).toBe(false);
    }, 60000);

    test('empty regime: dept + leaf pages are noindex; leaf renders the honest empty state', async () => {
      const deptMeta = await CategoryModule.generateMetadata({ params: Promise.resolve({ slug: ['home-kitchen'] }) } as any);
      expect(deptMeta.robots).toEqual({ index: false, follow: true });
      const leafMeta = await CategoryModule.generateMetadata({ params: Promise.resolve({ slug: ['fashion', 'women-s-wardrobe', 'dresses-one-pieces'] }) } as any);
      expect(leafMeta.robots).toEqual({ index: false, follow: true });
      const leaf = await renderCategory(CategoryModule, ['fashion', 'women-s-wardrobe', 'dresses-one-pieces']);
      expect(leaf).toContain('Something good is coming');
      // AS-1 GREEN FIXTURE CORRECTION (named): an L3 leaf has zero children,
      // so it renders no child tiles — the "Coming soon" badge lives on
      // empty CHILD tiles and is asserted on the fashion page below.
    });

    test('the fashion page renders its 8 children (7 CSV L2s + extension); cohort L2 pages carry ZERO parked tiles', async () => {
      const fashion = await renderCategory(CategoryModule, ['fashion']);
      expect(count(fashion, 'data-state=')).toBe(8);
      expect(fashion).toContain('href="/category/fashion/women-s-wardrobe"');
      // AS-1 GREEN FIXTURE CORRECTION (named): the badge shows on every empty
      // child tile, and the HTML escapes the ampersand (&amp;) — the
      // red-phase line expected a raw '&' (and looked on the tile-less leaf).
      // SUPERSEDED BY OWNER RULING (2026-11-19): the "Coming soon" badge is
      // retired from every public tile. The empty state is the data-state
      // marker — one per empty child — and no such sentence renders.
      expect(fashion).not.toContain('Coming soon');
      expect(fashion.split('data-state="empty"').length - 1).toBe(8);
      expect(fashion).toContain('Baby &amp; Little Ones');
      const women = await renderCategory(CategoryModule, ['fashion', 'women-s-wardrobe']);
      const expectedTiles = TAXONOMY_V1.filter((n) => n.level === 2 && n.slug === 'women-s-wardrobe')[0].childCount;
      expect(count(women, 'data-state=')).toBe(expectedTiles);
      expect(count(women, 'data-state=')).toBe(7);
      // parked leaves never render here (the ~75-tile failure mode the ruling bans)
      expect(women).not.toContain('Night-Out Dresses');
      expect(women).not.toContain('href="/category/fashion/women-s-wardrobe/everyday-dresses"'); // vibes are parked, not adopted... unless slug in plan
      const baby = await renderCategory(CategoryModule, ['fashion', BABY_L2]);
      expect(count(baby, 'data-state=')).toBe(21);
    });

    test('flat LIVE leaf URLs answer the resolver root-walk with the full chain (AR fix #4 survives)', async () => {
      // dresses-one-pieces is plan L3 — flat form walks to the root
      await expect(renderCategory(CategoryModule, ['dresses-one-pieces'])).resolves.toBe('REDIRECT:/category/fashion/women-s-wardrobe/dresses-one-pieces');
      // a plan L2 flat form walks to its dept
      await expect(renderCategory(CategoryModule, ['skincare'])).resolves.toBe('REDIRECT:/category/beauty/skincare');
      // parked flats answer the TABLE before the resolver ever walks them
      await expect(renderCategory(CategoryModule, ['night-out-dresses'])).resolves.toBe('Y_PERM:/category/fashion/women-s-wardrobe');
      await expect(renderCategory(CategoryModule, ['men'])).resolves.toBe('Y_PERM:/category/fashion/men-s-wardrobe');
      // the anchor is never routed
      await expect(renderCategory(CategoryModule, [PARKED])).resolves.toBe('NOT_FOUND');
    });
  });

  // ── F. surfaces ──
  describe('F — surfaces: the anchor and its subtree never appear', () => {
    test('homepage: 15 dept cards, no anchor card, no parked hrefs', async () => {
      const html = await renderToStaticMarkup(await (HomePage as any)());
      const cards = (html.match(/href="\/category\/[a-z0-9-]+"/g) || []).filter((h, i, a) => a.indexOf(h) === i);
      for (const d of DEPT_SLUGS) expect(html).toContain(`href="/category/${d}"`);
      expect(html).not.toContain(`href="/category/${PARKED}"`);
      expect(html).not.toContain('__parked-legacy__');
      for (const slug of ['men', 'women', 'home', 'dresses', 'headphones', 'lifestyle', 'baby', 'clothing']) {
        expect(html).not.toContain(`href="/category/${slug}"`);
      }
      const empty = count(html, 'data-state="empty"');
      const populated = count(html, 'data-state="populated"');
      console.log('AS-1 HOMEPAGE (raw): dept cards empty=' + empty + ' populated=' + populated + ' total=' + (empty + populated));
      expect(empty + populated).toBe(15);
    });

    test('sitemap: anchor + parked subtree out; dept membership follows the ONE predicate', async () => {
      const sitemap = await import('@/app/sitemap');
      const entries = (await sitemap.default()) as any[];
      const locs = entries.map((e) => e.urlPath ?? e.url ?? '').join(' ');
      expect(locs).not.toContain(PARKED);
      for (const slug of ['men', 'women', 'dresses', 'headphones', 'kitchen', 'lifestyle', 'travel-bags']) {
        expect(locs).not.toContain(`/category/${slug}`);
      }
      // AS-1 GREEN FIXTURE CORRECTION (named): the sitemap gates mains on
      // THE ONE predicate (AH/X6 law — an entry may never resolve to a
      // noindex page, and every empty dept page is noindex per E), so
      // membership is ⇔ promotable, not "all 15". The fixture's populated
      // depts are pinned in; empty depts (incl. fashion) stay out; the
      // anchor is excluded by the walk itself.
      const { getPromotableCategorySlugs } = await import('@/lib/category-promotion');
      const promotable = getPromotableCategorySlugs();
      for (const d of DEPT_SLUGS) {
        expect([d, locs.includes(`/category/${d}`)]).toEqual([d, promotable.has(d)]);
      }
      for (const d of ['electronics', 'beauty', 'travel']) expect(locs).toContain(`/category/${d}`);
    });

    test('/categories index + nav source exclude the anchor', async () => {
      const { default: CategoriesPage } = await import('@/app/(public)/categories/page');
      const html = renderToStaticMarkup(await CategoriesPage());
      expect(html).not.toContain('__parked-legacy__');
      for (const d of DEPT_SLUGS) expect(html).toContain(`/category/${d}`);
      const { getPromotableCategorySlugs } = await import('@/lib/category-promotion');
      const promotable = getPromotableCategorySlugs();
      expect(promotable.has(PARKED)).toBe(false);
      for (const slug of ['men', 'women', 'home', 'dresses']) expect(promotable.has(slug)).toBe(false);
    });
  });

  // ── G. image law ──
  describe('G — image law: bytes before records, file-backed heroes, fashion released', () => {
    test('file-backed pass wires EXACTLY the 21 on-disk plan heroes (fashion released by owner upload; 7 dept banners arrived as .webp)', () => {
      expect(FILE_BACKED).toEqual(FILE_BACKED_EXPECTED);
      // Beauty's old .jpgs (beauty/makeup) are superseded by the owner's
      // Beauty package, so they leave the .jpg assertion set. (bath-rituals is
      // the legacy row; the plan node is bath-rituals-home-spa.)
      // SUPERSEDED 2026-11-21 (owner upload): Electronics was the last roster
      // main still showing its pre-plan electronics.jpg; the owner delivered
      // aly00001-electronics-department-banner.webp, so it joins this list.
      const SUPERSEDED_BY_PACKAGE = ['electronics', 'fashion', 'home-appliances', 'air-climate', 'beauty', 'makeup',
        'home-kitchen', 'dreamland-essentials', 'the-kitchen-table', 'bath-rituals',
        'organised-living', 'light-ventilation', 'decor-styling', 'little-rooms',
        'the-cleaning-cupboard', 'fabric-care', 'floor-care', 'sports-fitness-outdoors',
        'party-essentials', 'lawn-garden', 'travel', 'arts-crafts-sewing',
        'tools-home-improvement-industrial'];
      for (const slug of FILE_BACKED_EXPECTED.filter((s) => !SUPERSEDED_BY_PACKAGE.includes(s))) {
        const row = rowOf(slug)!;
        expect(row.image).toBe(`/images/categories/${slug}.jpg`);
        expect(row.image_source).toBe('owner-generated');
      }
      // UNIT DEPT-ART (Beauty/Health, 2026-11-19): the owner's uploaded
      // department banner supersedes beauty.jpg (same rule as fashion and
      // home-appliances). The wide PNG is the delivered department asset.
      const beauty = rowOf('beauty')!;
      // PIN RE-POINTED BY NAME (2026-11-19 owner re-delivery): same artwork, the
      // 120 KB webp replaces the 2.96 MB png (the png is deleted, so the file
      // census is unchanged).
      // RE-POINTED BY NAME (2026-11-21, 902-image package): the package's
      // per-department save_path moves Beauty into /beauty/, and the
      // department row now takes its own standard card (the single-image
      // column) with the banner on banner_image. card_image/banner_image are
      // pinned by the package's own guard suite.
      expect(beauty.image).toBe('/images/categories/beauty/aly00102-beauty-department-card.webp');
      expect(beauty.image_source).toBe('owner-generated');
      // RE-POINTED BY NAME (2026-11-21, 902-image package): every package asset
      // now lives in its department folder.
      expect(rowOf('makeup')!.image).toBe('/images/categories/beauty/aly00109-makeup-category-card.webp');
      // SUPERSEDED PIN re-pointed BY NAME (UNIT FASHION-P1, 2026-11-18): the
      // .jpg pass still runs and still owns the legacy set, but the owner's
      // review package now supplies fashion's department hero — the later
      // 6h pass publishes the package bytes over its own prior art.
      const fashion = rowOf('fashion')!;
      expect(fs.existsSync(path.join(IMG_DIR, 'fashion.jpg'))).toBe(true); // prior bytes still ON DISK
      // RE-POINTED BY NAME (2026-11-21, 902-image package): the single-image
      // column carries the department's standard CARD; the wide banner is on
      // banner_image.
      expect(fashion.image).toBe('/images/categories/fashion/aly00060-fashion-department-card.webp');
      expect(fashion.image_source).toBe('owner-generated');
      // SUPERSEDED PIN (UNIT DEPT-ART, 2026-11-18): the Appliances & Climate
      // review package's department banner replaces the earlier .jpg hero.
      const appliances = rowOf('home-appliances')!;
      expect(fs.existsSync(path.join(IMG_DIR, 'home-appliances.jpg'))).toBe(true); // prior bytes still ON DISK
      expect(appliances.image).toBe('/images/categories/home-appliances/aly00037-home-appliances-department-card.webp');
      expect(appliances.image_source).toBe('owner-generated');
      // SUPERSEDED PIN (UNIT DEPT-ART): the air-climate category card arrives
      // with the Appliances package and replaces its earlier .jpg hero.
      expect(rowOf('air-climate')!.image).toBe('/images/categories/home-appliances/aly00051-air-climate-category-card.webp');
      expect(rowOf('air-climate')!.image_source).toBe('owner-generated');
      // Arts/Tools uploaded package banners supersede the earlier flat
      // .webp department art (UNIT DEPT-ART, 2026-11-19).
      // 902-image package (2026-11-21): the department row takes the package's
      // standard CARD as soon as its bytes land; until then the wide banner
      // 6h installed still owns the single-image column.
      expect(rowOf('arts-crafts-sewing').image).toBe(
        deptArt('arts-crafts-sewing', 'aly00285-arts-crafts-sewing'),
      );
      // 902-image package (2026-11-21): the department row takes the package's
      // standard CARD as soon as its bytes land; until then the wide banner
      // 6h installed still owns the single-image column.
      expect(rowOf('tools-home-improvement-industrial').image).toBe(
        deptArt('tools-home-improvement-industrial', 'aly00313-tools-home-improvement-industrial'),
      );
      for (const slug of ['arts-crafts-sewing', 'tools-home-improvement-industrial']) {
        expect(fs.existsSync(path.join(IMG_DIR, slug + '.webp'))).toBe(true); // prior art on disk
        expect(rowOf(slug).image_source).toBe('owner-generated');
      }
      // Health's uploaded banner supersedes the earlier health-wellness.webp
      // (UNIT DEPT-ART, 2026-11-19).
      // 902-image package (2026-11-21): the department row takes the package's
      // standard CARD as soon as its bytes land; until then the wide banner
      // 6h installed still owns the single-image column.
      expect(rowOf('health-wellness').image).toBe(
        deptArt('health-wellness', 'aly00137-health-wellness'),
      );
      expect(rowOf('health-wellness').image_source).toBe('owner-generated');
      // Home/Toys/Sports uploaded package banners supersede the earlier
      // department art (UNIT DEPT-ART, 2026-11-19).
      // 902-image package (2026-11-21): the department row takes the package's
      // standard CARD as soon as its bytes land; until then the wide banner
      // 6h installed still owns the single-image column.
      expect(rowOf('home-kitchen').image).toBe(
        deptArt('home-kitchen', 'aly00165-home-kitchen'),
      );
      // 902-image package (2026-11-21): the department row takes the package's
      // standard CARD as soon as its bytes land; until then the wide banner
      // 6h installed still owns the single-image column.
      expect(rowOf('toys-games').image).toBe(
        deptArt('toys-games', 'aly00203-toys-games'),
      );
      // 902-image package (2026-11-21): the department row takes the package's
      // standard CARD as soon as its bytes land; until then the wide banner
      // 6h installed still owns the single-image column.
      expect(rowOf('sports-fitness-outdoors').image).toBe(
        deptArt('sports-fitness-outdoors', 'aly00228-sports-fitness-outdoors'),
      );
      for (const slug of ['home-kitchen', 'toys-games', 'sports-fitness-outdoors']) {
        expect(rowOf(slug).image_source).toBe('owner-generated');
      }
      // Automotive/Collectibles/Party uploaded package banners supersede the
      // earlier flat .webp department art (UNIT DEPT-ART, 2026-11-19).
      // 902-image package (2026-11-21): the department row takes the package's
      // standard CARD as soon as its bytes land; until then the wide banner
      // 6h installed still owns the single-image column.
      expect(rowOf('automotive-mobility').image).toBe(
        deptArt('automotive-mobility', 'aly00256-automotive-mobility'),
      );
      // 902-image package (2026-11-21): the department row takes the package's
      // standard CARD as soon as its bytes land; until then the wide banner
      // 6h installed still owns the single-image column.
      expect(rowOf('collectibles-art-handmade').image).toBe(
        deptArt('collectibles-art-handmade', 'aly00400-collectibles-art-handmade'),
      );
      // 902-image package (2026-11-21): the department row takes the package's
      // standard CARD as soon as its bytes land; until then the wide banner
      // 6h installed still owns the single-image column.
      expect(rowOf('party-seasonal-gifts').image).toBe(
        deptArt('party-seasonal-gifts', 'aly00424-party-seasonal-gifts'),
      );
      for (const slug of ['automotive-mobility', 'collectibles-art-handmade', 'party-seasonal-gifts']) {
        expect(rowOf(slug).image_source).toBe('owner-generated');
      }
    });

    test('cohort jpgs land on their CSV route-mapped nodes; baby.jpg on the extension; travel.jpg is superseded by the package', () => {
      // SUPERSEDED BY NAME (UNIT FASHION-P1): all four cohort uploads are
      // Fashion art the owner's review package replaces (the two wardrobes by
      // category cards, the two kids leaves by thumbnails), so the jpgs remain
      // on disk as prior art but no longer own their rows.
      const PACKAGE_CARD: Record<string, string> = {
        'women-s-wardrobe': '/images/categories/fashion/aly00061-women-s-wardrobe-category-card.webp',
        'men-s-wardrobe': '/images/categories/fashion/aly00069-men-s-wardrobe-category-card.webp',
        'girls-clothing': '/images/categories/fashion/aly00078-girls-clothing-subcategory-thumb.webp',
        'boys-clothing': '/images/categories/fashion/aly00079-boys-clothing-subcategory-thumb.webp',
      };
      for (const [jpg, node] of COHORT_HEROES) {
        const row = rowOf(node)!;
        expect(fs.existsSync(path.join(IMG_DIR, jpg + '.jpg'))).toBe(true);
        if (PACKAGE_CARD[node]) {
          expect(row.image).toBe(PACKAGE_CARD[node]);
        } else {
          expect(row.image).toBe(`/images/categories/${jpg}.jpg`);
        }
        expect(row.image_source).toBe('owner-generated');
      }
      expect(rowOf(BABY_L2).image).toBe('/images/categories/baby.jpg');
      expect(rowOf(BABY_L2).image_source).toBe('owner-generated');
      // UNIT DEPT-ART (2026-11-19): the Travel package banner supersedes
      // travel.jpg; the jpg stays on disk as prior art.
      expect(fs.existsSync(path.join(IMG_DIR, 'travel.jpg'))).toBe(true);
      // RE-POINTED BY NAME (2026-11-21, 902-image package): Travel's art moves
      // into the per-department folder the CSV standardises on.
      expect(rowOf('travel')!.image).toBe('/images/categories/travel/aly00375-travel-department-banner.webp');
      expect(rowOf('travel')!.image_source).toBe('owner-generated');
      // PIN RE-POINTED BY NAME (UNIT DEPT-ART, 2026-11-18): this leaf now takes
      // the owner's reviewed Electronics thumbnail (the supplier tile remains
      // on disk as prior art but no longer owns the row). Artless must be a leaf
      // with NO tile file and no jpg:
      expect(rowOf('smartphones-feature-phones')!.image)
        .toBe('/images/categories/electronics/aly00003-smartphones-feature-phones-subcategory-thumb.webp');
      expect(rowOf('smartphones-feature-phones')!.image_source).toBe('owner-generated');
      expect(rowOf('travel-tech')!.image).toBe(''); // no tile file, no jpg — still artless
      // directory untouched by adoption: the original 51 files remain; the only
      // additions are the L3 tile set wired in by the image-wave imports.
      const nonTile = fs.readdirSync(IMG_DIR).filter(
        (f) => !f.startsWith('alaya-insider-category-') && fs.statSync(path.join(IMG_DIR, f)).isFile(),
      );
      // 51 original jpgs + 1 sports banner + the owner's 58 node cards (alyNNNNN-*)
      // + 15 dept banners + the owner's 43-file flat Fashion upload to main
      // (UNIT AS-1 sync, 2026-11-18) + the owner's 63 flat Beauty/Health
      // wired assets (2026-11-19: 35 beauty + 28 health; the 13 wide
      // category banners were removed as unused) + the owner's 112-file flat
      // Home/Toys/Sports upload (91 wired assets + 21 wide category banners)
      // + the owner's 101-file flat Automotive/Collectibles/Party upload
      // (81 wired assets + 20 wide category banners) + the owner's 67-file
      // flat Lawn & Garden/Travel upload (54 wired + 13 wide banners)
      // + the owner's 76-file flat Arts/Tools upload (61 wired + 15 wide
      // banners).
      // The wired department-folder assets (fashion/, electronics/,
      // home-appliances/) are not counted here.
      // + the owner's 14-file flat upload of 2026-11-21 (13 wide
      // -category-banner.webp siblings + the Electronics department banner).
      // SUPERSEDED 2026-11-21 (902-image package): the layout is now the CSV's
      // per-department folders, so this census counts the ROOT only and every
      // package asset has moved into <department>/ (see the folder census in
      // category-image-manifest.guard.test.ts). What is left at the root is the
      // legacy .jpg hero set + the supplier L3 tiles' flat siblings.
      expect(nonTile.length).toBe(68);
      for (const f of fs.readdirSync(IMG_DIR)) {
        if (f.startsWith('alaya-insider-category-')) expect(f.endsWith('.webp')).toBe(true);
      }
    });
  });

  // ── I. AQ retirement samples ──
  describe('I — AQ retirement holds (files absent, no plan node wired to them)', () => {
    test('retired assets stay deleted and unwired', () => {
      for (const f of ['computers', 'fragrance', 'skincare', 'fitness', 'gifts', 'desk-office']) {
        expect(fs.existsSync(path.join(IMG_DIR, f + '.jpg'))).toBe(false);
      }
      // EXTENDED BY NAME (L3 tile set, waves 01–13): leaf tiles are Pexels stock
      // and record supplier-permissioned — a lawful IMAGE_SOURCES value, not an
      // owner claim. Every other wired image must still be owner-generated, so a
      // bare '' record (the provenance gap) stays a failure.
      const wired = db.prepare(
        "SELECT slug, image_source FROM categories WHERE image != '' AND image_source NOT IN ('owner-generated', 'supplier-permissioned')",
      ).all() as any[];
      expect(wired).toEqual([]); // every wired image carries the lawful record
      const tiles = db.prepare(
        "SELECT slug, image_source FROM categories WHERE image LIKE '/images/categories/alaya-insider-category-%.webp'",
      ).all() as any[];
      for (const t of tiles) expect([t.slug, t.image_source]).toEqual([t.slug, 'supplier-permissioned']);
    });
  });

  // ── J. AR five-fix survival (order step 0) ──
  describe('J — AR five-fix survival against the new structure (per-fix report)', () => {
    test('fix 1 (RETIRED_MAINS re-demote): no step ever re-demotes an adopted node — fashion and travel stay parentless', () => {
      expect(rowOf('fashion')!.parent_id).toBeNull();
      expect(rowOf('travel')!.parent_id).toBeNull();
      // AS-1 GREEN FIXTURE CORRECTION (named): clothing is never created by
      // the adoption (not a plan node) — plan-consistent absence in the
      // fixture; on prod the legacy row parks at the anchor. Either way
      // nothing may hang off it.
      expect(rowOf('clothing')).toBeUndefined();
      const underClothing = db.prepare("SELECT COUNT(*) AS n FROM categories WHERE parent_id = ?").get(idOf('clothing') ?? 'none') as any;
      expect(underClothing.n).toBe(0);
    });

    test('fix 2 (fresh-boot adopt-or-create — GUARD A snapshot BEFORE planting): first boot = 451 + anchor, zero orphan mains', () => {
      // FIX-2 PROBE ordered at the GUARD A snapshot point:
      // fresh is taken AFTER initializeDatabase() but BEFORE seedDemoData() / AP-1 planting,
      // so this is the true fresh-boot contract (all values captured AT THAT SNAPSHOT).
      expect(fresh.rows).toBe(452);
      expect(fresh.parentless).toEqual([...DEPT_SLUGS, PARKED]);
      // walkUnderPlanLeaf = 0 AT THE FRESH SNAPSHOT: no non-plan (orphan) leaves
      // under fashion's plan L2s on a fresh host.
      expect(fresh.walkUnderPlanLeaf).toBe(0);
      // and the walk is exactly the plan's fashion L3 set — nothing missing, nothing extra
      expect(fresh.fashionL2Kids).toBe(FASHION_L3);
      // the POST-PLANT walk (the ruler's "55" = FASHION_L3 + baby-fold 21) is a
      // legacy-host fact — asserted in GUARD B's census, ordered after this probe.
    });

    // ── GUARD B — legacy-present reconciliation (ruler split) ──────────────
    // GUARD B asserts the legacy-host contract: a planted LEGACY SET is reconciled into parked cohort subtrees,
    // chains intact, children never re-parented, original sorts kept, parked leaves never render, and the census closes
    // exactly to the planted fixture census. Expected counts are DERIVED FROM THE FIXTURE, not a hardcoded 456.
    describe('GUARD B — legacy-present reconciliation: 4 cohort subtrees parked under __parked-legacy__ (chains intact)', () => {
      const LEGACY_COHORT_ROWS = ['men', 'women', 'girls', 'boys'] as const;
      const LEGACY_COHORT_SORTS: Record<string, number> = { men: 16, women: 17, girls: 18, boys: 19 };
      // minimal fixture legacy set: the 4 cohort mains (parentless) + a small set of planted vibe children under men only
      // K = 3 here, so the reconciled census must close to 452 + 4 + 3, not a magic 456.
      const PLANTED_MEN_VIBE_SLUGS = ['pl-men-vibe-a', 'pl-men-vibe-b', 'pl-men-vibe-c'] as const;
      const PLANTED_MEN_VIBE_SORT = [101, 102, 103] as const;
      const K = PLANTED_MEN_VIBE_SLUGS.length;

      let guardBdb: Database.Database;
      let guardBAnchorId: string;
      let guardBPlanIds: Set<string>; // the 451 plan row ids (for the chain-to-anchor walk)

      beforeAll(() => {
        // fresh fixture DB: the table + the AS-1 plan tree are seeded MANUALLY
        // (no schema boot, no env mutation — the suite's render path keeps its
        // own DB handle). GUARD A state = 451 plan nodes + anchor, no cohort rows.
        const gDbPath = tmpDbPath.replace(/\.db$/, '-guard-b.db');
        const gDb = new Database(gDbPath);
        gDb.exec(`
          CREATE TABLE IF NOT EXISTS categories (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
            description TEXT DEFAULT '', image TEXT DEFAULT '', parent_id TEXT,
            sort_order INTEGER DEFAULT 0, is_featured INTEGER DEFAULT 0,
            seo_title TEXT DEFAULT '', seo_description TEXT DEFAULT '',
            image_source TEXT DEFAULT '',
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE SET NULL
          );
        `);
        // Seed the AS-1 plan tree manually: 451 plan nodes + anchor, no cohort rows.
        const slugById = new Map();
        const planIdBySlug = new Map();
        const ins = gDb.prepare(`INSERT INTO categories (id, name, slug, description, parent_id, image, image_source, sort_order, is_featured, seo_title, seo_description, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,datetime('now'),datetime('now'))`);
        const now = new Date().toISOString();
        for (const n of TAXONOMY_V1) {
          const parentId = n.level === 1 ? null : (planIdBySlug.get(n.parent) ?? slugById.get(n.parent));
          if (parentId === undefined) throw new Error('plan parent missing ' + n.slug);
          const id = 'gb-' + n.id;
          ins.run(id, n.name, n.slug, n.description, parentId, '', '', n.sort, 0, '', '');
          slugById.set(n.id, id);
          planIdBySlug.set(n.slug, id);
        }
        // anchor
        const anchorId = 'gb-anchor';
        ins.run(anchorId, 'Legacy Storage (Parked)', PARKED, 'Retired legacy categories kept with their chains intact. Never routed, never rendered.', null, '', '', 16, 0, '', '');
        guardBAnchorId = anchorId;
        guardBPlanIds = new Set(planIdBySlug.values());
        guardBdb = gDb;

        // plant the legacy cohort rows (parentless mains) at sorts 16..19 — these are the parked subtree roots after reconciliation
        const plantMain = gDb.prepare(`INSERT INTO categories (id, name, slug, description, parent_id, sort_order, is_featured, image, image_source, created_at, updated_at) VALUES (?,?,?,?,NULL,?,0,'','',?,?)`);
        let plantedRootIds = new Map<string, string>();
        for (const slug of LEGACY_COHORT_ROWS) {
          const id = 'gb-' + slug;
          plantMain.run(id, slug.charAt(0).toUpperCase() + slug.slice(1), slug, slug + ' legacy cohort tree.', LEGACY_COHORT_SORTS[slug], now, now);
          plantedRootIds.set(slug, id);
        }
        // plant K vibe children under men only — these ride the men chain intact and end up parked under the anchor with men
        const plantChild = gDb.prepare(`INSERT INTO categories (id, name, slug, description, parent_id, sort_order, is_featured, image, image_source, created_at, updated_at) VALUES (?,?,?,?,?,?,0,'','',?,?)`);
        const menId = plantedRootIds.get('men')!;
        for (let i = 0; i < K; i++) {
          const id = 'gb-' + PLANTED_MEN_VIBE_SLUGS[i];
          plantChild.run(id, 'Men Vibe ' + (i + 1), PLANTED_MEN_VIBE_SLUGS[i], 'legacy vibe child under men.', menId, PLANTED_MEN_VIBE_SORT[i], now, now);
        }
        // save the planted chain we expect to remain intact (men -> its 3 vibe children)
        // plant nothing under women/girls/boys — their subtree is just the root itself (K=0 for them)
      });

      afterAll(() => {
        if (guardBdb) { try { guardBdb.close(); } catch {} }
        try { fs.unlinkSync(tmpDbPath.replace(/\.db$/, '-guard-b.db')); } catch {}
      });

      test('GUARD B — pre-reconciliation planted census: 451 plan nodes + anchor + 4 cohort rows + K vibe children', () => {
        const total = (guardBdb.prepare('SELECT COUNT(*) AS n FROM categories').get() as any).n;
        expect(total).toBe(451 + 1 + LEGACY_COHORT_ROWS.length + K);
        // cohort rows are parentless at the fixture sorts before reconciliation
        for (const slug of LEGACY_COHORT_ROWS) {
          const r = guardBdb.prepare('SELECT parent_id, sort_order FROM categories WHERE slug = ?').get(slug) as any;
          expect(r).toBeTruthy();
          expect([r.parent_id, r.sort_order]).toEqual([null, LEGACY_COHORT_SORTS[slug]]);
        }
        // vibe children are parented under men (chain intact) before reconciliation
        const menId = guardBdb.prepare('SELECT id FROM categories WHERE slug = ?').get('men') as any;
        expect(menId).toBeTruthy();
        for (const slug of PLANTED_MEN_VIBE_SLUGS) {
          const c = guardBdb.prepare('SELECT parent_id, sort_order FROM categories WHERE slug = ?').get(slug) as any;
          expect(c.parent_id).toBe(menId.id);
          expect(c.sort_order).toBe(PLANTED_MEN_VIBE_SORT[PLANTED_MEN_VIBE_SLUGS.indexOf(slug)]);
        }
      });

      test('GUARD B — reconcile: the 4 cohort rows park under __parked-legacy__; chains intact; children never re-parented', () => {
        const { applyCategoryTaxonomy } = require('@/lib/category-taxonomy');
        applyCategoryTaxonomy(guardBdb);
        const anchorId = guardBAnchorId;
        // cohort rows now park under the anchor, sorts kept
        for (const slug of LEGACY_COHORT_ROWS) {
          const r = guardBdb.prepare('SELECT parent_id, sort_order FROM categories WHERE slug = ?').get(slug) as any;
          expect(r.parent_id).toBe(anchorId);
          expect(r.sort_order).toBe(LEGACY_COHORT_SORTS[slug]);
        }
        // the planted vibe children still hang off men (which now hangs off the anchor) — chain intact, zero leaf re-parenting
        const menId = guardBdb.prepare('SELECT id FROM categories WHERE slug = ?').get('men') as any;
        for (const slug of PLANTED_MEN_VIBE_SLUGS) {
          const c = guardBdb.prepare('SELECT parent_id, sort_order FROM categories WHERE slug = ?').get(slug) as any;
          expect(c.parent_id).toBe(menId.id); // never re-parented away from men
        }
        // women/girls/boys have no children in this fixture — their subtree is the root alone
        expect((guardBdb.prepare('SELECT COUNT(*) AS n FROM categories WHERE parent_id = (SELECT id FROM categories WHERE slug=?)').get('women') as any).n).toBe(0);
        expect((guardBdb.prepare('SELECT COUNT(*) AS n FROM categories WHERE parent_id = (SELECT id FROM categories WHERE slug=?)').get('girls') as any).n).toBe(0);
        expect((guardBdb.prepare('SELECT COUNT(*) AS n FROM categories WHERE parent_id = (SELECT id FROM categories WHERE slug=?)').get('boys') as any).n).toBe(0);
      });

      test('GUARD B — post-reconciliation census closes exactly to the planted fixture census (derived, not hardcoded 456)', () => {
        const total = (guardBdb.prepare('SELECT COUNT(*) AS n FROM categories').get() as any).n;
        // 451 plan + anchor + 4 cohort rows + K vibe children; nothing added, nothing deleted
        expect(total).toBe(451 + 1 + LEGACY_COHORT_ROWS.length + K);
        // anchor census after reconcile = the 4 parked roots as DIRECT children;
        // the K vibe children hang off men (their chain root), never re-parented to the anchor.
        const parkedUnderAnchor = (guardBdb.prepare('SELECT COUNT(*) AS n FROM categories WHERE parent_id = ?').get(guardBAnchorId) as any).n;
        expect(parkedUnderAnchor).toBe(LEGACY_COHORT_ROWS.length);
        // explicit chain check: every non-plan row's chain reaches the anchor, never a plan parent
        const allRows = guardBdb.prepare('SELECT id, slug, parent_id FROM categories').all() as any[];
        const byId = new Map(allRows.map((r: any) => [r.id, r]));
        for (const r of allRows) {
          if (r.slug === PARKED) continue;
          if (guardBPlanIds.has(r.id)) continue;
          let cur: any = r;
          let steps = 0;
          while (cur.parent_id) {
            cur = byId.get(cur.parent_id);
            if (!cur) throw new Error('dangling parent for ' + r.slug);
            steps++;
            if (steps > 50) throw new Error('chain loop? ' + r.slug);
          }
          expect(cur.slug).toBe(PARKED);
        }
        // fixture walk: children under fashion's plan L2s = plan L3 only, zero non-plan orphans
        const fxWalk = fashionL2Children(guardBdb);
        expect(fxWalk.length).toBe(FASHION_L3);
        expect(fxWalk.filter((c) => !planSlugs.has(c.slug)).length).toBe(0);
        // POST-PLANT WALK on the suite's prod-shaped tree (the ruler's "55",
        // ordered after the fresh probe): fashion plan L3 + the baby-fold 21
        // legacy children under the extension — derived, never a bare magic 55.
        const postPlant = fashionL2Children(db);
        expect(postPlant.length).toBe(FASHION_L3 + 21);
        expect(postPlant.filter((c) => !planSlugs.has(c.slug)).length).toBe(21);
      });

      test('GUARD B — parked cohort URLs never render their own tree (fate-table hop or NOT_FOUND; no parked tiles)', async () => {
        for (const slug of LEGACY_COHORT_ROWS) {
          // parked cohort rows are storage: their flat URL answers the static
          // fate table in one hop to a live plan path, or honest NOT_FOUND.
          const out = await renderCategory(CategoryModule, [slug]);
          expect(['NOT_FOUND', 'Y_PERM']).toContain(out.split(':')[0]);
        }
        // the only live reachable fashion/men path is the plan L2; planted
        // legacy vibe slugs must never leak as tiles on it
        const live = await renderCategory(CategoryModule, ['fashion', 'men-s-wardrobe']);
        expect(live).not.toContain('pl-men-vibe');
      });
    });

    // ── J. AR five-fix survival (order step 0) ──


    test("fix 3 (5a ''-check): the file-backed pass wires every arted row — fashion's skip carve-out gone (ITEM-5 owner release)", () => {
      const arted = db.prepare("SELECT slug FROM categories WHERE parent_id IS NULL AND image != '' ORDER BY sort_order").all() as any[];
      const deptsArted = arted.map((r) => r.slug);
      // PIN RE-POINTED BY NAME (ITEM-5): this atom previously pinned fashion's
      // explicit-'' skip (the hold). The owner's release upload wires fashion,
      // so the pass has NO name carve-out — 8 depts arted in L1 plan order.
      // The original bug's symptom (skipping ALL rows on an absent field) stays
      // disproven: the other 7 file-backed rows still wire without a carve-out.
      // All 15 depts now carry art: 8 jpg heroes plus the 7 dept banners
      // delivered as .webp (wired by the node-art pass, no name carve-out).
      expect(deptsArted).toEqual(['electronics', 'home-appliances', 'fashion', 'beauty', 'health-wellness', 'home-kitchen', 'toys-games', 'sports-fitness-outdoors', 'automotive-mobility', 'arts-crafts-sewing', 'tools-home-improvement-industrial', 'lawn-garden', 'travel', 'collectibles-art-handmade', 'party-seasonal-gifts']);
    });

    test("fix 4 (resolver root-walk): a flat live leaf walks to the ROOT, never one hop", async () => {
      await expect(renderCategory(CategoryModule, ['floor-care'])).resolves.toBe('REDIRECT:/category/home-kitchen/home-care-cleaning/floor-care');
    });

    test('fix 5 (subUrlPrefix full-path): every child tile href is the CURRENT page full path + child', async () => {
      const women = await renderCategory(CategoryModule, ['fashion', 'women-s-wardrobe']);
      expect(women).toContain('href="/category/fashion/women-s-wardrobe/');
      // AS-1 GREEN FIXTURE CORRECTION (named): the red-phase substring was
      // self-contradictory (every child href CONTAINS that prefix); the law
      // is no TWO-segment fashion href on a deeper page — every child tile
      // carries the current page's full path.
      expect(women).not.toMatch(/href="\/category\/fashion\/[a-z0-9-]+"/);
      const fashion = await renderCategory(CategoryModule, ['fashion']);
      expect(fashion).toContain('href="/category/fashion/');
      // leaf tiles under the extension carry the full 3-seg prefix too
      const baby = await renderCategory(CategoryModule, ['fashion', BABY_L2]);
      expect(baby).toContain(`href="/category/fashion/${BABY_L2}/`);
    });
  });
});
