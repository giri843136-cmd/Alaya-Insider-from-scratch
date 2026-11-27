import fs from 'fs';
import path from 'path';

import { ensureBootstrap, insideDeploymentTree, rescuePreviousDeploymentDb, resolvePersistRoot } from './persist-root';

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

/** Copy the database and its WAL sidecars; a missing sidecar is not fatal. */
function copyDatabaseSet(from: string, to: string): boolean {
  try {
    fs.copyFileSync(from, to);
  } catch {
    return false;
  }
  for (const suffix of ['-wal', '-shm']) {
    if (exists(from + suffix)) {
      try {
        fs.copyFileSync(from + suffix, to + suffix);
      } catch {
        /* a missing sidecar is not fatal */
      }
    }
  }
  return true;
}

export function resolveDbLocation(cwd: string = process.cwd()): DbLocation {
  if (cached) return cached;

  const fromEnv = (process.env.DATABASE_PATH || '').trim();
  if (fromEnv) {
    const abs = path.resolve(cwd, fromEnv);
    const external = !abs.startsWith(path.resolve(cwd) + path.sep);

    // An operator path OUTSIDE the deployment is used verbatim, as always.
    if (external) {
      cached = { path: abs, source: 'env', external: true, migrated: false };
      return cached;
    }

    // ── A path INSIDE the deployment is not where the database can live ────
    // Hostinger replaces the deployment directory on every deploy, so this path
    // is destroyed by the next one. Rather than second-guess the operator
    // silently, the file is CARRIED ACROSS to the persistent root first, and the
    // move is reported (`migrated`, `reason`) so /api/version tells the truth.
    //
    // Only inside a deployment tree: on an ordinary checkout or a test, an
    // explicit DATABASE_PATH stays verbatim, exactly as the owner's rule says.
    if (!insideDeploymentTree(cwd)) {
      cached = { path: abs, source: 'env', external: false, migrated: false };
      return cached;
    }
    const root = resolvePersistRoot({ cwd });
    if (!root.dir) {
      cached = {
        path: abs,
        source: 'env',
        external: false,
        migrated: false,
        reason: 'DATABASE_PATH points inside the deployment and no persistent directory is available',
      };
      return cached;
    }
    const target = path.join(root.dir, 'alaya.db');
    let migrated = false;
    let reason = 'DATABASE_PATH pointed inside the deployment; the persistent copy is authoritative';
    if (!exists(target)) {
      const rescued = rescuePreviousDeploymentDb(root.dir, { cwd });
      if (rescued.adopted) {
        reason = 'adopted the database the previous deployment was serving';
      } else if (exists(abs)) {
        migrated = copyDatabaseSet(abs, target);
      }
    }
    ensureBootstrap(root.dir, { cwd, source: root.source });
    cached = {
      path: target,
      source: 'external',
      external: true,
      migrated,
      reason,
    };
    return cached;
  }

  const localPath = path.resolve(cwd, LOCAL_DB);
  const root = resolvePersistRoot({ cwd });

  if (!root.dir) {
    cached = {
      path: localPath,
      source: 'deploy-dir',
      external: false,
      migrated: false,
      reason: root.reasons.length
        ? 'no writable persistent directory was found outside the deployment'
        : 'the directory next to the deployment is not writable on this host',
    };
    return cached;
  }

  const externalPath = path.join(root.dir, 'alaya.db');

  if (exists(externalPath)) {
    // Already migrated on a previous boot: it wins, always. A stale copy inside
    // the deploy must never take over just because a deploy recreated it.
    ensureBootstrap(root.dir, { cwd, source: root.source });
    cached = { path: externalPath, source: 'external', external: true, migrated: false };
    return cached;
  }

  // First boot with the persistent location available: carry the current
  // database across so nothing the owner already did is lost. If this boot is
  // the first one AFTER a deploy there is nothing here — the previous build's
  // database is still on disk, so it is adopted instead of starting empty.
  const rescued = rescuePreviousDeploymentDb(root.dir, { cwd });
  let migrated = false;
  if (rescued.adopted) {
    ensureBootstrap(root.dir, { cwd, source: root.source });
    cached = {
      path: rescued.adopted,
      source: 'external',
      external: true,
      migrated: false,
      reason: 'adopted the database the previous deployment was serving',
    };
    return cached;
  }
  if (exists(localPath)) {
    if (!copyDatabaseSet(localPath, externalPath)) {
      cached = {
        path: localPath,
        source: 'deploy-dir',
        external: false,
        migrated: false,
        reason: 'could not copy the database out of the deployment',
      };
      return cached;
    }
    migrated = true;
  }

  ensureBootstrap(root.dir, { cwd, source: root.source });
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
  // Reasons can name directories; the description must not (this endpoint is
  // reachable without a session and must never leak a filesystem path).
  const safe = rest.reason ? { ...rest, reason: 'see server logs' } : rest;
  return { ...safe, backend };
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
