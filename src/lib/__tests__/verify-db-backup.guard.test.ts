/**
 * GUARD — "verified backup" must mean something.
 *
 * Owner requirement (2026-11-27): files downloaded from the host are not a
 * backup until their integrity, their contents and their recoverability have
 * been checked; a WAL sidecar copied at a different instant is the specific
 * risk that makes a naive download untrustworthy.
 *
 * These tests build a REAL database from the app's own schema (no hand-written
 * fixture schema that could drift), put it in WAL mode with uncheckpointed
 * frames, and then drive scripts/verify-db-backup.mjs exactly as the owner
 * would after downloading the files.
 *
 * Pinned:
 *   1. a good set PASSES, folds the WAL into ONE canonical file, and reports the
 *      real counts, the genuine product and the tombstones,
 *   2. the INPUT files are byte-identical afterwards (the originals are sacred),
 *   3. a corrupted copy FAILS on integrity_check,
 *   4. a database missing the genuine product FAILS that specific check,
 *   5. the restore test proves the canonical file opens on its own.
 */
import { spawn, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

// Deterministic and FIXED-LENGTH. This was `Math.random().toString(36).slice(2)`,
// which yields ids of varying length: every run built a database with different
// row widths, a different page count and different free space. That made test 3
// flaky — the "middle page" it corrupts could land on a page of zeroed free
// space, where zeroing it again changes nothing and the damage goes undetected.
// A counter with a fixed width makes the layout identical on every run.
let mockSeq = 0;
jest.mock('uuid', () => ({ v4: () => `u-${String((mockSeq += 1)).padStart(12, '0')}` }));

const ROOT = process.cwd();
const VERIFIER = path.join(ROOT, 'scripts', 'verify-db-backup.mjs');
const GENUINE = 'kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a';

function sha256(file: string) {
  const { createHash } = require('crypto');
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

/**
 * A live database in WAL mode, built by the application's own schema, with the
 * mix a real production copy holds: live rows, a soft-deleted row plus its
 * tombstone, a purge tombstone, settings and an admin account.
 */
function liveDatabase(opts: { withGenuine?: boolean } = {}) {
  const withGenuine = opts.withGenuine !== false;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-srcdb-'));
  const dbPath = path.join(dir, 'alaya.db');

  process.env.DATABASE_PATH = dbPath;
  process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';
  process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
  process.env.NODE_ENV = 'test';
  // Each call must build its OWN database: the db module caches one handle.
  jest.resetModules();

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { resetDbLocationCache } = require('@/lib/db-path');
  resetDbLocationCache();
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const getDb = require('@/lib/db').default;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const schema = require('@/lib/schema');

  // The same sequence src/lib/init.ts runs at boot: schema, then roles, then the
  // administrator. Calling only initializeDatabase() would leave users empty and
  // the fixture would not look like production.
  schema.initializeDatabase();
  schema.seedRoles();
  schema.seedAdmin();
  const db = getDb();
  db.pragma('journal_mode = WAL');

  const insert = db.prepare(
    `INSERT INTO products (id, name, slug, status, brand_id, category_id, created_at, updated_at, deleted_at)
     VALUES (?, ?, ?, ?, NULL, NULL, datetime('now'), datetime('now'), ?)`,
  );
  insert.run('p-001', 'A live product', 'a-live-product', 'published', null);
  insert.run('p-002', 'A soft-deleted product', 'a-soft-deleted-product', 'archived', '2026-11-27 08:00:00');
  if (withGenuine) insert.run('p-003', 'KENHAO 67W 3-Port Car Charger', GENUINE, 'published', null);

  db.prepare("INSERT INTO product_deletions (slug, deleted_at, deleted_by) VALUES (?, datetime('now'), 'owner')").run(
    'a-soft-deleted-product',
  );
  db.prepare("INSERT INTO purged_products (product_id, slug, purged_at, clicks) VALUES (?, ?, datetime('now'), 3)").run(
    'p-900',
    'a-purged-product',
  );
  db.prepare("INSERT INTO site_settings (key, value, group_name) VALUES ('site_name', 'ALAYA INSIDER', 'general')").run();

  // Rows are written but NOT checkpointed: the files on disk are exactly the
  // "database + live WAL" pair the owner would download.
  return { dir, db, dbPath, close: () => db.close() };
}

/** What the File Manager download produces: the file set, sidecars included. */
function download(dir: string, dbPath: string) {
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-download-'));
  for (const suffix of ['', '-wal', '-shm']) {
    const abs = dbPath + suffix;
    if (fs.existsSync(abs)) fs.copyFileSync(abs, path.join(dest, `alaya.db${suffix}`));
  }
  return dest;
}

/**
 * The async twin is REQUIRED whenever the test itself serves HTTP. spawnSync
 * blocks this process's event loop, so an in-process server could never answer
 * the child — the run would deadlock instead of failing. (Learned the hard way.)
 */
function runVerifierAsync(dir: string, extra: string[] = []) {
  const jsonOut = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-manifest-')), 'manifest.json');
  return new Promise<{ code: number; out: string; manifest: any }>((resolve) => {
    const child = spawn(process.execPath, [VERIFIER, '--dir', dir, '--json', jsonOut, ...extra], { encoding: 'utf8' } as any);
    let out = '';
    child.stdout?.on('data', (d) => (out += String(d)));
    child.stderr?.on('data', (d) => (out += String(d)));
    child.on('close', (code) => {
      let manifest: any = null;
      try {
        manifest = JSON.parse(fs.readFileSync(jsonOut, 'utf8'));
      } catch {
        manifest = null;
      }
      resolve({ code: code ?? 1, out, manifest });
    });
  });
}

function runVerifier(dir: string, extra: string[] = []) {
  const jsonOut = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-manifest-')), 'manifest.json');
  const result = spawnSync(process.execPath, [VERIFIER, '--dir', dir, '--json', jsonOut, ...extra], { encoding: 'utf8' });
  let manifest: any = null;
  try {
    manifest = JSON.parse(fs.readFileSync(jsonOut, 'utf8'));
  } catch {
    manifest = null;
  }
  return { code: result.status ?? 1, out: `${result.stdout || ''}${result.stderr || ''}`, manifest };
}

describe('verify-db-backup', () => {
  const cleanups: (() => void)[] = [];
  afterAll(() => {
    delete process.env.DATABASE_PATH;
    for (const fn of cleanups) {
      try {
        fn();
      } catch {
        /* already gone */
      }
    }
  });

  it('1: a good set PASSES, with real counts, the genuine product and the tombstones', () => {
    const live = liveDatabase();
    const dir = download(live.dir, live.dbPath);
    cleanups.push(() => {
      live.close();
      fs.rmSync(live.dir, { recursive: true, force: true });
      fs.rmSync(dir, { recursive: true, force: true });
    });

    const { code, out, manifest } = runVerifier(dir);
    expect(out).toMatch(/integrity_check/);
    expect(out).toMatch(/foreign_key_check/);
    expect(code).toBe(0);
    expect(manifest.verdict).toBe('PASS');
    expect(manifest.integrity).toBe('ok');
    expect(manifest.tables.length).toBeGreaterThan(20);
    expect(manifest.products.total).toBe(3);
    expect(manifest.products.live).toBe(2);
    expect(manifest.products.softDeleted).toBe(1);
    expect(manifest.products.genuine.slug).toBe(GENUINE);
    expect(manifest.products.slugs).toContain('a-soft-deleted-product');
    expect(manifest.deletionRecords.product_deletions.map((r: any) => r.slug)).toContain('a-soft-deleted-product');
    expect(manifest.deletionRecords.purged_products.map((r: any) => r.slug)).toContain('a-purged-product');
    expect(manifest.counts.site_settings).toBeGreaterThan(0);
    expect(manifest.counts.users).toBeGreaterThan(0);
    expect(manifest.canonical.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(manifest.walPresent).toBe(true);
    expect(manifest.journalMode).toBe('wal');
    // the restore test ran on an independent copy and found the same catalogue
    expect(manifest.checks.find((c: any) => c.check === 'restore test (independent copy)').status).toBe('PASS');
  });

  it('2: the INPUT files are never modified (originals are sacred)', () => {
    const live = liveDatabase();
    const dir = download(live.dir, live.dbPath);
    cleanups.push(() => {
      live.close();
      fs.rmSync(live.dir, { recursive: true, force: true });
      fs.rmSync(dir, { recursive: true, force: true });
    });

    const before = Object.fromEntries(
      fs.readdirSync(dir).map((f) => [f, sha256(path.join(dir, f))]),
    );
    const { code } = runVerifier(dir);
    expect(code).toBe(0);
    const after = Object.fromEntries(fs.readdirSync(dir).map((f) => [f, sha256(path.join(dir, f))]));

    expect(after).toEqual(before);
    // and no WAL sidecar was left behind next to the input (only a copy may change)
    expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
  });

  it('3: a corrupted copy FAILS integrity_check', () => {
    const live = liveDatabase();
    const dir = download(live.dir, live.dbPath);
    cleanups.push(() => {
      live.close();
      fs.rmSync(live.dir, { recursive: true, force: true });
      fs.rmSync(dir, { recursive: true, force: true });
    });

    // Wipe a whole, page-aligned PAGE in the middle of the file — a transport or
    // storage error, as a real download can suffer. Not the header: this must be
    // caught by integrity_check itself, not by the "is this SQLite?" check.
    const target = path.join(dir, 'alaya.db');
    const buf = fs.readFileSync(target);
    const pageSize = buf.readUInt16BE(16) || 4096;
    const pages = Math.floor(buf.length / pageSize);

    // Never page 0 (the schema root), and never a page that is already all
    // zeros: SQLite leaves zeroed free-space pages inside a valid file, so
    // zeroing one damages nothing and the test would assert against a database
    // that is still perfectly intact. Walk outwards from the middle to the
    // nearest page that actually holds bytes.
    const isBlank = (n: number) =>
      buf.subarray(n * pageSize, (n + 1) * pageSize).every((b) => b === 0);
    const middle = Math.max(1, Math.floor(pages / 2));
    let page = -1;
    for (let off = 0; off < pages; off += 1) {
      for (const candidate of [middle + off, middle - off]) {
        if (candidate >= 1 && candidate < pages && !isBlank(candidate)) {
          page = candidate;
          break;
        }
      }
      if (page !== -1) break;
    }
    expect(page).toBeGreaterThan(0);

    const before = Buffer.from(buf.subarray(page * pageSize, (page + 1) * pageSize));
    buf.fill(0, page * pageSize, (page + 1) * pageSize);
    fs.writeFileSync(target, buf);

    // The download carries the -wal alongside the main file. While that WAL is
    // valid, SQLite RECOVERS the page we just destroyed from it — so the
    // database is correctly found to be intact and this test could never be
    // deterministic. That is genuine recovery behaviour, not corruption: a
    // snapshot damaged in transit would not arrive with a pristine WAL that
    // silently repairs it. Drop the journalling files so the damage is real.
    // (This is what made the test order-dependent before: whether the page was
    // still in the WAL depended on when the last checkpoint ran.)
    for (const suffix of ['-wal', '-shm']) {
      fs.rmSync(path.join(dir, `alaya.db${suffix}`), { force: true });
    }
    // Prove the damage landed, so a future layout change fails here with a clear
    // message instead of silently weakening the assertion below.
    const after = fs.readFileSync(target).subarray(page * pageSize, (page + 1) * pageSize);
    expect(before.some((b) => b !== 0)).toBe(true);
    expect(after.every((b) => b === 0)).toBe(true);

    const { code, out, manifest } = runVerifier(dir);
    expect(code).not.toBe(0);
    expect(manifest.verdict).toBe('FAIL');
    expect(out).toMatch(/FAIL/);
    expect(manifest.integrity).not.toBe('ok');
  });

  it('4: a database WITHOUT the genuine product fails that specific check', () => {
    const live = liveDatabase({ withGenuine: false });
    const dir = download(live.dir, live.dbPath);
    cleanups.push(() => {
      live.close();
      fs.rmSync(live.dir, { recursive: true, force: true });
      fs.rmSync(dir, { recursive: true, force: true });
    });

    const { code, manifest } = runVerifier(dir);
    expect(code).not.toBe(0);
    const genuineCheck = manifest.checks.find((c: any) => c.check === 'genuine product present');
    expect(genuineCheck.status).toBe('FAIL');
    expect(genuineCheck.detail).toMatch(/NOT in this database/);
  });

  /**
   * A real HTTP server, not a mocked fetch: the verifier is a CHILD PROCESS, so
   * a mock in this process would never be consulted — and a test that silently
   * exercises nothing is worse than no test. This serves the two endpoints the
   * verifier calls.
   */
  async function fakeSite(liveSlugs: string[], counts: { products?: number; categories?: number; brands?: number } = {}) {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const http = require('http');
    const server = http.createServer((req: any, res: any) => {
      res.setHeader('content-type', 'application/json');
      if (String(req.url).startsWith('/api/version')) {
        res.end(
          JSON.stringify({
            sha: 'a'.repeat(40),
            products: counts.products ?? liveSlugs.length,
            content: {
              fingerprint: 'fp',
              ...(counts.categories !== undefined ? { categories: counts.categories } : {}),
              ...(counts.brands !== undefined ? { brands: counts.brands } : {}),
            },
          }),
        );
        return;
      }
      if (String(req.url).startsWith('/api/products')) {
        res.end(JSON.stringify({ products: liveSlugs.map((slug) => ({ slug })), pagination: {} }));
        return;
      }
      res.statusCode = 404;
      res.end('{}');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as any).port;
    return { url: `http://127.0.0.1:${port}`, close: () => new Promise<void>((r) => server.close(() => r())) };
  }

  it('5: --live PASSES when the snapshot matches the running site', async () => {
    const live = liveDatabase();
    const dir = download(live.dir, live.dbPath);
    cleanups.push(() => {
      live.close();
      fs.rmSync(live.dir, { recursive: true, force: true });
      fs.rmSync(dir, { recursive: true, force: true });
    });

    const site = await fakeSite(['a-live-product', GENUINE]);
    try {
      const { code, manifest } = await runVerifierAsync(dir, ['--live', site.url]);
      const check = manifest.checks.find((c: any) => c.check === 'snapshot agrees with the live site');
      expect(check.status).toBe('PASS');
      expect(check.detail).toMatch(/0 live slug\(s\) absent/);
      expect(manifest.live.liveListed).toBe(2);
      expect(code).toBe(0);
    } finally {
      await site.close();
    }
  });

  it('5b: a PASS states whether freshness was checked at all', () => {
    const live = liveDatabase();
    const dir = download(live.dir, live.dbPath);
    cleanups.push(() => {
      live.close();
      fs.rmSync(live.dir, { recursive: true, force: true });
      fs.rmSync(dir, { recursive: true, force: true });
    });

    // Without --live the copy is recoverable but its currency is unknown. The
    // verdict may stay PASS (integrity is genuinely proven) but it must not be
    // presented as if the copy had been checked against the running site.
    const { code, out, manifest } = runVerifier(dir);
    expect(code).toBe(0);
    expect(manifest.verdict).toBe('PASS');
    expect(manifest.freshness.state).toBe('not-checked');
    expect(out).toMatch(/FRESHNESS: NOT-CHECKED/);
    expect(out).toMatch(/does not prove the copy/i);
    expect(out).toMatch(/\n\s+is current/);
  });

  it('5c: --live on an unreachable site downgrades freshness to UNPROVEN, not PASS', async () => {
    const live = liveDatabase();
    const dir = download(live.dir, live.dbPath);
    cleanups.push(() => {
      live.close();
      fs.rmSync(live.dir, { recursive: true, force: true });
      fs.rmSync(dir, { recursive: true, force: true });
    });

    // Port 9 (discard) on loopback: nothing listens, so the fetch fails the way
    // an unreachable host fails.
    const { code, out, manifest } = await runVerifierAsync(dir, ['--live', 'http://127.0.0.1:9']);
    expect(manifest.verdict).toBe('PASS');
    expect(manifest.freshness.state).toBe('unproven');
    expect(out).toMatch(/FRESHNESS: UNPROVEN/);
    // Exit code is unchanged: a backup that cannot be compared is still a
    // usable backup, and the deploy chain depends on that staying 0.
    expect(code).toBe(0);
  });

  it('5d: --live on a matching site reports freshness VERIFIED', async () => {
    const live = liveDatabase();
    const dir = download(live.dir, live.dbPath);
    cleanups.push(() => {
      live.close();
      fs.rmSync(live.dir, { recursive: true, force: true });
      fs.rmSync(dir, { recursive: true, force: true });
    });

    const site = await fakeSite(['a-live-product', GENUINE]);
    try {
      const { out, manifest } = await runVerifierAsync(dir, ['--live', site.url]);
      expect(manifest.freshness.state).toBe('verified');
      expect(out).toMatch(/FRESHNESS: VERIFIED/);
      expect(out).not.toMatch(/does not prove the copy/i);
    } finally {
      await site.close();
    }
  });

  it('6: --live FAILS on a consistent-but-STALE copy (the dangerous kind)', async () => {
    const live = liveDatabase();
    const dir = download(live.dir, live.dbPath);
    cleanups.push(() => {
      live.close();
      fs.rmSync(live.dir, { recursive: true, force: true });
      fs.rmSync(dir, { recursive: true, force: true });
    });

    // The site lists a product the snapshot does not have: the copy was taken
    // before the owner's last save. integrity_check would never catch this.
    const site = await fakeSite(['a-live-product', GENUINE, 'saved-after-the-backup']);
    try {
      const { code, manifest } = await runVerifierAsync(dir, ['--live', site.url]);
      const check = manifest.checks.find((c: any) => c.check === 'snapshot agrees with the live site');
      expect(check.status).toBe('FAIL');
      expect(manifest.live.missingFromSnapshot).toContain('saved-after-the-backup');
      expect(code).not.toBe(0);
    } finally {
      await site.close();
    }
  });

  it('7: --live FAILS when a TABLE COUNT disagrees, even with identical slugs', async () => {
    const live = liveDatabase();
    const dir = download(live.dir, live.dbPath);
    cleanups.push(() => {
      live.close();
      fs.rmSync(live.dir, { recursive: true, force: true });
      fs.rmSync(dir, { recursive: true, force: true });
    });

    // Same slug set, but the live catalogue holds 999 categories while this copy
    // has fewer: a copy from a different database, or an older one.
    const site = await fakeSite(['a-live-product', GENUINE], { categories: 999 });
    try {
      const { code, manifest } = await runVerifierAsync(dir, ['--live', site.url]);
      const check = manifest.checks.find((c: any) => c.check === 'snapshot agrees with the live site');
      expect(check.status).toBe('FAIL');
      expect(check.detail).toMatch(/categories: live 999/);
      expect(manifest.live.countMismatches.length).toBeGreaterThan(0);
      expect(code).not.toBe(0);
    } finally {
      await site.close();
    }
  });
});
