/**
 * BACKUP VERIFICATION — prove the backup can be restored, don't assume it.
 *
 * "A backup nobody has restored is a hypothesis." The uploader already records
 * each part's sha256; this module closes the loop by DOWNLOADING what it
 * uploaded, checking every byte, decompressing, restoring into an isolated
 * SQLite file, and running the checks that matter — then recording the answer.
 *
 * FORMAT COMPATIBILITY
 *   db/<YYYY-MM-DD>T<HHMMSS>-<random>/manifest.json  new immutable run folder
 *   db/<YYYY-MM-DD>T<HHMMSS>-<random>/catalogue.db.gz.part-NN
 *   db/<YYYY-MM-DD>T<HHMMSS>-<random>/catalogue-seed.json
 *   Legacy db/<YYYY-MM-DD>/... folders remain readable.
 *   Every manifest remains format 1 with parts:[{name,bytes,sha256}].
 *
 * SAFETY RULES, all enforced here:
 *   • Only the configured private bucket; every object name is validated against
 *     a strict pattern and must start with the manifest's own dated prefix, so a
 *     crafted manifest cannot reach another bucket or path (`..` is impossible).
 *   • Bounded: part count, per-part bytes, total compressed and decompressed
 *     sizes, and a wall-clock timeout. A hostile manifest is refused, not obeyed.
 *   • Restores into a fresh 0700 temp dir with a 0600 database file; the live
 *     database is never opened for writing, never replaced, never migrated.
 *   • One verification at a time, process-wide and cross-process (lease row).
 *   • The public status carries counts and verdicts only — no paths, no rows.
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';

import { getDb } from './db';
import { offsiteBackupConfig, supabaseAuthHeaders } from './offsite-backup';

const SETTINGS_KEY = 'backup_verification';

export const MAX_PARTS = 64;
export const MAX_PART_BYTES = 64 * 1024 * 1024;
export const MAX_GZIP_BYTES = 2 * 1024 * 1024 * 1024;
export const MAX_DB_BYTES = 4 * 1024 * 1024 * 1024;
export const VERIFY_TIMEOUT_MS = 120_000;
const LEASE_KEY = 'backup_verification_lease';
const LEASE_MS = 10 * 60 * 1000;

const BACKUP_FOLDER_RE = /^\d{4}-\d{2}-\d{2}(?:T\d{6}-[a-f0-9]{8})?$/;
const MANIFEST_RE = /^db\/(\d{4}-\d{2}-\d{2}(?:T\d{6}-[a-f0-9]{8})?)\/manifest\.json$/;
const PART_RE = /^db\/(\d{4}-\d{2}-\d{2}(?:T\d{6}-[a-f0-9]{8})?)\/catalogue\.db\.gz\.part-(\d{2})$/;

export interface BackupManifest {
  format: number;
  created_at?: string;
  products?: number;
  database_bytes?: number;
  gzip_bytes?: number;
  parts: { name: string; bytes: number; sha256: string }[];
  /**
   * Where the catalogue SNAPSHOT landed, when it was too large for one object.
   * Absent in manifests written before the 413 fix, and absent when the snapshot
   * fit in a single object — both read as the historical
   * `catalogue-seed.json`, which the uploader still writes under that name.
   * Deliberately NOT validated: an unknown field in a newer manifest must not
   * make an older verifier reject a backup it could otherwise restore.
   */
  seed_parts?: { name: string; bytes: number; sha256: string }[];
}

export interface VerifyReport {
  ok: boolean;
  at: string;
  backup?: { manifest: string; createdAt: string | null; parts: number; gzipBytes: number; dbBytes: number };
  checks?: {
    manifest: 'ok';
    parts: 'ok';
    gzip: 'ok';
    integrity: string;
    foreignKeys: string;
    tables: number;
    counts: Record<string, number>;
    hasLiveProducts: boolean;
    tombstones: number;
  };
  /** Which manifest-vs-restored comparisons were possible. */
  compared?: { counts: 'ok' | 'mismatch' | 'unavailable'; products: 'ok' | 'mismatch' | 'unavailable' };
  mismatches?: string[];
  reason?: string;
  skipped?: boolean;
  durationMs?: number;
}

