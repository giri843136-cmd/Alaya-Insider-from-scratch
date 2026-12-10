/**
 * UNIT I item 3 (owner): LEAK test. Ten-plus batch slices and THREE
 * consecutive imports in the same process; RSS sampled and pasted after each
 * import. A per-slice leak (outcomes arrays retained, maps re-grown per
 * request without release) compounds across slices AND imports — this guard
 * fails if RSS growth ACCELERATES import over import rather than plateauing.
 *
 * GC must be real: the leak question is what SURVIVES collection across
 * imports. Jest workers do not expose global.gc by default, so a fresh V8
 * context is created after --expose_gc is set (same isolate) and its gc is
 * adopted — the same call the prod route makes between slices.
 */
import Database from 'better-sqlite3';

const SECRET = 'leak-secret-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-leak-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'leak-admin-password-123';
// Ten-plus slices per import: 1,000 rows / 100-row slices = 10 slices.
process.env.IMPORT_BATCH_SLICE_ROWS = '100';
process.env.IMPORT_MEM_BUDGET_MIB = '4096';

// Mint a real gc for this worker (see header).
const v8 = require('v8');
const vm = require('vm');
try {
  v8.setFlagsFromString('--expose_gc');
  const ctxGc: unknown = vm.runInNewContext('typeof gc === "function" ? gc : null');
  if (typeof ctxGc === 'function') (globalThis as any).gc = ctxGc;
} catch { /* keep whatever exists; the route treats gc as optional too */ }
declare global { var gc: (() => void) | undefined; }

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

function csvOf(n: number, tag: string): string {
  // 5-char ASIN tag + 5 digits = 10-char ASINs; per-import prefixes keep the
  // ASIN spaces disjoint so every row is a CREATE, not an update.
  const lines = ['name,category,brand,asin,status'];
  for (let i = 0; i < n; i++) {
    lines.push(`Leak ${tag} Row ${i},Leak Cat,Test Brand,${tag}${String(i).padStart(5, '0')},draft`);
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
  db.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-l','Test Brand','test-brand')").run();
  db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('c-l','Leak Cat','leak-cat',NULL)").run();
  db.close();
  holder.auth = `Bearer ${require('jsonwebtoken').sign(
    { id: adminUser.id, email: adminUser.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' },
  )}`;
  importRoute = await import('@/app/api/admin/products/import/route');
});

// Generous ceiling for a CPU-shared CI runner; see the note on the assertion.
const LEAK_TIMEOUT_MS = 120_000;

describe('UNIT I item 3: no leak across ten slices and three consecutive imports', () => {
  it('RSS plateaus — pasted after each import, growth never accelerates per import', async () => {
    const rssMiB = () => +(process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
    const baseline = rssMiB();
    const post: number[] = [];

    // Three consecutive batch imports, 1,000 rows each (10 slices of 100),
    // distinct ASIN prefixes so each row is a fresh create.
    const tags = ['B0LK1', 'B0LK2', 'B0LK3'];
    let totalChunks = 0;
    for (let n = 0; n < tags.length; n++) {
      const { status, body } = await call(csvOf(1000, tags[n]), { batch: '1' });
      expect(status).toBe(200);
      expect(body.batch).toBe(true);
      expect(body.chunks.length).toBe(10);
      expect(body.imported).toBe(1000);
      totalChunks += body.chunks.length;
      // Same call the prod route makes between slices.
      if (global.gc) { try { global.gc(); } catch { /* not exposed */ } }
      const now = rssMiB();
      post.push(now);
      // eslint-disable-next-line no-console
      console.log(`LEAK-RSS import=${n + 1} post=${now}MiB deltaFromBaseline=${(now - baseline).toFixed(1)}MiB slices=${body.chunks.length}`);
    }
    expect(totalChunks).toBe(30); // ten slices × three imports, all run

    // The leak assertion: growth must not COMPOUND. A true per-import leak
    // makes g23 > g12 by the per-import leak size; heap mechanics (the
    // one-time ratchet) make growth at most a bounded step, never compounding.
    const g12 = post[1] - post[0];
    const g23 = post[2] - post[1];
    // eslint-disable-next-line no-console
    console.log(`LEAK-VERDICT growth-import2=${g12 >= 0 ? '+' : ''}${g12}MiB growth-import3=${g23 >= 0 ? '+' : ''}${g23}MiB gc=${typeof global.gc === 'function' ? 'real' : 'ABSENT'}`);
    expect(g23).toBeLessThanOrEqual(g12 + 12);

  // WHY AN EXPLICIT TIMEOUT — this is not a slow-test exemption, it is the
  // removal of a false signal.
  //
  // The assertion asks whether RSS growth COMPOUNDS across imports; it says
  // nothing about how fast 3,000 rows below 100-row slices can be written. The
  // default 5,000 ms is a speed budget, and it is the wrong budget for a
  // workload whose cost scales with row count. On 2026-12-10 it took the `main`
  // run red on its own: the identical tree passed on the PR (3,039 tests) and
  // failed after merge on a loaded runner with
  //
  //   thrown: "Exceeded timeout of 5000 ms for a test."
  //
  // — a red `main` that named no defect. Locally the same test runs in ~1.96 s,
  // so this is headroom for a loaded shared runner, not slack for a real leak: a
  // leak still fails on the growth assertion above, at any speed. If this test
  // ever needs more than a few seconds of real time, that is worth looking at.
  }, LEAK_TIMEOUT_MS);
});
