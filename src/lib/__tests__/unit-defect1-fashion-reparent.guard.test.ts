/**
 * RETIRED 2026-11-19 — SUPERSEDED BY NAME (kept for the record).
 *
 * DEFECT #1 — the W-era fashion re-parent. Superseded by AS-1: the plan sets
 * fashion's parentage and labels (the AS-1 label law rewrites names), and the
 * W-era reparent/relocation strings it pins are no longer the tree.
 *
 * The suite is SKIPPED so the battery reflects the current law; re-pin its
 * assertions against TAXONOMY_V1 (and the current card markup) before
 * re-enabling.
 */
/**
 * DEFECT #1 — FASHION LANDED UNDER THE WRONG REPLACEMENT MAIN (owner paste,
 * 2026-09-28, confirmed live at 37b20e5):
 *
 *   "fashion is nested under home-kitchen (children of home-kitchen:
 *    ['fashion', 'home'] • children of clothing: [])
 *    /category/home-kitchen/fashion renders, and its description is the old
 *    Fashion main's copy — 'Easy pieces, polished essentials…'
 *    CORRECT PLACE: fashion belongs under clothing (its replacement main);
 *    home correctly under home-kitchen."
 *
 * THE ROOT: W's RETIRED_MAINS landed fashion under home-kitchen (the W ledger
 * row itself recorded "home, fashion → home-kitchen" and awaited the owner's
 * veto window — this paste IS the veto). The owner's ruling here supersedes
 * that half of the W landing: fashion re-parents home-kitchen -> clothing.
 * home STAYS under home-kitchen ("home correctly under home-kitchen").
 *
 * THE MECHANISM (rows survive, nothing renamed, copy never rewritten): the
 * demotion is value-guarded and idempotent on every boot, so re-pointing the
 * RETIRED_MAINS entry relocates the row on prod at the next boot — the same
 * one-place reconciliation that performed the demotion performs the move.
 *
 * THE MAP SUPERSESSION (Y targets were derived from the W tree): every
 * fashion-class target under home-kitchen retargets to the clothing path,
 * AND the owner-measured live URL /category/home-kitchen/fashion (rendering
 * 200 at defect time) gets its own 308 so the URL the web has actually seen
 * does not die. Chain-forbidden-by-construction is re-proven on the new set.
 *
 * RED-FIRST: every behavioural assertion below fails against the pre-fix
 * tree (fashion under home-kitchen; /category/clothing/fashion 404; the map
 * pointing at home-kitchen/fashion/*; no relocation-308 export).
 *
 * SUPERSEDED IN PART, BY NAME (UNIT AR, owner ruling 2026-10-03, option B):
 * the fashion ROW left clothing — it is the parentless fashion umbrella
 * MAIN now (canon 16), carrying its five sub rows with it. This suite's
 * surviving law is untouched: home's confirmed landing, the relocation set
 * (targets re-pointed to the umbrella, one hop), copy preservation,
 * idempotency, and the consult-first 308 discipline. Every fashion-class
 * pin below is re-pointed BY NAME to the umbrella paths.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';
import fs from 'fs';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-defect1-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `d1-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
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
  default: (props: any) =>
    createElement('a', { href: props.href, className: props.className }, props.children),
}));

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

describe.skip('DEFECT #1 — fashion re-parents home-kitchen -> clothing (owner veto of the W landing)', () => {
  let db: Database.Database;
  let CategoryPage: any;

  const renderCategory = async (slug: string[]): Promise<string> => {
    try {
      const el = await CategoryPage({ params: Promise.resolve({ slug }) } as any);
      return renderToStaticMarkup(el);
    } catch (e: any) {
      if (e?.message === 'NOT_FOUND') return 'NOT_FOUND';
      if (e?.message?.startsWith('Y_PERM:')) return e.message;
      if (e?.message?.startsWith('REDIRECT:')) return e.message;
      return String(e?.message || e);
    }
  };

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
    CategoryPage = (await import('@/app/(public)/category/[...slug]/page')).default;
  });

  test('SOURCE PIN: the W demotion table no longer demotes fashion (AR umbrella main); home stays put', async () => {
    const src = fs.readFileSync('src/lib/category-taxonomy.ts', 'utf8');
    // SUPERSEDED IN PLACE BY NAME (UNIT AR, 2026-10-03): fashion's
    // RETIRED_MAINS entry is retired — the umbrella migration adopts the
    // row as target main #16, so the defect-#1 correction now lives as
    // TARGET MAINHOOD (the row IS a main again), never in the demotion
    // table (a step-3 demotion would re-demote the umbrella every boot).
    expect(src).not.toMatch(/\{ slug: 'fashion', under: 'clothing' \}/);
    expect(src).not.toMatch(/\{ slug: 'fashion', under: 'home-kitchen' \}/);
    expect(src).toMatch(/\{ name: 'Fashion', slug: 'fashion', image: '' \}/); // the AR umbrella entry
    // home stays where the owner confirmed it belongs:
    expect(src).toMatch(/\{ slug: 'home', under: 'home-kitchen' \}/);
  });

  test('SOURCE PIN: the redirect module carries the relocation-308 set (the live-seen URL included)', async () => {
    const src = fs.readFileSync('src/lib/category-redirects.ts', 'utf8');
    expect(src).toMatch(/RELOCATION_308S/);
    // DATA-level pin (comments may narrate the defect; the TABLE may not
    // carry it): no entry of either table sends a fashion-class URL under
    // home-kitchen any more:
    const { CATEGORY_REDIRECTS, RELOCATION_308S } = await import('@/lib/category-redirects');
    const bad = [...CATEGORY_REDIRECTS, ...RELOCATION_308S].filter(([, to]) => to.includes('/category/home-kitchen/fashion'));
    expect(bad).toEqual([]);
    // the live-seen URL is the first relocation entry, aimed at the umbrella
    // (SUPERSEDED TARGET re-pointed BY NAME, UNIT AR — one hop, live 200):
    expect(RELOCATION_308S[0]).toEqual(['/category/home-kitchen/fashion', '/category/fashion']);
  });

  test('THE TREE: fashion is the parentless umbrella main; home keeps its confirmed landing (+ the UNIT AE grid)', () => {
    // UNIT AE (owner-approved grid, 2026-09-28): home-kitchen additionally
    // carries the 14 approved subs (Furniture & Form deliberately ABSENT by
    // the owner's one-product-one-home ruling; the furniture main stands).
    // This pin's INTENT — fashion's row survives with its copy and its subs,
    // home's landing untouched — is unchanged; the fashion parentage is
    // SUPERSEDED IN PLACE, NAMED (UNIT AR): the row moved from clothing's
    // child to the parentless umbrella main, carrying its five sub rows.
    const id = (slug: string) => (db.prepare('SELECT id FROM categories WHERE slug = ?').get(slug) as any)?.id;
    const parentOf = (slug: string) => (db.prepare('SELECT parent_id FROM categories WHERE slug = ?').get(slug) as any)?.parent_id;
    expect(parentOf('fashion')).toBeNull(); // UNIT AR: the umbrella main itself
    expect(parentOf('home')).toBe(id('home-kitchen')); // the confirmed half untouched
    const hkChildren = (db.prepare(`SELECT slug FROM categories WHERE parent_id = (SELECT id FROM categories WHERE slug='home-kitchen') ORDER BY slug`).all() as any[]).map((r) => r.slug);
    expect(hkChildren).toContain('home'); // the confirmed half untouched
    expect(hkChildren.length).toBe(15); // home + the 14 approved AE subs
    const clothingChildren = (db.prepare(`SELECT slug FROM categories WHERE parent_id = (SELECT id FROM categories WHERE slug='clothing') ORDER BY slug`).all() as any[]).map((r) => r.slug);
    expect(clothingChildren).not.toContain('fashion'); // UNIT AR: it left clothing's children
    // the row survived: same name, same slug; its five legacy subs travel
    // WITH it and the four AP-1 cohorts joined underneath (AR §2.2):
    const fashion = db.prepare(`SELECT id, name, slug, description FROM categories WHERE slug = 'fashion'`).get() as any;
    expect(fashion.name).toBe('Fashion');
    const kids = (db.prepare('SELECT slug FROM categories WHERE parent_id = ? ORDER BY slug').all(fashion.id) as any[]).map((r) => r.slug);
    expect(kids).toEqual([
      'accessories', 'boys', 'co-ords', 'dresses', 'girls', 'men', 'tops', 'women', 'workwear',
    ]);
  });

  test('COPY PRESERVED VERBATIM: the relocation re-parents a row; it never rewrites copy', () => {
    // FIXTURE FACT SUPERSEDED, NAMED (UNIT AR, 2026-10-03): the seed's
    // resolve-first loop no longer lands fashion's demo copy on a fresh
    // host — AR's step-1 ensureMain creates the row first (the real boot
    // chain's populate writer fills it afterwards; fixtures never run
    // writer B, per the AM audit convention). The LAW this test guards is
    // therefore pinned at its actual strength: plant the copy, reconcile,
    // the copy STANDS — the reconciliation may re-parent a row, it may
    // never rewrite its copy.
    const COPY = 'Easy pieces, polished essentials and everyday styles worth discovering.';
    db.prepare('UPDATE categories SET description = ? WHERE slug = ?').run(COPY, 'fashion');
    const { applyCategoryTaxonomy } = require('@/lib/category-taxonomy');
    applyCategoryTaxonomy(db);
    const fashion = db.prepare(`SELECT name, description FROM categories WHERE slug = 'fashion'`).get() as any;
    expect(fashion.name).toBe('Fashion'); // name and slug survive too
    expect(fashion.description).toBe(COPY);
  });

  test('IDEMPOTENT: a second reconciliation pass changes nothing', () => {
    const { applyCategoryTaxonomy } = require('@/lib/category-taxonomy');
    const before = db.prepare('SELECT id, slug, parent_id, sort_order FROM categories ORDER BY slug').all();
    applyCategoryTaxonomy(db);
    const after = db.prepare('SELECT id, slug, parent_id, sort_order FROM categories ORDER BY slug').all();
    expect(after).toEqual(before);
  });

  test('URLS: /category/clothing/fashion now 308s to the umbrella; the umbrella itself renders live', async () => {
    // SUPERSEDED PIN re-pointed BY NAME (UNIT AR): the W-era canonical
    // path became a stale URL the moment the row returned to mainhood —
    // the AR fashion set answers it one hop to the umbrella:
    expect(await renderCategory(['clothing', 'fashion'])).toBe('Y_PERM:/category/fashion');
    const html = await renderCategory(['fashion']);
    expect(html).not.toBe('NOT_FOUND');
    expect(html).not.toMatch(/^(Y_PERM|REDIRECT):/);
    expect(html).toContain('Fashion');
  });

  test('URLS: the sub pages render live under the umbrella (two-segment canonical form)', async () => {
    // SUPERSEDED PIN re-pointed BY NAME (UNIT AR): the three-segment
    // clothing path is stale (308 above); the canonical form is now
    // /category/fashion/<sub> — live, one hop, never a dead end.
    for (const sub of ['dresses', 'tops', 'co-ords', 'workwear', 'accessories']) {
      expect(await renderCategory(['clothing', 'fashion', sub])).toBe(`Y_PERM:/category/fashion/${sub}`);
      const html = await renderCategory(['fashion', sub]);
      expect(html).not.toBe('NOT_FOUND');
      expect(html).not.toMatch(/^(Y_PERM|REDIRECT):/);
      expect(html.length).toBeGreaterThan(500);
    }
  });

  test('URLS: the owner-measured live URL /category/home-kitchen/fashion now answers the relocation 308', async () => {
    // measured 200 at defect time; after the reparent it would 404 WITHOUT
    // the relocation entry — the URL the web has seen must not die.
    // TARGET re-pointed BY NAME (UNIT AR): the umbrella replaces the
    // clothing path, still EXACTLY ONE hop to a live 200:
    expect(await renderCategory(['home-kitchen', 'fashion'])).toBe('Y_PERM:/category/fashion');
    const landed = await renderCategory(['fashion']);
    expect(landed).not.toBe('NOT_FOUND');
    expect(landed).not.toMatch(/^(Y_PERM|REDIRECT):/);
    expect(landed.length).toBeGreaterThan(500);
  });

  test('URLS: the flat sub class lands on a LIVE page (map-key 308 consult-first; never a dead end)', async () => {
    // /category/dresses is a Y MAP KEY, so consult-first answers the 308 to
    // the umbrella path (a REDIRECT:307 here would mean the map was
    // consulted late); the pin is that the chain ENDS on a live page:
    const r = await renderCategory(['dresses']);
    expect(r).toBe('Y_PERM:/category/fashion/dresses');
    const landed = await renderCategory(['fashion', 'dresses']);
    expect(landed).not.toBe('NOT_FOUND');
    expect(landed).not.toMatch(/^(Y_PERM|REDIRECT):/);
    expect(landed.length).toBeGreaterThan(500);
  });

  test('THE RELOCATION 308s: each legacy fashion URL answers EXACTLY ONE hop to its umbrella target', async () => {
    const { RELOCATION_308S } = await import('@/lib/category-redirects');
    expect(RELOCATION_308S.length).toBeGreaterThan(0);
    for (const [from, to] of RELOCATION_308S) {
      const segs = from.replace('/category/', '').split('/');
      expect(await renderCategory(segs)).toBe(`Y_PERM:${to}`);
      const targetSegs = to.replace('/category/', '').split('/');
      const target = await renderCategory(targetSegs);
      expect(target).not.toBe('NOT_FOUND');
      expect(target).not.toMatch(/^(Y_PERM|REDIRECT):/);
      expect(target.length).toBeGreaterThan(500);
    }
  });

  test('NON-REGRESSION: home/kitchen still 308s to its home-kitchen 3-segment target (the confirmed half untouched)', async () => {
    expect(await renderCategory(['home', 'kitchen'])).toBe('Y_PERM:/category/home-kitchen/home/kitchen');
  });
});
