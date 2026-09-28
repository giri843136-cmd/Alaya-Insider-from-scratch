/**
 * UNIT Y — THE 301 DEBT, PAID (owner rulings, 2026-09-28, red-first).
 *
 * Y1 ENUMERATION (see the ledger table): the complete legacy URL set the
 * public web has seen — the four category URLs in the owner-measured live
 * sitemap, every flat sub URL that 307s today, and every two-segment URL
 * the old tree emitted. Owner structure-rule: "anything in the mapped set
 * gets a permanent redirect; a URL never emitted as a working page gets
 * none."
 *
 * Y2 THE MAP: one hand-audited table (src/lib/category-redirects.ts), 308,
 * each entry resolving in EXACTLY ONE hop to a live 200 target. Chains are
 * forbidden BY CONSTRUCTION and VERIFIED BY TEST (not by review): no entry
 * may point at another entry or at an ex-main flat URL (which 307s). The
 * catch-all never invents redirects for unknown slugs.
 *
 * Y3 SITEMAP HYGIENE: after Y, the sitemap emits only live targets — zero
 * legacy entries, zero URLs ending in a redirect. Pinned by set membership.
 *
 * Y4 RED-FIRST: before Y2 lands, every map-behaviour test fails (no map
 * module, no catch-all wiring); after, each legacy URL returns 308 exactly
 * once with a 200 target, nothing chains, no old-sitemap URL 404s, and an
 * unknown slug keeps the standard dead-end (never a guessed redirect).
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';
import fs from 'fs';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-unit-y-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

jest.mock('uuid', () => ({
  v4: () => `y-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

jest.mock('next/headers', () => ({
  headers: async () => ({ get: () => undefined }),
}));

// The catch-all calls next/navigation's permanentRedirect/redirect — both
// must be OBSERVABLE in tests. permanentRedirect throws Y_PERM:<url>,
// redirect throws REDIRECT:<url> (mirroring the X suite's notFound/redirect
// harness convention).
jest.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND'); },
  permanentRedirect: (url: string) => { throw new Error('Y_PERM:' + url); },
  redirect: (url?: string) => { throw new Error('REDIRECT:' + (url || '')); },
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

jest.mock('next/link', () => ({
  __esModule: true,
  default: (props: any) =>
    createElement('a', { href: props.href, className: props.className }, props.children),
}));

/**
 * Y1/Y2 — THE MAP, mirrored here for the contract tests. The live module is
 * the ONE source; this copy proves the module did not drift from the audit.
 *
 * ENUMERATION BASIS (Y1): a URL enters the map ONLY if the old tree emitted
 * it as a working page AND it dies post-W. Three classes:
 *   (a) two-segment URLs whose segment-1 main was demoted (home/*, travel/*,
 *       fashion/*, lifestyle/*) or whose child re-parented (beauty/skincare);
 *   (b) flat sub URLs whose DIRECT parent is a demoted main (they 307 into
 *       the dead set today — owner-measured /category/kitchen); flats whose
 *       direct parent is a surviving/promoted main self-heal (307 to a live
 *       target) and get NO entry: makeup, haircare, body-care, fragrance,
 *       beauty-tools, beauty-wellness, skincare, bags, travel-tech, fitness,
 *       shoes, furniture;
 *   (c) the four demoted flat mains (307 today; the owner ordered them 308).
 * NEVER mapped: beauty/* and electronics/* two-segment URLs (their parents
 * stayed mains — the URLs do not change), unknown slugs (the catch-all
 * never invents redirects).
 */
