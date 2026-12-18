/**
 * GUARD — a stale bearer token must not mask a live session cookie.
 *
 * Owner report (2026-11-26, "still i cant able to import"): the admin panel
 * loads on the cookie (middleware reads only the cookie) while every WRITE was
 * refusing with 401, because the panel also sends the token it keeps in
 * localStorage and getAuthUser let the bearer token win outright. A token left
 * over from a rotated AUTH_SECRET — or simply expired — therefore turned a
 * logged-in operator into "Unauthorized" on the one page that writes.
 *
 * These assertions pin the rule ("authenticate if either credential is a live
 * session") AND the security boundaries around it: an invalid credential on
 * its own still grants nothing, an inactive user is never admitted, and
 * sign-out-everywhere still kills a token issued before the credential change.
 */
import os from 'node:os';
import path from 'node:path';

const SECRET = 'auth-fallback-secret-0123456789abcdef';
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = path.join(os.tmpdir(), `auth-fallback-${process.pid}.db`);
process.env.ADMIN_SEED_PASSWORD = 'auth-fallback-test-password-123';

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

const holder: { auth: string | null; cookie: string | null } = { auth: null, cookie: null };
jest.mock('next/headers', () => ({
  headers: jest.fn(async () => ({
    get: (k: string) => (k.toLowerCase() === 'authorization' ? holder.auth : null),
  })),
  cookies: jest.fn(async () => ({
    get: (name: string) => (name === 'auth_token' && holder.cookie ? { value: holder.cookie } : undefined),
  })),
}));

describe('getAuthUser: either credential may authenticate the request', () => {
  let getAuthUser: any;
  let jwt: any;
  let admin: { id: string; email: string };

  const good = () => jwt.sign({ id: admin.id, email: admin.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' });
  const forged = () =>
    jwt.sign({ id: admin.id, email: admin.email, role: 'super_admin' }, 'a-totally-different-secret-000000', { expiresIn: '1h' });
  const expired = () => jwt.sign({ id: admin.id, email: admin.email, role: 'super_admin' }, SECRET, { expiresIn: -60 });

  beforeAll(async () => {
    const Database = (await import('better-sqlite3')).default as any;
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();
    const db = new Database(process.env.DATABASE_PATH);
    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    admin = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
    db.close();
    jwt = require('jsonwebtoken');
    ({ getAuthUser } = await import('@/lib/auth'));
  });

  beforeEach(() => {
    holder.auth = null;
    holder.cookie = null;
  });

  it('the reported failure: stale bearer + live cookie now authenticates', () => {
    // Before this fix this exact combination returned null → 401 on every
    // admin write while the page itself kept loading.
    holder.auth = `Bearer ${forged()}`;
    holder.cookie = good();
    return expect(getAuthUser()).resolves.toMatchObject({ id: admin.id, role_name: 'super_admin' });
  });

  it('an expired bearer + live cookie authenticates too', async () => {
    holder.auth = `Bearer ${expired()}`;
    holder.cookie = good();
    await expect(getAuthUser()).resolves.toMatchObject({ id: admin.id });
  });

  it('a live bearer alone still authenticates (API callers unchanged)', async () => {
    holder.auth = `Bearer ${good()}`;
    await expect(getAuthUser()).resolves.toMatchObject({ id: admin.id });
  });

  it('a live cookie alone still authenticates (middleware-era sessions)', async () => {
    holder.cookie = good();
    await expect(getAuthUser()).resolves.toMatchObject({ id: admin.id });
  });

  it('an invalid credential on its own grants NOTHING', async () => {
    holder.auth = `Bearer ${forged()}`;
    await expect(getAuthUser()).resolves.toBeNull();

    holder.auth = null;
    holder.cookie = forged();
    await expect(getAuthUser()).resolves.toBeNull();
  });

  it('no credentials at all is null, not an error', async () => {
    await expect(getAuthUser()).resolves.toBeNull();
  });

  it('both credentials invalid stays null', async () => {
    holder.auth = `Bearer ${forged()}`;
    holder.cookie = expired();
    await expect(getAuthUser()).resolves.toBeNull();
  });

  it('an inactive user is refused even when the cookie is otherwise valid', async () => {
    const Database = (await import('better-sqlite3')).default as any;
    const db = new Database(process.env.DATABASE_PATH);
    db.prepare("UPDATE users SET is_active = 0 WHERE id = ?").run(admin.id);
    holder.auth = `Bearer ${forged()}`;
    holder.cookie = good();
    await expect(getAuthUser()).resolves.toBeNull();
    db.prepare("UPDATE users SET is_active = 1 WHERE id = ?").run(admin.id);
    db.close();
  });

  it('sign-out-everywhere still kills a token issued before the credential change', async () => {
    const Database = (await import('better-sqlite3')).default as any;
    const db = new Database(process.env.DATABASE_PATH);
    const oldToken = good();
    // Pretend the password changed one minute after the token was issued.
    const later = new Date((Math.floor(Date.now() / 1000) + 60) * 1000)
      .toISOString()
      .replace('T', ' ')
      .slice(0, 19);
    db.prepare('UPDATE users SET updated_at = ? WHERE id = ?').run(later, admin.id);
    holder.auth = null;
    holder.cookie = oldToken;
    await expect(getAuthUser()).resolves.toBeNull();
    // …and the fallback must not resurrect it through the other slot either.
    holder.auth = `Bearer ${oldToken}`;
    await expect(getAuthUser()).resolves.toBeNull();
    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE id = ?").run(admin.id);
    db.close();
  });
});
