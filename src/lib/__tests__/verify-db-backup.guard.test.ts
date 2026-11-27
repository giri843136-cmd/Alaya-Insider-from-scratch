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
import { execFileSync, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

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

    // Flip bytes well inside the file — a transport error, as a real download
    // can suffer. Not the header: this must be caught by integrity_check.
    const target = path.join(dir, 'alaya.db');
    const buf = fs.readFileSync(target);
    const at = Math.floor(buf.length / 2);
    for (let i = 0; i < 512 && at + i < buf.length; i++) buf[at + i] = buf[at + i] ^ 0xff;
    fs.writeFileSync(target, buf);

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
});
