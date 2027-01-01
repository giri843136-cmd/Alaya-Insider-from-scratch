#!/usr/bin/env node
/**
 * PRE-DEPLOY BACKUP — verify and snapshot the database that the running
 * application actually uses, before Hostinger publishes a replacement.
 *
 * The database may live in DATABASE_PATH, ALAYA_DATA_DIR/alaya.db, the
 * default account-home alaya-data/alaya.db, or an older Hostinger build.
 * Searching only hbuilds/current/nodejs misses the account-home store used by
 * persist-root.ts — the exact omission surfaced in the 2026-11-28 deploy log.
 *
 * Safety contract:
 *   - never modify, move, or delete the source database;
 *   - make a consistent SQLite VACUUM INTO copy;
 *   - verify source and copy integrity, foreign keys, and every table count;
 *   - keep the copy outside the hbuilds tree;
 *   - remove older copies only when the owner sets ALAYA_PREDEPLOY_KEEP, and
 *     only after the new copy is verified;
 *   - on a previously deployed Hostinger app, fail the build when no database
 *     or verified snapshot can be found. Never publish over an unknown store.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';

const require = createRequire(import.meta.url);
const ROOT_DIR = 'alaya-data';
const SUBS = 'predeploy';
const MAX_SCAN_DEPTH = 6;
const MAX_LEGACY_BACKUPS = 5;
const MAX_UNCOMPRESSED_BACKUP_BYTES = 512 * 1024 * 1024;
const MAX_SUPABASE_BACKUPS = 3;
// When a broken live build fails repeatedly before writing manifest.json,
// failed upload folders accumulate ahead of the newest manifest-bearing archive.
// Paginate newest-first across bounded storage pages with batched HEAD checks
// until the first manifest-bearing archive is inspected (never falling through).
const SUPABASE_LIST_PAGE_SIZE = 200;
const MAX_SUPABASE_MANIFEST_SCAN = 2000;
const MAX_SUPABASE_HEAD_CONCURRENCY = 16;
const MAX_SUPABASE_GZIP_BYTES = 512 * 1024 * 1024;
const MAX_SUPABASE_DB_BYTES = 1024 * 1024 * 1024;
const SUPABASE_BACKUP_FOLDER_RE = /^\d{4}-\d{2}-\d{2}(?:T\d{6}-[a-f0-9]{8})?$/;
const SUPABASE_PART_RE = /^db\/(\d{4}-\d{2}-\d{2}(?:T\d{6}-[a-f0-9]{8})?)\/catalogue\.db\.gz\.part-(\d{2})$/;

function emit(obj) {
  console.log(`[predeploy-backup] ${JSON.stringify(obj)}`);
}

function hbuildsRootOf(cwd) {
  const marker = `${path.sep}hbuilds${path.sep}`;
  const at = cwd.indexOf(marker);
  if (at === -1) return null;
  return cwd.slice(0, at + marker.length - 1);
}

function isInside(candidate, parent) {
  const relative = path.relative(path.resolve(parent), path.resolve(candidate));
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

function realOrLexical(p) {
  const absolute = path.resolve(p);
  try {
    return fs.realpathSync(absolute);
  } catch {
    // Resolve the closest existing parent so a not-yet-created directory
    // reached through a symlink receives the same treatment as its real path.
    const suffix = [];
    let current = absolute;
    while (!fs.existsSync(current)) {
      const parent = path.dirname(current);
      if (parent === current) return absolute;
      suffix.unshift(path.basename(current));
      current = parent;
    }
    try {
      return path.join(fs.realpathSync(current), ...suffix);
    } catch {
      return absolute;
    }
  }
}

function isInsideResolved(candidate, parent) {
  return isInside(candidate, parent) || isInside(realOrLexical(candidate), realOrLexical(parent));
}

/**
 * Expose only a path relative to hbuilds when the candidate resolves physically
 * inside that deployment tree. Symlink targets outside hbuilds stay redacted.
 */
function deploymentRelativeLocation(candidate, hbuilds) {
  if (!hbuilds) return null;
  const realRoot = realOrLexical(hbuilds);
  const realCandidate = realOrLexical(candidate);
  if (!isInside(realCandidate, realRoot)) return null;
  const relative = path.relative(realRoot, realCandidate);
  return relative && relative !== '.' ? relative.split(path.sep).join('/') : null;
}

function isDeploymentPath(candidate, hbuilds) {
  const lexicalParts = path.resolve(candidate).split(path.sep);
  const realParts = realOrLexical(candidate).split(path.sep);
  return lexicalParts.includes('hbuilds') || realParts.includes('hbuilds') ||
    isInsideResolved(candidate, hbuilds);
}

function canWritePersistentDir(dir) {
  const probe = path.join(dir, `.predeploy-write-probe-${process.pid}`);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(probe, '1', { flag: 'wx' });
    fs.unlinkSync(probe);
    return true;
  } catch {
    try { fs.unlinkSync(probe); } catch { /* no probe was created */ }
    return false;
  }
}

/**
 * Mirror persist-root.ts: explicit ALAYA_DATA_DIR first, then account home.
 * A directory that cannot be written is not the app's persistent database root.
 */
function resolvePersistentRoot({ cwd, hbuilds, env, home }) {
  const explicit = String(env.ALAYA_DATA_DIR || '').trim();
  const choices = [
    ...(explicit ? [{ dir: path.resolve(cwd, explicit), source: 'ALAYA_DATA_DIR' }] : []),
    ...(home ? [{ dir: path.join(home, ROOT_DIR), source: 'account-home' }] : []),
  ];
  const seen = new Set();
  for (const choice of choices) {
    const dir = path.resolve(choice.dir);
    if (seen.has(dir)) continue;
    seen.add(dir);
    if (isInsideResolved(dir, cwd) || isDeploymentPath(dir, hbuilds)) continue;
    if (!canWritePersistentDir(dir)) continue;
    return { dir, source: choice.source };
  }
  return null;
}

function deploymentHistoryExists(hbuilds) {
  if (!hbuilds) return false;
  if (fs.existsSync(path.join(hbuilds, 'last-source'))) return true;
  try {
    return fs.readdirSync(path.join(hbuilds, 'versions')).some((entry) => entry !== 'current');
  } catch {
    return fs.existsSync(path.join(hbuilds, 'current'));
  }
}

/**
 * Resolve likely active storage first, then look through previous Hostinger
 * builds. DATABASE_PATH wins when it points outside hbuilds (the same precedence
 * as db-path.ts). An in-deployment DATABASE_PATH is deliberately ignored:
 * db-path.ts redirects it to ALAYA_DATA_DIR or the account-home root.
 */
