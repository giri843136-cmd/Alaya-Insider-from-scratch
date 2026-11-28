import fs from 'fs';
import path from 'path';

import { adoptPreviousDatabase, consistentCopy } from './db-adopt';
import { ensureBootstrap, insideDeploymentTree, resolvePersistRoot } from './persist-root';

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
  /**
   * What happened to the data this process serves:
   *   ok      — an existing database was adopted/verified (or already in place)
   *   fresh   — no database has ever existed here; this is a first boot
   *   in-place— the real database is being served from inside the deployment
   *             because no persistent directory is writable (data intact, but
   *             a deploy can still replace it)
   *   failed  — a database exists and could NOT be adopted; opening one is
   *             refused so nothing is silently re-seeded
   */
  recovery?: 'ok' | 'fresh' | 'in-place' | 'failed';
  /** Per-table row counts of the adopted database. Never any path. */
  counts?: Record<string, number>;
  /** Candidate sources that were rejected, by file name only. */
  attempts?: { file: string; error?: string }[];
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

  const deployment = insideDeploymentTree(cwd);
  const fromEnv = (process.env.DATABASE_PATH || '').trim();
  const localPath = path.resolve(cwd, LOCAL_DB);

  const envPath = fromEnv ? path.resolve(cwd, fromEnv) : null;
  const envInsideApp = !!envPath && (envPath === path.resolve(cwd) || envPath.startsWith(path.resolve(cwd) + path.sep));
  const envInsideDeploymentTree = !!envPath && insideDeploymentTree(envPath);

  // An explicit DATABASE_PATH is persistent ONLY when it is outside every
  // Hostinger hbuilds tree. Being outside the current version's cwd is not
  // enough: an absolute path into hbuilds/versions/<old-id> is still removed
  // when Hostinger prunes releases. This is the same policy used by
  // persist-root.ts and the pre-deploy snapshot guard.
  if (fromEnv && envPath && !envInsideDeploymentTree && !envInsideApp) {
    cached = { path: envPath, source: 'env', external: true, migrated: false, recovery: 'ok' };
    return cached;
  }

  // On ordinary hosts, preserve the historical explicit path behavior even
  // when it is under the current working directory. On Hostinger, any hbuilds
  // path is deployment-owned and is redirected to persistent storage.
  const envInside = envPath && !envInsideDeploymentTree ? envPath : null;
  if (envInside && !deployment) {
    cached = { path: envInside, source: 'env', external: false, migrated: false, recovery: 'ok' };
    return cached;
  }

  const root = resolvePersistRoot({ cwd });
  const target = root.dir ? path.join(root.dir, 'alaya.db') : null;

  // ── 2. No writable persistent directory ────────────────────────────────────
  if (!target) {
    // Only serve an explicitly configured in-place DB when it is inside
    // this exact release directory. A stale DATABASE_PATH into another
    // hbuilds version is a recovery candidate, not the active database.
    const inPlace = envInside && (envInside === path.resolve(cwd) || envInside.startsWith(path.resolve(cwd) + path.sep)) && exists(envInside)
      ? envInside
      : exists(localPath) ? localPath : null;
    if (inPlace) {
      // Even when persistence is unavailable, an existing file must still be a
      // healthy ALAYA catalogue. Never extend an unrelated/corrupt SQLite file
      // with an empty schema merely because it is the only file we can reach.
      const verification = verifySafely(inPlace);
      const problems = verification
        ? [
            ...(verification.integrity === 'ok' ? [] : [`integrity_check: ${verification.integrity}`]),
            ...(verification.foreignKeys === 'ok' ? [] : [`foreign_key_check: ${verification.foreignKeys}`]),
            ...(verification.tables.includes('products') ? [] : ['required products table is missing']),
          ]
        : ['database could not be opened and verified'];
      const source = envInside && envInside === inPlace ? 'env' : 'deploy-dir';
      if (problems.length > 0) {
        const detail = problems.join('; ');
        cached = {
          path: inPlace,
          source,
          external: false,
          migrated: false,
          recovery: 'failed',
          reason: `the in-place database is not a verified ALAYA catalogue (${detail}); refusing to initialise or seed a replacement and preserving the original file`,
          ...(verification ? { counts: verification.counts } : {}),
          attempts: [{ file: path.basename(inPlace), error: detail }],
        };
        return cached;
      }
      cached = {
        path: inPlace,
        source,
        external: false,
        migrated: false,
        recovery: 'in-place',
        counts: verification?.counts,
        reason:
          'no writable directory outside the deployment was found; the verified ALAYA database is served in place and is NOT protected from the next deploy',
      };
      return cached;
    }
    const sources = listPreviousDatabasesSafely(cwd);
    cached = {
      path: localPath,
      source: 'deploy-dir',
      external: false,
      migrated: false,
      recovery: sources.length ? 'failed' : 'fresh',
      attempts: sources.map((f) => ({ file: path.basename(f), error: 'no writable persistent directory' })),
      reason: sources.length
        ? 'a previous database exists but there is nowhere writable to adopt it; refusing to start a fresh catalogue'
        : 'no writable persistent directory and no previous database; starting from scratch',
    };
    return cached;
  }

  // ── 3. Adopt, verify, publish. Never invent data. ──────────────────────────
  let adoption = adoptPreviousDatabase(target, cwd);

  // A non-deployment host (checkout, CI, a plain VPS) with a local database and
  // no hbuilds history: carry it out consistently, exactly as before.
  if (adoption.status === 'fresh' && !deployment && exists(localPath)) {
    try {
      const copied = consistentCopy(localPath, target);
      adoption = {
        status: 'adopted',
        path: target,
        from: localPath,
        reason: 'carried the in-deployment database out to the persistent root',
        ...copied,
        attempts: [],
        preserved: [localPath],
      };
    } catch (err) {
      adoption = {
        status: 'failed',
        path: null,
        reason: 'the in-deployment database could not be copied consistently; refusing to start a fresh catalogue',
        attempts: [{ file: localPath, ok: false, error: err instanceof Error ? err.message : String(err) }],
        preserved: [localPath],
      };
    }
  }

  if (adoption.status === 'failed') {
    cached = {
      path: target,
      source: 'external',
      external: true,
      migrated: false,
      recovery: 'failed',
      reason: adoption.reason,
      attempts: adoption.attempts.map((a) => ({ file: path.basename(a.file), error: a.error })),
    };
    return cached;
  }

  ensureBootstrap(root.dir, { cwd, source: root.source });
  cached = {
    path: target,
    source: 'external',
    external: true,
    migrated: adoption.status === 'adopted',
    recovery: adoption.status === 'fresh' ? 'fresh' : 'ok',
    counts: adoption.counts,
    reason: adoption.reason,
    attempts: adoption.attempts.filter((a) => !a.ok).map((a) => ({ file: path.basename(a.file), error: a.error })),
  };
  return cached;
}

