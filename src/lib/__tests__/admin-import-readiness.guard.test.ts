/**
 * GUARD — the admin panel must be able to SAY why an import is refused.
 *
 * Owner report (2026-11-26): "its not importing". The gate refuses every
 * upload, preview included, while IMPORT_MEM_BUDGET_MIB is unset — and that
 * refusal only ever existed as a toast on the import page, so the panel looked
 * broken with no explanation anywhere. System Health now reports it.
 *
 * The assertions below pin the two properties that make the tile trustworthy:
 *   (1) it answers from the gate's OWN accessor, so it cannot drift;
 *   (2) the blocked state names the variable and the refusal (413) rather
 *       than saying "not configured".
 */
import os from 'node:os';
import path from 'node:path';

process.env.AUTH_SECRET = 'readiness-secret-0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = path.join(os.tmpdir(), `readiness-${process.pid}.db`);
process.env.ADMIN_SEED_PASSWORD = 'readiness-test-password-123';

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

const holder: { auth: string | null } = { auth: null };
jest.mock('next/headers', () => ({
  headers: jest.fn(async () => ({
    get: (k: string) => (k.toLowerCase() === 'authorization' ? holder.auth : null),
  })),
  cookies: jest.fn(async () => ({ get: () => undefined })),
}));

describe('admin visibility: is the product import runnable on this host?', () => {
  let GET: any;
  const realBudget = process.env.IMPORT_MEM_BUDGET_MIB;

  beforeAll(async () => {
    const Database = (await import('better-sqlite3')).default as any;
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();
    const db = new Database(process.env.DATABASE_PATH);
    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    const admin = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
    db.close();
    const jwt = require('jsonwebtoken');
    holder.auth = `Bearer ${jwt.sign(
      { id: admin.id, email: admin.email, role: 'super_admin' },
      process.env.AUTH_SECRET,
      { expiresIn: '1h' },
    )}`;
    ({ GET } = await import('@/app/api/admin/system-health/route'));
  });

  afterAll(() => {
    if (realBudget === undefined) delete process.env.IMPORT_MEM_BUDGET_MIB;
    else process.env.IMPORT_MEM_BUDGET_MIB = realBudget;
  });

  it('reports BLOCKED, and names the variable, when the budget is unset', async () => {
    delete process.env.IMPORT_MEM_BUDGET_MIB;
    const body = await (await GET()).json();
    expect(body.import.ready).toBe(false);
    expect(body.import.budgetMiB).toBeNull();
    // The tile must not shrug: it names the env var and the 413 the operator
    // will otherwise meet as an unexplained dead Apply button.
    expect(body.import.blocker).toContain('IMPORT_MEM_BUDGET_MIB');
    expect(body.import.blocker).toContain('413');
  });

  it('reports READY with the exact figure when the budget is set', async () => {
    process.env.IMPORT_MEM_BUDGET_MIB = '600';
    const body = await (await GET()).json();
    expect(body.import.ready).toBe(true);
    expect(body.import.budgetMiB).toBe(600);
    expect(body.import.blocker).toBeNull();
  });

  it('agrees with the gate itself — same accessor, same verdict', async () => {
    const { memoryBudgetMiB } = await import('@/lib/import-apply');
    for (const value of [undefined, '', '0', '-5', 'nope', '512', '1024.5']) {
      if (value === undefined) delete process.env.IMPORT_MEM_BUDGET_MIB;
      else process.env.IMPORT_MEM_BUDGET_MIB = value;
      const body = await (await GET()).json();
      expect(body.import.budgetMiB).toBe(memoryBudgetMiB());
      expect(body.import.ready).toBe(memoryBudgetMiB() !== null);
    }
  });
});
