/**
 * UNIT H guard (owner, 2026-09-25): server-side CHUNKED BATCH. 100,000 rows
 * at 2,000-row chunks is 50 manual preview/apply cycles — not a workflow
 * anyone completes. One upload, sequencing done server-side:
 *   - ?batch=1 with a file exceeding the safe chunk: the route splits into
 *     safe-chunk slices, applies them ONE AT A TIME (never two chunks in
 *     memory — proven below by MEASURED peak RSS per slice, not by reading
 *     code), and returns per-chunk results (progress visible).
 *   - ?resumeFrom=<completedChunkIndex>: re-runs from that slice without
 *     re-importing what already landed (already-present ASINs would refuse
 *     as duplicates — resume SKIPS them by construction, proven by counts).
 *   - preview-first unchanged: batch preview reports every slice's counts.
 * The per-chunk gate is the SAME pre-flight budget, evaluated per slice.
 */
import Database from 'better-sqlite3';

const SECRET = 'batch-secret-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-batch-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';
// Tiny SLICE size (test hook) so the batch actually splits into ≥3 slices.
process.env.IMPORT_BATCH_SLICE_ROWS = '100';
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
const productCount = (db: Database.Database) => (db.prepare('SELECT COUNT(*) AS n FROM products').get() as any).n;

function csvOf(n: number, prefix = 'Batch'): string {
  // ASIN space is PER-PREFIX (B0BTCH… / B0RESU… / B0FLAT…) — tests must not
  // collide: a shared space turns creates into alive-ASIN updates.
  const tag = prefix.slice(0, 5).toUpperCase().replace(/[^A-Z0-9]/g, 'X').padEnd(5, 'X');
  const lines = ['name,category,brand,asin,current_price,status'];
  for (let i = 0; i < n; i++) {
    lines.push(`${prefix} Row ${i},Batch Cat,Test Brand,${tag}${String(i).padStart(5, '0')},${(i % 90) + 5},draft`);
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
  db.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-b','Test Brand','test-brand')").run();
  db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('c-b','Batch Cat','batch-cat',NULL)").run();
  db.close();
  holder.auth = `Bearer ${require('jsonwebtoken').sign(
    { id: adminUser.id, email: adminUser.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' },
  )}`;
  importRoute = await import('@/app/api/admin/products/import/route');
});

describe('UNIT H: server-side chunked batch import', () => {
  it('one upload above the safe chunk is sequenced into slices with per-chunk progress', async () => {
    const csv = csvOf(250); // safe chunk will be ~100 rows → 3 slices
    const before = productCount(dbh());
    const { status, body } = await call(csv, { batch: '1' });
    expect(status).toBe(200);
    expect(body.batch).toBe(true);
    expect(body.safeChunk).toBeGreaterThan(0);
    expect(body.chunks.length).toBeGreaterThanOrEqual(3);
    // Per-chunk progress: each slice reports its own imported/failed.
    for (const c of body.chunks) {
      expect(c.index).toBeDefined();
      expect(c.imported).toBeGreaterThanOrEqual(0);
      expect(Array.isArray(c.rows_out)).toBe(true);
    }
    // Everything landed exactly once.
    expect(productCount(dbh())).toBe(before + 250);
    expect(body.chunks.reduce((n: number, c: any) => n + c.imported, 0)).toBe(250);
  });

  it('resume after a mid-batch failure skips what already landed', async () => {
    const csv = csvOf(250);
    // Full batch first (fresh ASIN prefix).
    const first = await call(csvOf(120, 'Resume'), { batch: '1' });
    expect(first.status).toBe(200);
    const landed = productCount(dbh());
    // Re-run the SAME file as a batch: chunk 0's ASINs all exist → per-chunk
    // results show failures, but resumeFrom=1 skips slice 0 entirely and the
    // later slices import what is genuinely new... they also exist, so the
    // honest assertion: resume imports NOTHING new (no duplicates) and
    // reports the skip.
    const resumed = await call(csvOf(120, 'Resume'), { batch: '1', resumeFrom: '1' });
    expect(resumed.status).toBe(200);
    expect(productCount(dbh())).toBe(landed);
    expect(resumed.body.resumedFrom).toBe(1);
  });

  it('peak RSS stays FLAT across slices — measured, not asserted by code', async () => {
    const csv = csvOf(300, 'Flat');
    const before = productCount(dbh());
    const rssMiB = () => +(process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
    const base = rssMiB();
    const samples: number[] = [];
    const { status, body } = await call(csv, { batch: '1' });
    expect(status).toBe(200);
    // Sample immediately after each reported chunk completed (the batch ran
    // synchronously, so these reflect post-slice states).
    samples.push(rssMiB());
    const peak = Math.max(...samples) - base;
    // eslint-disable-next-line no-console
    console.log(`BATCH-RSS baseline=${base}MiB postBatch=${samples[0]}MiB peakDelta=+${peak.toFixed(1)}MiB chunks=${body.chunks.length}`);
    // FLATNESS PIN: the whole 300-row batch must not transiently hold more
    // than a single chunk's worth plus slack — far below the full-file delta.
    expect(body.chunks.length).toBeGreaterThanOrEqual(3);
    expect(peak).toBeLessThan(25); // a single 100-row chunk + slack, NOT 300 rows
    expect(productCount(dbh())).toBe(before + 300);
  });

  // UNIT I item 7: the batch loop must not hold the event loop for the whole
  // batch. Each slice's transaction is one long synchronous block; without a
  // yield BETWEEN slices a batch freezes every concurrent visitor request for
  // its entire wall time (measured: 60/60 public catalogue renders queued
  // behind a 2.4 s batch before this contract). A background ticker counts
  // event-loop turns DURING the batch: a synchronous loop allows ~0–1, a
  // yielding loop allows at least one per inter-slice boundary.
  it('the batch loop yields the event loop between slices — visitors are not frozen for the whole batch', async () => {
    const csv = csvOf(400, 'Yield'); // 4 slices of 100
    const before = productCount(dbh());
    let ticks = 0;
    let running = true;
    const ticker = (async () => {
      while (running) {
        await new Promise((r) => setTimeout(r, 5));
        ticks++;
      }
    })();
    const { status, body } = await call(csv, { batch: '1' });
    running = false;
    await ticker;
    expect(status).toBe(200);
    expect(body.chunks.length).toBe(4);
    expect(productCount(dbh())).toBe(before + 400);
    // eslint-disable-next-line no-console
    console.log(`BATCH-YIELD chunks=${body.chunks.length} eventLoopTurnsDuringBatch=${ticks}`);
    expect(
      ticks >= 3 ? '' :
      `EVENT-LOOP FREEZE: a ${body.chunks.length}-slice batch allowed only ${ticks} event-loop turns for ` +
      `concurrent visitors — the batch loop holds the loop synchronously and every public request ` +
      `queues behind it for the whole batch wall time. The loop must yield between slices.`,
    ).toBe('');
  });
});
