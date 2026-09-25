/**
 * UNIT D3 guard (owner, 2026-09-25): the pre-flight memory budget.
 * The refusal is INDUCED, not asserted-by-code-inspection: lower
 * IMPORT_MEM_BUDGET_MIB, send a real file, and require the 413 with the
 * projected number and the budget named — in BOTH modes — with the DB
 * counts unchanged after. Also pins that the default budget admits a
 * normal import (the refusal must not fire on ordinary files).
 */
import Database from 'better-sqlite3';

const SECRET = 'preflight-secret-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-preflight-${Date.now()}.db`;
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

let importRoute: any;

const call = async (csv: string, preview: boolean) => {
  const url = preview
    ? 'http://localhost/api/admin/products/import?preview=1'
    : 'http://localhost/api/admin/products/import';
  const req = new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ csv }),
  });
  const res = await importRoute.POST(req as any);
  return { status: res.status, body: await res.json() };
};

const dbh = () => new Database(tmpDbPath);
const counts = (db: Database.Database) => ({
  products: (db.prepare('SELECT COUNT(*) AS n FROM products').get() as any).n,
  activity_logs: (db.prepare('SELECT COUNT(*) AS n FROM activity_logs').get() as any).n,
});

function csvOf(n: number): string {
  const lines = ['name,category,brand,asin,current_price,status'];
  for (let i = 0; i < n; i++) {
    lines.push(`Preflight Row ${i},Preflight Cat,Test Brand,B0PREF${String(i).padStart(4, '0')},${(i % 90) + 5},draft`);
  }
  return lines.join('\n') + '\n';
}

beforeAll(async () => {
  const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
  initializeDatabase();
  seedRoles();
  seedAdmin();
  const db = new Database(tmpDbPath);
  db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
  const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
  db.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-pf','Test Brand','test-brand')").run();
  db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('c-pf','Preflight Cat','preflight-cat',NULL)").run();
  db.close();
  holder.auth = `Bearer ${require('jsonwebtoken').sign(
    { id: adminUser.id, email: adminUser.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' },
  )}`;
  importRoute = await import('@/app/api/admin/products/import/route');
});

describe('UNIT D3: pre-flight memory budget refuses before the transaction', () => {
  it('APPLY: a budget set below the projection refuses with the numbers named and writes nothing', async () => {
    const csv = csvOf(300);
    const before = counts(dbh());
    process.env.IMPORT_MEM_BUDGET_MIB = '0.1'; // force the refusal
    try {
      const { status, body } = await call(csv, false);
      expect(status).toBe(413);
      expect(body.error).toMatch(/pre-flight memory budget/);
      expect(body.error).toMatch(/300 rows/);
      expect(body.error).toMatch(/~\d+(\.\d+)? MiB/);
      expect(body.error).toMatch(/0\.1 MiB budget/);
      expect(body.error).toMatch(/nothing was written/i);
    } finally {
      delete process.env.IMPORT_MEM_BUDGET_MIB;
    }
    const after = counts(dbh());
    expect(after).toEqual(before);
  });

  it('PREVIEW: refused identically (the owner must see the refusal before apply, too)', async () => {
    const csv = csvOf(300);
    const before = counts(dbh());
    process.env.IMPORT_MEM_BUDGET_MIB = '0.1';
    try {
      const { status, body } = await call(csv, true);
      expect(status).toBe(413);
      expect(body.error).toMatch(/pre-flight memory budget/);
    } finally {
      delete process.env.IMPORT_MEM_BUDGET_MIB;
    }
    const after = counts(dbh());
    expect(after).toEqual(before);
  });

  it('DEFAULT budget admits a normal import (the gate must not fire on ordinary files)', async () => {
    delete process.env.IMPORT_MEM_BUDGET_MIB;
    const csv = csvOf(50);
    const { status, body } = await call(csv, false);
    expect(status).toBe(200);
    // eslint-disable-next-line no-console
    console.log('PF-DBG first row:', JSON.stringify((body.rows || []).find((r: any) => !r.ok)));
    expect(body.imported).toBe(50);
  });
});