const MAP_EXPECTED: Array<[string, string]> = [
  // ── (a1) home/* — the six the old tree emitted + furniture (promoted out) ──
  ['/category/home/kitchen', '/category/home-kitchen/home/kitchen'],
  ['/category/home/bedroom', '/category/home-kitchen/home/bedroom'],
  ['/category/home/decor', '/category/home-kitchen/home/decor'],
  ['/category/home/lighting', '/category/home-kitchen/home/lighting'],
  ['/category/home/living-room', '/category/home-kitchen/home/living-room'],
  ['/category/home/organization', '/category/home-kitchen/home/organization'],
  ['/category/home/furniture', '/category/furniture'],
  // ── (a1) travel/* ──
  ['/category/travel/luggage', '/category/luggage-bags/travel/luggage'],
  ['/category/travel/carry-on', '/category/luggage-bags/travel/carry-on'],
  ['/category/travel/travel-bags', '/category/luggage-bags/travel/travel-bags'],
  ['/category/travel/travel-accessories', '/category/luggage-bags/travel/travel-accessories'],
  ['/category/travel/packing', '/category/luggage-bags/travel/packing'],
  ['/category/travel/travel-tech', '/category/luggage-bags/travel-tech'],
  ['/category/travel/weekend-essentials', '/category/luggage-bags/travel/weekend-essentials'],
  // ── (a1) fashion/* — shoes promoted to a main, bags re-parented under handbags.
  // DEFECT #1 (owner veto, 2026-09-28): fashion belongs under CLOTHING —
  // the Y-era home-kitchen/fashion/* targets were derived from the W tree
  // the owner has now corrected; the mirror follows the corrected audit.
  ['/category/fashion/dresses', '/category/clothing/fashion/dresses'],
  ['/category/fashion/tops', '/category/clothing/fashion/tops'],
  ['/category/fashion/co-ords', '/category/clothing/fashion/co-ords'],
  ['/category/fashion/workwear', '/category/clothing/fashion/workwear'],
  ['/category/fashion/shoes', '/category/shoes'],
  ['/category/fashion/bags', '/category/handbags/bags'],
  ['/category/fashion/accessories', '/category/clothing/fashion/accessories'],
  // ── (a2) beauty/skincare — the ONE beauty child that re-parented ──
  ['/category/beauty/skincare', '/category/luxury-beauty/skincare'],
  // ── (a1) lifestyle/* — fitness re-parented directly under the replacement ──
  ['/category/lifestyle/lifestyle-wellness', '/category/sports-fitness-outdoors/lifestyle/lifestyle-wellness'],
  ['/category/lifestyle/fitness', '/category/sports-fitness-outdoors/fitness'],
  ['/category/lifestyle/everyday-essentials', '/category/sports-fitness-outdoors/lifestyle/everyday-essentials'],
  ['/category/lifestyle/desk-office', '/category/sports-fitness-outdoors/lifestyle/desk-office'],
  ['/category/lifestyle/gifts', '/category/sports-fitness-outdoors/lifestyle/gifts'],
  ['/category/lifestyle/self-care', '/category/sports-fitness-outdoors/lifestyle/self-care'],
  ['/category/lifestyle/outdoor-living', '/category/sports-fitness-outdoors/lifestyle/outdoor-living'],
  // ── (b) grandchild FLAT URLs — they 307 into the dead set today ──
  ['/category/kitchen', '/category/home-kitchen/home/kitchen'],
  ['/category/bedroom', '/category/home-kitchen/home/bedroom'],
  ['/category/decor', '/category/home-kitchen/home/decor'],
  ['/category/lighting', '/category/home-kitchen/home/lighting'],
  ['/category/living-room', '/category/home-kitchen/home/living-room'],
  ['/category/organization', '/category/home-kitchen/home/organization'],
  ['/category/dresses', '/category/clothing/fashion/dresses'],
  ['/category/tops', '/category/clothing/fashion/tops'],
  ['/category/co-ords', '/category/clothing/fashion/co-ords'],
  ['/category/workwear', '/category/clothing/fashion/workwear'],
  ['/category/accessories', '/category/clothing/fashion/accessories'],
  ['/category/luggage', '/category/luggage-bags/travel/luggage'],
  ['/category/carry-on', '/category/luggage-bags/travel/carry-on'],
  ['/category/travel-bags', '/category/luggage-bags/travel/travel-bags'],
  ['/category/travel-accessories', '/category/luggage-bags/travel/travel-accessories'],
  ['/category/packing', '/category/luggage-bags/travel/packing'],
  ['/category/weekend-essentials', '/category/luggage-bags/travel/weekend-essentials'],
  ['/category/travel-tech', '/category/luggage-bags/travel-tech'],
  ['/category/lifestyle-wellness', '/category/sports-fitness-outdoors/lifestyle/lifestyle-wellness'],
  ['/category/fitness', '/category/sports-fitness-outdoors/fitness'],
  ['/category/everyday-essentials', '/category/sports-fitness-outdoors/lifestyle/everyday-essentials'],
  ['/category/desk-office', '/category/sports-fitness-outdoors/lifestyle/desk-office'],
  ['/category/gifts', '/category/sports-fitness-outdoors/lifestyle/gifts'],
  ['/category/self-care', '/category/sports-fitness-outdoors/lifestyle/self-care'],
  ['/category/outdoor-living', '/category/sports-fitness-outdoors/lifestyle/outdoor-living'],
  // ── (c) the four demoted flat mains (307 today, 308 under Y); fashion's
  // canonical path followed its DEFECT #1 re-parenting ──
  ['/category/home', '/category/home-kitchen/home'],
  ['/category/fashion', '/category/clothing/fashion'],
  ['/category/travel', '/category/luggage-bags/travel'],
  ['/category/lifestyle', '/category/sports-fitness-outdoors/lifestyle'],
];

