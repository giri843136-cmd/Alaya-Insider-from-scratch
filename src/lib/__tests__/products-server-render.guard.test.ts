/**
 * P5 (owner ruling 2026-09-22): /products must be server-rendered with the
 * REAL catalogue — not a client-only shell.
 *
 * THE STRATEGIC DEFECT: the page was 'use client'; the server render emitted
 * skeletons and the sentence "0 curated products" (the count state
 * initialises at 0). A crawler saw an EMPTY catalogue page — the whole
 * millions-of-products plan is moot if the catalogue page is empty to the
 * fetcher — and the page asserted a state the user could see through in half
 * a second (the same defect class as the brand dropdown's validation
 * costume). Owner amendment: the server-rendered first page must carry the
 * REAL count, not a placeholder that is wrong whenever JS is off.
 *
 * THE CONTRACT GUARDED HERE:
 *   1. products/page.tsx is a SERVER component: no 'use client', no
 *      useState/useEffect data fetching, no "0 curated products" placeholder
 *      interpolation from client state.
 *   2. The page and the public /api/products route share ONE query
 *      implementation (src/lib/products-page-data.ts) so the server render
 *      and the client-side fetches can never drift apart.
 *   3. The shared query returns the REAL total (published, non-deleted only)
 *      and hydrated rows — proven against a real scratch DB below, so the
 *      server render emits product links a crawler can follow.
 */
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import { readFileSync } from 'fs';
import { join } from 'path';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-p5-products-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

const PAGE = join(process.cwd(), 'src', 'app', '(public)', 'products', 'page.tsx');

describe('P5: /products server render carries the real catalogue', () => {
  it('the page is a SERVER component — no use client, no client data hooks', () => {
    const src = readFileSync(PAGE, 'utf8');
    expect(src).not.toMatch(/['"]use client['"]/);
    expect(src).not.toMatch(/\buseState\s*\(/);
    expect(src).not.toMatch(/useEffect\s*\(/);
    expect(src).not.toMatch(/fetch\(['"`]\/api\/products/);
  });

  it('the count sentence comes from server data, not a zero-initialised client state', () => {
    const src = readFileSync(PAGE, 'utf8');
    // The old lying placeholder interpolated client pagination state:
    expect(src).not.toMatch(/\{pagination\.total\}\s*curated products/);
    // The server count must be interpolated from the shared query result.
    // PIN RE-POINTED BY NAME (2026-11-19, Amazon-grammar pass): the header now
    // prints the window AND the total ("1–20 of 20 curated products"), the
    // shape every catalogue uses when a page holds a slice. Still server data.
    expect(src).toMatch(/of \{total\} curated/);
    expect(src).not.toMatch(/\{total\}\s*curated products/);
    // Product links must be server-rendered from the shared rows.
    expect(src).toMatch(/products\.map/);
    expect(src).toMatch(/ProductCard/);
  });

  it('page and public API route share ONE query implementation (no drift possible)', async () => {
    const src = readFileSync(PAGE, 'utf8');
    expect(src).toMatch(/from '@\/lib\/products-page-data'/);

    const route = readFileSync(join(process.cwd(), 'src', 'app', 'api', 'products', 'route.ts'), 'utf8');
    expect(route).toMatch(/from '@\/lib\/products-page-data'/);
  });

  it('BEHAVIORAL: the shared query returns the real total — published+alive only — with hydrated rows', async () => {
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();

    const db = new Database(tmpDbPath);
    db.prepare("INSERT INTO brands (id, name, slug) VALUES ('b5', 'P5 Brand', 'p5-brand')").run();
    db.prepare("INSERT INTO categories (id, name, slug) VALUES ('c5', 'P5 Category', 'p5-category')").run();
    const insert = db.prepare(`INSERT INTO products (id, name, slug, brand_id, category_id, status, current_price, short_description, created_at)
      VALUES (?, ?, ?, 'b5', 'c5', ?, 199, 'P5 behaviour row', datetime('now'))`);
    insert.run('p5-live-1', 'P5 Live One', 'p5-live-1', 'published');
    insert.run('p5-live-2', 'P5 Live Two', 'p5-live-2', 'published');
    insert.run('p5-draft', 'P5 Draft', 'p5-draft', 'draft');
    insert.run('p5-dead', 'P5 Deleted', 'p5-deleted', 'published');
    db.prepare("UPDATE products SET deleted_at = datetime('now') WHERE id = 'p5-dead'").run();
    db.close();

    const { getProductsPageData } = await import('@/lib/products-page-data');
    const data = await getProductsPageData({ page: 1 });

    // THE COUNT: 2 live published rows — not 0 (the old placeholder), not 4.
    expect(data.pagination.total).toBe(2);
    expect(data.total).toBe(2);
    expect(data.products).toHaveLength(2);
    expect(data.products.map((p: any) => p.slug).sort()).toEqual(['p5-live-1', 'p5-live-2']);
    // Hydrated enough for ProductCard to link: slug/name present (the public
    // allow-list deliberately omits internal ids — ProductCard keys by slug).
    expect(data.products[0].slug).toBeTruthy();
    expect(data.products[0].name).toBeTruthy();

    // Filter behaviour matches the API contract (search narrows, pagination counts).
    const searched = await getProductsPageData({ page: 1, search: 'Live One' });
    expect(searched.pagination.total).toBe(1);
  });
});
