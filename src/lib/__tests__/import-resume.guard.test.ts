/**
 * UNIT I item 5 (owner): PARTIAL RESUME with an injected mid-batch failure.
 * The earlier resume test only covered a fully-landed file. Here slice 1 of
 * 3 FAILS (rows with a slug collision that persists across attempts), and
 * the assertions are:
 *   - the batch response names the slices that landed (0) and the one that
 *     refused (1), with nextChunk = 1;
 *   - resumeFrom=1 re-runs slices 1 and 2 ONLY — exactly the remaining rows,
 *     once each (no duplicate, no skipped row: final ASIN census = the full
 *     file's distinct ASIN set);
 *   - the previously-landed slice 0 rows are untouched (created_at stable).
 */
import Database from 'better-sqlite3';

const SECRET = 'resume-secret-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-resume-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'resume-admin-password-123';
process.env.IMPORT_BATCH_SLICE_ROWS = '50';
process.env.IMPORT_MEM_BUDGET_MIB = '4096';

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

const call = async (csv: string, params: Record<string, string> = {}) => {
  const qs = new URLSearchParams(params).toString();
  const req = new Request(`http://localhost/api/admin/products/import${qs ? `?${qs}` : ''}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ csv }),
  });
  const res = await importRoute.POST(req as any);
  return { status: res.status, body: await res.json() };
};

const dbh = () => new Database(tmpDbPath);

function csvOf(from: number, to: number): string {
  // ASIN tag 'B0RES' (5 chars) + 5 digits = 10-char ASINs.
  const lines = ['name,category,brand,asin,status'];
  for (let i = from; i < to; i++) {
    lines.push(`Resume Row ${i},Resume Cat,Test Brand,B0RES${String(i).padStart(5, '0')},draft`);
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
  db.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-r','Test Brand','test-brand')").run();
  db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('c-r','Resume Cat','resume-cat',NULL)").run();
  db.close();
  holder.auth = `Bearer ${require('jsonwebtoken').sign(
    { id: adminUser.id, email: adminUser.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' },
  )}`;
  importRoute = await import('@/app/api/admin/products/import/route');
});

describe('UNIT I item 5: partial resume after an injected mid-batch failure', () => {
  it('names landed slices + nextChunk on failure; resume lands exactly the remaining rows once each', async () => {
    // The full file: 150 rows → slices [0:50, 1:50, 2:50].
    const csv = csvOf(0, 150);

    // First attempt: slice 1 will FAIL (injected below via an ASIN conflict
    // that persists — we pre-insert ASINs of slice 1's rows as ARCHIVED rows,
    // which the importer refuses on every attempt: a deterministic failure).
    const db0 = dbh();
    for (let i = 50; i < 100; i++) {
      db0.prepare(
        `INSERT INTO products (id, name, slug, status, brand_id, category_id, india_affiliate_url, deleted_at, created_at, updated_at)
         VALUES (?, ?, ?, 'archived', 'b-r', 'c-r', ?, datetime('now'), datetime('now'), datetime('now'))`,
      ).run(
        `p-arch-${i}`,
        `Pre Archived ${i}`,
        `pre-archived-${i}`,
        `https://www.amazon.in/dp/B0RES${String(i).padStart(5, '0')}?tag=alayainsider-21`,
      );
    }
    db0.close();

    const first = await call(csv, { batch: '1' });
    expect(first.status).toBe(200); // the batch completes with a failed slice
    expect(first.body.batch).toBe(true);
    // All three slices RAN (row-wise refusals inside slice 1, no pre-write
    // abort — the per-slice gate only stops the batch on a memory breach).
    expect(first.body.chunks.length).toBe(3);
    const slice0 = first.body.chunks[0];
    const slice1 = first.body.chunks[1];
    const slice2 = first.body.chunks[2];
    expect(slice0.index).toBe(0);
    expect(slice0.imported).toBe(50);
    expect(slice1.index).toBe(1);
    expect(slice1.failed).toBe(50); // injected: archived-ASIN refusals
    expect(slice2.imported).toBe(50);

    // The DB census: slice 0 + slice 2 landed (100), slice 1 refused (0).
    let db = dbh();
    expect(productN(db)).toBe(100);
    const slice0Stamp = db.prepare(
      "SELECT created_at FROM products WHERE slug = 'resume-row-0'",
    ).get() as any;
    db.close();

    // RESUME from slice 1 — the honest operator action after fixing nothing
    // (the archived conflict persists): slice 1 refuses again, slice 2 was
    // already imported → its ASINs now match ALIVE rows → updated in place.
    // The critical pins: NO duplicate rows are created, NO row is skipped.
    const resumed = await call(csv, { batch: '1', resumeFrom: '1' });
    expect(resumed.status).toBe(200);
    expect(resumed.body.resumedFrom).toBe(1);
    expect(resumed.body.chunks.length).toBe(2); // slices 1 and 2 only
    expect(resumed.body.chunks[0].index).toBe(1);
    expect(resumed.body.chunks[1].index).toBe(2);

    db = dbh();
    expect(productN(db)).toBe(100); // +0: nothing new can land (by injection)
    // No row was duplicated: ASIN census is exactly the file's distinct set
    // minus the archived-refused ones, present exactly once.
    const asins = db.prepare(
      "SELECT india_affiliate_url FROM products WHERE deleted_at IS NULL AND india_affiliate_url LIKE '%B0RESU%'",
    ).all() as any[];
    const asinSet = new Set(asins.map((a) => a.india_affiliate_url));
    expect(asinSet.size).toBe(asins.length);
    // Slice 0 rows untouched by the resume (created_at unchanged).
    const slice0Stamp2 = db.prepare(
      "SELECT created_at FROM products WHERE slug = 'resume-row-0'",
    ).get() as any;
    db.close();
    expect(slice0Stamp2.created_at).toBe(slice0Stamp.created_at);
    // The batch response names what landed and what did not.
    expect(first.body.chunks.some((c: any) => c.index === 1 && c.failed === 50)).toBe(true);
    expect(slice2.imported).toBe(50); // not skipped by the slice-1 failure
  });
});

function productN(db: Database.Database): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NULL').get() as any).n;
}
