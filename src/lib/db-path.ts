import fs from 'fs';
import path from 'path';

/**
 * WHERE THE DATABASE LIVES — and why it must not live inside the deploy.
 *
 * Owner (2026-11-27): "again its showing … products: 21 … what is going on".
 * They had deleted a product; the panel kept it for hours; then a deploy put it
 * back, together with its image file. Nothing was wrong with the delete:
 *
 *   `data/alaya.db` sits INSIDE the deployment directory. A git deploy replaces
 *   that directory, so every deploy starts from a brand-new, empty database,
 *   which the boot loader fills from `data/seed/catalogue.json` — a build-time
 *   snapshot that still lists the deleted product. The purge tombstones lived
 *   only in the database that had just been thrown away, so nothing could
 *   remember the deletion.
 *
 * Same mechanism explains everything the owner has reported for weeks: "changes
 * appear then disappear", "it changes back", "sometimes it is there and
 * sometimes not". Restarts were fine; DEPLOYS reset the world.
 *
 * THE FIX, without asking the owner to configure anything: keep the database in
 * a sibling directory of the deployment — `../alaya-data/alaya.db` — which a
 * deploy does not replace. Precedence:
 *
 *   1. `DATABASE_PATH` set → use it, verbatim. Never second-guess an operator
 *      (tests, CI and any host that already points somewhere sane rely on this).
 *   2. otherwise, if the sibling directory can be created and written → use it,
 *      and migrate an existing in-deploy database into it once.
 *   3. otherwise (read-only host, container with only cwd) → `./data/alaya.db`,
 *      exactly as before. A host that cannot be helped must not be broken.
 *
 * Self-healing both ways: if the external file is there, it wins over a local
 * one (that is the whole point); if only a local one exists, it is copied out.
 * Nothing is deleted — the in-deploy file is left in place as a fallback copy.
 */

export const LOCAL_DB = path.join('data', 'alaya.db');
export const EXTERNAL_DIR = 'alaya-data';

export type DbLocation = {
  /** Absolute path actually used. */
  path: string;
  /** How it was chosen. */
  source: 'env' | 'external' | 'deploy-dir';
  /** True when the file lives outside the deployment directory. */
  external: boolean;
  /** True when this process copied an existing database out of the deploy. */
  migrated: boolean;
  /** Why the external location was refused, when it was. */
  reason?: string;
};

let cached: DbLocation | null = null;

/** Only for tests / after an env change. */
export function resetDbLocationCache(): void {
  cached = null;
}

function canWriteDir(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, '.write-probe');
    fs.writeFileSync(probe, '1');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

function exists(p: string): boolean {
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
}

export function resolveDbLocation(cwd: string = process.cwd()): DbLocation {
  if (cached) return cached;

  const fromEnv = (process.env.DATABASE_PATH || '').trim();
  if (fromEnv) {
    const abs = path.resolve(cwd, fromEnv);
    const external = !abs.startsWith(path.resolve(cwd) + path.sep);
    cached = { path: abs, source: 'env', external, migrated: false };
    return cached;
  }

  const localPath = path.resolve(cwd, LOCAL_DB);
  const externalDir = path.resolve(cwd, '..', EXTERNAL_DIR);
  const externalPath = path.join(externalDir, 'alaya.db');

  if (exists(externalPath)) {
    // Already migrated on a previous boot: it wins, always. A stale copy inside
    // the deploy must never take over just because a deploy recreated it.
    cached = { path: externalPath, source: 'external', external: true, migrated: false };
    return cached;
  }

  const writable = canWriteDir(externalDir);
  if (!writable) {
    cached = {
      path: localPath,
      source: 'deploy-dir',
      external: false,
      migrated: false,
      reason: 'the directory next to the deployment is not writable on this host',
    };
    return cached;
  }

  // First boot with the external location available: carry the current
  // database across so nothing the owner already did is lost.
  let migrated = false;
  if (exists(localPath)) {
    try {
      fs.copyFileSync(localPath, externalPath);
      // WAL sidecars must travel with it or the copy can be behind.
      for (const suffix of ['-wal', '-shm']) {
        if (exists(localPath + suffix)) {
          try {
            fs.copyFileSync(localPath + suffix, externalPath + suffix);
          } catch {
            /* a missing sidecar is not fatal */
          }
        }
      }
      migrated = true;
    } catch (e: any) {
      cached = {
        path: localPath,
        source: 'deploy-dir',
        external: false,
        migrated: false,
        reason: `could not copy the database out of the deployment (${e?.message || 'unknown error'})`,
      };
      return cached;
    }
  }

  cached = { path: externalPath, source: 'external', external: true, migrated };
  return cached;
}

/**
 * Safe description for /api/version and the panel — booleans only, never a
 * filesystem path (an endpoint reachable without a session must not leak one).
 */
export function describeDbLocation(): Omit<DbLocation, 'path'> & { backend: string } {
  const backend = (process.env.DB_BACKEND || 'sqlite').toLowerCase();
  if (backend === 'postgres') {
    return { source: 'env', external: true, migrated: false, backend };
  }
  let loc: DbLocation;
  try {
    loc = resolveDbLocation();
  } catch {
    return { source: 'deploy-dir', external: false, migrated: false, backend, reason: 'could not resolve a location' };
  }
  const { path: _omit, ...rest } = loc;
  void _omit;
  return { ...rest, backend };
}

/**
 * Where a catalogue snapshot can be kept so that a DEPLOY cannot lose it.
 *
 * "Save snapshot on server" used to write into `data/seed/`, which lives inside
 * the deployment — the very directory a deploy replaces. So the snapshot the
 * owner took to make their catalogue final was thrown away by the next deploy,
 * and that deploy re-seeded from the build-time copy instead.
 *
 * When the database itself lives outside the deployment, the snapshot is written
 * beside it and read first at boot. Returns null when the database is inside the
 * deployment (nothing outside exists to write to).
 */
export function persistentSeedPath(): string | null {
  try {
    const loc = resolveDbLocation();
    if (!loc.external) return null;
    return path.join(path.dirname(loc.path), 'catalogue-seed.json');
  } catch {
    return null;
  }
}
