/**
 * TASK 18 unit 4 — self-triggering expiry (owner ruling 2026-09-24:
 * "hPanel cron is not established, so make expiry self-triggering — run it
 * opportunistically at most once per day, from the admin analytics read and
 * from the insert path, guarded by a marker so it cannot thrash").
 *
 * FOUR guarantees, by MEASUREMENT on a hermetic DB:
 *   1. A record past the retention window DISAPPEARS on the next
 *      opportunistic run (analytics read and insert path both trigger it).
 *   2. The earning panel stays CORRECT across that run (live rows untouched,
 *      expired rows excluded both before and after).
 *   3. A second identical trigger in the SAME DAY does nothing (the marker
 *      prevents thrash — measured, not assumed).
 *   4. The snapshot twin: same marker pattern; with SNAPSHOT_DIR unset the
 *      opportunistic trigger is a logged NO-OP (never an error, matching the
 *      owner's "let the unset variable keep it a no-op rather than failing"),
 *      and with a real dir it produces a snapshot file once per day.
 */
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/task18-opportunistic-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';
process.env.DATABASE_PATH = tmpDbPath;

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

jest.mock('@/lib/geo', () => ({
  resolveVisitorStore: () => ({ store: 'in', country: 'IN', method: 'test-header' }),
}));

require('@/lib/schema').initializeDatabase();

function db() {
  return (require('@/lib/db')).default();
}

// Fixture product + a servable source page (unit-3 shape rules).
db().prepare(`INSERT OR IGNORE INTO products (id, name, slug, status) VALUES ('op-1', 'Opportunistic Product', 'opportunistic-product', 'published')`).run();

function seedExpired() {
  // One live click + one EXPIRED click (200 days old) + one expired rejection.
  // OR IGNORE: the live row survives earlier purges, so re-seeding is idempotent.
  const d = db();
  d.prepare(`INSERT OR IGNORE INTO affiliate_clicks (id, product_id, destination_type, source_page, device, user_agent, clicked_at)
    VALUES ('op-live', 'op-1', 'global', '/products', 'desktop', 'op-agent/1.0', datetime('now'))`).run();
  d.prepare(`INSERT OR IGNORE INTO affiliate_clicks (id, product_id, destination_type, source_page, device, user_agent, clicked_at)
    VALUES ('op-expired', 'op-1', 'global', '/products', 'desktop', 'op-agent/1.0', datetime('now', '-200 days'))`).run();
  d.prepare(`INSERT OR IGNORE INTO click_rejections (id, reason, client_hash, created_at)
    VALUES ('op-rej-expired', 'unknown-product', 'hash', datetime('now', '-200 days'))`).run();
}

/** Insert-path trigger: a valid beacon event through the real GET writer. */
async function triggerViaInsert(ua = `op-insert-agent/${Math.random()}`) {
  const route = require('@/app/api/clicks/route');
  const res = await route.GET({
    headers: { get: (k: string) => (k.toLowerCase() === 'user-agent' ? ua : '203.0.113.77') },
    url: `https://alayainsider.com/api/clicks?${new URLSearchParams({
      product_id: 'op-1', destination_type: 'global', store: 'us', source_page: '/products',
    }).toString()}`,
  });
  return res.status;
}

/** Analytics-read trigger: the real admin analytics GET with a session. */
async function triggerViaAnalyticsRead() {
  const { GET } = await import('@/app/api/analytics/route');
  const res = await (GET as any)();
  return { status: res.status, body: res.status === 200 ? await res.json() : null };
}

async function loginAdmin() {
  const { seedRoles, seedAdmin } = require('@/lib/schema');
  seedRoles();
  seedAdmin();
  const d = new Database(tmpDbPath);
  d.prepare(`UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'`).run();
  const adminUser = d.prepare(`SELECT id, email FROM users WHERE username = 'admin'`).get() as any;
  d.close();
  holder.auth = `Bearer ${jwt.sign({ id: adminUser.id, email: adminUser.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' })}`;
}

