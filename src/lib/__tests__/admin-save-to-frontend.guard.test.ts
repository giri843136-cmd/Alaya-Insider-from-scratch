/**
 * END-TO-END: an admin save must reach the public page, survive a reload, and
 * never be silently overwritten by a stale tab.
 *
 * Owner brief (2026-11-26): "every successfully saved and published admin
 * change is correctly persisted, retrieved and displayed on the public
 * website" … "the admin panel never falsely reports successful persistence".
 *
 * The chain exercised here is the real one, in-process, against a scratch
 * database — no production calls, no mocks of the parts under test:
 *
 *   PUT /api/admin/products/[id]   (what ProductEditor does)
 *      → row persisted in SQLite
 *      → the route reports success only after the write, and hands back the
 *        saved version
 *      → the PUBLIC product page reads that row through getProduct()
 *      → a second read (a fresh session) sees the same value
 *      → a stale tab's save is refused with 409 and changes nothing
 */
import Database from 'better-sqlite3';
import bcryptjs from 'bcryptjs';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-sync-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

const holder: { auth: string | null } = { auth: null };
jest.mock('next/headers', () => ({
  headers: jest.fn(async () => ({
    get: (k: string) => (k.toLowerCase() === 'authorization' ? holder.auth : null),
  })),
  cookies: jest.fn(async () => ({ get: () => undefined })),
}));
jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));
// Cache invalidation is a no-op outside a request scope; what matters here is
// that it is CALLED (pinned separately) and that it never blocks the response.
jest.mock('@/lib/revalidate', () => ({
  revalidateCatalogue: jest.fn(),
  invalidateContent: jest.fn(),
  CONTENT_AREAS: {},
}));
jest.mock('@/lib/search-index', () => ({ invalidateSearchIndex: jest.fn() }));

function makeRequest(url: string, method: string, body?: unknown) {
  return new Request(`http://localhost${url}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(holder.auth ? { authorization: holder.auth } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  } as RequestInit);
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe('admin save → database → public page', () => {
  let route: Record<string, unknown>;
  let token = '';
  let id = '';
  let slug = '';

  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();

    const db = new Database(tmpDbPath);
    db.pragma('foreign_keys = ON');
    db.prepare("INSERT OR IGNORE INTO brands (id, name, slug) VALUES ('b1','Sync Brand','sync-brand')").run();
    db.prepare("INSERT OR IGNORE INTO categories (id, name, slug) VALUES ('c1','Sync Category','sync-category')").run();
    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    const admin = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
    db.prepare(
      `INSERT INTO products (id, name, slug, brand_id, category_id, current_price, status, short_description)
       VALUES ('p-sync','Sync Probe Product','sync-probe-product','b1','c1',10,'published','Original description')`,
    ).run();
    db.close();

    token = jwt.sign({ id: admin.id, email: admin.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' });
    route = await import('@/app/api/admin/products/[id]/route');
    slug = 'sync-probe-product';
  });

  const put = async (body: any) => {
    holder.auth = `Bearer ${token}`;
    return (route as any).PUT(makeRequest('/api/admin/products/p-sync', 'PUT', body), params('p-sync'));
  };

  it('reports success only after the row is persisted, and returns the saved version', async () => {
    const res = await put({ name: 'Sync Probe Product', short_description: 'Saved from the panel' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(typeof body.updated_at).toBe('string');

    const db = new Database(tmpDbPath);
    const row = db.prepare("SELECT short_description, updated_at FROM products WHERE id='p-sync'").get() as any;
    db.close();
    expect(row.short_description).toBe('Saved from the panel');
    expect(row.updated_at).toBe(body.updated_at);
  });

  it('the PUBLIC read path returns the saved value (independent read, not the admin response)', async () => {
    const publicRoute = await import('@/app/api/products/[id]/route');
    const res = await (publicRoute as any).GET(
      makeRequest('/api/products/p-sync', 'GET'),
      params('p-sync'),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    const row = body.product ?? body;
    expect(row.short_description).toBe('Saved from the panel');
  });

  it('a second, fresh read (a reload / another visitor) sees the same value', async () => {
    const publicRoute = await import('@/app/api/products/[id]/route');
    const read = async () =>
      (await (await (publicRoute as any).GET(makeRequest('/api/products/p-sync', 'GET'), params('p-sync'))).json());
    const a = await read();
    const b = await read();
    expect((a.product ?? a).short_description).toBe((b.product ?? b).short_description);
  });

  it('a stale tab cannot overwrite a newer save — 409, and nothing changes', async () => {
    // Tab A loaded this version.
    const db = new Database(tmpDbPath);
    const before = db.prepare("SELECT updated_at FROM products WHERE id='p-sync'").get() as any;
    db.close();
    expect(typeof before.updated_at).toBe('string');

    // Somebody else saves (the version moves).
    const first = await put({ short_description: 'Newer value from tab B' });
    expect(first.status).toBe(200);

    // Tab A saves with the version it loaded — refused, loudly.
    holder.auth = `Bearer ${token}`;
    const stale = await put({ short_description: 'Tab A overwrite attempt', expected_updated_at: before.updated_at });
    expect(stale.status).toBe(409);
    const body = await stale.json();
    expect(body.conflict).toBe(true);
    expect(body.message).toMatch(/changed after you opened it/i);

    const db2 = new Database(tmpDbPath);
    const row = db2.prepare("SELECT short_description FROM products WHERE id='p-sync'").get() as any;
    db2.close();
    expect(row.short_description).toBe('Newer value from tab B');
  });

  it('a save that echoes the CURRENT version goes through (the editor stays usable)', async () => {
    const db = new Database(tmpDbPath);
    const current = db.prepare("SELECT updated_at FROM products WHERE id='p-sync'").get() as any;
    db.close();
    const res = await put({ short_description: 'Saved with the correct token', expected_updated_at: current.updated_at });
    expect(res.status).toBe(200);
  });

  it('a payload with NO token is still accepted (every existing caller keeps working)', async () => {
    const res = await put({ short_description: 'No token at all' });
    expect(res.status).toBe(200);
  });

  it('a failed validation reports failure and persists nothing', async () => {
    const db = new Database(tmpDbPath);
    const before = db.prepare("SELECT short_description, updated_at FROM products WHERE id='p-sync'").get() as any;
    db.close();

    const res = await put({ brand_id: 'does-not-exist' });
    expect(res.status).toBe(400);

    const db2 = new Database(tmpDbPath);
    const after = db2.prepare("SELECT short_description, updated_at FROM products WHERE id='p-sync'").get() as any;
    db2.close();
    expect(after).toEqual(before);
  });

  it('the invalidation really is called on a successful save', async () => {
    const { invalidateContent } = require('@/lib/revalidate');
    const { invalidateSearchIndex } = require('@/lib/search-index');
    (invalidateContent as jest.Mock).mockClear();
    (invalidateSearchIndex as jest.Mock).mockClear();
    await put({ short_description: 'Invalidation probe' });
    expect(invalidateSearchIndex).toHaveBeenCalled();
    expect(invalidateContent).toHaveBeenCalledWith('product');
  });
});