/**
 * DEFECT #1 — the relocation 308s (the defect-era URL class the owner
 * measured live: /category/home-kitchen/fashion rendered the old Fashion
 * main's copy). After the re-parenting these would die without entries of
 * their own; the module appends this set to the one audited table. Mirrored
 * here so the drift-pin covers the combined table.
 */
const RELOCATION_EXPECTED: Array<[string, string]> = [
  ['/category/home-kitchen/fashion', '/category/clothing/fashion'],
  ['/category/home-kitchen/fashion/dresses', '/category/clothing/fashion/dresses'],
  ['/category/home-kitchen/fashion/tops', '/category/clothing/fashion/tops'],
  ['/category/home-kitchen/fashion/co-ords', '/category/clothing/fashion/co-ords'],
  ['/category/home-kitchen/fashion/workwear', '/category/clothing/fashion/workwear'],
  ['/category/home-kitchen/fashion/accessories', '/category/clothing/fashion/accessories'],
];

// Flat sub URLs that 307 today and MUST KEEP 307ing (their direct parent is
// a surviving main — the resolver's canonical rule still lands on a live
// 200; these are NOT legacy debt and get NO map entry).
const KEEP_307 = ['makeup', 'haircare', 'body-care', 'fragrance', 'beauty-tools', 'beauty-wellness'];

// The category URLs the OLD 56-URL sitemap actually lists (owner-measured
// set + the composition read): the two grandchild pages and the two ex-mains.
const OLD_SITEMAP_CATEGORY_URLS = [
  '/category/home/kitchen',
  '/category/travel',
  '/category/travel/luggage',
  '/category/travel/travel-accessories',
];

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