type FetchImpl = typeof fetch;

function nowIso(): string {
  return new Date().toISOString();
}

/** Strict: 64 hex characters, nothing else. */
function isSha256(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

export function validateManifest(raw: unknown): { ok: true; manifest: BackupManifest; prefix: string } | { ok: false; reason: string } {
  const m = raw as BackupManifest;
  if (!m || typeof m !== 'object') return { ok: false, reason: 'manifest is not an object' };
  if (m.format !== 1) return { ok: false, reason: 'unsupported manifest format' };
  if (!Array.isArray(m.parts) || m.parts.length === 0) return { ok: false, reason: 'manifest lists no parts' };
  if (m.parts.length > MAX_PARTS) return { ok: false, reason: 'manifest lists too many parts' };

  let prefix: string | null = null;
  let sequence = 0;
  for (const part of m.parts) {
    const match = typeof part?.name === 'string' ? PART_RE.exec(part.name) : null;
    if (!match) return { ok: false, reason: 'part name is not a backup part path' };
    const [, folder, index] = match;
    const n = Number(index);
    if (prefix === null) prefix = `db/${folder}`;
    if (`db/${folder}` !== prefix) return { ok: false, reason: 'parts come from different backups' };
    if (n !== ++sequence) return { ok: false, reason: 'parts are not a gap-free sequence' };
    if (!Number.isFinite(part.bytes) || part.bytes <= 0 || part.bytes > MAX_PART_BYTES) {
      return { ok: false, reason: 'part size out of bounds' };
    }
    if (!isSha256(part.sha256)) return { ok: false, reason: 'part has no valid sha256' };
  }

  const total = m.parts.reduce((sum, p) => sum + p.bytes, 0);
  if (total > MAX_GZIP_BYTES) return { ok: false, reason: 'archive exceeds the compressed size limit' };
  if (Number.isFinite(m.gzip_bytes) && m.gzip_bytes !== total) return { ok: false, reason: 'manifest gzip_bytes disagrees with its parts' };
  if (Number.isFinite(m.database_bytes) && (m.database_bytes as number) > MAX_DB_BYTES) {
    return { ok: false, reason: 'declared database size exceeds the limit' };
  }
  return { ok: true, manifest: m, prefix: prefix as string };
}

async function get(url: string, headers: Record<string, string>, fetchImpl: FetchImpl, signal: AbortSignal): Promise<Buffer> {
  const response = await fetchImpl(url, { method: 'GET', headers, signal, redirect: 'error' });
  if (!response.ok) throw new Error(`download failed (${response.status})`);
  return Buffer.from(await response.arrayBuffer());
}

/** Newest manifest by dated prefix — no clock assumptions, the bucket decides. */
async function latestManifestName(
  url: string,
  bucket: string,
  headers: Record<string, string>,
  fetchImpl: FetchImpl,
  signal: AbortSignal,
): Promise<string> {
  const response = await fetchImpl(`${url}/storage/v1/object/list/${bucket}`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefix: 'db/', limit: 100, sortBy: { column: 'name', order: 'desc' } }),
    signal,
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`listing failed (${response.status})`);
  const entries = (await response.json()) as { name?: string }[];
  const folders = entries
    .map((e) => (typeof e?.name === 'string' ? e.name.replace(/\/$/, '') : ''))
    .filter((name) => BACKUP_FOLDER_RE.test(name))
    .sort()
    .reverse();
  if (!folders.length) throw new Error('no dated backup folder exists');
  // New runs have immutable timestamped folders; legacy daily folders remain
  // readable. Sort newest-first and stop at the first complete manifest.
  for (const folder of folders.slice(0, 100)) {
    const name = `db/${folder}/manifest.json`;
    if (!MANIFEST_RE.test(name)) continue;
    const head = await fetchImpl(`${url}/storage/v1/object/${bucket}/${name}`, { method: 'HEAD', headers, signal, redirect: 'error' });
    if (head.ok) return name;
  }
  throw new Error('no manifest found in the most recent backup folders');
}

export const BACKUP_VERIFY_LEASE_MS = 10 * 60 * 1000;

type BackupLeaseDb = {
  exec(sql: string): unknown;
  prepare(sql: string): { get: (...params: unknown[]) => unknown; run: (...params: unknown[]) => unknown };
};

