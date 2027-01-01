import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import { pipeline } from 'stream/promises';
import getDb from '@/lib/db';
import { persistentSeedPath } from '@/lib/db-path';
import { buildCatalogueSnapshot } from '@/lib/catalogue-snapshot';
import { cleanupApprovedOrphans, confirmsProductionBuild, ORPHAN_CLEANUP_MARKER, isApprovedCleanupTarget } from '@/lib/backup-orphan-cleanup';

/**
 * AN OFF-HOST COPY OF THE CATALOGUE, WITHOUT ANYONE REMEMBERING IT.
 *
 * Owner (2026-11-27): "for storage we have superbase right?" → chose "nightly
 * backup of the catalogue".
 *
 * The database now lives outside the deployment, so a deploy cannot destroy it.
 * That protects the catalogue from the deployment, not from the HOST: a disk, a
 * snapshot, a billing lapse or a bad `rm` still takes everything with it. This
 * module puts a dated, restorable copy somewhere else — a private Supabase
 * Storage bucket — once a day, by itself.
 *
 * Deliberate properties, each of which is a test:
 *   - CONSISTENT: the copy is taken with `VACUUM INTO`, which produces a
 *     complete database from a live one (WAL included) without stopping the
 *     site. Copying the file with `cp` on a busy SQLite database is not safe.
 *   - MEMORY-FLAT: gzipped as a stream and split into parts, so a 125 MB
 *     catalogue at two lakh products never becomes a 125 MB Buffer in a 512 MB
 *     process (and no single upload has to fit a provider's per-file limit).
 *   - VERIFIABLE: a manifest lists every part with its byte size and SHA-256,
 *     so a restore proves it reconstructed the right file instead of hoping.
 *   - QUIET WHEN UNCONFIGURED: no key in the environment means no calls, no
 *     noise, and `/api/version` says so plainly.
 *   - NEVER FATAL: a failed backup is recorded and reported; it never breaks a
 *     page, a save, or the boot.
 *
 * WHAT IS NOT HERE, ON PURPOSE: no credential. The URL and key come from the
 * host's environment (`SUPABASE_URL`, `SUPABASE_SERVICE_KEY`), never the
 * repository, never a log line.
 */

export const BACKUP_BUCKET_DEFAULT = 'alaya-backups';
export const RETAIN_DAYS = 14;
/** 32 MiB per object: under every provider's per-file default, and streamable. */
export const PART_BYTES = 32 * 1024 * 1024;
const LAST_RUN_KEY = 'offsite_backup_last';

export type OffsiteBackupConfig = { url: string; key: string; bucket: string };

export type OffsiteBackupStatus = {
  configured: boolean;
  bucket: string | null;
  lastRun: {
    at: string;
    ok: boolean;
    parts?: number;
    bytes?: number;
    products?: number;
    manifest?: string;
    reason?: string;
  } | null;
};

export type OffsiteBackupResult = {
  ok: boolean;
  skipped?: boolean;
  at: string;
  reason?: string;
  parts?: number;
  bytes?: number;
  products?: number;
  manifest?: string;
  pruned?: number;
};

/**
 * Accept only a root HTTPS URL for a standard Supabase project. The project
 * host is configuration, not request input; pinning its provider domain keeps
 * a bad environment value from turning privileged Storage calls into SSRF.
 */
export function normalizeSupabaseProjectUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (
      parsed.protocol !== 'https:' ||
      parsed.username || parsed.password || parsed.port ||
      !/^[a-z0-9][a-z0-9-]*\.supabase\.co$/i.test(parsed.hostname) ||
      (parsed.pathname !== '' && parsed.pathname !== '/') || parsed.search || parsed.hash
    ) return null;
    return `https://${parsed.hostname.toLowerCase()}`;
  } catch {
    return null;
  }
}