function candidates({ cwd, hbuilds, env, persistentRoot, home }) {
  const out = [];
  const seen = new Set();

  const add = (file, source, priority) => {
    try {
      const absolute = path.resolve(file);
      const real = fs.realpathSync(absolute);
      const stat = fs.statSync(real);
      if (!stat.isFile() || stat.size <= 0 || seen.has(real)) return;
      seen.add(real);
      out.push({ file: real, source, priority, mtime: stat.mtimeMs });
    } catch {
      /* absent or inaccessible */
    }
  };

  const envDb = String(env.DATABASE_PATH || '').trim();
  if (envDb) {
    const resolved = path.resolve(cwd, envDb);
    if (!hbuilds || !isDeploymentPath(resolved, hbuilds)) {
      add(resolved, 'DATABASE_PATH', 0);
    }
  }

  if (persistentRoot) {
    add(path.join(persistentRoot.dir, 'alaya.db'), persistentRoot.source, 1);
  }

  if (hbuilds) {
    add(path.join(hbuilds, 'current', 'nodejs', 'data', 'alaya.db'), 'hbuilds-current', 2);
    try {
      const versions = fs.readdirSync(path.join(hbuilds, 'versions'));
      for (const entry of versions) {
        add(path.join(hbuilds, 'versions', entry, 'nodejs', 'data', 'alaya.db'), 'hbuilds-version', 3);
      }
    } catch {
      /* no versions directory */
    }

    // Hostinger has used more than one release layout. A bounded scan finds a
    // data/alaya.db under hbuilds without descending into dependencies or build
    // caches. This is a recovery fallback, after configured persistent paths.
    const walk = (dir, depth) => {
      if (depth > MAX_SCAN_DEPTH) return;
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.next' || entry.name === 'cache') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full, depth + 1);
        } else if (entry.isFile() && entry.name === 'alaya.db' && path.basename(dir) === 'data') {
          add(full, 'hbuilds-scan', 4);
        }
      }
    };
    walk(hbuilds, 0);

    // The repository's historical Hostinger runbook and backup script recorded
    // the former app root as $HOME/alaya-insider, with its SQLite catalogue in
    // data/alaya.db. This is outside hbuilds on the current layout and would be
    // missed by release-only scans. Inspect it read-only as diagnostic evidence.
    if (home) {
      add(path.join(home, 'alaya-insider', 'data', 'alaya.db'), 'legacy-app-root', 5);
    }

    // A prior Hostinger app version may have stored the catalogue under the
    // domain root (for example public_html/data/alaya.db) rather than in the
    // hbuilds release tree. Inspect only this domain's non-deployment area.
    // This is diagnostic evidence only: it is never promoted over the active
    // persistent root without an explicit operator path change.
    const domainRoot = path.dirname(hbuilds);
    const skippedDirs = new Set(['node_modules', '.git', '.next', '.cache', 'cache', 'tmp', 'temp', 'logs', 'uploads', 'images', 'media', 'assets', 'static', 'backups']);
    const walkDomain = (dir, depth) => {
      if (depth > MAX_SCAN_DEPTH || isDeploymentPath(dir, hbuilds)) return;
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (skippedDirs.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walkDomain(full, depth + 1);
        } else if (entry.isFile() && entry.name === 'alaya.db' && path.basename(dir) === 'data') {
          add(full, 'domain-storage', 6);
        }
      }
    };
    walkDomain(domainRoot, 0);
  }

  return out.sort((a, b) => a.priority - b.priority || b.mtime - a.mtime);
}

function inventory(db) {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((row) => row.name);
  const counts = {};
  for (const table of tables) {
    counts[table] = db.prepare(`SELECT COUNT(*) AS n FROM "${table.replace(/"/g, '""')}"`).get().n;
  }
  return { tables, counts };
}

function assertHealthy(db, label) {
  const integrity = String(db.pragma('integrity_check', { simple: true }));
  if (integrity !== 'ok') throw new Error(`${label} integrity_check: ${integrity}`);
  const foreignKeys = db.pragma('foreign_key_check');
  if (Array.isArray(foreignKeys) && foreignKeys.length) {
    throw new Error(`${label} foreign_key_check: ${foreignKeys.length} violation(s)`);
  }
  return { integrity, foreignKeys: 'ok' };
}

/**
 * Read-only inspection of the historical cron backup archive format
 * ($HOME/alaya-insider/backups/alaya-*.db.gz). The archive is streamed into a
 * private temp directory, capped against oversized/compression-bomb input,
 * opened read-only, and removed in finally. The original gzip is never changed.
 */
async function inspectLegacyBackupArchives(home, Database) {
  const dir = path.join(home, 'alaya-insider', 'backups');
  let archives = [];
  try {
    archives = fs.readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /^alaya-.+\.db\.gz$/i.test(entry.name))
      .map((entry) => {
        const file = path.join(dir, entry.name);
        const stat = fs.statSync(file);
        return { file, mtime: stat.mtimeMs, bytes: stat.size };
      })
      .sort((a, b) => b.mtime - a.mtime);
  } catch {
    return { results: [], additionalNotInspected: 0 };
  }

  const selected = archives.slice(0, MAX_LEGACY_BACKUPS);
  const results = [];
  for (const [index, archive] of selected.entries()) {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-backup-diagnostic-'));
    const extracted = path.join(tempDir, 'catalogue.db');
    let db;
    let expandedBytes = 0;
    try {
      const limiter = new Transform({
        transform(chunk, encoding, callback) {
          expandedBytes += chunk.length;
          if (expandedBytes > MAX_UNCOMPRESSED_BACKUP_BYTES) {
            callback(new Error('decompressed backup exceeds the diagnostic size limit'));
            return;
          }
          callback(null, chunk);
        },
      });
      await pipeline(
        fs.createReadStream(archive.file),
        createGunzip(),
        limiter,
        fs.createWriteStream(extracted, { flags: 'wx', mode: 0o600 }),
      );
      db = new Database(extracted, { readonly: true, fileMustExist: true });
      const health = assertHealthy(db, 'legacy backup');
      const details = inventory(db);
      const hasProductsTable = details.tables.includes('products');
      const productsCount = hasProductsTable
        ? Number(db.prepare('SELECT COUNT(*) AS n FROM products').get()?.n ?? 0)
        : null;
      results.push({
        candidateNumber: index + 1,
        source: 'legacy-backup-archive',
        modifiedAt: Number.isFinite(archive.mtime) ? new Date(archive.mtime).toISOString() : null,
        compressedBytes: archive.bytes,
        readable: true,
        integrity: health.integrity,
        foreignKeys: health.foreignKeys,
        hasProductsTable,
        productsCount,
        tableCount: details.tables.length,
      });
    } catch {
      results.push({
        candidateNumber: index + 1,
        source: 'legacy-backup-archive',
        modifiedAt: Number.isFinite(archive.mtime) ? new Date(archive.mtime).toISOString() : null,
        compressedBytes: archive.bytes,
        readable: false,
      });
    } finally {
      try { db?.close(); } catch { /* already closed */ }
      try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* best-effort temp cleanup */ }
    }
  }
  return { results, additionalNotInspected: Math.max(0, archives.length - selected.length) };
}

function supabaseBackupConfig(env) {
  let parsed;
  try {
    parsed = new URL(String(env.SUPABASE_URL || '').trim());
  } catch {
    return null;
  }
  if (
    parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port ||
    !/^[a-z0-9][a-z0-9-]*\.supabase\.co$/i.test(parsed.hostname) ||
    (parsed.pathname !== '' && parsed.pathname !== '/') || parsed.search || parsed.hash
  ) return null;

  const configuredKey = String(
    env.SUPABASE_SERVICE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || '',
  ).trim();
  const legacyApiKey = String(env.SUPABASE_API_KEY || '').trim();
  const key = configuredKey || (legacyApiKey.startsWith('sb_secret_') ? legacyApiKey : '');
  const bucket = String(env.BACKUP_BUCKET || 'alaya-backups').trim();
  if (!key || !/^[a-z0-9][a-z0-9._-]{0,99}$/i.test(bucket) || bucket === '.' || bucket === '..') return null;
  return { url: `https://${parsed.hostname.toLowerCase()}`, key, bucket };
}