describe('TASK 18 unit 4: the opportunist — retention expiry self-triggers, at most once per day', () => {
  let adminToken = '';
  beforeAll(async () => {
    await loginAdmin();
  });

  test('expired data exists BEFORE any trigger and the panel already excludes it (30-day window)', async () => {
    seedExpired();
    expect(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE id = 'op-expired'`).get().c).toBe(1);
    const { status, body } = await triggerViaAnalyticsRead();
    expect(status).toBe(200);
    // The 30-day panel never showed the expired row:
    const row = body.earning.topProducts30d.find((p: any) => p.slug === 'opportunistic-product');
    expect(row ? row.clicks : 0).toBeLessThanOrEqual(1); // only the live click is in-window
  });

  test('MEASUREMENT 1: the expired record DISAPPEARS after the next opportunistic run (analytics read triggers)', async () => {
    const { status } = await triggerViaAnalyticsRead();
    expect(status).toBe(200);
    expect(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE id = 'op-expired'`).get().c).toBe(0);
    expect(db().prepare(`SELECT COUNT(*) c FROM click_rejections WHERE id = 'op-rej-expired'`).get().c).toBe(0);
    expect(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE id = 'op-live'`).get().c).toBe(1); // live data untouched
  });

  test('MEASUREMENT 2: the panel stays CORRECT across the run', async () => {
    const { status, body } = await triggerViaAnalyticsRead();
    expect(status).toBe(200);
    const raw = db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE product_id = 'op-1' AND clicked_at >= datetime('now', '-30 days')`).get().c;
    const row = body.earning.topProducts30d.find((p: any) => p.slug === 'opportunistic-product');
    expect(row).toBeTruthy();
    expect(row.clicks).toBe(raw); // panel == raw in-window rows, before AND after the purge
  });

  test('MEASUREMENT 3: a second identical trigger in the SAME DAY does NOTHING (marker prevents thrash)', async () => {
    // Seed another expired record. A run that fires would delete it; a
    // marker-guarded no-op leaves it in place.
    db().prepare(`INSERT INTO affiliate_clicks (id, product_id, destination_type, source_page, device, user_agent, clicked_at)
      VALUES ('op-expired-2', 'op-1', 'global', '/products', 'desktop', 'op-agent/1.0', datetime('now', '-190 days'))`).run();
    const { status } = await triggerViaAnalyticsRead();
    expect(status).toBe(200);
    // Still there: the second run of the day was skipped by the marker.
    expect(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE id = 'op-expired-2'`).get().c).toBe(1);

    // ...and the insert path is marker-guarded the same way.
    await triggerViaInsert();
    expect(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE id = 'op-expired-2'`).get().c).toBe(1);
  });

  test('the marker is inspectable: click_maintenance table records the last run date', () => {
    const cols = db().prepare(`PRAGMA table_info(click_maintenance)`).all().map((c: any) => c.name);
    expect(cols).toContain('key');
    expect(cols).toContain('last_run_at');
    const row = db().prepare(`SELECT * FROM click_maintenance WHERE key = 'retention_purge'`).get() as any;
    expect(row).toBeTruthy();
    expect(row.last_run_at).toMatch(/^\d{4}-\d{2}-\d{2}/); // date is recorded
  });

  test('forcing the day over: a NEW day lets the purge run again (marker expires, not latches)', async () => {
    // Simulate the marker being from yesterday: the next trigger MUST purge.
    db().prepare(`UPDATE click_maintenance SET last_run_at = datetime('now', '-1 day') WHERE key = 'retention_purge'`).run();
    const mod = require('@/lib/click-integrity');
    const purged = mod.maybePurgeExpiredClickData(db());
    expect(purged.ran).toBe(true);
    expect(purged.result.clicks).toBeGreaterThanOrEqual(1); // op-expired-2 is gone
    expect(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE id = 'op-expired-2'`).get().c).toBe(0);
  });

  test('the INSERT path also triggers the purge on a fresh day (owner ruling: both call sites)', async () => {
    seedExpired();
    // Marker is fresh from the previous test — reset it to yesterday so the
    // insert-path trigger is allowed to run.
    db().prepare(`UPDATE click_maintenance SET last_run_at = datetime('now', '-1 day') WHERE key = 'retention_purge'`).run();
    const status = await triggerViaInsert('op-insert-fresh/1.0');
    expect(status).toBe(204);
    expect(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE id = 'op-expired'`).get().c).toBe(0);
    // The click itself still landed (unique UA: an earlier marker-guarded
    // insert-path call in MEASUREMENT 3 also landed one):
    expect(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE user_agent = 'op-insert-fresh/1.0'`).get().c).toBe(1);
  });
});

describe('TASK 18 unit 4: the snapshot twin — marker-gated persistent-root fallback', () => {
  test('without SNAPSHOT_DIR or a bootstrap marker the opportunistic snapshot remains disabled', async () => {
    const previousSnapshotDir = process.env.SNAPSHOT_DIR;
    const previousDataDir = process.env.ALAYA_DATA_DIR;
    delete process.env.SNAPSHOT_DIR;
    delete process.env.ALAYA_DATA_DIR;
    try {
      const mod = require('@/lib/snapshot-opp');
      const out = await mod.maybeRunSnapshot({ env: { SNAPSHOT_DIR: undefined }, appRoot: process.cwd(), db: db() });
      expect(out.ran).toBe(false);
      expect(out.reason).toBe('disabled'); // no marker means no guessed path
    } finally {
      if (previousSnapshotDir === undefined) delete process.env.SNAPSHOT_DIR;
      else process.env.SNAPSHOT_DIR = previousSnapshotDir;
      if (previousDataDir === undefined) delete process.env.ALAYA_DATA_DIR;
      else process.env.ALAYA_DATA_DIR = previousDataDir;
    }
  });

  test('with SNAPSHOT_DIR unset but persistent-root marker present, the daily opportunist creates a real snapshot', async () => {
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'task18-bootstrap-snapshot-'));
    const appRoot = path.join(root, 'domains', 'alayainsider.com', 'hbuilds', 'current', 'nodejs');
    const persist = path.join(root, 'home', 'alaya-data');
    fs.mkdirSync(appRoot, { recursive: true });

    const previousSnapshotDir = process.env.SNAPSHOT_DIR;
    const previousDataDir = process.env.ALAYA_DATA_DIR;
    delete process.env.SNAPSHOT_DIR;
    process.env.ALAYA_DATA_DIR = persist;
    try {
      const { ensureBootstrap } = require('@/lib/persist-root');
      const boot = ensureBootstrap(persist, { cwd: appRoot, source: 'env' });
      expect(boot.ok).toBe(true);
      expect(boot.snapshotsDir).toBe(path.join(persist, 'snapshots'));

      // This fixture must exercise the daily path, not inherit a marker from
      // another test run in the same hermetic database.
      require('@/lib/click-integrity').ensureMaintenanceSchema(db());
      db().prepare("DELETE FROM click_maintenance WHERE key = 'snapshot_daily'").run();
      const mod = require('@/lib/snapshot-opp');
      const out = await mod.maybeRunSnapshot({
        env: { SNAPSHOT_DIR: undefined, SNAPSHOT_KEEP: '7', DATABASE_PATH: tmpDbPath },
        appRoot,
        db: db(),
      });

      expect(out.ran).toBe(true);
      expect(out.result?.ok).toBe(true);
      expect(out.result?.integrity).toBe('ok');
      const files = fs.readdirSync(path.join(persist, 'snapshots')).filter((name: string) => name.endsWith('.db'));
      expect(files).toHaveLength(1);
      expect(files[0]).toMatch(/^alaya-\d{8}T\d{6}Z\.db$/);

      const copy = new Database(path.join(persist, 'snapshots', files[0]), { readonly: true });
      expect(copy.pragma('integrity_check', { simple: true })).toBe('ok');
      expect(copy.prepare("SELECT COUNT(*) AS n FROM products WHERE id = 'op-1'").get().n).toBe(1);
      copy.close();

      const again = await mod.maybeRunSnapshot({
        env: { SNAPSHOT_DIR: undefined, SNAPSHOT_KEEP: '7', DATABASE_PATH: tmpDbPath },
        appRoot,
        db: db(),
      });
      expect(again.ran).toBe(false);
      expect(again.reason).toBe('already-ran-today');
      expect(fs.readdirSync(path.join(persist, 'snapshots')).filter((name: string) => name.endsWith('.db'))).toHaveLength(1);
    } finally {
      // Do not let this fixture's daily marker suppress the explicit-path
      // test that follows in the same Jest process.
      require('@/lib/click-integrity').ensureMaintenanceSchema(db());
      db().prepare("DELETE FROM click_maintenance WHERE key = 'snapshot_daily'").run();
      if (previousSnapshotDir === undefined) delete process.env.SNAPSHOT_DIR;
      else process.env.SNAPSHOT_DIR = previousSnapshotDir;
      if (previousDataDir === undefined) delete process.env.ALAYA_DATA_DIR;
      else process.env.ALAYA_DATA_DIR = previousDataDir;
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('with SNAPSHOT_DIR set, the first run of a day produces a snapshot file; the second does nothing', async () => {
    // A previous test exercises the persistent-root fallback and stamps the
    // shared daily marker. Reset it so this explicit-directory case proves its
    // own first-run behavior rather than inheriting another fixture's run.
    db().prepare("DELETE FROM click_maintenance WHERE key = 'snapshot_daily'").run();
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'task18-snaps-'));
    const mod = require('@/lib/snapshot-opp');
    const call = {
      env: { SNAPSHOT_DIR: dir, DATABASE_PATH: tmpDbPath },
      appRoot: process.cwd(),
      db: db(),
    };

    const first = await mod.maybeRunSnapshot(call);
    expect(first.ran).toBe(true);
    expect(first.result.ok).toBe(true);
    const files1 = fs.readdirSync(dir).filter((f: string) => f.endsWith('.db'));
    expect(files1.length).toBe(1);

    const second = await mod.maybeRunSnapshot(call);
    expect(second.ran).toBe(false);
    expect(second.reason).toBe('already-ran-today');
    const files2 = fs.readdirSync(dir).filter((f: string) => f.endsWith('.db'));
    expect(files2.length).toBe(1); // no second file — the marker held

    // Cleanup
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('TASK 18 unit 4: wiring — the triggers are actually attached', () => {
  const fs = require('fs');
  const path = require('path');
  const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', '..', '..', p), 'utf8');

  test('the analytics read and the clicks writer both call the opportunist', () => {
    expect(read('src/app/api/analytics/route.ts')).toContain('maybePurgeExpiredClickData');
    expect(read('src/app/api/clicks/route.ts')).toContain('maybePurgeExpiredClickData');
  });

  test('the snapshot opportunist is wired to the same self-triggering sites (dormant since Sep 5 otherwise)', () => {
    expect(read('src/app/api/clicks/route.ts')).toContain('maybeRunSnapshot');
    expect(read('src/app/api/analytics/route.ts')).toContain('maybeRunSnapshot');
  });

  test('the snapshot opportunist is a real module with the documented shape', () => {
    const mod = require('@/lib/snapshot-opp');
    expect(typeof mod.maybeRunSnapshot).toBe('function');
    expect(typeof mod.SNAPSHOT_OPP_TAG).toBe('string');
  });
});