/**
 * Build a cross-worker lease backed by one atomic conditional upsert.
 *
 * The returned owner token ensures a verifier that outlived its lease cannot
 * release a newer worker's lease when it eventually exits.
 */
export function createBackupVerificationLease(
  db: BackupLeaseDb,
  clock: () => number = Date.now,
  tokenFactory: () => string = () => crypto.randomUUID(),
): { acquire: () => string | null; release: (token: string) => void } {
  db.exec(`
    CREATE TABLE IF NOT EXISTS backup_verification_leases (
      singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
      lease_token TEXT NOT NULL,
      lease_until BIGINT NOT NULL
    )
  `);

  const acquireStatement = db.prepare(`
    INSERT INTO backup_verification_leases (singleton, lease_token, lease_until)
    VALUES (1, ?, ?)
    ON CONFLICT(singleton) DO UPDATE SET
      lease_token = excluded.lease_token,
      lease_until = excluded.lease_until
    WHERE backup_verification_leases.lease_until <= ?
    RETURNING lease_token
  `);
  const releaseStatement = db.prepare(
    'DELETE FROM backup_verification_leases WHERE singleton = 1 AND lease_token = ?',
  );

  return {
    acquire() {
      try {
        const now = clock();
        const token = tokenFactory();
        const row = acquireStatement.get(token, now + BACKUP_VERIFY_LEASE_MS, now) as
          | { lease_token?: string }
          | undefined;
        return row?.lease_token === token ? token : null;
      } catch {
        // If the shared lease cannot be acquired, do not run two restore tests.
        return null;
      }
    },
    release(token: string) {
      try {
        releaseStatement.run(token);
      } catch {
        /* the lease expires on its own */
      }
    },
  };
}

let backupLeaseDatabase: BackupLeaseDb | null = null;
let backupLease: ReturnType<typeof createBackupVerificationLease> | null = null;

function leaseForCurrentDatabase(): ReturnType<typeof createBackupVerificationLease> {
  const db = getDb() as unknown as BackupLeaseDb;
  if (db !== backupLeaseDatabase || !backupLease) {
    backupLeaseDatabase = db;
    backupLease = createBackupVerificationLease(db);
  }
  return backupLease;
}

function takeLease(): string | null {
  try {
    return leaseForCurrentDatabase().acquire();
  } catch {
    return null; // no lease, no verification: better silent than concurrent
  }
}

function releaseLease(token: string): void {
  try {
    leaseForCurrentDatabase().release(token);
  } catch {
    /* the lease expires on its own */
  }
}

