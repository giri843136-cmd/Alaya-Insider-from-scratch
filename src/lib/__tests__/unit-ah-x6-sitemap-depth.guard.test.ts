/**
 * UNIT AH — X6: SITEMAP DEPTH EMISSION (the one leftover ship).
 *
 * Owner ruling, exactly as recorded: "a category page enters the sitemap if
 * and only if it carries >=1 live published product in its subtree, AT ANY
 * DEPTH." The current emission walks exactly two levels (main + direct
 * children with a direct-row count > 0), so LIVE depth-3 pages
 * (e.g. /category/home-kitchen/home/kitchen — the owner-verified example
 * pattern, demo rows under home's children) are absent from the sitemap
 * while their products are inside it.
 *
 * THE FORCED DESIGN (the unit's own crawl-order sanity clause decides it):
 * "no sitemap entry resolves to a noindex page". The AD3 page guard reads
 *   - mains:   getPromotableCategorySlugs().has(slug)
 *   - subs:    hasLiveProduct(slug)   (direct rows on that category)
 * per level, at ANY depth. The emission therefore reads THE SAME functions
 * per level in a recursive walk: a category page's sitemap membership equals
 * its own guard's indexability by construction — the noindex contradiction
 * class is removed, not patched. What dies is the DEPTH CAP (the old
 * hand-rolled two-level loop), nothing else: mains unchanged, depth-2 subs
 * unchanged (the old inline SQL and hasLiveProduct agree), legacy URLs and
 * redirect-enders stay out.
 *
 * RED-FIRST: written before the sitemap change. The depth-3 pins fail
 * against the current two-level emission; the invariants (empties excluded,
 * sanity walk, legacy exclusion) are green both ways — they are the guards
 * that must survive the change untouched.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';
import fs from 'fs';

const tmpDbPath = os.tmpdir() + `/alaya-unit-ah-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `ah-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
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

describe('UNIT AH — X6 sitemap depth emission', () => {
  let db: Database.Database;
  let CategoryPage: any;
  let CategoryMeta: any;

  const cat = (id: string, name: string, slug: string, parentId: string | null, sort: number) => {
    db.prepare(
      'INSERT INTO categories (id, name, slug, description, image, parent_id, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(id, name, slug, '', '', parentId, sort);
  };
  const liveProduct = (id: string, slug: string, categoryId: string) => {
    db.prepare(
      `INSERT INTO products (id, name, slug, brand_id, category_id, status, current_price, short_description, created_at)
       VALUES (?, ?, ?, NULL, ?, 'published', 10, 'row', datetime('now'))`,
    ).run(id, slug.replace(/-/g, ' '), slug, categoryId);
  };

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase(); // runs applyCategoryTaxonomy: the 19 mains (canon 19 per AP-1) + 14 empty AE subs + the 211 empty fashion children, NO demo products
    schema.seedRoles();
    schema.seedAdmin();
    db = new Database(tmpDbPath);

    // ── THE FIXTURE (the prod pattern, controlled) ──
    // ag-main → ag-mid → ag-leaf, with the ONLY product on the depth-3 leaf.
    cat('ah-main', 'AH Main', 'ah-main', null, 90);
    cat('ah-mid', 'AH Mid', 'ah-mid', 'ah-main', 1);
    cat('ah-leaf', 'AH Leaf', 'ah-leaf', 'ah-mid', 1);
    liveProduct('ah-p1', 'ah-leaf-product', 'ah-leaf');

    // Depth-3 under an EMPTY mid: the leaf is live, the mid is not. The leaf
    // URL resolves (the resolver checks existence, not liveness) and the leaf
    // page is indexable by its own guard.
    cat('ah-main3', 'AH Main Three', 'ah-main3', null, 91);
    cat('ah-hollow-mid', 'AH Hollow Mid', 'ah-hollow-mid', 'ah-main3', 1);
    cat('ah-live-leaf', 'AH Live Leaf', 'ah-live-leaf', 'ah-hollow-mid', 1);
    liveProduct('ah-p2', 'ah-live-leaf-product', 'ah-live-leaf');

    // Populated depth-2 (unchanged class) + an entirely empty depth-3 chain.
    cat('ah-main2', 'AH Main Two', 'ah-main2', null, 92);
    cat('ah-sub2', 'AH Sub Two', 'ah-sub2', 'ah-main2', 1);
    liveProduct('ah-p3', 'ah-sub2-product', 'ah-sub2');
    cat('ah-main4', 'AH Main Four', 'ah-main4', null, 93);
    cat('ah-empty-mid', 'AH Empty Mid', 'ah-empty-mid', 'ah-main4', 1);
    cat('ah-empty-leaf', 'AH Empty Leaf', 'ah-empty-leaf', 'ah-empty-mid', 1);

    CategoryPage = (await import('@/app/(public)/category/[...slug]/page')).default;
    CategoryMeta = (await import('@/app/(public)/category/[...slug]/page')).generateMetadata;
  });

  const categoryPaths = async (): Promise<string[]> => {
    const sitemap = (await import('@/lib/sitemap-entries')).buildSitemapEntries;
    return (sitemap() as any[])
      .map((e: any) => new URL(e.url).pathname)
      .filter((p: string) => p.startsWith('/category/'));
  };

  const renders = async (slug: string[]): Promise<string> => {
    try {
      const el = await CategoryPage({ params: Promise.resolve({ slug }) } as any);
      return renderToStaticMarkup(el);
    } catch (e: any) {
      if (e?.message === 'NOT_FOUND') return 'NOT_FOUND';
      return String(e?.message || e);
    }
  };

  const isNoindex = async (slug: string[]): Promise<boolean> => {
    const meta = await CategoryMeta({ params: Promise.resolve({ slug }) } as any);
    return !!(meta as any)?.robots;
  };

  test('FORMER RED #1 (X6): a LIVE depth-3 page was absent from the sitemap under the two-level emission', async () => {
    // This was the red-first probe: pre-change it FAILED with received []
    // proving /category/ah-main/ah-mid/ah-leaf was absent while its product
    // sat inside the sitemap. Re-pointed post-fix (named, in place): the
    // depth-independent walk now emits it.
    const paths = await categoryPaths();
    expect(paths).toContain('/category/ah-main/ah-mid/ah-leaf');
  });

  test('FORMER RED #2 (X6): a live depth-3 leaf under an EMPTY mid was absent too', async () => {
    // Red-first probe #2: the old loop never reached past the empty mid.
    // Post-fix the traversal is unconditional and emission per-node, so the
    // live leaf enters even though its own parent stays excluded.
    const paths = await categoryPaths();
    expect(paths).toContain('/category/ah-main3/ah-hollow-mid/ah-live-leaf');
  });

  test('DEPTH-3 ENTERS: post-change, live depth-3 pages are emitted (both fixture shapes)', async () => {
    const paths = await categoryPaths();
    expect(paths).toContain('/category/ah-main/ah-mid/ah-leaf');
    expect(paths).toContain('/category/ah-main3/ah-hollow-mid/ah-live-leaf');
  });

  test('EMPTY DEPTH-3 STAYS EXCLUDED both ways; empty mains/subs too (set-membership, never counts)', async () => {
    const paths = await categoryPaths();
    expect(paths).not.toContain('/category/ah-main4/ah-empty-mid/ah-empty-leaf');
    expect(paths).not.toContain('/category/ah-main4/ah-empty-mid');
    expect(paths).not.toContain('/category/ah-main4');
    // The 15 reconciled mains and the 14 AE grid subs are ALL EMPTY in this
    // fixture catalogue — none may appear (the AE-era exclusion, intact).
    expect(paths).not.toContain('/category/home-kitchen');
    expect(paths).not.toContain('/category/home-kitchen/air-climate');
  });

  test('DEPTH-2 UNCHANGED: the populated sub and its main remain exactly as before', async () => {
    const paths = await categoryPaths();
    expect(paths).toContain('/category/ah-main2');
    expect(paths).toContain('/category/ah-main2/ah-sub2');
    // Pinned honestly (a mid-course correction to this suite's first draft):
    // ah-mid (zero direct rows) is NOT emitted — its own page guard serves
    // noindex, so emitting it would violate the unit's sanity clause. The
    // old two-level loop already excluded it; nothing changes there.
    expect(paths).not.toContain('/category/ah-main/ah-mid');
  });

  test('NO LEGACY URLS, NO REDIRECT-ENDERS (invariant untouched)', async () => {
    const paths = await categoryPaths();
    for (const legacy of ['/category/fashion', '/category/travel', '/category/home', '/category/lifestyle',
      '/category/furniture-form', '/category/home-kitchen/fashion']) {
      expect(paths).not.toContain(legacy);
    }
  });

  test('CRAWL-ORDER SANITY: EVERY emitted category renders 200 and is NOT served noindex', async () => {
    const paths = await categoryPaths();
    expect(paths.length).toBeGreaterThan(0);
    const offenders: string[] = [];
    for (const p of paths) {
      const slugs = p.replace('/category/', '').split('/');
      const html = await renders(slugs);
      if (html === 'NOT_FOUND' || html.includes('Something good is coming')) {
        offenders.push(`${p} renders-not-live (${html === 'NOT_FOUND' ? '404' : 'empty state'})`);
        continue;
      }
      if (await isNoindex(slugs)) offenders.push(`${p} served noindex`);
    }
    expect(offenders.length === 0 ? '' : `SITEMAP SANITY VIOLATIONS: ${offenders.join('; ')}`).toBe('');
  });

  test('depth-three breadcrumbs and empty-state links use the canonical parent path', async () => {
    const html = await renders(['ah-main3', 'ah-hollow-mid', 'ah-live-leaf']);
    expect(html).toContain('href="/category/ah-main3/ah-hollow-mid"');
    expect(html).not.toContain('href="/category/ah-hollow-mid"');
    expect(html).toContain('Check price and availability at the retailer');
    expect(html).not.toContain('Prices and availability on Amazon');
  });

  test('THE DIFF IS THE RULE: entered = live depth-3 set, left = empty set', async () => {
    const paths = await categoryPaths();
    const entered = [
      '/category/ah-main/ah-mid/ah-leaf',
      '/category/ah-main3/ah-hollow-mid/ah-live-leaf',
    ].filter((p) => paths.includes(p));
    // Post-change, exactly the depth-3 class enters (the depth-2 set is
    // unchanged — asserted by the membership pins above).
    expect(entered).toHaveLength(2);
  });
});