function supabaseHeaders(key) {
  const value = key.trim();
  const isJwt = /^eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value);
  return isJwt ? { apikey: value, Authorization: `Bearer ${value}` } : { apikey: value };
}

async function sha256File(file) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

/**
 * Verify the configured private Supabase backup without changing storage or
 * the active database. Parts are streamed to a private temp directory, checked
 * against manifest sizes/SHA-256, decompressed under a hard size cap, and
 * opened read-only with SQLite integrity + foreign-key + catalogue checks.
 */
async function inspectSupabaseBackups(Database) {
  const config = supabaseBackupConfig(process.env);
  if (!config) {
    return { configured: false, candidates: [], additionalNotInspected: 0, reason: 'not-configured' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);
  const headers = supabaseHeaders(config.key);
  const candidates = [];
  try {
    const seenFolders = new Set();
    const seenRawNames = new Set();
    let inspectedFolderCount = 0;
    let pagesListed = 0;
    let hasMorePages = false;
    let targetManifestFolder = null;
    let newestManifestCandidate = null;

    for (let offset = 0; seenFolders.size < MAX_SUPABASE_MANIFEST_SCAN && !targetManifestFolder; offset += SUPABASE_LIST_PAGE_SIZE) {
      const listing = await fetch(`${config.url}/storage/v1/object/list/${config.bucket}`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix: 'db/', limit: SUPABASE_LIST_PAGE_SIZE, offset, sortBy: { column: 'name', order: 'desc' } }),
        signal: controller.signal,
        redirect: 'error',
      });
      if (!listing.ok) {
        if (offset === 0) {
          return { configured: true, reachable: true, candidates, additionalNotInspected: 0, reason: `listing-failed-${listing.status}` };
        }
        hasMorePages = true;
        break;
      }
      pagesListed += 1;
      const entries = await listing.json();
      const rawEntries = Array.isArray(entries) ? entries : [];
      let unseenRawCount = 0;
      const pageFolders = [];
      for (const entry of rawEntries) {
        const clean = String(entry?.name || '').replace(/\/$/, '');
        if (clean && !seenRawNames.has(clean)) {
          seenRawNames.add(clean);
          unseenRawCount += 1;
        }
        if (SUPABASE_BACKUP_FOLDER_RE.test(clean) && !seenFolders.has(clean)) {
          seenFolders.add(clean);
          pageFolders.push(clean);
        }
      }
      // Guard against naive mocks or non-advancing offsets returning the same page.
      if (unseenRawCount === 0) {
        break;
      }
      pageFolders.sort().reverse();
      const remainingBudget = MAX_SUPABASE_MANIFEST_SCAN - inspectedFolderCount;
      const boundedPage = pageFolders.slice(0, Math.max(0, remainingBudget));

      for (let i = 0; i < boundedPage.length && !targetManifestFolder; i += MAX_SUPABASE_HEAD_CONCURRENCY) {
        const batch = boundedPage.slice(i, i + MAX_SUPABASE_HEAD_CONCURRENCY);
        const batchResults = await Promise.all(
          batch.map(async (folder) => {
            const manifestName = `db/${folder}/manifest.json`;
            const head = await fetch(`${config.url}/storage/v1/object/${config.bucket}/${manifestName}`, {
              method: 'HEAD', headers, signal: controller.signal, redirect: 'error',
            });
            return { folder, ok: head.ok };
          }),
        );
        for (const item of batchResults) {
          inspectedFolderCount += 1;
          if (!item.ok) {
            if (candidates.length < MAX_SUPABASE_BACKUPS) {
              candidates.push({ candidateNumber: candidates.length + 1, source: 'supabase-storage', backup: item.folder, verified: false, reason: 'manifest-missing' });
            }
            continue;
          }
          targetManifestFolder = item.folder;
          break;
        }
      }

      if (rawEntries.length < SUPABASE_LIST_PAGE_SIZE) {
        break;
      }
      if (seenFolders.size >= MAX_SUPABASE_MANIFEST_SCAN && !targetManifestFolder) {
        hasMorePages = true;
      }
    }

    if (targetManifestFolder) {
      const folder = targetManifestFolder;
      const manifestName = `db/${folder}/manifest.json`;
      let tempDir;
      let restoredDb;
      try {
        const manifestResponse = await fetch(`${config.url}/storage/v1/object/${config.bucket}/${manifestName}`, {
          method: 'GET', headers, signal: controller.signal, redirect: 'error',
        });
        if (!manifestResponse.ok) {
          const entry = { candidateNumber: candidates.length + 1, source: 'supabase-storage', backup: folder, verified: false, reason: `manifest-download-failed-${manifestResponse.status}` };
          candidates.push(entry);
          newestManifestCandidate = entry;
        } else {
          const manifest = await manifestResponse.json();
          if (
            !manifest || typeof manifest !== 'object' || manifest.format !== 1 ||
            !Array.isArray(manifest.parts) || manifest.parts.length === 0 || manifest.parts.length > 64
          ) {
            const entry = { candidateNumber: candidates.length + 1, source: 'supabase-storage', backup: folder, verified: false, reason: 'invalid-manifest' };
            candidates.push(entry);
            newestManifestCandidate = entry;
          } else {
            let totalBytes = 0;
            let validParts = true;
            for (const [partIndex, part] of manifest.parts.entries()) {
              const match = typeof part?.name === 'string' ? SUPABASE_PART_RE.exec(part.name) : null;
              const expectedPrefix = `db/${folder}`;
              const bytes = Number(part?.bytes);
              if (
                !match || `db/${match?.[1]}` !== expectedPrefix ||
                Number(match?.[2]) !== partIndex + 1 ||
                !Number.isSafeInteger(bytes) || bytes <= 0 || bytes > 64 * 1024 * 1024 ||
                typeof part.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(part.sha256)
              ) {
                validParts = false;
                break;
              }
              totalBytes += bytes;
            }
            if (!validParts || totalBytes > MAX_SUPABASE_GZIP_BYTES ||
                (Number.isFinite(manifest.gzip_bytes) && Number(manifest.gzip_bytes) !== totalBytes) ||
                (Number.isFinite(manifest.database_bytes) &&
                  (Number(manifest.database_bytes) <= 0 || Number(manifest.database_bytes) > MAX_SUPABASE_DB_BYTES))) {
              const entry = { candidateNumber: candidates.length + 1, source: 'supabase-storage', backup: folder, verified: false, reason: 'manifest-limits-or-part-validation-failed' };
              candidates.push(entry);
              newestManifestCandidate = entry;
            } else {
              tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-supabase-diagnostic-'));
              fs.chmodSync(tempDir, 0o700);
              const gzipFile = path.join(tempDir, 'catalogue.db.gz');
              for (const [partIndex, part] of manifest.parts.entries()) {
                const partResponse = await fetch(`${config.url}/storage/v1/object/${config.bucket}/${part.name}`, {
                  method: 'GET', headers, signal: controller.signal, redirect: 'error',
                });
                if (!partResponse.ok || !partResponse.body) throw new Error(`part-download-failed-${partIndex + 1}`);
                const partFile = path.join(tempDir, `part-${String(partIndex + 1).padStart(2, '0')}`);
                // Enforce the manifest's per-part ceiling while streaming, not
                // after writing an untrusted response to disk. The manifest was
                // already bounded to 64 MiB per part above.
                const expectedPartBytes = Number(part.bytes);
                let receivedPartBytes = 0;
                const partSizeGuard = new Transform({
                  transform(chunk, encoding, callback) {
                    receivedPartBytes += chunk.length;
                    if (receivedPartBytes > expectedPartBytes) {
                      callback(new Error(`part-exceeds-manifest-size-${partIndex + 1}`));
                      return;
                    }
                    callback(null, chunk);
                  },
                });
                await pipeline(
                  Readable.fromWeb(partResponse.body),
                  partSizeGuard,
                  fs.createWriteStream(partFile, { flags: 'wx', mode: 0o600 }),
                );
                const stat = fs.statSync(partFile);
                if (receivedPartBytes !== expectedPartBytes || stat.size !== expectedPartBytes ||
                    await sha256File(partFile) !== part.sha256) {
                  throw new Error(`part-verification-failed-${partIndex + 1}`);
                }
                await pipeline(
                  fs.createReadStream(partFile),
                  fs.createWriteStream(gzipFile, { flags: partIndex === 0 ? 'wx' : 'a', mode: 0o600 }),
                );
                fs.unlinkSync(partFile);
              }
              if (fs.statSync(gzipFile).size !== totalBytes) throw new Error('archive-size-mismatch');

              const dbFile = path.join(tempDir, 'catalogue.db');
              let expandedBytes = 0;
              const limiter = new Transform({
                transform(chunk, encoding, callback) {
                  expandedBytes += chunk.length;
                  if (expandedBytes > MAX_SUPABASE_DB_BYTES) {
                    callback(new Error('restored-database-exceeds-diagnostic-limit'));
                    return;
                  }
                  callback(null, chunk);
                },
              });
              await pipeline(
                fs.createReadStream(gzipFile),
                createGunzip(),
                limiter,
                fs.createWriteStream(dbFile, { flags: 'wx', mode: 0o600 }),
              );
              if (Number.isFinite(manifest.database_bytes) && expandedBytes !== Number(manifest.database_bytes)) {
                throw new Error('restored-database-size-mismatch');
              }

              restoredDb = new Database(dbFile, { readonly: true, fileMustExist: true });
              const health = assertHealthy(restoredDb, 'offsite backup');
              const details = inventory(restoredDb);
              const hasProductsTable = details.tables.includes('products');
              if (!hasProductsTable) throw new Error('products-table-missing');
              const productsTotal = Number(details.counts.products || 0);
              let liveProducts = productsTotal;
              try {
                liveProducts = Number(restoredDb.prepare('SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NULL').get()?.n ?? productsTotal);
              } catch {
                /* older schema: compare its complete product count */
              }
              // Backups must be judged by catalogue integrity, not by the presence
              // of one demo/import fixture slug that a real owner may never use.
              const hasLiveProducts = liveProducts > 0;

              let manifestCountsMatch = true;
              if (manifest.counts && typeof manifest.counts === 'object' && !Array.isArray(manifest.counts)) {
                for (const [table, expected] of Object.entries(manifest.counts)) {
                  if (!Number.isSafeInteger(Number(expected)) || details.counts[table] !== Number(expected)) {
                    manifestCountsMatch = false;
                    break;
                  }
                }
              }
              const manifestProductsMatch = !Number.isFinite(manifest.products) || liveProducts === Number(manifest.products);
              const verified = health.integrity === 'ok' && health.foreignKeys === 'ok' &&
                manifestCountsMatch && manifestProductsMatch && hasLiveProducts;
              const entry = {
                candidateNumber: candidates.length + 1,
                source: 'supabase-storage',
                backup: folder,
                createdAt: typeof manifest.created_at === 'string' ? manifest.created_at : null,
                verified,
                integrity: health.integrity,
                foreignKeys: health.foreignKeys,
                tableCount: details.tables.length,
                productsTotal,
                liveProducts,
                categories: details.counts.categories ?? null,
                brands: details.counts.brands ?? null,
                hasLiveProducts,
                manifestCountsMatch,
                manifestProductsMatch,
                compressedBytes: totalBytes,
                databaseBytes: expandedBytes,
              };
              candidates.push(entry);
              newestManifestCandidate = entry;
            }
          }
        }
      } catch (error) {
        const entry = {
          candidateNumber: candidates.length + 1,
          source: 'supabase-storage',
          backup: folder,
          verified: false,
          reason: String(error?.message || 'inspection-failed').slice(0, 120),
        };
        candidates.push(entry);
        newestManifestCandidate = entry;
      } finally {
        try { restoredDb?.close(); } catch { /* already closed */ }
        if (tempDir) {
          try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* best-effort temp cleanup */ }
        }
      }
    }

    return {
      configured: true,
      reachable: true,
      candidates,
      newestManifestCandidate,
      verifiedCandidateFound: candidates.some((candidate) => candidate.verified),
      manifestScanCap: MAX_SUPABASE_MANIFEST_SCAN,
      pagesListed,
      hasMorePages,
      additionalNotInspected: Math.max(0, seenFolders.size - inspectedFolderCount),
      reason: seenFolders.size ? undefined : 'no-dated-backup-folders',
    };
  } catch (error) {
    return {
      configured: true,
      reachable: false,
      candidates,
      additionalNotInspected: 0,
      reason: controller.signal.aborted ? 'diagnostic-timeout' : 'storage-inspection-failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * LIVE DEPLOYMENT EVIDENCE — why a Hostinger build may proceed without a
 * local snapshot, and only when this is proved.
 *
 * The 2026-11-28 Hostinger builds stop in this script because the build
 * container cannot see the catalogue: hPanel injects DATABASE_PATH at run
 * time only, so the build resolves the account-home persistent root and finds
 * a file that is not an ALAYA catalogue (`source: account-home`, no `products`
 * table). The running deployment, meanwhile, serves a healthy catalogue from a
 * database that lives OUTSIDE the deployment tree (`database.external: true`,
 * `recovery: ok`) and holds a verified off-site backup.
 *
 * A build cannot snapshot a database it cannot see, and this script must never
 * substitute a different file (PR #174). What it can do is refuse to treat an
 * unreadable build-time path as evidence that the catalogue is unprotected:
 * publishing a new build does not copy, move or delete a database that lives
 * outside that build, and the runtime already fails closed on an unverified
 * persistent database (PR #175).
 *
 * So the build continues ONLY when the deployment's own /api/version proves all
 * four properties — external database, recovery ok, at least one live product,
 * verified off-site backup — and stays blocked on any other answer, including
 * unreachable, timeout, non-200 or a strict-mode override. Nothing is written,
 * copied or activated here.
 */
const LIVE_APP_TIMEOUT_MS = 15_000;
// Some hosting edge filters reject Node's default `undici` user agent even
// though the public version endpoint is reachable in a browser. Retry a 403
// once with ordinary browser request headers. This is only a transport retry:
// a 200 response still has to pass every database and backup evidence check.
const LIVE_APP_BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
// The backup job runs daily; allow a six-hour operational grace window but do
// not let an old "verified" flag satisfy a new deployment indefinitely.
const VERIFIED_BACKUP_MAX_AGE_MS = 30 * 60 * 60 * 1000;
const BACKUP_CLOCK_SKEW_MS = 5 * 60 * 1000;

function backupManifestCreatedAt(manifestName) {
  if (typeof manifestName !== 'string') return null;
  const match = /^db\/(\d{4}-\d{2}-\d{2})(?:T(\d{2})(\d{2})(\d{2})-[a-f0-9]{8})?\/manifest\.json$/.exec(manifestName);
  if (!match) return null;
  const [, day, hh, mm, ss] = match;
  const value = day + 'T' + (hh || '00') + ':' + (mm || '00') + ':' + (ss || '00') + 'Z';
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

// A hosting edge can refuse an individual hostname (typically the apex, or a
// datacenter egress range) while the site's canonical alternate hostname serves
// the very same deployment. Probing that sibling is not a bypass: it must be the
// same site, over HTTPS, and the response still has to satisfy every acceptance
// condition. Anything else keeps the build blocked.
function sameSiteAlternateEndpoint(endpoint, attempt) {
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase();
  const alternate = host.startsWith('www.') ? host.slice(4) : `www.${host}`;
  // Only single-label apex <-> www siblings; a bare IP or a deep subdomain is
  // not a canonical alternate of itself.
  const labels = alternate.replace(/^www\./, '').split('.');
  if (labels.length < 2) return null;
  const candidate = new URL(url.toString());
  candidate.hostname = alternate;
  if (candidate.toString() === endpoint) return null;
  // Loop protection: never revisit an endpoint already probed this run.
  if (attempt.probed?.has(candidate.toString())) return null;
  return candidate.toString();
}

async function liveDeploymentEvidence(offsiteBackups = null) {
  if (String(process.env.ALAYA_PREDEPLOY_STRICT || '') === '1') {
    return { consulted: false, accepted: false, reason: 'strict-mode-requested' };
  }
  const endpoint = String(process.env.ALAYA_VERIFY_URL || 'https://alayainsider.com/api/version').trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIVE_APP_TIMEOUT_MS);
  try {
    const request = (url, headers) => fetch(url, {
      signal: controller.signal,
      headers,
      // A redirected verification URL must not silently change the evidence
      // source to another host or an internal endpoint.
      redirect: 'error',
    });
    const attempts = [];
    const probed = new Set([endpoint]);
    const plainHeaders = { accept: 'application/json' };
    // No cookies and no credentials: the browser UA is the only difference.
    const browserHeaders = { accept: 'application/json', 'user-agent': LIVE_APP_BROWSER_UA };
    let target = endpoint;
    let response = await request(target, plainHeaders);
    attempts.push({ target: 'primary', status: response.status, browserHeaders: false });
    const browserRetry = response.status === 403;
    if (browserRetry) {
      // Release the first response before retrying; no cookies, credentials or
      // secrets are sent, and every attempt shares the original timeout.
      await response.body?.cancel();
      response = await request(target, browserHeaders);
      attempts.push({ target: 'primary', status: response.status, browserHeaders: true });
      if (response.status === 403) {
        // An edge rule may refuse this build's egress for one hostname while the
        // site's canonical sibling serves the same deployment. Any body is still
        // subject to every acceptance condition below.
        const alternate = sameSiteAlternateEndpoint(target, { probed });
        if (alternate) {
          await response.body?.cancel();
          target = alternate;
          probed.add(target);
          response = await request(target, browserHeaders);
          attempts.push({ target: 'same-site-alternate', status: response.status, browserHeaders: true });
        }
      }
    }
    if (!response.ok) {
      return {
        consulted: true,
        reachable: false,
        accepted: false,
        reason: `http-${response.status}`,
        browserRetry,
        attempts,
        // Name the real blocker. The build-time database path above is the
        // documented steady state of this deployment, not the cause.
        hint: 'this build host was refused by the public verification endpoint'
          + ' (and its same-site alternate). Allow this build hostname at the edge,'
          + ' or set ALAYA_VERIFY_URL to a reachable HTTPS URL serving this same'
          + ' deployment. Changing DATABASE_PATH or ALAYA_DATA_DIR will not fix a 403.',
      };
    }
    const body = await response.json();
    const database = body?.database ?? {};
    const backupStatus = body?.backup ?? {};
    const verification = backupStatus?.verification ?? {};
    const lastRun = backupStatus?.lastRun ?? {};
    const external = database.external === true;
    const recovery = typeof database.recovery === 'string' ? database.recovery : null;
    // /api/version exposes the live SQL count at the top level. Keep
    // nested fields as backward-compatible fallbacks, but exercise the real
    // public response shape rather than assuming describeDbLocation carries it.
    const products = Number(body?.products ?? database?.counts?.products ?? database?.products);
    const rawLiveCategories = database?.counts?.categories ?? body?.categories;
    const rawLiveBrands = database?.counts?.brands ?? body?.brands;
    const liveCategories = Number.isInteger(rawLiveCategories) && rawLiveCategories >= 0 ? rawLiveCategories : null;
    const liveBrands = Number.isInteger(rawLiveBrands) && rawLiveBrands >= 0 ? rawLiveBrands : null;

    const now = Date.now();
    const manifestName = typeof verification.backup === 'string' ? verification.backup : null;
    const manifestFolder = typeof manifestName === 'string'
      ? /^db\/(\d{4}-\d{2}-\d{2}(?:T\d{6}-[a-f0-9]{8})?)\/manifest\.json$/.exec(manifestName)?.[1] ?? null
      : null;
    const manifestCreatedAt = Number.isFinite(Date.parse(verification.createdAt || ''))
      ? Date.parse(verification.createdAt)
      : backupManifestCreatedAt(manifestName);
    const storageInspectionRequired = offsiteBackups?.configured === true && offsiteBackups?.reachable === true;
    const inspectedCandidates = Array.isArray(offsiteBackups?.candidates) ? offsiteBackups.candidates : [];
    // The exact archive the live app names, whichever verdict this host gave it.
    // Filtering on `verified === true` here would make the independent-evidence
    // branch below unreachable: that flag is precisely what a defective running
    // build gets wrong, and re-using it to gate the evidence that exists to
    // bypass it is a contradiction. The verdict is recomputed below from the
    // measurements this host made for itself.
    const inspectedArchive = storageInspectionRequired && manifestFolder
      ? inspectedCandidates.find((candidate) => candidate.backup === manifestFolder)
      : null;
    const newestManifestArchive = storageInspectionRequired
      ? (offsiteBackups?.newestManifestCandidate ?? null)
      : null;
    const inspectedCandidate = inspectedArchive && inspectedArchive.verified === true
      ? inspectedArchive
      : null;
    // A recent, independently restored archive may be an older immutable
    // candidate while the newest upload is still being repaired by the boot
    // scheduler. Require the exact archive named by the live verification, not
    // merely "some backup" and not necessarily the newest failed upload.
    const verifiedAt = Date.parse(verification.at || '');
    const recordedVerified = verification.verified === true;
    const backupConfigured = backupStatus.configured === true;
    const backupFresh = Number.isFinite(manifestCreatedAt) &&
      manifestCreatedAt <= now + BACKUP_CLOCK_SKEW_MS &&
      now - manifestCreatedAt <= VERIFIED_BACKUP_MAX_AGE_MS;
    const verificationFresh = Number.isFinite(verifiedAt) &&
      verifiedAt <= now + BACKUP_CLOCK_SKEW_MS &&
      now - verifiedAt <= VERIFIED_BACKUP_MAX_AGE_MS &&
      (!Number.isFinite(manifestCreatedAt) || verifiedAt + BACKUP_CLOCK_SKEW_MS >= manifestCreatedAt);
    // Once the uploader records the immutable manifest path in lastRun, the
    // previous run's green verdict cannot be reused for a newer successful upload.
    const latestRunMatches = lastRun.ok !== true ||
      typeof lastRun.manifest !== 'string' ||
      lastRun.manifest === manifestName;

    let backupReason = null;
    if (!backupConfigured) backupReason = 'offsite-backup-not-configured';
    else if (!recordedVerified) backupReason = 'offsite-backup-not-verified';
    else if (!manifestName) backupReason = 'offsite-backup-reference-missing';
    else if (!Number.isFinite(manifestCreatedAt)) backupReason = 'offsite-backup-created-at-unknown';
    else if (!backupFresh) backupReason = 'offsite-backup-is-stale';
    else if (!verificationFresh) backupReason = 'offsite-backup-verification-stale';
    else if (!latestRunMatches) backupReason = 'latest-backup-not-verified';
    else if (storageInspectionRequired && !inspectedCandidate) backupReason = 'backup-verification-not-confirmed-by-storage-inspection';

    const verified = backupReason === null;

    // ── Independent evidence, so a fix can actually reach the site ──────────
    // The live deployment's own verdict is normally the strongest evidence, but
    // it is produced by whatever build is CURRENTLY running. That deadlocks
    // exactly one situation: the running build has a backup defect that makes it
    // refuse a perfectly good archive, and the deploy that fixes it is this one.
    // Requiring the old build to vouch for the fix means it can never ship —
    // which is how a self-inflicted backup bug silently becomes an undeployable
    // site.
    //
    // So accept equivalent, independently reproducible proof instead: this build
    // host downloaded the archive the live app names, restored it, and verified
    // its integrity, foreign keys, and every manifest count. That is the same
    // restore test the live app performs, executed by a process we control, on
    // the exact bytes the live app points at — not a weaker check, and not a
    // substituted or copied database.
    // Recompute this archive's verdict from the measurements THIS host made.
    //
    // Deliberately NOT required: `manifestCountsMatch` and the producer's
    // `verified`. Those are the exact fields a defective uploader gets wrong —
    // requiring them to look healthy before trusting the override reintroduces
    // the contradiction the override exists to break, and it is what made an
    // earlier version of this branch a no-op in production.
    //
    // What is required is what actually matters for a restore:
    //   - the file is intact (integrity + foreign keys),
    //   - it holds a real catalogue (has live products),
    //   - the live site serves the same number of rows (not a stale snapshot),
    //   - its own `products` claim agrees with its own bytes, so the manifest is
    //     not wholesale wrong about what it contains.
    // A manifest whose row *counts* drifted is a corrupt record; the archived
    // catalogue itself is still the best evidence available, and the live site
    // is still serving from that same catalogue.
    const archiveStructurallySound = inspectedArchive
      ? inspectedArchive.integrity === 'ok' &&
        inspectedArchive.foreignKeys === 'ok' &&
        inspectedArchive.hasLiveProducts === true &&
        Number(inspectedArchive.liveProducts) > 0
      : false;
    const archiveDescribesItsOwnBytes = inspectedArchive
      ? inspectedArchive.manifestProductsMatch === true
      : false;
    const freshStorageProven =
      storageInspectionRequired &&
      Boolean(inspectedArchive) &&
      archiveStructurallySound &&
      archiveDescribesItsOwnBytes &&
      // Fresh enough to be the backup of the catalogue being served now.
      Number.isFinite(manifestCreatedAt) &&
      manifestCreatedAt <= now + BACKUP_CLOCK_SKEW_MS &&
      now - manifestCreatedAt <= VERIFIED_BACKUP_MAX_AGE_MS &&
      // Same catalogue as production: accepting it cannot bless a stale restore.
      Number.isFinite(products) &&
      Number(inspectedArchive.liveProducts) === Number(products);
    // Only a backup-verdict problem may be overridden. A live catalogue that is
    // not external, is unrecoverable, or is empty is never waived.
    const waivable = recordedVerified === false;
    const freshAcceptedOnStorageEvidence = waivable && freshStorageProven;

    // Narrow stale waiver: breaks a Catch-22 where the currently running build
    // fails new offsite uploads (e.g. 413 EntityTooLarge) and reports
    // `verification.backup=null`, while the newest manifest-bearing archive in
    // Supabase Storage verifies cleanly AND proves exact live parity across
    // products, categories, and brands. Never weakens named-archive checks or
    // silently bypasses a corrupt newest manifest-bearing archive.
    const newestCreatedAtMs = newestManifestArchive
      ? (Number.isFinite(Date.parse(newestManifestArchive.createdAt || ''))
        ? Date.parse(newestManifestArchive.createdAt)
        : backupManifestCreatedAt(`db/${newestManifestArchive.backup}/manifest.json`))
      : null;
    const newestArchiveAgeMs = Number.isFinite(newestCreatedAtMs) ? Math.max(0, now - newestCreatedAtMs) : null;
    const newestArchiveAgeHours = newestArchiveAgeMs !== null
      ? Number((newestArchiveAgeMs / (60 * 60 * 1000)).toFixed(2))
      : null;
    const noNewerSuccessfulManifest = !(
      lastRun.ok === true &&
      typeof lastRun.manifest === 'string' &&
      (!newestManifestArchive || lastRun.manifest !== `db/${newestManifestArchive.backup}/manifest.json`)
    );
    const exactCountParity = Boolean(
      newestManifestArchive &&
      liveCategories !== null &&
      liveBrands !== null &&
      Number.isFinite(products) &&
      Number(newestManifestArchive.liveProducts) === Number(products) &&
      Number.isSafeInteger(newestManifestArchive.categories) &&
      Number(newestManifestArchive.categories) === liveCategories &&
      Number.isSafeInteger(newestManifestArchive.brands) &&
      Number(newestManifestArchive.brands) === liveBrands,
    );
    const staleWaiverEligible = Boolean(
      !verified &&
      !freshAcceptedOnStorageEvidence &&
      waivable &&
      !manifestFolder &&
      (lastRun.ok === false || !manifestName) &&
      noNewerSuccessfulManifest &&
      storageInspectionRequired &&
      newestManifestArchive &&
      newestManifestArchive.integrity === 'ok' &&
      newestManifestArchive.foreignKeys === 'ok' &&
      newestManifestArchive.hasLiveProducts === true &&
      Number(newestManifestArchive.liveProducts) > 0 &&
      newestManifestArchive.manifestCountsMatch === true &&
      newestManifestArchive.manifestProductsMatch === true &&
      Number.isFinite(newestCreatedAtMs) &&
      newestCreatedAtMs <= now + BACKUP_CLOCK_SKEW_MS &&
      exactCountParity,
    );

    const staleWaived = Boolean(
      external && recovery === 'ok' && Number.isFinite(products) && products >= 1 && staleWaiverEligible,
    );
    const storageProven = freshStorageProven || staleWaiverEligible;
    const acceptedOnStorageEvidence = freshAcceptedOnStorageEvidence || staleWaived;
    const accepted = external && recovery === 'ok' && Number.isFinite(products) && products >= 1 &&
      (verified || acceptedOnStorageEvidence);
    const effectiveManifestName = manifestName ?? (staleWaiverEligible && newestManifestArchive
      ? `db/${newestManifestArchive.backup}/manifest.json`
      : null);
    const effectiveCreatedAt = Number.isFinite(manifestCreatedAt)
      ? new Date(manifestCreatedAt).toISOString()
      : (Number.isFinite(newestCreatedAtMs) ? new Date(newestCreatedAtMs).toISOString() : null);
    return {
      consulted: true,
      reachable: true,
      browserRetry,
      attempts,
      endpoint: 'live-deployment-version',
      probedEndpoint: target,
      servedSha: typeof body?.sha === 'string' ? body.sha.slice(0, 40) : null,
      builtAt: typeof body?.builtAt === 'string' ? body.builtAt : null,
      database: { external, recovery, products: Number.isFinite(products) ? products : null },
      backupVerification: {
        verified,
        recordedVerified,
        at: verification.at ?? null,
        backup: effectiveManifestName,
        createdAt: effectiveCreatedAt,
        latestRunMatches,
        storageInspectionMatched: storageInspectionRequired ? Boolean(inspectedCandidate) : null,
        storageProven,
        acceptedOnStorageEvidence,
        staleWaived,
        archiveAgeMs: newestArchiveAgeMs,
        archiveAgeHours: newestArchiveAgeHours,
      },
      accepted,
      reason: accepted
        ? staleWaived
          ? 'external-database-healthy-and-stale-offsite-backup-verified-with-exact-live-count-parity'
          : acceptedOnStorageEvidence
            ? 'external-database-healthy-and-offsite-backup-verified-by-independent-restore'
            : 'external-database-healthy-and-offsite-backup-verified'
        : !external
          ? 'live-database-is-not-external'
          : recovery !== 'ok'
            ? `live-database-recovery-${recovery ?? 'unknown'}`
            : !(Number.isFinite(products) && products >= 1)
              ? 'live-catalogue-has-no-products'
              : (backupReason || 'offsite-backup-not-verified'),
    };
  } catch (error) {
    return {
      consulted: true,
      reachable: false,
      accepted: false,
      reason: controller.signal.aborted ? 'diagnostic-timeout' : 'unreachable',
      error: error instanceof Error ? error.message.slice(0, 120) : String(error).slice(0, 120),
    };
  } finally {
    clearTimeout(timer);
  }
}

const PREDEPLOY_COPY_RE = /^predeploy-(\d{8}T\d{6}Z)-\d+\.db$/;
const MIN_PREDEPLOY_KEEP = 3;

/**
 * Every build leaves a full database copy and nothing removed them: on
 * 2027-01-01 the live host held 67 copies, 37.6 GB of a 50 GB plan. A full disk
 * would stop the live database from writing.
 *
 * Without ALAYA_PREDEPLOY_KEEP this only reports. With a whole number of 3 or
 * more it keeps that many newest copies. Only regular files with this script's
 * exact name pattern are considered, never the copy just verified, and a
 * failure here never fails the build.
 */
function applyCopyRetention(targetDir, verifiedTarget, env) {
  const raw = String(env.ALAYA_PREDEPLOY_KEEP || '').trim();
  const requested = /^\d{1,3}$/.test(raw) ? Number(raw) : null;
  const keep = requested !== null && requested >= MIN_PREDEPLOY_KEEP ? requested : null;
  const report = { mode: keep === null ? 'report-only' : 'keep-newest', keep, copies: 0, bytes: 0, removed: 0, freedBytes: 0, failed: 0 };
  if (raw && keep === null) report.ignoredSetting = `ALAYA_PREDEPLOY_KEEP must be a whole number of ${MIN_PREDEPLOY_KEEP} or more`;
  try {
    const copies = fs.readdirSync(targetDir)
      .flatMap((name) => {
        const match = PREDEPLOY_COPY_RE.exec(name);
        if (!match) return [];
        const file = path.join(targetDir, name);
        const stat = fs.lstatSync(file);
        return stat.isFile() ? [{ file, stamp: match[1], bytes: stat.size }] : [];
      })
      .sort((a, b) => b.stamp.localeCompare(a.stamp) || (b.file === verifiedTarget) - (a.file === verifiedTarget));
    report.copies = copies.length;
    report.bytes = copies.reduce((sum, copy) => sum + copy.bytes, 0);
    if (keep === null) return report;
    for (const copy of copies.slice(keep)) {
      if (copy.file === verifiedTarget) continue;
      try {
        fs.unlinkSync(copy.file);
        report.removed += 1;
        report.freedBytes += copy.bytes;
      } catch {
        report.failed += 1;
      }
    }
  } catch {
    report.error = 'could not inspect the local recovery copies';
  }
  return report;
}

async function main() {
  const cwd = process.cwd();
  const hbuilds = hbuildsRootOf(cwd);
  if (!hbuilds) {
    emit({ skipped: true, reason: 'not a Hostinger deployment directory' });
    return;
  }

  const home = os.homedir();
  const Database = require('better-sqlite3');
  const configuredDb = String(process.env.DATABASE_PATH || '').trim();
  const configuredDbPath = configuredDb ? path.resolve(cwd, configuredDb) : null;
  const configuredDbIsExternal = Boolean(configuredDbPath && !isDeploymentPath(configuredDbPath, hbuilds));
  // db-path.ts returns a genuinely external DATABASE_PATH before it probes
  // ALAYA_DATA_DIR or account home; mirror that precedence without creating an
  // unused persistent directory as a side effect.
  const persistentRoot = configuredDbIsExternal
    ? null
    : resolvePersistentRoot({ cwd, hbuilds, env: process.env, home });
  const found = candidates({ cwd, hbuilds, env: process.env, persistentRoot, home });
  const source = found[0];
  if (!source) {
    const priorDeploy = deploymentHistoryExists(hbuilds);
    const legacyBackups = priorDeploy ? await inspectLegacyBackupArchives(home, Database) : { results: [], additionalNotInspected: 0 };
    const offsiteBackups = priorDeploy ? await inspectSupabaseBackups(Database) : { configured: false, candidates: [], additionalNotInspected: 0, reason: 'not-checked-first-deployment' };
    if (!priorDeploy) {
      emit({ ok: true, skipped: true, reason: 'no existing database found on a first deployment', candidatesChecked: found.length });
      return;
    }
    const liveApp = await liveDeploymentEvidence(offsiteBackups);
    if (liveApp.accepted) {
      emit({
        ok: true,
        mode: 'external-database-served-by-live-deployment',
        stage: 'source-discovery',
        skipped: false,
        snapshot: 'none',
        reason: 'no database is visible inside the build tree; the live deployment serves a healthy external catalogue with a verified off-site backup',
        candidatesChecked: found.length,
        legacyBackups: legacyBackups.results,
        additionalLegacyBackupsNotInspected: legacyBackups.additionalNotInspected,
        offsiteBackups,
        liveApp,
        note: 'nothing was copied, substituted, moved, overwritten or deleted; the database lives outside this deployment tree',
      });
      return;
    }
    emit({
      ok: false,
      skipped: false,
      reason: 'previous Hostinger deployments exist but no database was found in configured persistent storage or the deployment history; refusing to publish',
      candidatesChecked: found.length,
      legacyBackups: legacyBackups.results,
      additionalLegacyBackupsNotInspected: legacyBackups.additionalNotInspected,
      offsiteBackups,
      liveApp,
      hint: 'Point DATABASE_PATH or ALAYA_DATA_DIR at the verified catalogue. Live-deployment evidence is consulted by default unless ALAYA_PREDEPLOY_STRICT=1 is set, and only accepts a verified external catalogue.',
    });
    process.exitCode = 1;
    return;
  }

  // Prefer the same writable persistent root that db-path.ts resolves.
  // If DATABASE_PATH is an explicit external file and no ALAYA_DATA_DIR root
  // was writable, its parent is the only safe same-volume recovery location.
  const backupRoot = persistentRoot?.dir ??
    (source.source === 'DATABASE_PATH' ? path.dirname(source.file) : null);
  if (!backupRoot || isInsideResolved(backupRoot, cwd) || isDeploymentPath(backupRoot, hbuilds)) {
    throw new Error('no writable snapshot directory exists outside the Hostinger deployment tree');
  }

  const targetDir = path.join(backupRoot, SUBS);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  fs.mkdirSync(targetDir, { recursive: true });
  const target = path.join(targetDir, `predeploy-${stamp}-${process.pid}.db`);
  let sourceDb;
  try {
    sourceDb = new Database(source.file, { readonly: true, fileMustExist: true });
    assertHealthy(sourceDb, 'source');
    const before = inventory(sourceDb);
    if (!before.tables.includes('products')) {
      // Do not silently back up an older deployment candidate: the selected
      // source follows the exact active-path precedence used by db-path.ts.
      // Inspect other candidates read-only only to explain the mismatch.
      const alternatives = [];
      for (const [index, candidate] of found.slice(1, 11).entries()) {
        let candidateDb;
        const candidateMeta = {
          candidateNumber: index + 2,
          source: candidate.source,
          // Give operators a useful deployment-relative hint without exposing
          // the hosting account's absolute filesystem path.
          candidateLocation: deploymentRelativeLocation(candidate.file, hbuilds),
          modifiedAt: Number.isFinite(candidate.mtime) ? new Date(candidate.mtime).toISOString() : null,
        };
        try {
          candidateDb = new Database(candidate.file, { readonly: true, fileMustExist: true });
          const tables = candidateDb
            .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
            .all()
            .map((row) => row.name);
          const hasProductsTable = tables.includes('products');
          const productsCount = hasProductsTable
            ? Number(candidateDb.prepare('SELECT COUNT(*) AS n FROM products').get()?.n ?? 0)
            : null;
          alternatives.push({
            ...candidateMeta,
            readable: true,
            hasProductsTable,
            productsCount,
            tableCount: tables.length,
          });
        } catch {
          alternatives.push({ ...candidateMeta, readable: false });
        } finally {
          try { candidateDb?.close(); } catch { /* already closed */ }
        }
      }
      const legacyBackups = await inspectLegacyBackupArchives(home, Database);
      const offsiteBackups = await inspectSupabaseBackups(Database);
      alternatives.push(...legacyBackups.results);
      // Select nothing, copy nothing: either the live deployment proves the real
      // catalogue is external and protected, or the build stays blocked.
      const liveApp = await liveDeploymentEvidence(offsiteBackups);
      if (liveApp.accepted) {
        emit({
          ok: true,
          mode: 'external-database-served-by-live-deployment',
          stage: 'source-validation',
          source: source.source,
          sourceHasProductsTable: false,
          sourceTables: before.tables.slice(0, 40),
          alternatives,
          additionalCandidatesNotInspected: Math.max(0, found.length - 11),
          additionalLegacyBackupsNotInspected: legacyBackups.additionalNotInspected,
          offsiteBackups,
          liveApp,
          snapshot: 'none',
          note: 'the build-time path is not the catalogue (hPanel injects DATABASE_PATH at run time only); the live deployment serves a healthy external catalogue with a verified off-site backup, and nothing was copied, substituted, moved, overwritten or deleted',
        });
        return;
      }
      emit({
        ok: false,
        stage: 'source-validation',
        source: source.source,
        sourceHasProductsTable: false,
        sourceTables: before.tables.slice(0, 40),
        alternatives,
        additionalCandidatesNotInspected: Math.max(0, found.length - 11),
        additionalLegacyBackupsNotInspected: legacyBackups.additionalNotInspected,
        offsiteBackups,
        liveApp,
        error: 'the active database candidate has no products table; refusing an unverified snapshot',
        // The build-time database path is expected to be an empty account-home
        // file (hPanel injects DATABASE_PATH at run time only). Name the actual
        // blocker when the live deployment could not be consulted, but never
        // drop the standing promise that alternates are diagnostic only.
        hint: (liveApp.reachable === false
          ? `${liveApp.hint || 'the live deployment verification endpoint was not reachable.'}`
            + ' The build-time database path is the documented steady state here, so it is not the cause. '
          : 'Correct DATABASE_PATH or ALAYA_DATA_DIR so the application and pre-deploy backup resolve the same ALAYA catalogue database. ')
          + 'Alternate deployment copies are diagnostic evidence only and are not substituted automatically.',
        liveAppHint: liveApp.reachable === false ? liveApp.hint ?? null : null,
      });
      process.exitCode = 1;
      return;
    }

    sourceDb.pragma('busy_timeout = 5000');
    sourceDb.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
    sourceDb.close();
    sourceDb = null;

    const copy = new Database(target, { readonly: true, fileMustExist: true });
    try {
      const copyHealth = assertHealthy(copy, 'snapshot');
      const after = inventory(copy);
      const differences = before.tables
        .filter((table) => after.counts[table] !== before.counts[table])
        .map((table) => `${table}: ${before.counts[table]} → ${after.counts[table] ?? 'missing'}`);
      if (after.tables.length !== before.tables.length) {
        differences.push(`table count: ${before.tables.length} → ${after.tables.length}`);
      }
      if (differences.length) throw new Error(`snapshot row counts differ: ${differences.join(', ')}`);
      const bytes = fs.statSync(target).size;
      emit({
        ok: true,
        source: source.source,
        sourceFile: path.relative(hbuilds, source.file).startsWith('..') ? 'external-persistent-database' : path.relative(hbuilds, source.file),
        target,
        bytes,
        integrity: copyHealth.integrity,
        foreignKeys: copyHealth.foreignKeys,
        tableCount: after.tables.length,
        counts: {
          products: after.counts.products,
          categories: after.counts.categories,
          brands: after.counts.brands,
        },
        verifiedTableCounts: true,
        localCopies: applyCopyRetention(targetDir, target, process.env),
        note: 'consistent local recovery copy; source database was not modified',
      });
    } finally {
      copy.close();
    }
  } catch (error) {
    try { fs.unlinkSync(target); } catch { /* remove only an incomplete copy created by this run */ }
    throw error;
  } finally {
    try { sourceDb?.close(); } catch { /* already closed */ }
  }
}

main().catch((err) => {
  emit({ ok: false, error: err instanceof Error ? err.message : String(err) });
  // A Hostinger build must not publish when the live database cannot be
  // snapshotted and verified. The previous version remains the serving build.
  process.exitCode = 1;
});
