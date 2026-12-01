/**
 * COLLECTIONS ACTUALLY WORK FROM THE PANEL (owner, 2026-11-30).
 *
 * "i cant able to add collections, in admin pannel."
 *
 * The editor screen is only as good as the endpoints behind it, so this suite
 * drives the real handlers against a real SQLite database, in the order a person
 * would: create a collection with two products and its live switch off → see it
 * in the admin list (hidden rows included) → edit it and re-order its members →
 * meet a duplicate slug (409, with a sentence) → delete it.
 */
import Database from 'better-sqlite3';
import { NextRequest } from 'next/server';

process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('@/lib/revalidate', () => ({ invalidateContent: () => {} }));
jest.mock('@/lib/auth', () => ({
  getAuthUser: jest.fn(async () => ({ id: 'u1', permissions: { all: true } })),
}));

const db = new Database(':memory:');
jest.mock('@/lib/db', () => ({ __esModule: true, default: () => db }));

/* eslint-disable @typescript-eslint/no-var-requires */
const adminList = require('../../app/api/admin/collections/route') as {
  GET: () => Promise<Response>;
  POST: (req: NextRequest) => Promise<Response>;
};
const adminOne = require('../../app/api/admin/collections/[id]/route') as {
  PUT: (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
  DELETE: (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
  GET: (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
};
/* eslint-enable @typescript-eslint/no-var-requires */

beforeAll(() => {
  db.exec(`
    CREATE TABLE collections (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '', cover_image TEXT DEFAULT '', sort_order INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1, seo_title TEXT DEFAULT '', seo_description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE collection_products (
      collection_id TEXT NOT NULL, product_id TEXT NOT NULL, sort_order INTEGER DEFAULT 0,
      PRIMARY KEY (collection_id, product_id)
    );
    CREATE TABLE products (id TEXT PRIMARY KEY, name TEXT, slug TEXT, primary_image TEXT);
    INSERT INTO products VALUES ('p1','Crib','crib','/img/1.webp');
    INSERT INTO products VALUES ('p2','Pram','pram','/img/2.webp');
    INSERT INTO products VALUES ('p3','Monitor','monitor','/img/3.webp');
  `);
});

const post = (body: any) =>
  adminList.POST(
    new NextRequest('http://localhost/api/admin/collections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const put = (id: string, body: any) =>
  adminOne.PUT(
    new NextRequest(`http://localhost/api/admin/collections/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    ctx(id),
  );

let createdId = '';

describe('collections, driven the way the panel drives them', () => {
  test('create: a name, a slug, two products, and the live switch respected', async () => {
    const res = await post({
      name: 'Cosy Nursery Essentials',
      description: 'The first-year basics.',
      sort_order: 3,
      is_active: false,
      product_ids: ['p1', 'p2'],
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    createdId = body.id;
    expect(body.slug).toBe('cosy-nursery-essentials');

    const row = db.prepare('SELECT * FROM collections WHERE id = ?').get(createdId) as any;
    expect(row.name).toBe('Cosy Nursery Essentials');
    expect(row.is_active).toBe(0);
    expect(db.prepare('SELECT product_id FROM collection_products WHERE collection_id = ? ORDER BY sort_order').all(createdId))
      .toEqual([{ product_id: 'p1' }, { product_id: 'p2' }]);
  });

  test('list: the panel sees hidden collections too, with their members', async () => {
    const res = await adminList.GET();
    const body = await res.json();
    const found = body.collections.find((c: any) => c.id === createdId);
    expect(found).toBeTruthy(); // is_active = 0 and still listed — the panel can switch it back on
    expect(found.product_count).toBe(2);
    expect(found.products.map((p: any) => p.slug)).toEqual(['crib', 'pram']);
  });

  test('edit: rename, publish, and re-order the members', async () => {
    const res = await put(createdId, {
      name: 'Cosy Nursery Essentials (2027)',
      slug: 'cosy-nursery-essentials',
      description: '',
      sort_order: 1,
      is_active: true,
      product_ids: ['p2', 'p3'],
    });
    expect(res.status).toBe(200);
    const row = db.prepare('SELECT * FROM collections WHERE id = ?').get(createdId) as any;
    expect(row.name).toBe('Cosy Nursery Essentials (2027)');
    expect(row.is_active).toBe(1);
    expect(db.prepare('SELECT product_id FROM collection_products WHERE collection_id = ? ORDER BY sort_order').all(createdId))
      .toEqual([{ product_id: 'p2' }, { product_id: 'p3' }]);
  });

  test('a duplicate slug is refused with a sentence, not a 500', async () => {
    const res = await post({ name: 'Another one', slug: 'cosy-nursery-essentials' });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toContain('already used by another collection');
  });

  test('a collection without a name is refused before it reaches the database', async () => {
    const res = await post({ name: '   ' });
    expect(res.status).toBe(400);
  });

  test('delete: the collection and its product links go, the products stay', async () => {
    const res = await adminOne.DELETE(new NextRequest('http://localhost/x', { method: 'DELETE' }), ctx(createdId));
    expect(res.status).toBe(200);
    expect(db.prepare('SELECT COUNT(*) AS n FROM collections').get()).toEqual({ n: 0 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM collection_products').get()).toEqual({ n: 0 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM products').get()).toEqual({ n: 3 });
  });
});