/** Full read-only verification for an existing in-place database. Never throws outward. */
function verifySafely(file: string): {
  integrity: string;
  foreignKeys: string;
  counts: Record<string, number>;
  tables: string[];
} | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { verifyDatabase } = require('./db-adopt');
    return verifyDatabase(file);
  } catch {
    return null;
  }
}

function listPreviousDatabasesSafely(cwd: string): string[] {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { listPreviousDatabases } = require('./db-adopt');
  return listPreviousDatabases(cwd).map((s: { file: string }) => s.file);
}

/**
 * Safe description for /api/version and the panel — booleans only, never a
 * filesystem path (an endpoint reachable without a session must not leak one).
 */
function describePersistRoot(): { source: string; chosen: boolean } {
  try {
    const root = resolvePersistRoot();
    // Source name only ('env' | 'home' | 'sibling' | 'none'). The directory
    // itself is never exposed: this endpoint needs no session.
    return { source: root.source, chosen: Boolean(root.dir) };
  } catch {
    return { source: 'none', chosen: false };
  }
}

export function describeDbLocation(): Omit<DbLocation, 'path'> & {
  backend: string;
  persistRoot: { source: string; chosen: boolean };
} {
  const backend = (process.env.DB_BACKEND || 'sqlite').toLowerCase();
  if (backend === 'postgres') {
    return { source: 'env', external: true, migrated: false, backend, persistRoot: { source: 'none', chosen: false } };
  }
  let loc: DbLocation;
  try {
    loc = resolveDbLocation();
  } catch {
    return {
      source: 'deploy-dir',
      external: false,
      migrated: false,
      backend,
      reason: 'could not resolve a location',
      persistRoot: { source: 'none', chosen: false },
    };
  }
  const { path: _omit, ...rest } = loc;
  void _omit;
  // Reasons can name directories; the description must not (this endpoint is
  // reachable without a session and must never leak a filesystem path).
  const safe = rest.reason ? { ...rest, reason: 'see server logs' } : rest;
  return { ...safe, persistRoot: describePersistRoot(), backend };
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
