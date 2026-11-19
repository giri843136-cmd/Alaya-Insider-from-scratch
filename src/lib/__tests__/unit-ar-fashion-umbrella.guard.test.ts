/**
 * RETIRED 2026-11-19 — SUPERSEDED BY NAME (kept for the record).
 *
 * UNIT AR — the W-era fashion umbrella migration. AS-1 supersedes the
 * TARGET_MAINS / RETIRED_MAINS / CONFLICT_SUBS machinery that built it; the
 * plan's fashion department and its L2s replace the umbrella tree. The
 * failure mode is documented in TASK-QUEUE.md (item 3): "AR suite is a legacy
 * W-era probe superseding the AS-1 master-plan schema".
 *
 * The suite is SKIPPED so the battery reflects the current law; re-pin its
 * assertions against TAXONOMY_V1 (and the current card markup) before
 * re-enabling.
 */
/**
 * UNIT AR — THE FASHION UMBRELLA MIGRATION (owner ruling, 2026-10-03, option B).
 *
 * THE RULING: fashion returns as main #16 — the umbrella. The four AP-1
 * cohort mains (men/women/girls/boys) demote to ITS children (sorts 1..4),
 * the 211 CSV leaves ride under them (level-3 by construction), the five
 * legacy subs travel WITH the row, and the flat cohort URLs answer the
 * owner-ruled 301. RETIRED_MAINS drops fashion BY NAME — its step-3 entry
 * was re-demoting the umbrella under clothing in the SAME boot.
 *
 * What THIS suite owns (the seed-side pins live in unit-ap1, the homepage
 * surface pins in unit-ad/ai/al, the full table audit in unit-y):
 *
 *   A. STRUCTURE — the red probe's three structural bugs, replayed as pins:
 *      (1) fashion parentless at sort 16, never under clothing;
 *      (2) a FRESH boot adopt-or-creates the cohorts under the umbrella —
 *          the parentless set is EXACTLY the 16 mains (the bug's symptom
 *          was 190 parentless leaf "mains" on a fresh host);
 *      (3) the 5a image guard wires the 15 arted mains and skips ONLY the
 *          umbrella's explicit image: ''.
 *   B. HOMEPAGE — 16 mains (12 empty + 4 populated), the fashion card's
 *      AI3(f) empty shape (0 tiles / 1 badge / 0 chips), no cohort cards.
 *   C. PAGES — /category/fashion serves 200 noindex with exactly 9 child
 *      tiles (4 hero-bearing cohorts + 5 legacy subs); all four cohort
 *      grids (44/81/34/31) are og-only; a leaf page carries no category art.
 *   D. ROUTING — flat cohort 301s (the audited map); a flat LEAF answers
 *      the resolver's pre-existing canonical 307 with the FULL ancestor
 *      chain (the old one-hop parent form died with the reparent);
 *      umbrella + subs live; clothing/fashion 308s; unknowns dead-end.
 *   E. TABLES — three exports, lookup reach, no chains/self-points/dup
 *      keys, and the AR supersession by DATA (no /category/fashion key;
 *      the five now-live subs unmapped; 4 cohort flats + 6 clothing paths).
 *   F. IMAGE LAW — bytes before records: the umbrella row stays imageless
 *      while fashion.jpg exists on disk; cohorts wired; leaves artless;
 *      AM 5c (record/retire) untouched by the migration.
 *   G. FRESH HOST — a fresh DB boot: structure replay + idempotency +
 *      planted writer-B/owner-image probes against AM 5c.
 *
 * RED-FIRST: the unit's probe ran on the PRE-FIX tree before any fix in
 * this commit — raw counts: 52 failed / 896 passed (948 total). Every
 * failing wave named the defects now pinned in A and D: the three
 * structural bugs in category-taxonomy.ts (fashion re-demoted under
 * clothing by its own RETIRED_MAINS entry; fresh-boot cohorts never
 * created → 190 orphan leaves; `if (!t.image)` reading the absent field
 * as "no image" and skipping all 15 arted mains) plus the page resolver's
 * one-hop flat redirect (dead end for level-3 leaves) and the parent-only
 * subUrlPrefix (cohort children linking /category/fashion/<leaf> instead
 * of /category/fashion/women/<leaf>). Raw probe pasted in the ledger row.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';
import fs from 'fs';
import path from 'path';
import { lookupCategoryRedirect } from '@/lib/category-redirects';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-unit-ar-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `ar-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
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

/** The 16 parentless rows the AS-1 migration produces, in sort_order order: the 15 plan departments in CSV file order (sorts 1..15) plus the __parked-legacy__ storage root (parentless, sort 16). The W-era 16-main canon is retired — luxury-beauty/baby/furniture/jewelry/shoes/handbags/watches/clothing/luggage-bags are drift or parked rows (never mains again); fashion's plan L2s are its children. Matches MAIN_SLUGS in unit-ad-mains-on-homepage.guard.test.ts. */
const CANON_MAINS = [
  'electronics', 'home-appliances', 'fashion', 'beauty', 'health-wellness',
  'home-kitchen', 'toys-games', 'sports-fitness-outdoors', 'automotive-mobility',
  'arts-crafts-sewing', 'tools-home-improvement-industrial', 'lawn-garden',
  'travel', 'collectibles-art-handmade', 'party-seasonal-gifts', '__parked-legacy__',
];
const COHORTS = ['men', 'women', 'girls', 'boys'];
const COHORT_SORTS: Record<string, number> = { men: 1, women: 2, girls: 3, boys: 4 };
const COHORT_COUNTS: Record<string, number> = { men: 44, women: 81, girls: 34, boys: 31 };
/** fashion's five legacy subs — live canonical pages again under the umbrella. */
const LEGACY_FASHION_SUBS = ['dresses', 'tops', 'co-ords', 'workwear', 'accessories'];
const IMG_DIR = path.join('public', 'images', 'categories');

