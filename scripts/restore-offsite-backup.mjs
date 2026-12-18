#!/usr/bin/env node
/**
 * Isolated offsite-backup restore CLI for ALAYA INSIDER (ALY-001 / ALY-013).
 *
 * Downloads (or reads from `--from-dir`) `manifest.json` and every listed
 * `catalogue.db.gz.part-NN`, verifies exact byte length + SHA-256 per part,
 * concatenates in order, gunzips into an isolated temp directory (never inside
 * the repo or live runtime DB directory), and runs read-only PRAGMA integrity_check.
 *
 * Usage:
 *   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_KEY=<key> \
 *     node scripts/restore-offsite-backup.mjs --prefix db/2026-12-11T160509-be1924e9 --out /tmp/alaya-restore
 *
 *   node scripts/restore-offsite-backup.mjs --from-dir /path/to/downloaded --out /tmp/alaya-restore
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import zlib from 'node:zlib';
import Database from 'better-sqlite3';

const SAFE_SEGMENT = /^[a-z0-9][a-z0-9._:/-]{1,240}$/i;

function argValue(flag) {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && idx + 1 < process.argv.length ? process.argv[idx + 1] : null;
}

function canonicalPath(p) {
  const abs = path.resolve(p);
  try {
    return fs.realpathSync(abs).toLowerCase();
  } catch {
    return abs.toLowerCase();
  }
}

function assertIsolatedOutputDir(outDir) {
  const target = canonicalPath(outDir);
  const dbPath = process.env.DATABASE_PATH ? canonicalPath(process.env.DATABASE_PATH) : null;
  const dbDir = dbPath ? path.dirname(dbPath) : null;
  // A DATABASE_PATH sitting directly in os.tmpdir() is a throwaway dev/CI
  // database (e.g. CI's DATABASE_PATH=/tmp/alaya-ci.db): os.tmpdir() is shared
  // scratch, and a restore lands in its own mkdtemp subdirectory, so it cannot
  // collide with that DB file. Blocking all of os.tmpdir() would refuse every
  // legitimate temp restore — exactly what turned CI red on this suite.
  const dbDirIsTmpdir = dbDir !== null && dbDir === canonicalPath(os.tmpdir());
  const blockedPrefixes = [
    canonicalPath(process.cwd()),
    canonicalPath(path.join(process.cwd(), 'data')),
    canonicalPath(path.join(process.cwd(), '..', 'alaya-data')),
    dbDirIsTmpdir ? null : dbDir,
  ].filter(Boolean);

  // The live DB file itself is always off-limits, wherever it lives.
  if (dbPath && target === dbPath) {
    throw new Error(
      `REFUSED: --out "${outDir}" overlaps repository or live runtime data directory (${dbPath}). Restore strictly into os.tmpdir() or external scratch.`,
    );
  }

  for (const blocked of blockedPrefixes) {
    if (target === blocked || target.startsWith(blocked + path.sep)) {
      throw new Error(
        `REFUSED: --out "${outDir}" overlaps repository or live runtime data directory (${blocked}). Restore strictly into os.tmpdir() or external scratch.`,
      );
    }
  }
}

function authHeaders(key) {
  const trimmed = key.trim();
  const isJwt = /^eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(trimmed);
  return isJwt ? { apikey: trimmed, Authorization: `Bearer ${trimmed}` } : { apikey: trimmed };
}

export async function restoreFromSources({ fetchObject, outDir }) {
  assertIsolatedOutputDir(outDir);
  fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });

  const manifestBuf = await fetchObject('manifest.json');
  const manifest = JSON.parse(manifestBuf.toString('utf8'));
  if (!manifest || manifest.format !== 1 || !Array.isArray(manifest.parts) || manifest.parts.length === 0) {
    throw new Error('Invalid backup manifest: missing format=1 or non-empty parts[]');
  }

  fs.writeFileSync(path.join(outDir, 'backup-manifest.json'), manifestBuf, { mode: 0o600 });
  const combinedGzPath = path.join(outDir, 'catalogue.db.gz');
  const restoredDbPath = path.join(outDir, 'catalogue.db');
  const gzOut = fs.openSync(combinedGzPath, 'w', 0o600);
  const verifiedParts = [];
  let totalGzipBytes = 0;

  try {
    for (const part of manifest.parts) {
      if (!part?.name || !SAFE_SEGMENT.test(part.name) || part.name.includes('..')) {
        throw new Error(`Unsafe part name in manifest: ${part?.name}`);
      }
      const partBuf = await fetchObject(part.name);
      const actualSha = crypto.createHash('sha256').update(partBuf).digest('hex');
      if (partBuf.length !== part.bytes) {
        throw new Error(
          `Part size mismatch for ${part.name}: expected ${part.bytes} bytes, got ${partBuf.length} bytes`,
        );
      }
      if (actualSha !== String(part.sha256 || '').toLowerCase()) {
        throw new Error(
          `Part SHA-256 mismatch for ${part.name}: expected ${part.sha256}, got ${actualSha}`,
        );
      }
      fs.writeSync(gzOut, partBuf);
      totalGzipBytes += partBuf.length;
      verifiedParts.push({ name: part.name, bytes: partBuf.length, sha256: actualSha });
    }
  } finally {
    fs.closeSync(gzOut);
  }

  if (typeof manifest.gzip_bytes === 'number' && totalGzipBytes !== manifest.gzip_bytes) {
    throw new Error(
      `Combined gzip size mismatch: expected ${manifest.gzip_bytes} bytes, got ${totalGzipBytes} bytes`,
    );
  }

  await pipeline(
    fs.createReadStream(combinedGzPath),
    zlib.createGunzip(),
    fs.createWriteStream(restoredDbPath, { mode: 0o600 }),
  );

  const restoredBytes = fs.statSync(restoredDbPath).size;
  if (typeof manifest.database_bytes === 'number' && restoredBytes !== manifest.database_bytes) {
    throw new Error(
      `Restored SQLite byte size mismatch: expected ${manifest.database_bytes}, got ${restoredBytes}`,
    );
  }

  const db = new Database(restoredDbPath, { readonly: true, fileMustExist: true });
  let integrityCheck = 'failed';
  let productCount = null;
  try {
    const checkRows = db.prepare('PRAGMA integrity_check').all();
    integrityCheck = checkRows.map((r) => Object.values(r)[0]).join('; ');
    if (integrityCheck !== 'ok') {
      throw new Error(`PRAGMA integrity_check failed: ${integrityCheck}`);
    }
    const tables = new Set(
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name),
    );
    if (tables.has('products')) {
      productCount = db.prepare('SELECT COUNT(*) AS c FROM products').get().c;
    }
  } finally {
    db.close();
  }

  return {
    ok: true,
    createdAt: manifest.created_at || null,
    outDir,
    restoredDbPath,
    partsVerified: verifiedParts.length,
    parts: verifiedParts,
    totalGzipBytes,
    restoredBytes,
    manifestProducts: manifest.products ?? null,
    restoredProducts: productCount,
    integrityCheck,
  };
}

async function main() {
  const outArg = argValue('--out');
  const prefixArg = argValue('--prefix');
  const fromDirArg = argValue('--from-dir');
  if (!outArg || (!prefixArg && !fromDirArg)) {
    console.error(
      'Usage:\n  node scripts/restore-offsite-backup.mjs --prefix <db/YYYY-MM-DD...> --out <isolated-temp-dir>\n  node scripts/restore-offsite-backup.mjs --from-dir <local-parts-dir> --out <isolated-temp-dir>',
    );
    process.exit(2);
  }

  const outDir = path.resolve(outArg);
  let fetchObject;

  if (fromDirArg) {
    const srcRoot = path.resolve(fromDirArg);
    fetchObject = async (objectName) => {
      const direct = path.join(srcRoot, path.basename(objectName));
      const nested = path.join(srcRoot, objectName);
      const target = fs.existsSync(nested) ? nested : direct;
      if (!fs.existsSync(target)) {
        throw new Error(`Missing local backup file: ${objectName}`);
      }
      return fs.readFileSync(target);
    };
  } else {
    const url = (argValue('--url') || process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
    const key = (
      process.env.SUPABASE_SERVICE_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_SECRET_KEY ||
      ''
    ).trim();
    const bucket = (argValue('--bucket') || process.env.BACKUP_BUCKET || 'alaya-backups').trim();
    if (!url || !key) {
      console.error(
        'REFUSED: SUPABASE_URL and SUPABASE_SERVICE_KEY (or SUPABASE_SERVICE_ROLE_KEY / SUPABASE_SECRET_KEY) must be set to download from private bucket "' +
          bucket +
          '".',
      );
      process.exit(2);
    }
    const prefix = prefixArg.replace(/^\/+|\/+$/g, '');
    const headers = authHeaders(key);
    fetchObject = async (objectName) => {
      const objectPath = objectName.includes('/') ? objectName : `${prefix}/${objectName}`;
      const res = await fetch(`${url}/storage/v1/object/${bucket}/${objectPath}`, { headers });
      if (!res.ok) {
        throw new Error(`Download failed for ${objectPath}: HTTP ${res.status}`);
      }
      return Buffer.from(await res.arrayBuffer());
    };
  }

  const summary = await restoreFromSources({ fetchObject, outDir });
  console.log(JSON.stringify(summary, null, 2));
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('restore-offsite-backup.mjs')) {
  main().catch((err) => {
    console.error(err?.message || String(err));
    process.exit(1);
  });
}