export function recordVerification(report: VerifyReport): void {
  try {
    getDb()
      .prepare('INSERT INTO site_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(SETTINGS_KEY, JSON.stringify(report));
  } catch {
    /* recording is best-effort; the caller still gets the report */
  }
}

export function verificationStatus(): {
  verified: boolean;
  at: string | null;
  backup: string | null;
  reason?: string;
  /** Which table/check disagreed with the manifest — absent when it passed. */
  mismatches?: string[];
} {
  try {
    const row = getDb().prepare('SELECT value FROM site_settings WHERE key = ?').get(SETTINGS_KEY) as { value?: string } | undefined;
    if (!row?.value) return { verified: false, at: null, backup: null };
    const parsed = JSON.parse(row.value) as VerifyReport;
    /**
     * Sanitised by construction: table names and counts only, never a row.
     *
     * `mismatches` is included because without it the API said only
     * "verification checks failed" — which is unactionable. On production
     * 2026-12-09 that sentence was backed by a real drift (the live database
     * held more rows than the manifest that had been uploaded hours earlier),
     * and there was no way to see which table had moved.
     */
    return {
      verified: parsed.ok === true,
      at: parsed.at || null,
      backup: parsed.backup?.manifest || null,
      reason: parsed.ok === false ? String(parsed.reason || 'verification failed').slice(0, 200) : undefined,
      mismatches: parsed.ok === false && Array.isArray(parsed.mismatches)
        ? parsed.mismatches.slice(0, 10).map((m) => String(m).slice(0, 200))
        : undefined,
    };
  } catch {
    return { verified: false, at: null, backup: null };
  }
}

/**
 * Download the newest backup, restore it in isolation, and report.
 * Never touches the production database; never throws.
 */
export async function verifyLatestBackup(opts: { fetchImpl?: FetchImpl; record?: boolean; lease?: boolean } = {}): Promise<VerifyReport> {
  const started = Date.now();
  const at = nowIso();
  const fetchImpl = opts.fetchImpl ?? fetch;
  const record = opts.record !== false;

  const config = offsiteBackupConfig();
  if (!config) {
    return { ok: false, skipped: true, at, reason: 'not configured: set SUPABASE_URL and SUPABASE_SERVICE_KEY' };
  }
  let leaseToken: string | null = null;
  if (opts.lease !== false) {
    leaseToken = takeLease();
    if (!leaseToken) {
      return { ok: false, skipped: true, at, reason: 'another verification is already running' };
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), VERIFY_TIMEOUT_MS);
  let dir: string | null = null;

  const finish = (report: VerifyReport): VerifyReport => {
    const withTime = { ...report, durationMs: Date.now() - started };
    if (record) recordVerification(withTime);
    return withTime;
  };

  try {
    const headers = supabaseAuthHeaders(config.key);
    const manifestName = await latestManifestName(config.url, config.bucket, headers, fetchImpl, controller.signal);
    const prefix = manifestName.replace(/\/manifest\.json$/, '');

    const manifestBytes = await get(`${config.url}/storage/v1/object/${config.bucket}/${manifestName}`, headers, fetchImpl, controller.signal);
    let parsed: unknown;
    try {
      parsed = JSON.parse(manifestBytes.toString('utf8'));
    } catch {
      return finish({ ok: false, at, reason: 'manifest is not valid JSON' });
    }
    const validated = validateManifest(parsed);
    if (!validated.ok) return finish({ ok: false, at, reason: validated.reason });
    const manifest = validated.manifest;

    // Every part must live under the manifest's own prefix: a manifest cannot
    // point at another backup, another bucket, or a traversed path.
    if (!manifest.parts.every((p) => p.name.startsWith(`${prefix}/`))) {
      return finish({ ok: false, at, reason: 'a part lies outside the manifest prefix' });
    }

    const chunks: Buffer[] = [];
    for (const part of manifest.parts) {
      const bytes = await get(
        `${config.url}/storage/v1/object/${config.bucket}/${part.name}`,
        headers,
        fetchImpl,
        controller.signal,
      );
      if (bytes.length !== part.bytes) {
        return finish({ ok: false, at, reason: `part ${part.name} is ${bytes.length} bytes, manifest says ${part.bytes}` });
      }
      const digest = crypto.createHash('sha256').update(bytes).digest('hex');
      if (digest !== part.sha256) {
        return finish({ ok: false, at, reason: `sha256 mismatch on ${part.name}` });
      }
      chunks.push(bytes);
    }
    const gz = Buffer.concat(chunks);
    if (gz.length !== manifest.parts.reduce((s, p) => s + p.bytes, 0)) {
      return finish({ ok: false, at, reason: 'reassembled archive length is wrong' });
    }
    if (gz.length < 2 || gz[0] !== 0x1f || gz[1] !== 0x8b) {
      return finish({ ok: false, at, reason: 'archive is not gzip (bad magic bytes)' });
    }

    let dbBytes: Buffer;
    try {
      dbBytes = zlib.gunzipSync(gz, { maxOutputLength: MAX_DB_BYTES });
    } catch (err) {
      return finish({ ok: false, at, reason: `gzip failed: ${(err as Error).message.slice(0, 120)}` });
    }
    if (Number.isFinite(manifest.database_bytes) && manifest.database_bytes !== dbBytes.length) {
      return finish({
        ok: false,
        at,
        reason: `restored ${dbBytes.length} bytes, manifest says ${manifest.database_bytes}`,
      });
    }

    // ── Isolated restoration ────────────────────────────────────────────────
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-restore-'));
    fs.chmodSync(dir, 0o700);
    const dbFile = path.join(dir, 'restore.db');
    fs.writeFileSync(dbFile, dbBytes, { mode: 0o600 });

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Database = require('better-sqlite3');
    const restored = new Database(dbFile, { readonly: true, fileMustExist: true });
    let integrity = '';
    let foreignKeys = '';
    let counts: Record<string, number> = {};
    let tables: string[] = [];
    let activeProducts = 0;
    let hasLiveProducts = false;
    let tombstones = 0;
    try {
      integrity = String(restored.pragma('integrity_check', { simple: true }));
      const fk = restored.pragma('foreign_key_check') as unknown[];
      foreignKeys = Array.isArray(fk) && fk.length === 0 ? 'ok' : `${Array.isArray(fk) ? fk.length : 'unknown'} violation(s)`;
      tables = (
        restored.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as {
          name: string;
        }[]
      ).map((r) => r.name);
      for (const table of tables) {
        counts[table] = (
          restored.prepare(`SELECT COUNT(*) AS n FROM "${table.replace(/"/g, '""')}"`).get() as { n: number }
        ).n;
      }
      // A valid customer catalogue need not contain any particular demo or
      // imported fixture product. Require at least one active product instead.
      activeProducts = counts.products ?? 0;
      try {
        activeProducts = Number(
          (restored.prepare('SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NULL').get() as { n: number }).n ?? activeProducts,
        );
      } catch {
        /* older schema: fall back to the complete products-table count */
      }
      hasLiveProducts = activeProducts > 0;
      tombstones =
        counts.product_tombstones ??
        (tables.includes('purged_products')
          ? (restored.prepare('SELECT COUNT(*) AS n FROM purged_products').get() as { n: number }).n
          : 0);
    } catch (err) {
      restored.close();
      return finish({ ok: false, at, reason: `restored database is unreadable: ${(err as Error).message.slice(0, 120)}` });
    }
    restored.close();

    // ── Compare with what the manifest recorded AT SNAPSHOT TIME ────────────
    // An old backup only recorded `products`; counts were not captured, so the
    // honest answer there is 'unavailable', not 'passed'.
    const mismatches: string[] = [];
    let productsCheck: 'ok' | 'mismatch' | 'unavailable' = 'unavailable';
    if (Number.isFinite(manifest.products)) {
      if (activeProducts === manifest.products) productsCheck = 'ok';
      else {
        productsCheck = 'mismatch';
        mismatches.push(`active products: restored ${activeProducts}, manifest ${manifest.products}`);
      }
    }
    const declaredCounts = (manifest as unknown as { counts?: Record<string, number> }).counts;
    let countsCheck: 'ok' | 'mismatch' | 'unavailable' = 'unavailable';
    if (declaredCounts && typeof declaredCounts === 'object') {
      countsCheck = 'ok';
      for (const [table, expected] of Object.entries(declaredCounts)) {
        if ((counts[table] ?? 0) !== expected) {
          countsCheck = 'mismatch';
          mismatches.push(`${table}: restored ${counts[table] ?? 0}, manifest ${expected}`);
        }
      }
    }

    const ok = integrity === 'ok' && foreignKeys === 'ok' && productsCheck !== 'mismatch' && countsCheck !== 'mismatch' && hasLiveProducts;
    const report: VerifyReport = {
      ok,
      at,
      backup: {
        manifest: manifestName,
        createdAt: typeof manifest.created_at === 'string' ? manifest.created_at : null,
        parts: manifest.parts.length,
        gzipBytes: gz.length,
        dbBytes: dbBytes.length,
      },
      checks: {
        manifest: 'ok',
        parts: 'ok',
        gzip: 'ok',
        integrity,
        foreignKeys,
        tables: tables.length,
        counts,
        hasLiveProducts,
        tombstones,
      },
      compared: { counts: countsCheck, products: productsCheck },
      mismatches: mismatches.length ? mismatches : undefined,
      reason: ok ? undefined : !hasLiveProducts ? 'the restored catalogue has no active products' : 'verification checks failed',
    };
    return finish(report);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return finish({ ok: false, at, reason: message.slice(0, 200) });
  } finally {
    clearTimeout(timer);
    if (leaseToken) releaseLease(leaseToken);
    if (dir) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        /* best effort; the directory is 0700 under the OS temp dir */
      }
    }
  }
}