describe('UNIT Y', () => {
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

  describe('Y2 — the map exists, is hand-audited, and did not drift', () => {
    test('the module exports exactly the audited tables (main map + the DEFECT #1 relocation set)', async () => {
      const { CATEGORY_REDIRECTS, RELOCATION_308S } = await import('@/lib/category-redirects');
      expect(CATEGORY_REDIRECTS).toEqual(MAP_EXPECTED);
      expect(RELOCATION_308S).toEqual(RELOCATION_EXPECTED);
    });

    test('NO entry chains: no target is itself a map key, an ex-main flat URL, or a placeholder', async () => {
      const { CATEGORY_REDIRECTS, RELOCATION_308S } = await import('@/lib/category-redirects');
      const keys = new Set([...CATEGORY_REDIRECTS, ...RELOCATION_308S].map(([k]) => k));
      const exMainFlats = new Set(['/category/home', '/category/fashion', '/category/travel', '/category/lifestyle']);
      const chains: string[] = [];
      for (const [from, to] of CATEGORY_REDIRECTS) {
        if (keys.has(to)) chains.push(`${from} -> ${to} (map key)`);
        if (exMainFlats.has(to) && from !== to) chains.push(`${from} -> ${to} (ex-main flat, itself redirects)`);
        if (/PLACEHOLDER|does-not-exist/.test(to)) chains.push(`${from} -> ${to} (placeholder)`);
        if (!to.startsWith('/category/')) chains.push(`${from} -> ${to} (not a category URL)`);
      }
      expect(chains).toEqual([]);
    });
  });

  describe('Y4 — each legacy URL: 308 exactly once, target 200', () => {
    test.each(MAP_EXPECTED)('%s -> %s', async (from, to) => {
      const segs = from.replace('/category/', '').split('/');
      const result = await renderCategory(segs);
      // EXACTLY ONE hop — the page itself must answer with the permanent
      // redirect to the target (the map consulted BEFORE the flat-307 rule):
      expect(result).toBe(`Y_PERM:${to}`);
      // and the target resolves to a live page (200), not a redirect/404 —
      // a 200 page carrying the honest empty state IS live (several map
      // targets are empty mains: furniture, shoes, handbags/bags):
      const targetSegs = to.replace('/category/', '').split('/');
      const target = await renderCategory(targetSegs);
      expect(target).not.toBe('NOT_FOUND');
      expect(target).not.toMatch(/^(Y_PERM|REDIRECT):/);
      expect(target.length).toBeGreaterThan(500);
    });
  });

  describe('Y4 — no old-sitemap URL 404s; unknown slugs stay dead; 307s preserved', () => {
    test('every URL the OLD sitemap listed resolves (redirect or live) — none 404', async () => {
      const dead: string[] = [];
      for (const u of OLD_SITEMAP_CATEGORY_URLS) {
        const segs = u.replace('/category/', '').split('/');
        const r = await renderCategory(segs);
        if (r === 'NOT_FOUND') dead.push(u);
      }
      expect(dead).toEqual([]);
    });

    test('a genuinely unknown /category/* slug gets the standard dead-end — never a guessed redirect', async () => {
      expect(await renderCategory(['never-existed'])).toBe('NOT_FOUND');
      expect(await renderCategory(['home', 'never-existed'])).toBe('NOT_FOUND');
      expect(await renderCategory(['home-kitchen', 'never-existed'])).toBe('NOT_FOUND');
    });

    test('flat subs under live mains KEEP the 307 canonical rule (untouched by the map)', async () => {
      for (const sub of KEEP_307) {
        expect(await renderCategory([sub])).toBe(`REDIRECT:/category/beauty/${sub}`);
      }
    });

    test('target mains render live even when EMPTY (the map never points at an empty page)', async () => {
      // luxury-beauty is empty on this tree; its URL must still be a live page:
      const html = await renderCategory(['luxury-beauty']);
      expect(html).toContain('Something good is coming');
    });
  });

  describe('Y3 — sitemap hygiene: zero legacy entries, zero redirect-enders (set membership, never a count)', () => {
    test('no sitemap category URL is a map key or an ex-main flat; every emitted URL renders 200 directly', async () => {
      const { CATEGORY_REDIRECTS } = await import('@/lib/category-redirects');
      const keys = new Set(CATEGORY_REDIRECTS.map(([k]) => k));
      const paths = ((await import('@/app/sitemap')).default() as any[]).map((e: any) => new URL(e.url).pathname);
      const catPaths = paths.filter((p) => p.startsWith('/category/'));

      const legacy = catPaths.filter((p) => keys.has(p) || ['/category/home', '/category/fashion', '/category/travel', '/category/lifestyle'].includes(p));
      expect(legacy).toEqual([]);

      const endInRedirect: string[] = [];
      for (const p of catPaths) {
        const r = await renderCategory(p.replace('/category/', '').split('/'));
        if (r === 'NOT_FOUND' || /^(Y_PERM|REDIRECT):/.test(r)) endInRedirect.push(p);
      }
      expect(endInRedirect).toEqual([]);
      console.log('Y3 REPORT — sitemap category entries post-Y (all live 200 targets): ' + JSON.stringify(catPaths));
    });
  });
});
