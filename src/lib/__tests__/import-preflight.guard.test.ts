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
import { estimateImportMiB, safeChunkSize } from '@/lib/import-apply';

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
    process.env.IMPORT_MEM_BUDGET_MIB = '0.1'; // force the refusal (total-RSS gate: baseline + projection > 0.1)
    try {
      const { status, body } = await call(csv, false);
      expect(status).toBe(413);
      // VERBATIM CONTRACT (owner, UNIT I item 2, over-budget branch): names
      // the variable as an hPanel env var, quotes measured baseline,
      // projection, limit, safe chunk, the below-limit principle, and the
      // next action.
      expect(body.error).toMatch(/pre-flight memory budget/);
      expect(body.error).toMatch(/300 rows/);
      expect(body.error).toMatch(/measured [\d.]+ MiB serving baseline/);
      expect(body.error).toMatch(/total, over the 0\.1 MiB host limit \(IMPORT_MEM_BUDGET_MIB, an hPanel environment variable\)/);
      expect(body.error).toMatch(/safe chunk size for this catalogue is ~\d+ rows/);
      expect(body.error).toMatch(/Keep IMPORT_MEM_BUDGET_MIB below the host's actual memory limit: the container has overhead beyond this process/);
      expect(body.error).toMatch(/Next action: /);
      expect(body.error).toMatch(/nothing was written/i);
      expect(typeof body.safeChunk).toBe('number');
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

  it('UNSET budget refuses EVERY import: a limit nobody has read is not a limit (no invented default)', async () => {
    delete process.env.IMPORT_MEM_BUDGET_MIB;
    const before = counts(dbh());
    const csv = csvOf(20);
    const { status, body } = await call(csv, false);
    expect(status).toBe(413);
    // VERBATIM CONTRACT (owner, UNIT I item 2): names the variable, says it
    // is an hPanel environment variable and NOT a file, states the below-
    // limit principle, quotes the measured baseline and projection, and the
    // next action.
    expect(body.error).toMatch(/host memory limit is unknown/);
    expect(body.error).toMatch(/IMPORT_MEM_BUDGET_MIB is not set/);
    expect(body.error).toMatch(/hPanel environment variable/);
    expect(body.error).toMatch(/NOT a file/);
    expect(body.error).toMatch(/BELOW the host's actual memory limit/);
    expect(body.error).toMatch(/container has overhead beyond this process/);
    expect(body.error).toMatch(/projects ~[\d.]+ MiB on top of the [\d.]+ MiB serving baseline/);
    expect(body.error).toMatch(/Next action: set the variable, then re-run the preview/);
    expect(counts(dbh())).toEqual(before);
    // PREVIEW refuses identically — the owner sees the missing limit first.
    const pre = await call(csv, true);
    expect(pre.status).toBe(413);
    expect(pre.body.error).toMatch(/host memory limit is unknown/);
  });

  it('an explicit generous budget admits a normal import (the gate must not fire on ordinary files)', async () => {
    process.env.IMPORT_MEM_BUDGET_MIB = '4096';
    try {
      const csv = csvOf(50);
      const { status, body } = await call(csv, false);
      expect(status).toBe(200);
      expect(body.imported).toBe(50);
    } finally {
      delete process.env.IMPORT_MEM_BUDGET_MIB;
    }
  });

  it('safeChunkSize accounts for the serving baseline — it must never advertise a chunk the gate itself would refuse', async () => {
    const { safeChunkSize } = await import('@/lib/import-apply');
    const BASELINE = 150; // the measured serving baseline on this hosting class
    // Owner table, 256 MiB: 50k catalogue refuses a 5k file (282 total) —
    // the honest safe chunk is a few hundred to ~2.5k rows, NOT the
    // baseline-blind 17,700 the previous formula advertised.
    const at50k = safeChunkSize(50000, 256, BASELINE);
    // eslint-disable-next-line no-console
    console.log(`SC-DBG 256/50k: safeChunk=${at50k} (baseline-blind said 17700)`);
    expect(at50k).toBeGreaterThanOrEqual(500);
    expect(at50k).toBeLessThanOrEqual(2600);
    // Self-consistency: a file AT the advertised chunk must pass the gate.
    expect(150 + estimateImportMiB(at50k, 50000)).toBeLessThanOrEqual(256);
    // 100k catalogue at 256: baseline + maps alone exceed the budget —
    // NO chunk fits, and the function must say so.
    expect(safeChunkSize(100000, 256, BASELINE)).toBe(0);
    // 512 MiB: all three fit (owner table) — chunks are generous.
    expect(safeChunkSize(20000, 512, BASELINE)).toBeGreaterThanOrEqual(5000);
    expect(safeChunkSize(50000, 512, BASELINE)).toBeGreaterThanOrEqual(5000);
    expect(safeChunkSize(100000, 512, BASELINE)).toBeGreaterThanOrEqual(2000);
  });

  it('the owner-verified budget/chunk table (2026-09-25) stays put, cell for cell', () => {
    // Owner-verified through the real functions, then pinned: chunk + the
    // gate total it projects. Any change to the fit, the floor, or the
    // margin must update this table DELIBERATELY, never silently.
    const table: { budget: number; cat: number; chunk: number; total: number | null }[] = [
      { budget: 256, cat: 20000, chunk: 6600, total: 255.0 },
      { budget: 256, cat: 50000, chunk: 2300, total: 255.2 },
      { budget: 256, cat: 100000, chunk: 0, total: null },
      { budget: 512, cat: 20000, chunk: 32900, total: 511.9 },
      { budget: 512, cat: 50000, chunk: 28500, total: 511.0 },
      { budget: 512, cat: 100000, chunk: 21400, total: 511.9 },
      // 1024 MiB column (Unit I 2026-09-25 ledger rewrite): the third budget
      // the owner tracks. Same fit, same 150 MiB baseline, same rules.
      { budget: 1024, cat: 20000, chunk: 85300, total: 1023.6 },
      { budget: 1024, cat: 50000, chunk: 81000, total: 1023.7 },
      { budget: 1024, cat: 100000, chunk: 73800, total: 1023.6 },
    ];
    for (const { budget, cat, chunk, total } of table) {
      const got = safeChunkSize(cat, budget, 150);
      expect(`budget=${budget} cat=${cat}: chunk=${got}`).toBe(`budget=${budget} cat=${cat}: chunk=${chunk}`);
      if (chunk > 0) {
        const projected = +(150 + estimateImportMiB(chunk, cat)).toFixed(1);
        expect(projected).toBe(total);
        expect(projected).toBeLessThanOrEqual(budget); // passes its own gate
      }
    }
  });
});
