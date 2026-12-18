/**
 * GUARD — the import budget can be recorded from inside the panel.
 *
 * Owner report (2026-11-26): the gate answered with "IMPORT_MEM_BUDGET_MIB is
 * not set" and a pointer at hPanel, on a host where that variable could not be
 * set. The panel was demanding something it gave no way to supply.
 *
 * What must stay TRUE after this change, and is pinned below:
 *   1. Nothing recorded and no env var → the gate still refuses (unknown).
 *   2. The env var ALWAYS wins over a recorded figure — a database row can
 *      never override a deployment's own configuration.
 *   3. Junk recorded values are not a budget: "", "0", "-5", "nope", 1e9 GiB.
 *   4. Recording requires a positive figure ABOVE the serving baseline, so the
 *      panel cannot be talked into a budget that admits nothing.
 *   5. Clearing goes back to refusing (no silent downgrade to a default).
 */
import os from 'node:os';
import path from 'node:path';

process.env.AUTH_SECRET = 'budget-secret-0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = path.join(os.tmpdir(), `budget-${process.pid}.db`);
process.env.ADMIN_SEED_PASSWORD = 'budget-test-password-123';

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

const holder: { auth: string | null } = { auth: null };
jest.mock('next/headers', () => ({
  headers: jest.fn(async () => ({
    get: (k: string) => (k.toLowerCase() === 'authorization' ? holder.auth : null),
  })),
  cookies: jest.fn(async () => ({ get: () => undefined })),
}));

describe('import budget: env first, operator-recorded second, otherwise refuse', () => {
  let db: any;
  let route: any;
  let lib: any;
  const realEnv = process.env.IMPORT_MEM_BUDGET_MIB;

  beforeAll(async () => {
    const Database = (await import('better-sqlite3')).default as any;
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();
    db = new Database(process.env.DATABASE_PATH);
    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    const admin = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;

    const jwt = require('jsonwebtoken');
    holder.auth = `Bearer ${jwt.sign({ id: admin.id, email: admin.email, role: 'super_admin' }, process.env.AUTH_SECRET, { expiresIn: '1h' })}`;
    lib = await import('@/lib/import-budget');
    route = await import('@/app/api/admin/import-budget/route');
  });

  afterAll(() => {
    if (realEnv === undefined) delete process.env.IMPORT_MEM_BUDGET_MIB;
    else process.env.IMPORT_MEM_BUDGET_MIB = realEnv;
    db?.close();
  });

  beforeEach(() => {
    delete process.env.IMPORT_MEM_BUDGET_MIB;
    db.prepare("DELETE FROM site_settings WHERE key = 'import_mem_budget_mib'").run();
  });

  it('refuses to answer a budget when nobody has read one', () => {
    expect(lib.resolveImportBudget(db)).toEqual({ budgetMiB: null, source: null });
  });

  it('uses the recorded figure once the operator saves one', async () => {
    const res = await route.POST(
      new Request('http://localhost/api/admin/import-budget', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ budgetMiB: 2048 }),
      }) as any,
    );
    expect(res.status).toBe(200);
    expect(lib.resolveImportBudget(db)).toEqual({ budgetMiB: 2048, source: 'setting' });
  });

  it('the environment variable always wins over the recorded figure', async () => {
    lib.recordBudgetMiB(2048, db);
    process.env.IMPORT_MEM_BUDGET_MIB = '600';
    expect(lib.resolveImportBudget(db)).toEqual({ budgetMiB: 600, source: 'env' });
  });

  it('junk is never a budget', () => {
    for (const junk of ['', '  ', '0', '-5', 'nope', 'NaN', String(lib.MAX_RECORDED_BUDGET_MIB + 1)]) {
      expect(lib.parseBudgetMiB(junk)).toBeNull();
      lib.recordBudgetMiB(1024, db);
      db.prepare("UPDATE site_settings SET value = ? WHERE key = 'import_mem_budget_mib'").run(junk);
      expect(lib.recordedBudgetMiB(db)).toBeNull();
      expect(lib.resolveImportBudget(db).budgetMiB).toBeNull();
    }
  });

  it('rejects a figure the running process already exceeds', async () => {
    const res = await route.POST(
      new Request('http://localhost/api/admin/import-budget', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ budgetMiB: 1 }),
      }) as any,
    );
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.error).toMatch(/serving baseline/i);
    expect(lib.resolveImportBudget(db).budgetMiB).toBeNull();
  });

  it('rejects a non-numeric submission with the reason, not a 500', async () => {
    const res = await route.POST(
      new Request('http://localhost/api/admin/import-budget', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ budgetMiB: 'lots' }),
      }) as any,
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/positive number of MiB/);
  });

  it('clearing the record closes the gate again — no silent default', async () => {
    lib.recordBudgetMiB(2048, db);
    expect(lib.resolveImportBudget(db).budgetMiB).toBe(2048);
    const res = await route.DELETE();
    expect(res.status).toBe(200);
    expect(lib.resolveImportBudget(db)).toEqual({ budgetMiB: null, source: null });
  });

  it('is closed to anonymous callers', async () => {
    const token = holder.auth;
    holder.auth = null;
    try {
      expect((await route.GET()).status).toBe(401);
      expect((await route.POST(new Request('http://localhost/x', { method: 'POST', body: '{}' }) as any)).status).toBe(401);
    } finally {
      holder.auth = token;
    }
  });

  it('only ever suggests a figure that clears the serving baseline', () => {
    expect(lib.suggestedBudgetMiB(null, 400)).toBeNull();
    expect(lib.suggestedBudgetMiB(400, 402)).toBeNull(); // 70% of 400 < 402 → no honest suggestion
    expect(lib.suggestedBudgetMiB(1024, 402)).toBe(716);
  });

  it('the gate cannot be opened by a suggestion alone', () => {
    expect(lib.resolveImportBudget(db).budgetMiB).toBeNull();
    expect(lib.suggestedBudgetMiB(1024, 402)).toBe(716);
    // having a suggestion changes nothing until a human records one
    expect(lib.resolveImportBudget(db).budgetMiB).toBeNull();
  });
});
