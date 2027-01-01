/**
 * GUARD — the off-host copy exists, is consistent, and cannot be forgotten.
 *
 * Owner (2026-11-27), asked what Supabase was for: "nightly backup of the
 * catalogue". The database already survives deploys; this protects it from the
 * HOST. What is pinned here:
 *
 *   1. UNCONFIGURED IS SILENT — no key in the environment, no network call, and
 *      the status says so in one field.
 *   2. THE COPY IS CONSISTENT — taken with `VACUUM INTO`, not a file copy of a
 *      live database (which can capture a half-written WAL).
 *   3. IT IS SPLIT AND VERIFIABLE — parts under the provider's per-file limit,
 *      each with its size and SHA-256 in a manifest a restore can check.
 *   4. FAILURE IS RECORDED, NOT THROWN — a bad key must not break a page.
 *   5. IT KEEPS ITSELF HONEST — the last run is persisted, so a restart does not
 *      forget (and does not skip a day).
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));
jest.mock('@/lib/init', () => ({ ensureDbReady: jest.fn(() => {}) }));

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'offsite-backup-'));
process.env.DATABASE_PATH = path.join(tmpRoot, 'alaya.db');
process.env.NODE_ENV = 'test';

const calls: Array<{ url: string; method: string; bytes: number; body?: any; redirect?: string }> = [];
let failNext = false;

function makeFetch() {
  return jest.fn(async (url: any, init: any) => {
    const body = init?.body;
    const size = typeof body === 'string' ? Buffer.byteLength(body) : body?.length ?? 0;
    calls.push({ url: String(url), method: init?.method || 'GET', bytes: size, body: init?.body, redirect: init?.redirect });
    if (failNext) return new Response('nope', { status: 403 });
    if (String(url).includes('/object/list/')) return new Response(JSON.stringify([]), { status: 200 });
    return new Response(JSON.stringify({ Key: 'ok' }), { status: 200 });
  });
}

beforeAll(() => {
  const { initializeDatabase } = require('@/lib/schema');
  initializeDatabase();
});
afterAll(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));
beforeEach(() => {
  calls.length = 0;
  failNext = false;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_SECRET_KEY;
  delete process.env.SUPABASE_API_KEY;
  delete process.env.BACKUP_BUCKET;
  jest.resetModules();
  (global as any).fetch = makeFetch();
});

describe('off-site backup', () => {
  it('does nothing at all when it is not configured', async () => {
    const { runOffsiteBackupNow, offsiteBackupStatus } = await import('@/lib/offsite-backup');
    const result = await runOffsiteBackupNow();
    expect(result.skipped).toBe(true);
    expect(result.reason).toMatch(/not configured/);
    expect(calls).toHaveLength(0); // no network call, ever
    expect(offsiteBackupStatus()).toEqual(expect.objectContaining({ configured: false, bucket: null }));
  });

  it('accepts the legacy Hostinger SUPABASE_API_KEY name only for a new-format Supabase secret', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_API_KEY = 'sb_secret_test-only-credential';

    const { offsiteBackupConfig, offsiteBackupStatus } = await import('@/lib/offsite-backup');
    expect(offsiteBackupConfig()).toEqual({
      url: 'https://example.supabase.co',
      key: 'sb_secret_test-only-credential',
      bucket: 'alaya-backups',
    });
    expect(offsiteBackupStatus()).toEqual(expect.objectContaining({ configured: true, bucket: 'alaya-backups' }));
  });

  it('does not accept a public/publishable key from SUPABASE_API_KEY as a backup credential', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_API_KEY = 'sb_publishable_public-only-key';

    const { offsiteBackupConfig, offsiteBackupStatus } = await import('@/lib/offsite-backup');
    expect(offsiteBackupConfig()).toBeNull();
    expect(offsiteBackupStatus()).toEqual(expect.objectContaining({ configured: false, bucket: null }));
  });

  it('rejects non-Supabase, non-HTTPS, credentialed and path-bearing storage URLs', async () => {
    process.env.SUPABASE_SERVICE_KEY = 'test-key-not-real';
    const { offsiteBackupConfig } = await import('@/lib/offsite-backup');
    for (const url of [
      'http://127.0.0.1:8080',
      'https://127.0.0.1',
      'https://169.254.169.254/latest/meta-data/',
      'https://metadata.google.internal',
      'https://example.supabase.co.evil.example',
      'https://user:password@example.supabase.co',
      'https://example.supabase.co:8443',
      'https://example.supabase.co/storage',
      'https://example.supabase.co/?next=https://attacker.example',
      'https://[::1]',
    ]) {
      process.env.SUPABASE_URL = url;
      expect(offsiteBackupConfig()).toBeNull();
    }
    process.env.SUPABASE_URL = 'https://example.supabase.co/';
    expect(offsiteBackupConfig()?.url).toBe('https://example.supabase.co');
    process.env.BACKUP_BUCKET = '../../private';
    expect(offsiteBackupConfig()).toBeNull();
  });

  it('uploads a consistent copy in verifiable parts plus a manifest', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_KEY = 'test-key-not-real';
    const db = require('@/lib/db').default();
    db.prepare(
      `INSERT INTO products (id, name, slug, status, created_at, updated_at)
       VALUES ('b1', 'Backed up', 'backed-up', 'published', datetime('now'), datetime('now'))`,
    ).run();

    const { runOffsiteBackupNow } = await import('@/lib/offsite-backup');
    const result = await runOffsiteBackupNow();

    expect(result.ok).toBe(true);
    expect(result.parts).toBeGreaterThanOrEqual(1);
    expect(result.products).toBe(1);
    expect(result.bytes).toBeGreaterThan(0);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((call) => call.redirect === 'error')).toBe(true);

    const putUrls = calls.filter((c) => c.method === 'PUT').map((c) => c.url);
    expect(putUrls.every((u) => u.includes('/storage/v1/object/alaya-backups/db/'))).toBe(true);
    expect(putUrls.some((u) => u.endsWith('manifest.json'))).toBe(true);
    const seedCalls = calls.filter((c) => c.method === 'PUT' && c.url.includes('catalogue-seed.json.gz'));
    expect(seedCalls.length).toBeGreaterThan(0);
    const seedBytes = Buffer.concat(seedCalls.map((c) => Buffer.from(c.body)));
    const seed = JSON.parse(require('zlib').gunzipSync(seedBytes).toString('utf8'));
    expect(JSON.stringify(seed)).toContain('backed-up');

    // The manifest is the restore contract: every part, its size, its checksum.
    const manifestCall = calls.find((c) => c.method === 'PUT' && c.url.endsWith('manifest.json'))!;
    const manifest = JSON.parse(String(manifestCall.body));
    expect(manifest.format).toBe(1);
    expect(manifest.products).toBe(1);
    expect(manifest.parts.length).toBe(result.parts);
    for (const part of manifest.parts) {
      expect(part.name).toMatch(/catalogue\.db\.gz\.part-\d\d$/);
      expect(part.bytes).toBeGreaterThan(0);
      expect(part.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(manifest.restore).toMatch(/alaya-data/);
    expect(manifest.seed_parts.map((p: any) => p.sha256)).toEqual(
      seedCalls.map((c) => require('crypto').createHash('sha256').update(Buffer.from(c.body)).digest('hex')));
    expect(manifest.seed_parts.reduce((n: number, p: any) => n + p.bytes, 0)).toBe(seedBytes.length);
  });

  it('describes the archived copy, so writes during the upload cannot make the manifest wrong', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_KEY = 'test-key-not-real';
    const db = require('@/lib/db').default();
    db.prepare(
      `INSERT INTO products (id, name, slug, status, created_at, updated_at)
       VALUES ('b-stable', 'Stable at snapshot', 'stable-at-snapshot', 'published', datetime('now'), datetime('now'))`,
    ).run();
    const productsAtSnapshot = Number(
      (db.prepare('SELECT COUNT(*) AS n FROM products').get() as { n: number }).n,
    );

    // The site keeps taking writes while a large catalogue uploads. Simulate a
    // save landing mid-upload: previously the manifest was built from the LIVE
    // database after the parts were uploaded, so it described a catalogue that
    // no longer matched the archived bytes and every such backup failed
    // verification forever.
    const baseFetch = makeFetch();
    let inserted = false;
    (global as any).fetch = jest.fn(async (url: any, init: any) => {
      if (!inserted && init?.method === 'PUT') {
        inserted = true;
        db.prepare(
          `INSERT INTO products (id, name, slug, status, created_at, updated_at)
           VALUES ('b-during-upload', 'Saved mid-upload', 'saved-mid-upload', 'published', datetime('now'), datetime('now'))`,
        ).run();
      }
      return baseFetch(url, init);
    });

    const { runOffsiteBackupNow } = await import('@/lib/offsite-backup');
    const result = await runOffsiteBackupNow();
    expect(result.ok).toBe(true);
    expect(inserted).toBe(true); // the write really did land mid-upload

    const manifestCall = calls.find((c) => c.method === 'PUT' && c.url.endsWith('manifest.json'))!;
    const manifest = JSON.parse(String(manifestCall.body));
    // The manifest must describe the snapshot, not the drifted live database.
    expect(manifest.products).toBe(productsAtSnapshot);
    expect(manifest.counts.products).toBe(productsAtSnapshot);
    expect(result.products).toBe(productsAtSnapshot);

    // And it must agree with the bytes actually archived, which is what a
    // restore compares against: reconstruct the file from its parts and count.
    const partCalls = calls.filter((c) => c.method === 'PUT' && /\.part-\d\d$/.test(c.url));
    const archived = Buffer.concat(partCalls.map((c) => Buffer.from(c.body)));
    const restoredPath = path.join(tmpRoot, 'restored-from-parts.db');
    fs.writeFileSync(restoredPath, require('zlib').gunzipSync(archived));
    const restored = new (require('better-sqlite3'))(restoredPath, { readonly: true });
    try {
      expect(Number((restored.prepare('SELECT COUNT(*) AS n FROM products').get() as any).n))
        .toBe(manifest.counts.products);
      expect(String(restored.pragma('integrity_check', { simple: true }))).toBe('ok');
    } finally {
      restored.close();
    }
    expect(manifest.parts.every((p: any) => p.sha256.match(/^[0-9a-f]{64}$/))).toBe(true);
  });


  it('produces a manifest that a restore actually verifies, with a write landing mid-upload', async () => {
    // The rehearsal for the whole production failure: upload through the real
    // uploader while the site takes a write, then hand the exact uploaded bytes
    // to the real restore verifier and require a pass. This is what a scheduled
    // repair will do on the host after the redeploy.
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SECRET_KEY = 'sb_secret_test-e2e';
    process.env.BACKUP_BUCKET = 'alaya-backups';

    const db = require('@/lib/db').default();
    db.prepare(
      `INSERT INTO products (id, name, slug, status, created_at, updated_at)
       VALUES ('e2e-stable', 'Present at snapshot', 'e2e-stable', 'published', datetime('now'), datetime('now'))`,
    ).run();

    // A fake Supabase that REMEMBERS what was uploaded, so the verifier reads
    // back the real objects instead of a canned fixture.
    const store = new Map<string, Buffer>();
    let wroteMidUpload = false;
    const realFetch = jest.fn(async (input: any, init: any = {}) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      if (url.includes('/storage/v1/object/list/')) {
        const folders = [...new Set(
          [...store.keys()]
            .map((name) => name.replace(/^db\//, '').replace(/\/.*$/, ''))
            .map((folder) => folder),
        )];
        return new Response(JSON.stringify(folders.map((name) => ({ name }))), { status: 200 });
      }
      const marker = '/storage/v1/object/alaya-backups/';
      const at = url.indexOf(marker);
      const name = at >= 0 ? url.slice(at + marker.length) : '';
      if (method === 'PUT') {
        const body = Buffer.isBuffer(init.body) ? init.body : Buffer.from(String(init.body));
        store.set(name, body);
        // A shopper saves something while the parts are uploading.
        if (!wroteMidUpload && /\.part-\d\d$/.test(name)) {
          wroteMidUpload = true;
          db.prepare(
            `INSERT INTO products (id, name, slug, status, created_at, updated_at)
             VALUES ('e2e-during-upload', 'Saved mid-upload', 'e2e-during-upload', 'published', datetime('now'), datetime('now'))`,
          ).run();
        }
        return new Response(JSON.stringify({ Key: 'ok' }), { status: 200 });
      }
      if (method === 'HEAD') return new Response(null, { status: 200 });
      const body = store.get(name);
      if (!body) return new Response('not found', { status: 404 });
      return new Response(body, { status: 200 });
    });
    (global as any).fetch = realFetch;

    const { runOffsiteBackupNow } = await import('@/lib/offsite-backup');
    const uploaded = await runOffsiteBackupNow();
    expect(uploaded.ok).toBe(true);
    expect(wroteMidUpload).toBe(true);

    // Now restore-verify those exact objects, the way the host does.
    const { verifyLatestBackup } = await import('@/lib/backup-verify');
    const report = await verifyLatestBackup({
      fetchImpl: realFetch as any,
      record: false,
      lease: false,
    });

    expect(report.ok).toBe(true);
    expect(report.compared.counts).toBe('ok');
    expect(report.compared.products).toBe('ok');
    expect(report.mismatches).toBeUndefined();
    expect(String(report.checks.integrity)).toBe('ok');
    expect(String(report.checks.foreignKeys)).toBe('ok');
    expect(report.backup.manifest).toBe(uploaded.manifest);
  });

  it('uses a unique same-day folder for each backup so a failed retry cannot overwrite a verified copy', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_KEY = 'test-key-not-real';
    const { runOffsiteBackupNow } = await import('@/lib/offsite-backup');

    const first = await runOffsiteBackupNow();
    const second = await runOffsiteBackupNow();

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    const manifests = calls.filter((call) => call.method === 'PUT' && call.url.endsWith('/manifest.json'));
    expect(manifests).toHaveLength(2);
    const folders = manifests.map((call) => {
      const match = /\/(db\/\d{4}-\d{2}-\d{2}T\d{6}-[a-f0-9]{8})\/manifest\.json$/.exec(call.url);
      return match?.[1];
    });
    expect(folders[0]).toBeTruthy();
    expect(folders[1]).toBeTruthy();
    expect(folders[0]).not.toBe(folders[1]);
  });

  it('records a failure instead of throwing, so a bad key cannot break the site', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_KEY = 'wrong';
    failNext = true;

    const { runOffsiteBackupNow, offsiteBackupStatus } = await import('@/lib/offsite-backup');
    const result = await runOffsiteBackupNow();
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/403|failed/);

    const status = offsiteBackupStatus();
    expect(status.lastRun?.ok).toBe(false);
    expect(status.lastRun?.reason).toBeTruthy();
  });

  it('remembers the last run, so a restart neither forgets nor skips a day', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_KEY = 'test-key-not-real';
    const { runOffsiteBackupNow, offsiteBackupStatus } = await import('@/lib/offsite-backup');
    const result = await runOffsiteBackupNow();

    // A fresh module instance reads the persisted row, exactly like a restart.
    jest.resetModules();
    const fresh = await import('@/lib/offsite-backup');
    const status = fresh.offsiteBackupStatus();
    expect(status.lastRun?.ok).toBe(true);
    expect(status.lastRun?.at).toBeTruthy();
    expect(status.lastRun?.manifest).toBe(result.manifest);
  });

  it('never writes the key anywhere a visitor or a log could read it', () => {
    const src = fs.readFileSync('src/lib/offsite-backup.ts', 'utf8');
    expect(src).not.toMatch(/console\.(log|error)\(/); // no key, no partial key, no debug lines
    const route = fs.readFileSync('src/app/api/admin/backup/route.ts', 'utf8');
    expect(route).not.toContain('SUPABASE_SERVICE_KEY');
  });

  it('verifies the existing backup at startup even when the daily upload is not due', async () => {
    const verifyLatestBackup = jest.fn().mockResolvedValue({ ok: true });
    const createBackup = jest.fn().mockResolvedValue({ ok: true });
    const { ensureBackupVerifiedBeforeSchedule } = await import('@/lib/offsite-backup');

    const attempted = await ensureBackupVerifiedBeforeSchedule({
      verificationStatus: () => ({ verified: false }),
      verifyLatestBackup,
      createBackup,
    });

    expect(verifyLatestBackup).toHaveBeenCalledTimes(1);
    expect(createBackup).not.toHaveBeenCalled();
    expect(attempted).toBe(false);
  });

  it('repairs an unverified snapshot when the live catalogue has since gained products', async () => {
    const verifyLatestBackup = jest.fn().mockResolvedValue({ ok: false, reason: 'bad restore' });
    const createBackup = jest.fn().mockResolvedValue({ ok: true });
    const { ensureBackupVerifiedBeforeSchedule } = await import('@/lib/offsite-backup');

    const attempted = await ensureBackupVerifiedBeforeSchedule({
      verificationStatus: () => ({ verified: false }),
      currentProducts: 1,
      lastRunProducts: 0,
      verifyLatestBackup,
      createBackup,
    });

    expect(createBackup).toHaveBeenCalledTimes(1);
    expect(verifyLatestBackup).not.toHaveBeenCalled();
    expect(attempted).toBe(true);
  });

  it('creates one replacement when legacy backup metadata has no product count and verification fails', async () => {
    const verifyLatestBackup = jest.fn().mockResolvedValue({ ok: false, reason: 'restore verification failed' });
    const createBackup = jest.fn().mockResolvedValue({ ok: true });
    const { ensureBackupVerifiedBeforeSchedule } = await import('@/lib/offsite-backup');

    const attempted = await ensureBackupVerifiedBeforeSchedule({
      verificationStatus: () => ({ verified: false }),
      currentProducts: 1,
      verifyLatestBackup,
      createBackup,
    });

    expect(verifyLatestBackup).toHaveBeenCalledTimes(1);
    expect(createBackup).toHaveBeenCalledTimes(1);
    expect(attempted).toBe(true);
  });

  it('does not repeat a successful verification or race a skipped concurrent verification', async () => {
    const verifyLatestBackup = jest.fn().mockResolvedValue({ ok: false, skipped: true });
    const createBackup = jest.fn().mockResolvedValue({ ok: true });
    const { ensureBackupVerifiedBeforeSchedule } = await import('@/lib/offsite-backup');

    const alreadyVerified = await ensureBackupVerifiedBeforeSchedule({
      verificationStatus: () => ({ verified: true, backup: 'db/2026-11-27/manifest.json' }),
      latestBackupManifest: 'db/2026-11-27/manifest.json',
      verifyLatestBackup,
      createBackup,
    });
    expect(alreadyVerified).toBe(false);
    expect(verifyLatestBackup).not.toHaveBeenCalled();

    const concurrent = await ensureBackupVerifiedBeforeSchedule({
      verificationStatus: () => ({ verified: false }),
      verifyLatestBackup,
      createBackup,
    });
    expect(concurrent).toBe(false);
    expect(createBackup).not.toHaveBeenCalled();
  });

  it('re-verifies when a newer backup exists than the one previously verified', async () => {
    const verifyLatestBackup = jest.fn().mockResolvedValue({ ok: false, skipped: true });
    const createBackup = jest.fn().mockResolvedValue({ ok: true });
    const { ensureBackupVerifiedBeforeSchedule } = await import('@/lib/offsite-backup');

    const attempted = await ensureBackupVerifiedBeforeSchedule({
      verificationStatus: () => ({ verified: true, backup: 'db/2026-11-27T184200-a1b2c3d4/manifest.json' }),
      latestBackupManifest: 'db/2026-11-28T072257-b2c3d4e5/manifest.json',
      currentProducts: 1,
      lastRunProducts: 1,
      verifyLatestBackup,
      createBackup,
    });

    expect(attempted).toBe(false);
    expect(verifyLatestBackup).toHaveBeenCalledTimes(1);
    expect(createBackup).not.toHaveBeenCalled();
  });

  it('does not create repeated bad backups when a recent upload fails verification', async () => {
    const verifyLatestBackup = jest.fn().mockResolvedValue({ ok: false, reason: 'restored catalogue has no active products' });
    const createBackup = jest.fn().mockResolvedValue({ ok: true });
    const { ensureBackupVerifiedBeforeSchedule } = await import('@/lib/offsite-backup');

    const attempted = await ensureBackupVerifiedBeforeSchedule({
      verificationStatus: () => ({ verified: false }),
      latestBackupManifest: 'db/2026-11-28T072257-b2c3d4e5/manifest.json',
      currentProducts: 1,
      lastRunProducts: 1,
      verifyLatestBackup,
      createBackup,
    });

    expect(attempted).toBe(false);
    expect(verifyLatestBackup).toHaveBeenCalledTimes(1);
    expect(createBackup).not.toHaveBeenCalled();
  });

  it('replaces an archive whose own manifest contradicts its restored bytes, once', async () => {
    // A corrupt record can never pass by re-verifying, so refusing to replace it
    // would block every future deployment forever. Replace it once.
    const verifyLatestBackup = jest.fn().mockResolvedValue({
      ok: false,
      compared: { counts: 'mismatch', products: 'ok' },
      reason: 'verification checks failed',
    });
    const createBackup = jest.fn().mockResolvedValue({ ok: true });
    const { ensureBackupVerifiedBeforeSchedule } = await import('@/lib/offsite-backup');

    const attempted = await ensureBackupVerifiedBeforeSchedule({
      verificationStatus: () => ({ verified: false }),
      latestBackupManifest: 'db/2026-12-11T103114-edeac61d/manifest.json',
      currentProducts: 57636,
      lastRunProducts: 57636,
      verifyLatestBackup,
      createBackup,
    });
    expect(attempted).toBe(true);
    expect(createBackup).toHaveBeenCalledTimes(1);

    // One replacement per process: a host that somehow keeps writing bad
    // records must not upload on every boot.
    const again = await ensureBackupVerifiedBeforeSchedule({
      verificationStatus: () => ({ verified: false }),
      latestBackupManifest: 'db/2026-12-11T103114-edeac61d/manifest.json',
      currentProducts: 57636,
      lastRunProducts: 57636,
      verifyLatestBackup,
      createBackup,
    });
    expect(again).toBe(false);
    expect(createBackup).toHaveBeenCalledTimes(1);
  });

  it('does not replace an archive that merely has no active products', async () => {
    // 'mismatch' means the record is corrupt; a restore that finds no products
    // is re-checked, never silently overwritten on every boot.
    const verifyLatestBackup = jest.fn().mockResolvedValue({
      ok: false,
      compared: { counts: 'ok', products: 'ok' },
      reason: 'the restored catalogue has no active products',
    });
    const createBackup = jest.fn().mockResolvedValue({ ok: true });
    const { ensureBackupVerifiedBeforeSchedule } = await import('@/lib/offsite-backup');
    const attempted = await ensureBackupVerifiedBeforeSchedule({
      verificationStatus: () => ({ verified: false }),
      latestBackupManifest: 'db/2026-12-11T103114-edeac61d/manifest.json',
      currentProducts: 57636,
      lastRunProducts: 57636,
      verifyLatestBackup,
      createBackup,
    });
    expect(attempted).toBe(false);
    expect(createBackup).not.toHaveBeenCalled();
  });

  it('creates a fresh backup when the active catalogue count differs from the last upload', async () => {
    const verifyLatestBackup = jest.fn().mockResolvedValue({ ok: false, reason: 'snapshot product count differs' });
    const createBackup = jest.fn().mockResolvedValue({ ok: true });
    const { ensureBackupVerifiedBeforeSchedule } = await import('@/lib/offsite-backup');

    const latest = 'db/2026-11-28T072257-b2c3d4e5/manifest.json';
    const attempted = await ensureBackupVerifiedBeforeSchedule({
      verificationStatus: () => ({ verified: true, backup: latest }),
      latestBackupManifest: latest,
      currentProducts: 1,
      lastRunProducts: 0,
      verifyLatestBackup,
      createBackup,
    });

    expect(attempted).toBe(true);
    expect(verifyLatestBackup).not.toHaveBeenCalled();
    expect(createBackup).toHaveBeenCalledTimes(1);
  });

  it('starts the restore-verification pass immediately when the app boots', async () => {
    require('@/lib/db').default().prepare("DELETE FROM site_settings WHERE key='offsite_backup_last'").run();
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_KEY = 'test-key-not-real';
    const verifyLatestBackup = jest.fn().mockResolvedValue({ ok: true });
    jest.resetModules();
    jest.doMock('../backup-verify', () => ({
      verificationStatus: () => ({ verified: false }),
      verifyLatestBackup,
    }));

    const { startOffsiteBackupSchedule, stopOffsiteBackupSchedule } = await import('@/lib/offsite-backup');
    startOffsiteBackupSchedule();
    // Allow the dynamic verifier import and its first async continuation to run.
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(verifyLatestBackup).toHaveBeenCalledTimes(1);
    stopOffsiteBackupSchedule();
    jest.dontMock('../backup-verify');
  });

  it('backs off a recent failed upload instead of multiplying partial backups at boot', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_KEY = 'test-key-not-real';
    const db = require('@/lib/db').default();
    db.prepare("INSERT INTO site_settings(key,value,group_name) VALUES ('offsite_backup_last',?,'maintenance') ON CONFLICT(key) DO UPDATE SET value=excluded.value")
      .run(JSON.stringify({at:new Date().toISOString(), ok:false, reason:'upload failed: 402'}));
    const verifyLatestBackup = jest.fn().mockResolvedValue({ok:false});
    jest.resetModules();
    jest.doMock('../backup-verify',()=>({verificationStatus:()=>({verified:false}),verifyLatestBackup}));
    const {startOffsiteBackupSchedule,stopOffsiteBackupSchedule}=await import('@/lib/offsite-backup');
    try {
      startOffsiteBackupSchedule();
      await new Promise<void>(resolve=>setImmediate(resolve));
      expect(verifyLatestBackup).not.toHaveBeenCalled();
      expect(calls).toHaveLength(0);
    } finally {
      stopOffsiteBackupSchedule();
      jest.dontMock('../backup-verify');
      db.prepare("DELETE FROM site_settings WHERE key='offsite_backup_last'").run();
    }
  });

  it('is scheduled from the boot path, with no button required', () => {
    const init = fs.readFileSync('src/lib/init.ts', 'utf8');
    expect(init).toContain('startOffsiteBackupSchedule()');
    const lib = fs.readFileSync('src/lib/offsite-backup.ts', 'utf8');
    expect(lib).toContain('setInterval');
    expect(lib).toContain('Date.now() - Date.parse(last.at) >= DAY_MS');
  });
});
