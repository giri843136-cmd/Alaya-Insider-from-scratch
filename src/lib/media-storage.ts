import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { insideDeploymentTree, resolvePersistRoot } from './persist-root';

export interface MediaStorageInfo {
  dir: string;
  persistent: boolean;
  reason?: string;
}

let cachedInfo: MediaStorageInfo | null = null;
let cachedResolvedDefault: MediaStorageInfo | null = null;
let migrationComplete = false;

export function resolveMediaStorage(
  cwd = process.cwd(),
  env: NodeJS.ProcessEnv = process.env,
  home = os.homedir(),
): MediaStorageInfo {
  const isDefault = cwd === process.cwd() && env === process.env && home === os.homedir();
  if (isDefault && cachedResolvedDefault) return cachedResolvedDefault;
  const finish = (info: MediaStorageInfo): MediaStorageInfo => {
    if (isDefault) cachedResolvedDefault = info;
    return info;
  };
  const localDir = path.resolve(cwd, 'uploads/images');
  const explicitMediaDir = String(env.ALAYA_MEDIA_DIR || '').trim();

  if (explicitMediaDir) {
    const dir = path.resolve(cwd, explicitMediaDir);
    if (insideDeploymentTree(dir) || dir === path.resolve(cwd) || dir.startsWith(path.resolve(cwd) + path.sep)) {
      return finish({ dir: localDir, persistent: false, reason: 'ALAYA_MEDIA_DIR must point outside the application and deployment tree' });
    }
    return finish({ dir, persistent: true });
  }

  if (!insideDeploymentTree(cwd)) {
    // Keep local development and isolated tests self-contained.
    return finish({ dir: localDir, persistent: false });
  }

  const persist = resolvePersistRoot({ cwd, env, home });
  if (!persist.dir) {
    return finish({
      dir: localDir,
      persistent: false,
      reason: persist.reasons.join('; ') || 'no writable deployment-external data directory',
    });
  }
  return finish({ dir: path.join(persist.dir, 'uploads', 'images'), persistent: true });
}

/**
 * Copy any legacy app-local uploads into the new persistent media directory.
 * Copy is additive, non-destructive and idempotent: source files are never
 * removed, symlinks are never followed, and an existing destination wins.
 */
export function migrateLegacyMedia(
  legacyDir: string,
  persistentDir: string,
  markerPath: string,
): { copied: number; skipped: number; alreadyMigrated: boolean } {
  if (fs.existsSync(markerPath)) return { copied: 0, skipped: 0, alreadyMigrated: true };

  fs.mkdirSync(persistentDir, { recursive: true });
  const lockPath = markerPath + '.lock';
  let lockFd: number | null = null;
  const deadline = Date.now() + 10_000;
  const sleep = new Int32Array(new SharedArrayBuffer(4));

  while (lockFd === null && Date.now() < deadline) {
    if (fs.existsSync(markerPath)) return { copied: 0, skipped: 0, alreadyMigrated: true };
    try {
      lockFd = fs.openSync(lockPath, 'wx', 0o600);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      try {
        const stat = fs.statSync(lockPath);
        if (Date.now() - stat.mtimeMs > 10 * 60_000) {
          // Recover only a clearly abandoned migration lock.
          fs.unlinkSync(lockPath);
          continue;
        }
      } catch {
        continue;
      }
      Atomics.wait(sleep, 0, 0, 25);
    }
  }
  if (lockFd === null) {
    if (fs.existsSync(markerPath)) return { copied: 0, skipped: 0, alreadyMigrated: true };
    throw new Error('media migration is already running; retry the request');
  }

  let copied = 0;
  let skipped = 0;
  try {
    let legacyIsRealDirectory = false;
    try {
      const legacyStat = fs.lstatSync(legacyDir);
      legacyIsRealDirectory = legacyStat.isDirectory() && !legacyStat.isSymbolicLink();
    } catch {
      legacyIsRealDirectory = false;
    }
    if (legacyIsRealDirectory) {
      for (const entry of fs.readdirSync(legacyDir, { withFileTypes: true })) {
        // Never follow symlinks or copy nested directories from the old upload
        // area into a public-serving directory.
        if (!entry.isFile() || entry.isSymbolicLink()) {
          skipped += 1;
          continue;
        }
        const from = path.join(legacyDir, entry.name);
        const to = path.join(persistentDir, entry.name);
        try {
          fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
          copied += 1;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'EEXIST') skipped += 1;
          else throw error;
        }
      }
    }

    const record = JSON.stringify({
      migratedAt: new Date().toISOString(),
      copied,
      skipped,
      source: 'application uploads/images',
      note: 'Legacy image files copied to the deployment-external media directory; original files retained.',
    }, null, 2) + '\n';
    const temp = markerPath + '.' + process.pid + '.tmp';
    fs.writeFileSync(temp, record, { flag: 'wx', mode: 0o600 });
    fs.renameSync(temp, markerPath);
    return { copied, skipped, alreadyMigrated: false };
  } finally {
    try { fs.closeSync(lockFd); } catch { /* already closed */ }
    try { fs.unlinkSync(lockPath); } catch { /* lock cleanup is best effort */ }
  }
}

/** Resolve and prepare the media directory once per process. */
export function ensureMediaStorage(): MediaStorageInfo {
  if (cachedInfo && (!cachedInfo.persistent || migrationComplete)) return cachedInfo;

  const info = resolveMediaStorage();
  if (insideDeploymentTree(process.cwd()) && !info.persistent) {
    throw new Error(info.reason || 'Persistent media storage is unavailable on this deployment.');
  }

  fs.mkdirSync(info.dir, { recursive: true });
  if (info.persistent) {
    const legacy = path.resolve(process.cwd(), 'uploads/images');
    const marker = path.join(info.dir, '.media-migrated-v1.json');
    migrateLegacyMedia(legacy, info.dir, marker);
    migrationComplete = true;
  }
  cachedInfo = info;
  return info;
}