/** Read the configuration from the environment. Never logs the key. */
export function offsiteBackupConfig(): OffsiteBackupConfig | null {
  const url = normalizeSupabaseProjectUrl(process.env.SUPABASE_URL);
  const configuredKey = (
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
  // Older Hostinger settings used SUPABASE_API_KEY for the new Supabase
  // secret-key format. Accept that alias only for sb_secret_ keys; a public
  // publishable key must never be treated as a privileged backup credential.
  const legacyApiKey = (process.env.SUPABASE_API_KEY || '').trim();
  const key = configuredKey || (legacyApiKey.startsWith('sb_secret_') ? legacyApiKey : '');
  const bucket = (process.env.BACKUP_BUCKET || BACKUP_BUCKET_DEFAULT).trim();
  if (!url || !key || !/^[a-z0-9][a-z0-9._-]{0,99}$/i.test(bucket) || bucket === '.' || bucket === '..') return null;
  return { url, key, bucket };
}

/**
 * AUTH HEADERS FOR SUPABASE STORAGE — two key generations, two mechanisms.
 *
 * Owner incident, 2026-11-27: a newly generated Supabase secret key is an API
 * key (`sb_secret_…`), not a JWT. Sending it as `Authorization: Bearer` hands
 * the gateway a token it cannot parse, and the upload is refused. Supabase wants
 * new-format keys in the `apikey` header.
 *
 * The legacy `service_role` key is a JWT and is accepted both ways, and every
 * Supabase client sends it in both headers, so the rule is:
 *
 *   JWT (`eyJ…`, three dot-separated segments) → apikey + Authorization: Bearer
 *   anything else (`sb_secret_…`)              → apikey only
 *
 * Neither branch ever logs, echoes or returns the key.
 */
export function supabaseAuthHeaders(key: string): Record<string, string> {
  const value = key.trim();
  const isJwt = /^eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value);
  return isJwt ? { apikey: value, Authorization: `Bearer ${value}` } : { apikey: value };
}

export function offsiteBackupConfigured(): boolean {
  return offsiteBackupConfig() !== null;
}

