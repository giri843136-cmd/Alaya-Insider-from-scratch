/**
 * `?limit=` IS THE CALLER'S NUMBER (2026-12-09 audit).
 *
 * Measured on production: `/api/search?q=ceramic%20vase&limit=3` returned SIX
 * products. The parameter was parsed nowhere — the exact pass hardcoded
 * `LIMIT 8` and the fuzzy merge hardcoded `slice(0, 8)` — so every caller that
 * asked for a specific number silently got eight, and the two passes could add
 * up to more than eight anyway.
 *
 * This drives the real handler against a real SQLite database, because the
 * defect lived in the SQL and in the merge, not in a helper that could be
 * unit-tested in isolation.
 */
import Database from 'better-sqlite3';
import { NextRequest } from 'next/server';

process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('@/lib/revalidate', () => ({ invalidateContent: () => {} }));
jest.mock('@/lib/amazon-price', () => ({
  enrichProductsWithLivePrice: async (rows: unknown[]) => rows,
}));
jest.mock('@/lib/search-logging', () => ({ recordSearchLog: () => {} }));

const db = new Database(':memory:');
jest.mock('@/lib/db', () => ({ __esModule: true, default: () => db }));

/* eslint-disable @typescript-eslint/no-var-requires */
const { GET } = require('../../app/api/search/route') as {
  GET: (req: NextRequest) => Promise<Response>;
};
/* eslint-enable @typescript-eslint/no-var-requires */

beforeAll(() => {
  db.exec(`
    CREATE TABLE brands (id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE products (
      id INTEGER PRIMARY KEY, name TEXT, slug TEXT, primary_image TEXT, image_alt TEXT,
      short_description TEXT, seo_title TEXT, seo_description TEXT, cta_text TEXT,
      published_at TEXT, is_featured INTEGER, is_trending INTEGER, is_editors_pick INTEGER,
      global_affiliate_url TEXT, india_affiliate_url TEXT, us_affiliate_url TEXT,
      affiliate_url TEXT, brand_id INTEGER, tags TEXT, status TEXT, deleted_at TEXT
    );
    CREATE TABLE articles (
      id INTEGER PRIMARY KEY, title TEXT, slug TEXT, excerpt TEXT, featured_image TEXT,
      updated_at TEXT, test_method TEXT, test_period TEXT, reviewer_name TEXT,
      reviewer_date TEXT, verdict TEXT, content TEXT, status TEXT, deleted_at TEXT
    );
    CREATE TABLE categories (id INTEGER PRIMARY KEY, name TEXT, slug TEXT, parent_id INTEGER);
  `);
  db.prepare('INSERT INTO brands (id, name) VALUES (1, ?)').run('Tayhaa');
  const insert = db.prepare(
    `INSERT INTO products (id, name, slug, brand_id, tags, short_description, status)
     VALUES (?, ?, ?, 1, '', '', 'published')`,
  );
  // 30 vases: more than any limit under test, so the query itself must cut.
  for (let i = 1; i <= 30; i++) insert.run(i, `White Ceramic Vase ${i}`, `vase-${i}`);
});

const call = (qs: string) => GET(new NextRequest(`https://x.test/api/search?${qs}`));

describe('api/search: ?limit', () => {
  it('returns exactly the number asked for, not the hardcoded eight', async () => {
    const body = await (await call('q=vase&limit=3')).json();
    expect(body.products).toHaveLength(3);
  });

  it('honours a limit between the old hardcoded values', async () => {
    const body = await (await call('q=vase&limit=12')).json();
    expect(body.products).toHaveLength(12);
  });

  it('defaults to eight when no limit is given — the UI contract is unchanged', async () => {
    const body = await (await call('q=vase')).json();
    expect(body.products).toHaveLength(8);
  });

  it('clamps an absurd limit instead of asking for the catalogue', async () => {
    const body = await (await call('q=vase&limit=100000')).json();
    expect(body.products.length).toBeLessThanOrEqual(24);
  });

  it('ignores a nonsense limit rather than returning nothing', async () => {
    for (const bad of ['abc', '-5', '0', '']) {
      const body = await (await call(`q=vase&limit=${bad}`)).json();
      expect(`${bad}:${body.products.length}`).toBe(`${bad}:8`);
    }
  });
});
