/**
 * P2 SECURITY (owner amendment 2026-09-22) — logout must KILL the session,
 * verified by re-requesting a GATED route with the OLD token, never by the
 * logout fetch resolving.
 *
 * THE DEFECT (pre-fix tree): POST /api/auth/logout only cleared the cookie —
 * it never touched users.updated_at — so a "signed out" token remained
 * cryptographically valid and gated routes kept answering 200. Sign-out is
 * the control added after the forgeable-token incident; a failed sign-out
 * that leaves a live session silently undoes that control.
 *
 * The fix: logout bumps users.updated_at (the watermark getAuthUser already
 * treats as session death — tokens with iat <= updated_at are dead, the
 * sign-out-everywhere rule from TASK 30). The client helper then re-requests
 * /api/admin/build with the OLD token and only counts 401/403 as "verified".
 *
 * Harness: real schema + real auth, in-process — the same pattern as
 * admin-product-flow.test.ts.
 */
import Database from 'better-sqlite3';
import bcryptjs from 'bcryptjs';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-logout-flow-${Date.now()}.db`;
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

// The gated route the verification probe re-requests.
const GATED = '/api/admin/build';

function makeRequest(url: string, method: string) {
  return new Request(`http://localhost${url}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(holder.auth ? { authorization: holder.auth } : {}),
    },
  } as RequestInit);
}

describe('P2 security: logout kills the session (verified by gated re-request)', () => {
  let logoutRoute: Record<string, unknown>;
  let buildRoute: Record<string, unknown>;
  let adminToken = '';
  let adminId = '';

  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();

    const db = new Database(tmpDbPath);
    // Back-date updated_at so the freshly minted token predates the watermark
    // (otherwise TASK 30's rule kills the token in the same second it is made
    // — that is the safe direction, but here we need a ALIVE session first).
    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
    adminId = adminUser.id;
    db.close();

    adminToken = jwt.sign(
      { id: adminUser.id, email: adminUser.email, role: 'super_admin' },
      SECRET,
      { expiresIn: '1h' },
    );

    logoutRoute = await import('@/app/api/auth/logout/route');
    buildRoute = await import('@/app/api/admin/build/route');
  });

  async function gatedStatus(): Promise<number> {
    holder.auth = `Bearer ${adminToken}`;
    const res = await (buildRoute as any).GET(makeRequest(GATED, 'GET'));
    return res.status;
  }

  it('PRE-FIX PROOF: the old token answers 200 on the gated route before logout', async () => {
    expect(await gatedStatus()).toBe(200);
  });

  it('after logout, the SAME old token is DEAD on the gated route (401/403, not 200)', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const res = await (logoutRoute as any).POST(makeRequest('/api/auth/logout', 'POST'));
    expect(res.status).toBe(200); // logout itself succeeds

    // THE PROBE: re-request the gated route with the OLD token.
    const status = await gatedStatus();
    expect(status).toBe(401);
  });

  it('the watermark mechanism is the killer: users.updated_at moved past token iat', async () => {
    const db = new Database(tmpDbPath);
    const row = db.prepare('SELECT updated_at FROM users WHERE id = ?').get(adminId) as any;
    db.close();
    const { sessionInvalidatedAt } = await import('@/lib/change-password');
    const invalidatedAt = sessionInvalidatedAt(row.updated_at);
    expect(invalidatedAt).not.toBeNull();
    const decoded = jwt.decode(adminToken) as { iat: number };
    // token minted at test start, watermark bumped by logout — same-second
    // tokens are dead too (iat <= updated_at is the safe direction).
    expect(decoded.iat * 1000).toBeLessThanOrEqual(invalidatedAt!);
  });

  it('anonymous logout stays a cheap 200 (nothing to invalidate, nothing to leak)', async () => {
    holder.auth = null;
    const res = await (logoutRoute as any).POST(makeRequest('/api/auth/logout', 'POST'));
    expect(res.status).toBe(200);
  });
});