function readLastRun(): OffsiteBackupStatus['lastRun'] {
  try {
    const row = getDb().prepare('SELECT value FROM site_settings WHERE key = ?').get(LAST_RUN_KEY) as
      | { value?: string }
      | undefined;
    if (!row?.value) return null;
    const parsed = JSON.parse(row.value);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeLastRun(value: NonNullable<OffsiteBackupStatus['lastRun']>): void {
  try {
    getDb()
      .prepare(
        `INSERT INTO site_settings (key, value, group_name) VALUES (?, ?, 'maintenance')
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      )
      .run(LAST_RUN_KEY, JSON.stringify(value));
  } catch {
    /* a status row that cannot be written must not fail the backup */
  }
}

export function offsiteBackupStatus(): OffsiteBackupStatus {
  const config = offsiteBackupConfig();
  return {
    configured: config !== null,
    bucket: config ? config.bucket : null,
    lastRun: readLastRun(),
  };
}

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-backup-'));
}

/** A complete, consistent copy of the live database (WAL included). */
function vacuumCopyInto(target: string): void {
  const db = getDb();
  // `VACUUM INTO` is SQLite's documented way to snapshot a live database. The
  // path is ours (a private temp dir), never caller-supplied, and is escaped.
  const literal = target.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${literal}'`);
}

/**
 * Describe an archived database copy: the counts and schema version a restore
 * will actually see. Read-only, and deliberately tolerant — a snapshot whose
 * metadata cannot be read is still a valid archived file, so a failure here
 * degrades to "metadata unavailable" (which the verifier reports honestly)
 * instead of failing the backup.
 */
function readSnapshotMeta(file: string): {
  products: number;
  counts: Record<string, number>;
  schemaVersion: number | null;
} {

  const Database = require('better-sqlite3') as typeof import('better-sqlite3');
  let archive: import('better-sqlite3').Database | null = null;
  const counts: Record<string, number> = {};
  let products = 0;
  let schemaVersion: number | null = null;
  try {
    archive = new Database(file, { readonly: true, fileMustExist: true });
    try {
      products = Number(
        (archive.prepare('SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NULL').get() as { n?: number } | undefined)?.n ?? 0,
      );
    } catch {
      products = Number(
        (archive.prepare('SELECT COUNT(*) AS n FROM products').get() as { n?: number } | undefined)?.n ?? 0,
      );
    }
    try {
      const tables = archive
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
        .all() as { name: string }[];
      for (const table of tables) {
        counts[table.name] = (
          archive.prepare(`SELECT COUNT(*) AS n FROM "${table.name.replace(/"/g, '""')}"`).get() as { n: number }
        ).n;
      }
    } catch {
      /* counts are a bonus; the backup itself is not at risk */
    }
    try {
      schemaVersion = Number((archive.pragma('user_version', { simple: true }) as number) || 0);
    } catch {
      /* optional */
    }
  } catch {
    /* unreadable metadata never blocks the archive */
  } finally {
    try {
      archive?.close();
    } catch {
      /* already closed */
    }
  }
  return { products, counts, schemaVersion };
}

async function gzipFile(source: string, target: string): Promise<number> {
  await pipeline(fs.createReadStream(source), zlib.createGzip({ level: 9 }), fs.createWriteStream(target));
  return fs.statSync(target).size;
}

function sha256File(file: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

async function put(url: string, headers: Record<string, string>, body: BodyInit | fs.ReadStream): Promise<Response> {
  const init: RequestInit & { duplex?: string } = { method: 'PUT', headers, body: body as BodyInit, redirect: 'error' };
  if (body instanceof fs.ReadStream) init.duplex = 'half'; // Node needs it for a streamed body
  return fetch(url, init as RequestInit);
}

/**
 * Run one backup now. Safe to call from a route: it downloads nothing, deletes
 * nothing local, and reports instead of throwing.
 */
export async function runOffsiteBackupNow(): Promise<OffsiteBackupResult> {
  const at = new Date().toISOString();
  const config = offsiteBackupConfig();
  if (!config) {
    return { ok: false, skipped: true, at, reason: 'not configured: set SUPABASE_URL and SUPABASE_SERVICE_KEY' };
  }
  if ((process.env.DB_BACKEND || 'sqlite').toLowerCase() === 'postgres') {
    return { ok: false, skipped: true, at, reason: 'postgres backend: use pg_dump instead of a file copy' };
  }

  const dir = tempDir();
  try {
    // 1. A consistent copy of the live database.
    const dbCopy = path.join(dir, 'catalogue.db');
    vacuumCopyInto(dbCopy);
    const rawBytes = fs.statSync(dbCopy).size;

    // 1b. Read the manifest's snapshot-time metadata FROM THAT COPY, not from
    // the live database later on. Uploading the parts takes minutes on a large
    // catalogue, and the site keeps taking writes during it (imports, saves,
    // sweeps). Counting the live database after the upload therefore describes
    // whatever the catalogue looks like at the END of the upload while the
    // archived file is the state at its START — so any single write in that
    // window makes an otherwise perfect backup fail verification forever
    // ("products: restored N, manifest N+k"). The verifier would then refuse
    // the newest archive, `/api/version` would report an unverified backup, and
    // the pre-deploy gate would refuse to publish. Describing the copy is both
    // correct and self-consistent: the manifest now always matches the bytes
    // that were actually uploaded.
    const snapshotMeta = readSnapshotMeta(dbCopy);

    // 2. Gzip it as a stream (memory stays flat whatever the catalogue size).
    const gz = path.join(dir, 'catalogue.db.gz');
    const gzBytes = await gzipFile(dbCopy, gz);

    // 3. Split into parts and upload each one.
    const day = at.slice(0, 10);
    // Every upload gets its own immutable folder. A failed retry must never
    // overwrite the parts referenced by an already-verified same-day manifest.
    const runId = `${at.slice(11, 19).replace(/:/g, '')}-${crypto.randomBytes(4).toString('hex')}`;
    const prefix = `db/${day}T${runId}`;
    const parts: Array<{ name: string; bytes: number; sha256: string }> = [];
    const totalParts = Math.max(1, Math.ceil(gzBytes / PART_BYTES));
    const fd = fs.openSync(gz, 'r');
    try {
      for (let i = 0; i < totalParts; i += 1) {
        const start = i * PART_BYTES;
        const length = Math.min(PART_BYTES, gzBytes - start);
        const buffer = Buffer.alloc(length);
        fs.readSync(fd, buffer, 0, length, start);
        const name = `${prefix}/catalogue.db.gz.part-${String(i + 1).padStart(2, '0')}`;
        const response = await put(
          `${config.url}/storage/v1/object/${config.bucket}/${name}`,
          {
            ...supabaseAuthHeaders(config.key),
            'Content-Type': 'application/gzip',
            'x-upsert': 'true',
            'cache-control': 'no-store',
          },
          buffer,
        );
        if (!response.ok) {
          throw new Error(`upload of part ${i + 1} failed: ${response.status} ${await safeText(response)}`);
        }
        parts.push({ name, bytes: length, sha256: crypto.createHash('sha256').update(buffer).digest('hex') });
      }
    } finally {
      fs.closeSync(fd);
    }

    // 4. The shipped snapshot, so a restore needs no second step.
    //
    // ── IT IS NOT A SMALL FILE, AND TREATING IT AS ONE LOST EVERY BACKUP ────
    //
    // "Small file" was true when this was written and stopped being true when the
    // catalogue grew to 57,636 products. Live evidence, 2026-12-12T17:16:22Z:
    //
    //   lastRun: { ok: false, reason: "snapshot upload failed: … 413 Payload too
    //              large … The object exceeded the maximum allowed size" }
    //
    // This file is a JSON catalogue snapshot — hundreds of MB — and it was being
    // PUT to Supabase Storage as ONE object. Supabase's hard per-object limit is
    // below it, so the upload is REFUSED EVERY NIGHT, the throw below aborts the
    // whole run, and the manifest is never written. The database parts upload
    // first and then belong to a manifest that does not exist.
    //
    // Consequence, and it is the one that matters: the last backup that actually
    // finished is 2026-12-11T16:05 — 71,619,488 bytes — and it is now well past
    // the 30-hour window the verifier enforces. There is currently NO verified
    // restorable off-host copy of the catalogue. A disk failure today is total.
    //
    // THE FIX IS NOT TO RAISE A LIMIT WE DO NOT CONTROL. The parts machinery
    // directly above already knows how to split a large file into objects small
    // enough to accept, with a sha256 per part and a manifest to reassemble them.
    // Use it for the snapshot too, and let the manifest describe what was written
    // rather than assuming one object.
    try {
      const seedPath = persistentSeedPath();
      // 2027-01-02: this JSON was stored uncompressed and was 316 MB of every
      // 413 MB backup, which is what exhausted the free storage allowance.
      // Gzip it from disk, like the database, so it is never one large Buffer.
      let seedSource = seedPath && fs.existsSync(seedPath) ? seedPath : '';
      if (!seedSource) {
        seedSource = path.join(dir, 'catalogue-seed.json');
        fs.writeFileSync(seedSource, JSON.stringify(buildCatalogueSnapshot(getDb())));
      }
      const seedGz = path.join(dir, 'catalogue-seed.json.gz');
      const seedGzBytes = await gzipFile(seedSource, seedGz);
      const seedTotalParts = Math.max(1, Math.ceil(seedGzBytes / PART_BYTES));
      const seedParts: Array<{ name: string; bytes: number; sha256: string }> = [];
      const seedFd = fs.openSync(seedGz, 'r');
      try {
        for (let i = 0; i < seedTotalParts; i += 1) {
          const start = i * PART_BYTES;
          const length = Math.min(PART_BYTES, seedGzBytes - start);
          const chunk = Buffer.alloc(length);
          fs.readSync(seedFd, chunk, 0, length, start);
          const name = seedTotalParts === 1
            ? `${prefix}/catalogue-seed.json.gz`
            : `${prefix}/catalogue-seed.json.gz.part-${String(i + 1).padStart(2, '0')}`;
          const seedResponse = await put(
            `${config.url}/storage/v1/object/${config.bucket}/${name}`,
            { ...supabaseAuthHeaders(config.key), 'Content-Type': 'application/gzip', 'x-upsert': 'true' },
            chunk as unknown as BodyInit,
          );
          if (!seedResponse.ok) {
            throw new Error(`upload of snapshot part ${i + 1}/${seedTotalParts} failed: ${seedResponse.status} ${await safeText(seedResponse)}`);
          }
          seedParts.push({ name, bytes: length, sha256: crypto.createHash('sha256').update(chunk).digest('hex') });
        }
      } finally {
        fs.closeSync(seedFd);
      }
      // The manifest must say where the snapshot went. Recorded only now that it
      // is known to have arrived.
      (snapshotMeta as { seedParts?: Array<{ name: string; bytes: number; sha256: string }> }).seedParts = seedParts;
    } catch (seedError: any) {
      // The database copy is the thing that must survive; say the snapshot did
      // not, rather than reporting a clean backup that is missing a piece.
      throw new Error(`snapshot upload failed: ${seedError?.message || 'unknown error'}`);
    }

    // 5. The manifest: what a restore reads first.
    const products = snapshotMeta.products;
    // Snapshot-time metadata. Additive and optional by design: older manifests
    // do not have it, and the verifier reports those comparisons as
    // 'unavailable' rather than pretending they passed. These counts describe
    // the archived copy (see 1b), which is exactly what a restore will compare
    // against.
    const counts = snapshotMeta.counts;
    const schemaVersion = snapshotMeta.schemaVersion;

    const manifest = {
      format: 1,
      created_at: at,
      products,
      counts,
      schema_version: schemaVersion,
      database_bytes: rawBytes,
      gzip_bytes: gzBytes,
      parts,
      // Where the catalogue snapshot landed. Names ending .json or .json.part-NN
      // are plain JSON (older backups). Names with .json.gz must be gunzipped.
      // Absent in the oldest manifests: a single catalogue-seed.json.
      seed_parts: (snapshotMeta as { seedParts?: Array<{ name: string; bytes: number; sha256: string }> }).seedParts,
      restore:
        'Download every part, concatenate in order, gunzip, then place the file at <deploy>/../alaya-data/alaya.db and restart. ' +
        'Verify each part against its sha256 first.',
    };
    const manifestName = `${prefix}/manifest.json`;
    const manifestResponse = await put(
      `${config.url}/storage/v1/object/${config.bucket}/${manifestName}`,
      { ...supabaseAuthHeaders(config.key), 'Content-Type': 'application/json', 'x-upsert': 'true' },
      Buffer.from(JSON.stringify(manifest, null, 2)) as unknown as BodyInit,
    );
    if (!manifestResponse.ok) {
      throw new Error(`manifest upload failed: ${manifestResponse.status} ${await safeText(manifestResponse)}`);
    }

    // 6. Retention: the approved incident cleanup must preserve every existing
    // manifest-bearing backup. Hold legacy retention on this project until a
    // new verified off-host copy and a separate safe retention plan exist.
    const pruned = isApprovedCleanupTarget(config)
      ? 0 : await pruneOldBackups(config);

    const result: OffsiteBackupResult = {
      ok: true,
      at,
      parts: parts.length,
      bytes: gzBytes,
      products,
      manifest: manifestName,
      pruned,
    };
    writeLastRun({ at, ok: true, parts: parts.length, bytes: gzBytes, products, manifest: manifestName });

    // An upload is not a backup until it has been restored. Verification runs
    // here, after the manifest (the last object), and its verdict is recorded
    // separately — it never turns a good upload into a failure, and a failed
    // verification never claims success.
    try {
      const { verifyLatestBackup } = await import('./backup-verify');
      await verifyLatestBackup();
    } catch {
      /* recorded by the verifier itself when it can; never masks the upload */
    }
    return result;
  } catch (error: any) {
    const reason = String(error?.message || error || 'unknown error').slice(0, 500);
    writeLastRun({ at, ok: false, reason });
    return { ok: false, at, reason };
  } finally {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* temp cleanup is best-effort */
    }
  }
}

async function safeText(response: Response): Promise<string> {
  try {
    return (await response.text()).slice(0, 200);
  } catch {
    return '';
  }
}

/** Delete dated backups older than RETAIN_DAYS. Returns how many objects went. */
export async function pruneOldBackups(config: OffsiteBackupConfig, now = Date.now()): Promise<number> {
  const cutoff = new Date(now - RETAIN_DAYS * 86_400_000).toISOString().slice(0, 10);
  try {
    const listResponse = await fetch(`${config.url}/storage/v1/object/list/${config.bucket}`, {
      method: 'POST',
      headers: { ...supabaseAuthHeaders(config.key), 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix: 'db/', limit: 1000, sortBy: { column: 'name', order: 'asc' } }),
      redirect: 'error',
    });
    if (!listResponse.ok) return 0;
    const listing = (await listResponse.json()) as Array<{ name?: string }>;
    const stale = new Set<string>();
    for (const entry of Array.isArray(listing) ? listing : []) {
      const name = String(entry?.name || '');
      const relative = name.replace(/^db\//, '').replace(/\/$/, '');
      const folder = relative.split('/')[0];
      const match = /^(\d{4}-\d{2}-\d{2})(?:T\d{6}-[a-f0-9]{8})?$/.exec(folder);
      const day = match?.[1];
      if (day && day < cutoff) stale.add(`db/${folder}`);
    }
    let removed = 0;
    for (const prefix of stale) {
      const deleteResponse = await fetch(`${config.url}/storage/v1/object/${config.bucket}`, {
        method: 'DELETE',
        headers: { ...supabaseAuthHeaders(config.key), 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: [prefix] }),
        redirect: 'error',
      });
      if (deleteResponse.ok) removed += 1;
    }
    return removed;
  } catch {
    return 0;
  }
}

/* ------------------------------------------------------------------ *
 * SCHEDULING — nobody presses this.
 * ------------------------------------------------------------------ */

const DAY_MS = 86_400_000;
// The owner approved exactly the historical manifest-free groups on Dec 28.
// A production build must be live on the canonical domain before this runs.
// Previews, CI, alternate projects and unverifiable build IDs do nothing.
let orphanCleanupStarted = false;
function scheduleApprovedOrphanCleanup(): void {
  const config=offsiteBackupConfig();
  if (orphanCleanupStarted || process.env.NODE_ENV !== 'production' ||
    !config || !isApprovedCleanupTarget(config)) return;
  let marker: {value?:string}|undefined;
  try {
    marker = getDb().prepare('SELECT value FROM site_settings WHERE key = ?').get(ORPHAN_CLEANUP_MARKER) as typeof marker;
  } catch { return; }
  if (marker?.value === 'complete') return;
  const sha = (process.env.BUILD_SHA || '').trim();
  if (!/^[a-f0-9]{40}$/.test(sha)) return;
  orphanCleanupStarted = true;
  const attempt = async (remaining:number) => {
    if (!(await confirmsProductionBuild(sha))) {
      if (remaining > 0) {
        const retry = setTimeout(() => void attempt(remaining-1), 30_000);
        if (typeof retry.unref === 'function') retry.unref();
      }
      return;
    }
    const result=await cleanupApprovedOrphans(config,supabaseAuthHeaders(config.key));
    console.info('[backup] approved orphan cleanup',JSON.stringify(result));
    if (result.ok) {
      try {
        getDb().prepare(
          `INSERT INTO site_settings (key,value,group_name) VALUES (?,?,'maintenance')
           ON CONFLICT(key) DO UPDATE SET value=excluded.value`,
        ).run(ORPHAN_CLEANUP_MARKER,'complete');
      } catch { /* exact immutable allowlist is safe to check again */ }
    }
  };
  const initial=setTimeout(() => void attempt(9),10_000);
  if (typeof initial.unref === 'function') initial.unref();
}

let timer: ReturnType<typeof setInterval> | null = null;
let running = false;
/**
 * Manifests already known to be self-inconsistent and already replaced once in
 * this process, so a host that keeps producing corrupt records cannot upload a
 * fresh backup on every single boot. In memory on purpose: one replacement per
 * process lifetime is the bound, and the replacement is verified before it is
 * believed.
 */
const repairedManifests = new Set<string>();

/**
 * Start the daily timer. Called once per process from the boot path: runs
 * immediately when the last successful backup is older than a day (so a host
 * that restarts daily still gets one), then once a day after that.
 */
export function startOffsiteBackupSchedule(): void {
  if (timer) return;
  if (!offsiteBackupConfigured()) {
    // No off-host copy at all is a fact worth shouting about, not silence.
    console.warn('[backup] Offsite backup NOT configured: set SUPABASE_URL and SUPABASE_SERVICE_KEY (or run scripts/backup-pg.sh on a Postgres host).');
    return;
  }

  scheduleApprovedOrphanCleanup();

  const run = async () => {
    if (running) return;
    running = true;
    try {
      // A previous successful upload is not enough: a backup must also have
      // a recorded restore-verification verdict. On the first boot after this
      // verifier ships, check the existing dated manifest even when the last
      // upload was less than 24 hours ago. If that old copy fails verification,
      // immediately make a fresh snapshot; runOffsiteBackupNow verifies it
      // after writing the manifest.
      const { verificationStatus, verifyLatestBackup } = await import('./backup-verify');
      const last = readLastRun();
      // A failed upload can leave partial objects; do not make a fresh copy
      // on every process restart. Back off persistently; an explicit admin
      // retry remains possible, and the scheduled daily retry remains intact.
      if (last && !last.ok && Date.now() - Date.parse(last.at) < DAY_MS) return;
      let currentProducts: number | null = null;
      try {
        currentProducts = Number(
          (getDb().prepare('SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NULL').get() as any)?.n ?? 0,
        );
        if (!Number.isFinite(currentProducts)) currentProducts = null;
      } catch {
        currentProducts = null;
      }
      const recoveryAttempted = await ensureBackupVerifiedBeforeSchedule({
        verificationStatus,
        latestBackupManifest: last?.manifest ?? null,
        currentProducts,
        lastRunProducts: last?.products,
        verifyLatestBackup,
        createBackup: runOffsiteBackupNow,
      });

      // Do not double-upload in the same pass if the recovery path already
      // attempted a fresh copy. Normal daily cadence applies otherwise.
      if (!recoveryAttempted) {
        const last = readLastRun();
        const due = !last?.ok || Date.now() - Date.parse(last.at) >= DAY_MS;
        if (due) await runOffsiteBackupNow();
      }
    } catch {
      /* backup maintenance must never prevent the site from running */
    } finally {
      running = false;
    }
  };

  // ensureDbReady calls this only after schema + catalogue initialization has
  // completed. Start the first verification pass now: delaying it by a minute
  // leaves a just-deployed process reporting "unverified" even though the
  // configured backup is already available to restore-test.
  timer = setInterval(() => void run(), DAY_MS);
  if (typeof (timer as any)?.unref === 'function') (timer as any).unref();
  void run();
}

/**
 * At boot, restore-test the newest existing backup if no verification verdict
 * has been recorded. A failed restore triggers a new upload (which verifies
 * itself); a skipped concurrent check does not cause duplicate work.
 *
 * Returns true only when the recovery path attempted a new backup.
 */
export async function ensureBackupVerifiedBeforeSchedule(opts: {
  verificationStatus: () => { verified: boolean; backup?: string | null };
  latestBackupManifest?: string | null;
  currentProducts?: number | null;
  lastRunProducts?: number;
  verifyLatestBackup: () => Promise<{
    ok: boolean;
    skipped?: boolean;
    compared?: { counts: 'ok' | 'mismatch' | 'unavailable'; products: 'ok' | 'mismatch' | 'unavailable' };
  }>;
  createBackup: () => Promise<unknown>;
}): Promise<boolean> {
  const verification = opts.verificationStatus();

  // Compare the active catalogue with the snapshot BEFORE trusting its green
  // verdict. A backup can be perfectly restorable and still be out of date.
  const activeCount = opts.currentProducts;
  const previousCount = opts.lastRunProducts;
  const catalogueChanged = Number.isFinite(activeCount) &&
    Number.isFinite(previousCount) &&
    Number(activeCount) > 0 &&
    Number(activeCount) !== Number(previousCount);
  const previousCountUnknown = Number.isFinite(activeCount) &&
    Number(activeCount) > 0 &&
    !Number.isFinite(previousCount);
  if (catalogueChanged) {
    await opts.createBackup();
    return true;
  }

  // A green verdict belongs to one exact immutable manifest. A later upload
  // must not inherit the previous run's "verified" flag.
  const coversLatestUpload =
    verification.verified &&
    typeof opts.latestBackupManifest === 'string' &&
    opts.latestBackupManifest.length > 0 &&
    verification.backup === opts.latestBackupManifest;
  if (coversLatestUpload) return false;

  // No product-count change is known. Re-verify the newest archive, but do not
  // upload the same failed snapshot on every process restart. A missing legacy
  // count triggers one replacement only when the existing archive fails its test.
  const report = await opts.verifyLatestBackup();
  if (report.ok || report.skipped) return false;

  // An archive whose OWN manifest disagrees with its own restored bytes is a
  // corrupt RECORD, not a stale snapshot: re-verifying it can never succeed, so
  // refusing to replace it keeps every future deployment blocked on evidence
  // that can never become true. Replace it once — the replacement writes its
  // manifest from the bytes it uploaded — and remember the failed manifest so a
  // host that somehow keeps producing bad records cannot upload on every boot.
  const selfInconsistent = report.compared?.counts === 'mismatch' || report.compared?.products === 'mismatch';
  const failedManifest = typeof opts.latestBackupManifest === 'string' ? opts.latestBackupManifest : null;
  if (selfInconsistent && failedManifest && !repairedManifests.has(failedManifest)) {
    repairedManifests.add(failedManifest);
    await opts.createBackup();
    return true;
  }

  if (previousCountUnknown) {
    await opts.createBackup();
    return true;
  }
  return false;
}

/** Test seam. */
export function stopOffsiteBackupSchedule(): void {
  if (timer) clearInterval(timer);
  timer = null;
  running = false;
}
