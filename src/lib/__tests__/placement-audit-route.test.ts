/**
 * GUARD — the placement audit must never change the catalogue by accident.
 *
 * Owner (2026-12-11): "some products are placed in wrong department … go ahead
 * and complete it". A bulk rewrite of 57k rows is exactly the kind of fix that
 * does damage when it is wrong, so this pins the two properties that make it
 * safe to hand over:
 *
 *   1. GET is read-only. It reports what it found and moves nothing.
 *   2. POST without `confirm: "move"` is refused and moves nothing.
 *   3. POST with confirmation moves ONLY rows the name actually proves, keeps
 *      the rest untouched, and never invents a category.
 *   4. A request naming an id the audit did not flag moves NOTHING AT ALL.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'placement-audit-'));
const dbPath = path.join(tmpRoot, 'alaya.db');
process.env.DATABASE_PATH = dbPath;
process.env.NODE_ENV = 'test';

jest.mock('@/lib/init', () => ({ ensureDbReady: jest.fn(() => {}) }));
jest.mock('@/lib/auth', () => ({
  getAuthUser: jest.fn(async () => ({ permissions: { all: true, products: true, products_content: true } })),
}));
jest.mock('@/lib/revalidate', () => ({ invalidateContent: jest.fn(() => {}) }));

const TAXONOMY: Array<[string, string, string | null]> = [
  ['d-fashion', 'Fashion & Apparel', null],
  ['c-women', "Women's Wardrobe", 'd-fashion'],
  ['c-men', "Men's Wardrobe", 'd-fashion'],
  ['c-kids', "Girls' & Boys' Clothing", 'd-fashion'],
  ['c-bath', 'Bath Rituals', null],
  ['s-k-basics', 'Kids’ Everyday Sets & Basics', 'c-kids'],
  ['s-w-dress', 'Dresses & One-Pieces', 'c-women'],
];

const PRODUCTS: Array<[string, string, string | null]> = [
  // deliberately misplaced: an adult women's garment in the kids branch
  ['p1', "Libas Women's Silk Kurta Set", 'c-kids'],
  // deliberately misplaced: a child's frock in the women's branch
  ['p2', "Girls' Cotton Frock", 'c-women'],
  // correctly filed
  ['p3', "Levis Men's Slim Fit Jeans", 'c-men'],
  // a non-garment that mentions a child — must never move
  ['p4', 'Junior Towel', 'c-bath'],
  // unisex, no audience stated — must never move
  ['p5', 'Marshall Willen Portable Bluetooth Speaker', 'c-women'],
];

beforeAll(() => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const Database = require('better-sqlite3');
  const db = new Database(dbPath);
  db.exec(`
    CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, parent_id TEXT, slug TEXT);
    CREATE TABLE products (
      id TEXT PRIMARY KEY, name TEXT, slug TEXT, category_id TEXT, subcategory_id TEXT,
      status TEXT, deleted_at TEXT, updated_at TEXT
    );
  `);
  const cat = db.prepare('INSERT INTO categories VALUES (?,?,?,?)');
  for (const [id, name, parent] of TAXONOMY) cat.run(id, name, parent, id);
  const prod = db.prepare('INSERT INTO products VALUES (?,?,?,?,?,?,?,?)');
  for (const [id, name, category] of PRODUCTS) {
    prod.run(id, name, id, category, null, 'published', null, '2026-12-11T00:00:00Z');
  }
  db.close();
});

afterAll(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

function placementOf(id: string): string | null {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const Database = require('better-sqlite3');
  const db = new Database(dbPath, { readonly: true });
  const row = db.prepare('SELECT category_id FROM products WHERE id = ?').get(id) as { category_id: string | null };
  db.close();
  return row?.category_id ?? null;
}

function post(body: any) {
  const { POST } = require('@/app/api/admin/products/placement-audit/route');
  return POST({ json: async () => body } as any);
}

describe('placement audit', () => {
  it('GET reports the misplaced rows and changes nothing', async () => {
    const { GET } = require('@/app/api/admin/products/placement-audit/route');
    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.scanned).toBe(5);
    expect(body.misplaced).toBe(2);
    const ids = body.sample.map((f: any) => f.id).sort();
    expect(ids).toEqual(['p1', 'p2']);

    // Read-only: every row is exactly where it started.
    expect(placementOf('p1')).toBe('c-kids');
    expect(placementOf('p2')).toBe('c-women');
  });

  it('says why each row is wrong, quoting the word from its own name', async () => {
    const { GET } = require('@/app/api/admin/products/placement-audit/route');
    const body = await (await GET()).json();
    const p1 = body.sample.find((f: any) => f.id === 'p1');
    // The evidence is the word as the name wrote it, so the panel can quote it.
    expect(p1.evidence).toBe("women's");
    expect(p1.from).toContain("Girls' & Boys' Clothing");
    expect(p1.to).toContain("Women's Wardrobe");
  });

  it('refuses to move anything without an explicit confirmation', async () => {
    const res = await post({});
    expect(res.status).toBe(400);
    expect(placementOf('p1')).toBe('c-kids');
  });

  it('moves exactly the proven rows and leaves the rest alone', async () => {
    const res = await post({ confirm: 'move' });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.moved).toBe(2);
    expect(placementOf('p1')).toBe('c-women');  // adult garment out of kids
    expect(placementOf('p2')).toBe('c-kids');   // child's frock out of women's

    // The three that were fine are untouched — including the towel and the
    // unisex speaker that merely sat in a wardrobe branch.
    expect(placementOf('p3')).toBe('c-men');
    expect(placementOf('p4')).toBe('c-bath');
    expect(placementOf('p5')).toBe('c-women');
  });

  it('moves nothing at all when asked for an id the audit did not flag', async () => {
    // Put p1 back into the wrong branch, then try to move a row that is fine.
    const Database = require('better-sqlite3');
    const db = new Database(dbPath);
    db.prepare("UPDATE products SET category_id = 'c-kids' WHERE id = 'p1'").run();
    db.close();

    const res = await post({ confirm: 'move', ids: ['p3'] });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.unknown).toEqual(['p3']);
    // p1 was still misplaced and must NOT have been moved by this refused call.
    expect(placementOf('p1')).toBe('c-kids');
  });

  it('never creates a category', async () => {
    const Database = require('better-sqlite3');
    const db = new Database(dbPath, { readonly: true });
    const n = (db.prepare('SELECT COUNT(*) c FROM categories').get() as { c: number }).c;
    db.close();
    expect(n).toBe(TAXONOMY.length);
  });
});
