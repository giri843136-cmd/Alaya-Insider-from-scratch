/**
 * P0 — archive-and-vanish guard (owner ruling 2026-09-22).
 *
 * THE DEFECT: the admin products list archived rows with
 * `UPDATE products SET deleted_at = datetime('now'), status = 'archived'`,
 * while the list route hard-filtered `p.deleted_at IS NULL` — so the list's
 * own "Archived" status option could never list the rows it archived, the
 * confirm dialog's "This can be undone" was untrue for that path, and a
 * soft-delete was the last thing the user ever saw of their own row.
 * (Census: 16 rows sat in that invisible state locally; prod state is
 * UNVERIFIED-FROM-REPO until the owner reads the Archived count off prod.)
 *
 * THE RULE (owner P0): the list gains a deleted-mode filter that reads
 * `deleted_at IS NOT NULL`, restore is reachable from the list, and a
 * soft-delete can never be the last thing a user sees about their own row.
 *
 * RED-FIRST: every test below fails against the pre-fix tree:
 *   - ?deleted=1 was not a supported filter (rows were unfindable anywhere);
 *   - no restore endpoint existed (bare 405 on POST .../restore);
 *   - the DELETE handler gave no indication the row became restorable.
 */
import Database from 'better-sqlite3';
import bcryptjs from 'bcryptjs';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-p0-archvis-${Date.now()}.db`;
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

async function callHandler(
  mod: Record<string, unknown>,
  name: string,
  req: Request,
  routeParams?: { params: Promise<Record<string, string>> },
): Promise<Response> {
  const handler = mod[name];
  if (typeof handler !== 'function') {
    throw new Error(`${name} handler DOES NOT EXIST on this route module (would be a bare 405 in production).`);
  }
  return (handler as any)(req, routeParams);
}

describe('P0 archive-and-vanish: a soft-deleted row is never unfindable', () => {
  let adminListRoute: Record<string, unknown>;
  let adminIdRoute: Record<string, unknown>;
  let restoreRoute: Record<string, unknown>;
  let adminToken = '';
  const productId = 'p0-archived-row-id';

  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();

    const db = new Database(tmpDbPath);
    db.pragma('foreign_keys = ON');
    db.prepare(
      `INSERT INTO products (id, name, slug, status, primary_image, created_at, updated_at)
       VALUES (?, 'P0 Vanish Probe', 'p0-vanish-probe', 'published', '/images/x.jpg', datetime('now'), datetime('now'))`,
    ).run(productId);
    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
    db.close();

    adminToken = jwt.sign(
      { id: adminUser.id, email: adminUser.email, role: 'super_admin' },
      SECRET,
      { expiresIn: '1h' },
    );

    adminListRoute = await import('@/app/api/admin/products/route');
    adminIdRoute = await import('@/app/api/admin/products/[id]/route');
    // RED on the pre-fix tree: this module does not exist yet (bare 405).
    restoreRoute = await import('@/app/api/admin/products/[id]/restore/route');
  });

  async function listRows(query: string): Promise<{ rows: any[]; total: number }> {
    const res = await callHandler(
      adminListRoute, 'GET', makeRequest(`/api/admin/products${query}`, 'GET'),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    return { rows: data.products || [], total: (data.pagination && data.pagination.total) || 0 };
  }

  it('archives via the list DELETE (soft delete) and then the row is GONE from every pre-fix view — the defect', async () => {
    holder.auth = `Bearer ${adminToken}`;

    // sanity: visible before archive
    const before = await listRows('?search=P0 Vanish Probe');
    expect(before.total).toBe(1);

    const res = await callHandler(
      adminIdRoute, 'DELETE', makeRequest(`/api/admin/products/${productId}`, 'DELETE'),
      { params: Promise.resolve({ id: productId }) },
    );
    expect(res.status).toBe(200);

    // gone from the default view (this part already worked pre-fix)
    const def = await listRows('?search=P0 Vanish Probe');
    expect(def.total).toBe(0);
    // gone from the status=archived view too (the "vanish" half of the defect)
    const statusArchived = await listRows('?search=P0 Vanish Probe&status=archived');
    expect(statusArchived.total).toBe(0);

    const db = new Database(tmpDbPath);
    const row = db.prepare('SELECT deleted_at, status FROM products WHERE id = ?').get(productId) as any;
    db.close();
    expect(row.deleted_at).not.toBeNull();
    expect(row.status).toBe('archived');
  });

  it('GUARD: the deleted-mode filter (?deleted=1) lists the archived-deleted row', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const { rows, total } = await listRows('?deleted=1&search=P0 Vanish Probe');
    expect(total).toBe(1);
    expect(rows.length).toBe(1);
    expect(rows[0].id).toBe(productId);
    expect(rows[0].deleted_at).toBeTruthy();
  });

  it('GUARD: default view and deleted view are disjoint (a row appears in exactly one)', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const def = await listRows('?search=P0 Vanish Probe');
    const del = await listRows('?deleted=1&search=P0 Vanish Probe');
    expect(def.total + del.total).toBe(1);
  });

  it('GUARD: restore endpoint exists and un-deletes the row back to publishable state', async () => {
    holder.auth = `Bearer ${adminToken}`;
    // POST /api/admin/products/[id]/restore — did not exist pre-fix (bare 405).
    const res = await callHandler(
      restoreRoute, 'POST',
      makeRequest(`/api/admin/products/${productId}/restore`, 'POST'),
      { params: Promise.resolve({ id: productId }) },
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);

    const db = new Database(tmpDbPath);
    const row = db.prepare('SELECT deleted_at, status, archived_at FROM products WHERE id = ?').get(productId) as any;
    db.close();
    expect(row.deleted_at).toBeNull();
    // returned to a publishable (non-archived) status, ready for the editor
    expect(['draft', 'ready', 'published']).toContain(row.status);
  });

  it('GUARD: after restore the row is visible in the default view again', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const def = await listRows('?search=P0 Vanish Probe');
    expect(def.total).toBe(1);
    expect(def.rows[0].id).toBe(productId);
  });

  it('restore of a NOT-deleted row is a named 409, not a silent success', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const res = await callHandler(
      restoreRoute, 'POST',
      makeRequest(`/api/admin/products/${productId}/restore`, 'POST'),
      { params: Promise.resolve({ id: productId }) },
    );
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(typeof data.error).toBe('string');
  });

  it('restore of an unknown id is a named 404', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const res = await callHandler(
      restoreRoute, 'POST',
      makeRequest('/api/admin/products/no-such-id/restore', 'POST'),
      { params: Promise.resolve({ id: 'no-such-id' }) },
    );
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(typeof data.error).toBe('string');
  });
});
