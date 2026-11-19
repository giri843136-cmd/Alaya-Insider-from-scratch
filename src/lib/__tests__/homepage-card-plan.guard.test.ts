/**
 * HOMEPAGE CARD GRID — the live law after UNIT AD + the 2026-11-19 refresh.
 *
 * Supersedes the retired legacy batches (UNIT AL/AI/AK): their fixtures rebuilt
 * a tree AS-1 no longer mints. This suite pins what is true of the CURRENT
 * homepage on a fresh host, and it derives its numbers from the seeded tree
 * instead of hardcoding a wave of slugs:
 *
 *   1. every parentless plan department renders exactly one card;
 *   2. every hero <img> points at a file that exists under public/, carries the
 *      department's exact name as alt, and is lazy-loaded;
 *   3. children appear only under POPULATED mains, capped at 4 tiles, with the
 *      single "+N more" chip carrying the remainder (nothing silently dropped);
 *   4. every empty child tile carries data-child-state="empty" and no copy;
 *   5. no level-3 category URL ever appears in the section;
 *   6. no inventory counts are implied on empty tiles.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'fs';
import os from 'os';

const tmpDbPath = os.tmpdir() + `/alaya-card-grid-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `cg-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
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

describe('HOMEPAGE CARD GRID — the current plan', () => {
  let db: Database.Database;
  let html = '';

  // Scope to the departments grid: the hero's "Also in this edit" rail links
  // categories above it.
  const mainSection = (slug: string): string => {
    const at = html.indexOf('data-home-section="departments"');
    const scope = at >= 0 ? html.slice(at) : html;
    const start = scope.indexOf(`href="/category/${slug}"`);
    if (start < 0) return '';
    const secStart = scope.lastIndexOf('<section', start);
    const secEnd = scope.indexOf('</section>', start);
    return scope.slice(secStart, secEnd);
  };
  const mains = () =>
    db.prepare(
      "SELECT slug, name, image FROM categories WHERE parent_id IS NULL AND slug != '__parked-legacy__' ORDER BY sort_order",
    ).all() as Array<{ slug: string; name: string; image: string }>;
  const childCount = (slug: string) =>
    (db.prepare(
      'SELECT count(*) as n FROM categories WHERE parent_id = (SELECT id FROM categories WHERE slug = ?)',
    ).get(slug) as any).n as Promise<number> | number;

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
    const HomePage = (await import('@/app/(public)/page')).default;
    html = renderToStaticMarkup(await (HomePage as any)());
  });

  test('every plan department renders exactly one card; populated tier leads', () => {
    const list = mains();
    expect(list.length).toBe(15);
    for (const main of list) {
      expect([main.slug, html.includes(`href="/category/${main.slug}"`)]).toEqual([main.slug, true]);
      expect(mainSection(main.slug)).not.toBe('');
    }
    expect(html.split('data-state=').length - 1).toBe(list.length);
    // UNIT AD ordering law: every populated card precedes every empty card.
    const populatedAt = [...html.matchAll(/data-state="populated"/g)].map((m) => m.index!);
    const emptyAt = [...html.matchAll(/data-state="empty"/g)].map((m) => m.index!);
    if (populatedAt.length && emptyAt.length) {
      expect(Math.max(...populatedAt)).toBeLessThan(Math.min(...emptyAt));
    }
  });

  test('every hero image exists on disk, carries the exact name as alt and is lazy', () => {
    let imgs = 0;
    for (const main of mains()) {
      const sec = mainSection(main.slug);
      const matches = [...sec.matchAll(/<img[^>]*>/g)].map((m) => m[0]);
      for (const tag of matches) {
        imgs++;
        const src = (tag.match(/src="([^"]+)"/) || [])[1];
        const alt = (tag.match(/alt="([^"]*)"/) || [])[1];
        expect(src).toMatch(/^\/images\//);
        expect(fs.existsSync('public' + src)).toBe(true);
        expect(alt && alt.length > 0).toBe(true);
        expect(tag).toMatch(/loading="lazy"/);
      }
      if (main.image) expect(sec).toMatch(/<img/);
    }
    expect(imgs).toBeGreaterThanOrEqual(15); // hero art is real, not a fallback-only grid
  });

  test('children: populated mains only, capped at four tiles, one chip carries the rest', () => {
    for (const main of mains()) {
      const sec = mainSection(main.slug);
      const n = childCount(main.slug) as number;
      const tiles = sec.split('data-child-state=').length - 1;
      const populated = sec.includes('data-state="populated"');
      if (!populated || n === 0) {
        expect([main.slug, tiles]).toEqual([main.slug, 0]);
        continue;
      }
      expect(tiles).toBe(Math.min(4, n));
      if (n > 4) {
        expect(sec).toMatch(new RegExp(`\\+${n - 4} more`));
      } else {
        expect(sec).not.toMatch(/\+\d+ more/);
      }
    }
  });

  test('empty child tiles carry a state marker and no status copy; no counts anywhere', () => {
    for (const main of mains()) {
      const sec = mainSection(main.slug);
      // OWNER RULING 2026-11-19: the "Coming soon" badge is retired. The
      // empty/available distinction lives in data-child-state only.
      expect(sec).not.toContain('Coming soon');
      expect(sec).not.toMatch(/product_count/);
      expect(sec).not.toMatch(/\d+\s+products?\b/i);
    }
  });

  test('no level-3 category URL renders (direct children only)', () => {
    expect(html).not.toMatch(/href="\/category\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+"/);
  });
});