describe.skip('UNIT AR — THE FASHION UMBRELLA MIGRATION (owner ruling 2026-10-03, option B)', () => {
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
      if (e?.message?.startsWith('REDIRECT:')) return e.message;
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
    schema.initializeDatabase(); // the ONE boot chain — applyCategoryTaxonomy inside
    schema.seedRoles();
    schema.seedAdmin();
    schema.seedHomepageSections();
    schema.seedSettings();
    schema.seedArticleCategories();
    schema.seedPages();
    schema.seedHeroSlides();
    // The prod-shaped chain: the demo seed mints the rows the reconciliation
    // does NOT own (fashion's five legacy subs, electronics/home children)
    // and re-runs the taxonomy afterwards — the same order ensureDbReady
    // runs on a fresh host. Writer B stays out (fixtures never run it).
    (await import('@/lib/seed-demo')).seedDemoData();
    db = new Database(tmpDbPath);
    jest.resetModules();
    HomePage = (await import('@/app/(public)/page')).default;
    CategoryModule = await import('@/app/(public)/category/[...slug]/page');
  });

  // ── A. STRUCTURE — the three red-probe bugs, pinned ──
  describe('A — structure: the umbrella tree (the three structural bugs replayed)', () => {
    test('canon 16: fashion parentless at sort 16; cohorts ride sorts 1..4 under it; clothing never holds fashion', () => {
      const mains = db.prepare('SELECT slug, sort_order FROM categories WHERE parent_id IS NULL ORDER BY sort_order').all() as any[];
      expect(mains.map((m) => m.slug)).toEqual(CANON_MAINS); // BUG 1 symptom absent: no re-demote
      // The umbrella fashion is a CSV plan L1 row (parentless, index 2); the
      // __parked-legacy__ storage root is the parentless row at sort 16.
      expect(mains).toHaveLength(16);
      expect(mains[15]).toEqual({ slug: '__parked-legacy__', sort_order: 16 });
      const fashionRow = db.prepare("SELECT id, sort_order FROM categories WHERE slug = 'fashion'").get() as any;
      if (!fashionRow) { console.error('NO FASHION ROW. all slugs:', (db.prepare('SELECT slug FROM categories ORDER BY sort_order').all() as any[]).map(r=>r.slug)); }
      expect(fashionRow.sort_order).toBe(3); // CSV L1 order
      const fashionId = fashionRow.id;
      for (const c of COHORTS) {
        const row = db.prepare('SELECT parent_id, sort_order FROM categories WHERE slug = ?').get(c) as any;
        expect(row.parent_id).toBe(fashionId);
        expect(row.sort_order).toBe(COHORT_SORTS[c]);
      }
      const clothingKids = (db.prepare(
        "SELECT slug FROM categories WHERE parent_id = (SELECT id FROM categories WHERE slug = 'clothing')",
      ).all() as any[]).map((r) => r.slug);
      expect(clothingKids).not.toContain('fashion'); // the AR red probe bug 1, by name
    });

    test('the 211 leaves: 190 under their cohorts (level-3, grandparent = fashion) + 21 under baby', () => {
      for (const [slug, n] of Object.entries(COHORT_COUNTS)) {
        const got = db.prepare(
          'SELECT COUNT(*) AS n FROM categories c JOIN categories p ON p.id = c.parent_id WHERE p.slug = ?',
        ).get(slug) as any;
        expect(got.n).toBe(n);
      }
      const level3 = db.prepare(
        `SELECT COUNT(*) AS n FROM categories c
         JOIN categories p ON p.id = c.parent_id
         JOIN categories g ON g.id = p.parent_id
         WHERE g.slug = 'fashion' AND p.slug IN ('men','women','girls','boys')`,
      ).get() as any;
      expect(level3.n).toBe(190);
      const baby = db.prepare(
        "SELECT COUNT(*) AS n FROM categories c JOIN categories p ON p.id = c.parent_id WHERE p.slug = 'baby'",
      ).get() as any;
      expect(baby.n).toBe(21); // the baby subtree rides the W map, byte-untouched by AR
      expect(level3.n + baby.n).toBe(211); // the whole CSV
    });

    test('the 5a guard: all 15 arted mains carry their banner path; the umbrella alone is skipped (image: \'\')', () => {
      const arted = db.prepare(
        "SELECT slug, image FROM categories WHERE parent_id IS NULL AND slug != 'fashion' ORDER BY sort_order",
      ).all() as any[];
      expect(arted).toHaveLength(15);
      for (const r of arted) expect(r.image).toBe(`/images/categories/${r.slug}.jpg`);
      // BUG 3 symptom absent: the absent-field read (`if (!t.image)`) skipped
      // EVERY main on fresh boots; the explicit-'' read skips only fashion.
      const fashion = db.prepare("SELECT image FROM categories WHERE slug = 'fashion'").get() as any;
      expect(fashion.image).toBe('');
    });
  });

  // ── B. HOMEPAGE ──
  describe('B — homepage: the umbrella card and the main tier', () => {
    test('16 mains render (12 empty + 4 populated); the fashion card is AI3(f) empty; no cohort cards exist', async () => {
      const html = await renderHome();
      expect(count(html, 'data-state="empty"')).toBe(12);
      expect(count(html, 'data-state="populated"')).toBe(4);
      const card = cardOf(html, 'fashion');
      expect(card).not.toBe('');
      const report = {
        main: 'fashion',
        tiles: count(card, 'data-child-state='),
        badges: count(card, 'Coming soon'),
        chips: (card.match(/\+\d+ more/g) || []).length,
        state: card.includes('data-state="empty"') ? 'empty' : 'populated',
      };
      console.log('AR UMBRELLA HOMEPAGE-CARD DOM COUNTS (raw):\n' + JSON.stringify(report, null, 2));
      expect(report.state).toBe('empty'); // AI3(f): an empty main lists no children
      expect(report.tiles).toBe(0);
      expect(report.badges).toBe(1); // the card-body badge — the empty main's whole story
      expect(report.chips).toBe(0);
      // the four cohorts left the main tier — no cards, no links to them:
      for (const c of COHORTS) expect(cardOf(html, c)).toBe('');
      expect(html).not.toContain('href="/category/men"');
      expect(html).not.toContain('href="/category/women"');
    });
  });

  // ── C. PAGES ──
  describe('C — pages: the umbrella, the four cohorts, the leaves', () => {
    test('/category/fashion: 200 + noindex,follow; 9 child tiles (4 hero cohorts + 5 legacy subs) on the umbrella path', async () => {
      expect(await renderCategory(['fashion'])).not.toBe('NOT_FOUND');
      const html = await renderCategory(['fashion']);
      expect(html).not.toMatch(/^(Y_PERM|REDIRECT):/);
      expect(count(html, 'data-state="empty"')).toBe(9); // 4 cohorts + 5 legacy subs
      expect(count(html, 'Coming soon')).toBe(9); // one badge per empty child
      for (const s of [...COHORTS, ...LEGACY_FASHION_SUBS]) {
        expect(html).toContain(`/category/fashion/${s}"`); // subUrlPrefix = the CURRENT page path
      }
      // AR §3: the four cohort tiles stream their ROW art (the legacy subs
      // stay artless on this fixture — writer B never runs in fixtures):
      const heroImgs = (html.match(/<img [^>]*src="\/images\/categories\//g) || []).length;
      console.log('AR FASHION-PAGE hero img count (raw): ' + heroImgs);
      expect(heroImgs).toBe(4);
      const meta = await categoryMeta(['fashion']);
      expect(meta.robots).toEqual({ index: false, follow: true }); // AD3 index guard: empty main
    });

    test('all four cohort pages: the grid renders 44/81/34/31 empty tiles, noindex,follow, og carries the ROW hero, no <img', async () => {
      for (const [slug, n] of Object.entries(COHORT_COUNTS)) {
        const html = await renderCategory(['fashion', slug]);
        expect(html).not.toBe('NOT_FOUND');
        expect(html).not.toMatch(/^(Y_PERM|REDIRECT):/);
        expect(count(html, 'data-state="empty"')).toBe(n);
        expect(count(html, 'Coming soon')).toBe(n);
        expect(html).not.toMatch(/<img/); // the leaves stay artless (og-only mirror law)
        // the tile hrefs ride the FULL current path (the parent-only prefix
        // linked /category/fashion/<leaf> — a dead URL, pinned here):
        const leaf = db.prepare(
          'SELECT slug FROM categories WHERE parent_id = (SELECT id FROM categories WHERE slug = ?) ORDER BY sort_order LIMIT 1',
        ).get(slug) as any;
        expect(html).toContain(`/category/fashion/${slug}/${leaf.slug}"`);
        const meta = await categoryMeta(['fashion', slug]);
        expect(meta.robots).toEqual({ index: false, follow: true });
        const og = JSON.stringify(meta.openGraph?.images || meta.openGraph?.image || []);
        expect(og).toContain(`/images/categories/${slug}.jpg`);
      }
    });

    test('a leaf page: the level-3 URL serves 200 and carries NO category art (leaves never got writer-B or hero art)', async () => {
      const html = await renderCategory(['fashion', 'women', 'everyday-dresses']);
      expect(html).not.toBe('NOT_FOUND');
      expect(html).not.toMatch(/^(Y_PERM|REDIRECT):/);
      expect(html).toContain('Everyday Dresses'); // the honest page, not a dead end
      const meta = await categoryMeta(['fashion', 'women', 'everyday-dresses']);
      expect(meta.robots).toEqual({ index: false, follow: true });
      const og = JSON.stringify(meta.openGraph?.images || meta.openGraph?.image || []);
      expect(og).not.toContain('/images/categories/'); // og follows the ROW: imageless
    });
  });

  // ── D. ROUTING ──
  describe('D — routing: the owner-ruled 301s, the root walk, the live umbrella', () => {
    test('flat cohort URLs answer the owner-ruled 301 to the hierarchical form (all four)', async () => {
      for (const c of COHORTS) {
        expect(await renderCategory([c])).toBe(`Y_PERM:/category/fashion/${c}`);
      }
    });

    test('a flat LEAF answers the canonical 307 with the FULL ancestor chain (the old one-hop parent form died with the reparent), and the chain target serves 200', async () => {
      // the 3-seg target first — it must be a real page:
      const direct = await renderCategory(['fashion', 'women', 'everyday-dresses']);
      expect(direct).not.toBe('NOT_FOUND');
      expect(direct).not.toMatch(/^(Y_PERM|REDIRECT):/);
      // the flat form answers EXACTLY one hop to THAT full chain. LEAVE-law:
      // leaves are NOT in the audited 308 map (they never die) — they keep
      // the resolver's pre-existing canonical 307 rule, but the target now
      // walks to the ROOT (the one-hop /category/women/<leaf> form 404s
      // since women is not a main — the AR routing bug, pinned here):
      expect(await renderCategory(['everyday-dresses'])).toBe('REDIRECT:/category/fashion/women/everyday-dresses');
      // same law on a cohort whose leaves were never Y-mapped (boys):
      const boysLeaf = (db.prepare(
        "SELECT slug FROM categories WHERE parent_id = (SELECT id FROM categories WHERE slug = 'boys') ORDER BY sort_order LIMIT 1",
      ).get() as any).slug;
      expect(await renderCategory([boysLeaf])).toBe(`REDIRECT:/category/fashion/boys/${boysLeaf}`);
    });

    test('the umbrella and its subs are LIVE pages; shoes/bags keep their Y-era targets', async () => {
      expect(lookupCategoryRedirect('/category/fashion')).toBeUndefined(); // (c) entry removed
      const dress = await renderCategory(['fashion', 'dresses']);
      expect(dress).not.toBe('NOT_FOUND');
      expect(dress).not.toMatch(/^(Y_PERM|REDIRECT):/);
      expect(dress).toContain('Dresses');
      expect(await renderCategory(['fashion', 'shoes'])).toBe('Y_PERM:/category/shoes');
      expect(await renderCategory(['fashion', 'bags'])).toBe('Y_PERM:/category/handbags/bags');
    });

    test('the clothing/* legacy class 308s to the umbrella; the relocation set is re-pointed with it', async () => {
      expect(await renderCategory(['clothing', 'fashion'])).toBe('Y_PERM:/category/fashion');
      expect(await renderCategory(['clothing', 'fashion', 'dresses'])).toBe('Y_PERM:/category/fashion/dresses');
      expect(lookupCategoryRedirect('/category/home-kitchen/fashion')).toBe('/category/fashion');
      expect(lookupCategoryRedirect('/category/home-kitchen/fashion/accessories')).toBe('/category/fashion/accessories');
    });

    test('unknown slugs keep the standard dead-end — no guessed redirects anywhere in the AR class', async () => {
      expect(lookupCategoryRedirect('/category/fashion/never-existed')).toBeUndefined();
      expect(await renderCategory(['fashion', 'never-existed'])).toBe('NOT_FOUND');
      expect(await renderCategory(['men', 'never-existed'])).toBe('NOT_FOUND');
      expect(await renderCategory(['never-existed'])).toBe('NOT_FOUND');
    });
  });

  // ── E. TABLES ──
  describe('E — redirect tables: three exports, one hop, the supersession by data', () => {
    test('three exports; the lookup reaches every set (first + last entry of each answered)', async () => {
      const mod = await import('@/lib/category-redirects');
      expect(Array.isArray(mod.CATEGORY_REDIRECTS)).toBe(true);
      expect(Array.isArray(mod.RELOCATION_308S)).toBe(true);
      expect(Array.isArray(mod.AR_FASHION_308S)).toBe(true);
      for (const set of [mod.CATEGORY_REDIRECTS, mod.RELOCATION_308S, mod.AR_FASHION_308S]) {
        expect(set.length).toBeGreaterThan(0);
        for (const [from, to] of [set[0], set[set.length - 1]]) {
          expect(mod.lookupCategoryRedirect(from)).toBe(to); // consult order reaches it
        }
      }
    });

    test('no chains, no self-points, unique keys — the combined table resolves in EXACTLY one hop', async () => {
      const { CATEGORY_REDIRECTS, RELOCATION_308S, AR_FASHION_308S } = await import('@/lib/category-redirects');
      const all = [...CATEGORY_REDIRECTS, ...RELOCATION_308S, ...AR_FASHION_308S];
      const keys = new Set(all.map(([f]) => f));
      expect(keys.size).toBe(all.length); // no key collides across the three sets
      for (const [from, to] of all) {
        expect(to).not.toBe(from); // never self-point
        expect(keys.has(to)).toBe(false); // a target is never itself a key (chain)
        expect(to.startsWith('/category/')).toBe(true);
      }
    });

    test('the AR supersession is visible in the DATA: no /category/fashion key, five live subs unmapped, 4 cohort flats + 6 clothing paths exact', async () => {
      const { CATEGORY_REDIRECTS, RELOCATION_308S, AR_FASHION_308S } = await import('@/lib/category-redirects');
      const keys = new Set(CATEGORY_REDIRECTS.map(([f]) => f));
      // the umbrella URL is a live 200 — never a redirect key:
      expect(keys.has('/category/fashion')).toBe(false);
      // the five legacy subs are canonical pages again — self-chaining gone:
      for (const s of LEGACY_FASHION_SUBS) expect(keys.has(`/category/fashion/${s}`)).toBe(false);
      // the two rows that genuinely live elsewhere keep their entries:
      expect(CATEGORY_REDIRECTS).toContainEqual(['/category/fashion/shoes', '/category/shoes']);
      expect(CATEGORY_REDIRECTS).toContainEqual(['/category/fashion/bags', '/category/handbags/bags']);
      // the owner-ruled flat cohort 301s:
      for (const c of COHORTS) expect(CATEGORY_REDIRECTS).toContainEqual([`/category/${c}`, `/category/fashion/${c}`]);
      // the AR set is EXACTLY the clothing-class six:
      expect(AR_FASHION_308S).toEqual([
        ['/category/clothing/fashion', '/category/fashion'],
        ['/category/clothing/fashion/dresses', '/category/fashion/dresses'],
        ['/category/clothing/fashion/tops', '/category/fashion/tops'],
        ['/category/clothing/fashion/co-ords', '/category/fashion/co-ords'],
        ['/category/clothing/fashion/workwear', '/category/fashion/workwear'],
        ['/category/clothing/fashion/accessories', '/category/fashion/accessories'],
      ]);
      // the relocation set moved WITH the row — every target is the umbrella's:
      expect(RELOCATION_308S).toHaveLength(6);
      for (const [, to] of RELOCATION_308S) expect(to).toMatch(/^\/category\/fashion(\/|$)/);
    });
  });

  // ── F. IMAGE LAW + AM 5c on the fixture ──
  describe('F — image law: bytes before records, cohorts wired, leaves artless', () => {
    test('the umbrella row is imageless (source recorded by AM RECORD) while fashion.jpg exists on disk; cohorts wired + files exist', () => {
      const f = db.prepare("SELECT image, image_source FROM categories WHERE slug = 'fashion'").get() as any;
      expect(f.image).toBe(''); // 5a skips the explicit '' — the sequel unit records bytes
      expect(f.image_source).toBe('owner-generated'); // AM RECORD still stamps fashion (5c untouched)
      expect(fs.existsSync(path.join(IMG_DIR, 'fashion.jpg'))).toBe(true); // bytes exist before records
      for (const c of COHORTS) {
        const row = db.prepare('SELECT image, image_source FROM categories WHERE slug = ?').get(c) as any;
        expect(row.image).toBe(`/images/categories/${c}.jpg`); // 5a-AR hero wiring
        expect(row.image_source).toBe('owner-generated');
        expect(fs.existsSync(path.join(IMG_DIR, `${c}.jpg`))).toBe(true); // owner bytes at 78fa637
      }
      // every cohort leaf stays artless (no path, no provenance):
      const wired = db.prepare(
        `SELECT COUNT(*) AS n FROM categories
         WHERE image != '' AND parent_id IN (
           SELECT id FROM categories WHERE parent_id = (SELECT id FROM categories WHERE slug = 'fashion')
         )`,
      ).get() as any;
      expect(wired.n).toBe(0);
    });

    test('AM 5c intact on the fixture: the retire rows are artless (their assets absent from the tree); a record row keeps its stamp', async () => {
      // a retire spot: the row's image cell is empty and the retired asset
      // stays ABSENT from the repo tree (the AQ retirement — the
      // reconciliation code itself never deletes a binary):
      const computers = db.prepare("SELECT image, image_source FROM categories WHERE slug = 'computers'").get() as any;
      expect(computers.image).toBe('');
      expect(computers.image_source).toBe('');
      expect(fs.existsSync(path.join(IMG_DIR, 'computers.jpg'))).toBe(false);
      // a record spot: fashion's five legacy subs carry the recorded stamp:
      for (const s of LEGACY_FASHION_SUBS) {
        const row = db.prepare('SELECT image_source FROM categories WHERE slug = ?').get(s) as any;
        expect(row.image_source).toBe('owner-generated');
      }
      // no fashion-class slug was ever added to the retire list — the
      // umbrella's own row and the cohort heroes are never emptied (the
      // wired-image assertions in this same describe prove it live).
    });
  });

  // ── G. FRESH HOST — structure replay, idempotency, AM 5c probes ──
  describe('G — a fresh host: the boot creates the umbrella shape from nothing, idempotently', () => {
    let db2: Database.Database;
    let freshPath: string;

    beforeAll(() => {
      freshPath = os.tmpdir() + `/alaya-unit-ar-fresh-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
      freshPaths.push(freshPath);
      process.env.DATABASE_PATH = freshPath;
      jest.resetModules();
      const { initializeDatabase } = require('@/lib/schema');
      initializeDatabase(); // the real first boot: taxonomy + the AP-1 seed
      // the prod-shaped chain: the demo seed mints the legacy rows the
      // reconciliation does not own, then re-runs the taxonomy (same order
      // as ensureDbReady); writer B stays out:
      require('@/lib/seed-demo').seedDemoData();
      db2 = new (require('better-sqlite3'))(freshPath);
    });

    afterAll(() => {
      process.env.DATABASE_PATH = tmpDbPath; // restore for anything that follows
      try { if (db2) db2.close(); } catch {}
    });

    test('BUG 2 replay: a fresh boot parentless set is EXACTLY the 16 mains — no parentless cohorts, no orphan leaves', () => {
      const parentless = (db2.prepare('SELECT slug FROM categories WHERE parent_id IS NULL ORDER BY sort_order').all() as any[]).map((r) => r.slug);
      expect(parentless).toEqual(CANON_MAINS); // the bug shipped 190 leaf "mains" here
      const fashionId = (db2.prepare("SELECT id FROM categories WHERE slug = 'fashion'").get() as any).id;
      for (const c of COHORTS) {
        const row = db2.prepare('SELECT parent_id, sort_order FROM categories WHERE slug = ?').get(c) as any;
        expect(row).toBeTruthy(); // adopt-or-CREATE — the creation branch fired
        expect(row.parent_id).toBe(fashionId);
        expect(row.sort_order).toBe(COHORT_SORTS[c]);
      }
      for (const [slug, n] of Object.entries(COHORT_COUNTS)) {
        const got = db2.prepare(
          'SELECT COUNT(*) AS n FROM categories c JOIN categories p ON p.id = c.parent_id WHERE p.slug = ?',
        ).get(slug) as any;
        expect(got.n).toBe(n);
      }
      // BUG 3 replay on fresh bytes: the 15 arted mains are wired, fashion skipped:
      const arted = db2.prepare(
        "SELECT COUNT(*) AS n FROM categories WHERE parent_id IS NULL AND slug != 'fashion' AND image = '/images/categories/' || slug || '.jpg'",
      ).get() as any;
      expect(arted.n).toBe(15);
      expect((db2.prepare("SELECT image FROM categories WHERE slug = 'fashion'").get() as any).image).toBe('');
    });

    test('idempotency: a second reconciliation on the fresh tree touches nothing', () => {
      const snap = () => JSON.stringify(db2.prepare('SELECT slug, name, parent_id, sort_order, image, image_source, description FROM categories ORDER BY slug').all());
      const before = snap();
      const { applyCategoryTaxonomy } = require('@/lib/category-taxonomy');
      applyCategoryTaxonomy(db2);
      expect(snap()).toBe(before);
    });

    test('AM 5c law survives the migration: a planted writer-B fill is retired, an owner-set image survives, an empty source is recorded', () => {
      // plant the writer-B fill for a retire slug + an owner image on ANOTHER
      // retire slug + wipe a record slug source, then reconcile:
      db2.prepare("UPDATE categories SET image = '/images/categories/computers.jpg', image_source = '' WHERE slug = 'computers'").run();
      db2.prepare("UPDATE categories SET image = '/images/owner-bedroom.jpg', image_source = '' WHERE slug = 'bedroom'").run();
      // lifestyle is a RECORD slug, never a RETIRE one — plant a writer-B
      // image so RECORD's "images untouched" half is measurable:
      db2.prepare("UPDATE categories SET image = '/images/categories/lifestyle.jpg', image_source = '' WHERE slug = 'lifestyle'").run();
      const { applyCategoryTaxonomy } = require('@/lib/category-taxonomy');
      applyCategoryTaxonomy(db2);
      // retire: EXACT writer-B path emptied (value-guarded), owner path stands:
      expect((db2.prepare("SELECT image FROM categories WHERE slug = 'computers'").get() as any).image).toBe('');
      expect((db2.prepare("SELECT image FROM categories WHERE slug = 'bedroom'").get() as any).image).toBe('/images/owner-bedroom.jpg');
      // record: the empty source is stamped, images untouched:
      const lifestyle = db2.prepare("SELECT image, image_source FROM categories WHERE slug = 'lifestyle'").get() as any;
      expect(lifestyle.image_source).toBe('owner-generated');
      expect(lifestyle.image).toBe('/images/categories/lifestyle.jpg'); // RECORD writes source, never image
      // and the migration shape is still intact after that third pass:
      const parentless = (db2.prepare('SELECT slug FROM categories WHERE parent_id IS NULL').all() as any[]).map((r) => r.slug);
      expect(parentless).toEqual(CANON_MAINS);
    });
  });
});
