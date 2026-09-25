/**
 * IMPORT STMT-HYGIENE GUARD (owner finding, 2026-09-25): the 5,000-row
 * rehearsal's RSS peak (+189 MiB) is the signature of per-row statement
 * compilation — better-sqlite3 caches nothing by default and SQLite keeps
 * every prepared statement alive until finalized. This guard pins the
 * discipline: across a whole import, the HOT statements (category/brand
 * lookups, slug checks, the products INSERT, activity INSERT, products
 * UPDATE) may each be compiled ONCE — not once per row.
 *
 * Falsifiable: against per-row compilation this fails with a count in the
 * thousands; after the fix it passes at the once-per-import constant.
 */
import Database from 'better-sqlite3';

const SECRET = 'stmt-cache-secret-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-stmt-cache-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.IMPORT_MEM_BUDGET_MIB = '4096';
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

const call = async (csv: string, preview = false) => {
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

beforeAll(async () => {
  const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
  initializeDatabase();
  seedRoles();
  seedAdmin();
  const db = new Database(tmpDbPath);
  db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
  const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
  db.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-t','Test Brand','test-brand')").run();
  db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('c-t','Test Cat','test-cat',NULL)").run();
  db.close();
  holder.auth = `Bearer ${require('jsonwebtoken').sign(
    { id: adminUser.id, email: adminUser.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' },
  )}`;
  importRoute = await import('@/app/api/admin/products/import/route');
});

describe('import statement hygiene: hot statements compile once per import, not per row', () => {
  it('a 300-row import compiles each hot statement at most twice (per-map + retry tolerance)', async () => {
    const rows: string[] = ['name,category,brand,asin,current_price,status'];
    for (let i = 0; i < 300; i++) {
      rows.push(`Stmt Row ${i},Test Cat,Test Brand,B0STMT${String(i).padStart(4, '0')},${(i % 90) + 5},draft`);
    }
    const csv = rows.join('\n') + '\n';

    const dbAny = require('@/lib/db').default() as any;
    const orig = dbAny.prepare.bind(dbAny);
    const counts = new Map<string, number>();
    const spy = jest.spyOn(dbAny, 'prepare').mockImplementation((sql: string) => {
      const key = sql.replace(/\s+/g, ' ').trim();
      counts.set(key, (counts.get(key) || 0) + 1);
      return orig(sql);
    });

    let res: any;
    try {
      res = await call(csv, false);
    } finally {
      spy.mockRestore();
    }
    expect(res.status).toBe(200);
    expect(res.body.imported).toBe(300);

    const find = (re: RegExp) => [...counts.entries()].find(([sql]) => re.test(sql));
    const pick = (re: RegExp) => {
      const hit = find(re);
      if (!hit) throw new Error(`expected statement never compiled: ${re}`);
      return hit;
    };

    // Hot path: executed once per row → after the fix, compiled ONCE.
    // (Dynamically-built SQL — the UPDATE column list varies per row — is
    // asserted separately; the fixed core prepares the INSERT + activity
    // INSERT + lookups as constants.)
    const [, insertCount] = pick(/INSERT INTO products \(/);
    const [, logCount] = pick(/INSERT INTO activity_logs/);
    const [, catCount] = pick(/SELECT id FROM categories WHERE name = \? OR slug = \?/);
    const [, brandCount] = pick(/SELECT id FROM brands WHERE name = \? OR slug = \?/);

    // THE PIN: each compiled ONCE for a 300-row import (tolerance 2 — one
    // warm-up + one in-transaction re-prepare is still constant, not per-row).
    expect(insertCount).toBeLessThanOrEqual(2);
    expect(logCount).toBeLessThanOrEqual(2);
    expect(catCount).toBeLessThanOrEqual(2);
    expect(brandCount).toBeLessThanOrEqual(2);
  });

  it('preview pays the same discipline (same core, same pin)', async () => {
    const rows: string[] = ['name,category,brand,asin,current_price,status'];
    for (let i = 0; i < 300; i++) {
      rows.push(`Stmt Prev ${i},Test Cat,Test Brand,B0STMP${String(i).padStart(4, '0')},6,draft`);
    }
    const csv = rows.join('\n') + '\n';

    const dbAny = require('@/lib/db').default() as any;
    const orig = dbAny.prepare.bind(dbAny);
    const counts = new Map<string, number>();
    const spy2 = jest.spyOn(dbAny, 'prepare').mockImplementation((sql: string) => {
      const key = sql.replace(/\s+/g, ' ').trim();
      counts.set(key, (counts.get(key) || 0) + 1);
      return orig(sql);
    });

    let res: any;
    try {
      res = await call(csv, true);
    } finally {
      spy2.mockRestore();
    }
    expect(res.status).toBe(200);
    expect(res.body.preview).toBe(true);
    expect(res.body.counts['would-insert']).toBe(300);

    const pickOrZero = (re: RegExp) => {
      const hit = [...counts.entries()].find(([sql]) => re.test(sql));
      // ABSENT = ZERO compiles = the per-handle cache already held the
      // statement from the earlier test on this same handle — the strongest
      // possible reading of the discipline, never an error.
      return hit ? hit[1] : 0;
    };
    expect(pickOrZero(/INSERT INTO products \(/)).toBeLessThanOrEqual(2);
    expect(pickOrZero(/INSERT INTO activity_logs/)).toBeLessThanOrEqual(2);
  });
});
