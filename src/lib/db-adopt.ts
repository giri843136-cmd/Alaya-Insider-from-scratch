/**
 * DATABASE ADOPTION — fail-closed, consistent, verifiable.
 *
 * The owner's requirement (2026-11-27, final review):
 *
 *   "The application must never silently initialize a fresh production
 *    catalogue when the existing production database cannot be recovered. If
 *    recovery fails, stop database initialization and seeding, preserve every
 *    available source file and report a clear error."
 *
 * So this module has exactly one job and one policy:
 *
 *   • Adopt the previous deployment's database into the persistent root using a
 *     CONSISTENT copy — SQLite's own `VACUUM INTO`, never a raw copy of `.db`
 *     plus `-wal`/`-shm` taken at different instants.
 *   • Verify what was adopted: `integrity_check`, `foreign_key_check`, and the
 *     row count of every table.
 *   • Publish it atomically: write to a temporary file, fsync, rename. An
 *     interrupted copy leaves the target untouched and no debris behind.
 *   • If a database exists but no candidate can be verified, FAIL. The caller
 *     refuses to open (and therefore refuses to seed) and reports it.
 *   • Never delete or rewrite a source file, ever.
 *
 * The only case that may create a brand-new database is the one where no
 * database has ever existed anywhere — a genuinely first deployment.
 */
import fs from 'fs';
import path from 'path';

export interface DbCounts {
  [table: string]: number;
}

export interface SourceAttempt {
  file: string;
  ok: boolean;
  error?: string;
}

export type AdoptionStatus = 'existing' | 'adopted' | 'fresh' | 'failed';

export interface AdoptionResult {
  status: AdoptionStatus;
  path: string | null;
  from?: string;
  reason: string;
  integrity?: string;
  foreignKeys?: string;
  counts?: DbCounts;
  attempts: SourceAttempt[];
  /** Every source file that was found, whether usable or not. Never modified. */
  preserved: string[];
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function exists(p: string): boolean {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

/** better-sqlite3 is a server dependency; loaded lazily so bundlers stay happy. */
function openDatabase(file: string, readonly: boolean): any {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const Database = require('better-sqlite3');
  return new Database(file, readonly ? { readonly: true, fileMustExist: true } : { fileMustExist: true });
}

/** Integrity, relationships and per-table counts — the three things the owner asked to see. */
export function verifyDatabase(file: string): {
  integrity: string;
  foreignKeys: string;
  counts: DbCounts;
  tables: string[];
} {
  const db = openDatabase(file, true);
  try {
    db.pragma('busy_timeout = 5000');
    const integrity = String(db.pragma('integrity_check', { simple: true }));
    const fkRows = db.pragma('foreign_key_check') as unknown[];
    const tables = (db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all() as { name: string }[]).map((r) => r.name);

    const counts: DbCounts = {};
    for (const table of tables) {
      // Identifiers come from sqlite_master, and are quoted defensively anyway.
      counts[table] = (db.prepare(`SELECT COUNT(*) AS n FROM "${table.replace(/"/g, '""')}"`).get() as { n: number }).n;
    }
    return {
      integrity,
      foreignKeys: Array.isArray(fkRows) && fkRows.length === 0 ? 'ok' : `${Array.isArray(fkRows) ? fkRows.length : 'unknown'} violation(s)`,
      counts,
      tables,
    };
  } finally {
    db.close();
  }
}

function fsyncFile(file: string): void {
  try {
    const fd = fs.openSync(file, 'r+');
    try {
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    /* durability is best-effort; the atomic rename still guarantees wholeness */
  }
}

/**
 * CONSISTENT copy: `VACUUM INTO` runs inside SQLite's own read transaction, so
 * it sees every COMMITTED transaction (including frames still in the WAL) and
 * no uncommitted one. There is no window in which a reader could observe a
 * half-applied write, and no separate `-wal`/`-shm` copy is involved at all.
 *
 * The result is verified BEFORE it is published, so a corrupt or truncated
 * copy can never become the live database.
 */
export function consistentCopy(from: string, to: string): {
  integrity: string;
  foreignKeys: string;
  counts: DbCounts;
} {
  const tmp = `${to}.incoming-${process.pid}-${Date.now()}`;
  try {
    const src = openDatabase(from, true);
    try {
      src.pragma('busy_timeout = 5000');
      src.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    } finally {
      src.close();
    }
    const verified = verifyDatabase(tmp);
    if (verified.integrity !== 'ok') throw new Error(`integrity_check failed on the copy: ${verified.integrity}`);
    if (verified.foreignKeys !== 'ok') throw new Error(`foreign_key_check failed on the copy: ${verified.foreignKeys}`);
    fsyncFile(tmp);
    fs.renameSync(tmp, to); // atomic: the target is either absent or complete
    return { integrity: verified.integrity, foreignKeys: verified.foreignKeys, counts: verified.counts };
  } catch (err) {
    // Remove only OUR temporary file. Sources are never touched.
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* never existed */
    }
    throw new Error(`${path.basename(from)}: ${message(err)}`);
  }
}

const MARKER = `${path.sep}hbuilds${path.sep}`;

/**
 * Every database the host still has, best candidate first.
 *
 * `hbuilds/current` (the build that is serving right now) is preferred over any
 * older version directory, whatever the timestamps say; older builds follow,
 * newest first. Files are reported whether or not they are readable — the
 * caller decides, and the owner is told what was found.
 */
export function listPreviousDatabases(cwd: string = process.cwd()): { file: string; mtime: number; live: boolean }[] {
  const at = cwd.indexOf(MARKER);
  if (at === -1) return [];
  const hbuilds = cwd.slice(0, at + MARKER.length - 1);

  const out: { file: string; mtime: number; live: boolean }[] = [];
  const seen = new Set<string>();
  const add = (file: string, live: boolean) => {
    try {
      const real = fs.realpathSync(file); // `current` is a symlink into versions/
      if (seen.has(real)) {
        // Same file reached twice: keep the "live" flag if either path had it.
        const existing = out.find((c) => fs.realpathSync(c.file) === real);
        if (existing && live) existing.live = true;
        return;
      }
      const st = fs.statSync(real);
      if (st.isFile() && st.size > 0) {
        seen.add(real);
        out.push({ file: real, mtime: st.mtimeMs, live });
      }
    } catch {
      /* not there */
    }
  };

  add(path.join(hbuilds, 'current', 'nodejs', 'data', 'alaya.db'), true);
  try {
    for (const entry of fs.readdirSync(path.join(hbuilds, 'versions'))) {
      add(path.join(hbuilds, 'versions', entry, 'nodejs', 'data', 'alaya.db'), false);
    }
  } catch {
    /* no versions directory */
  }

  // Arbitrary but bounded: whatever layout the host actually uses, any database
  // sitting in a `data` directory under hbuilds is found before the platform
  // deletes the previous version. Never follows into node_modules.
  const walk = (dir: string, depth: number) => {
    if (depth > 4) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (entry.isFile() && entry.name === 'alaya.db' && path.basename(dir) === 'data') add(full, false);
    }
  };
  walk(hbuilds, 0);

  // Newest first: the database that was actually being written to is the one
  // with the most recent mtime, and a stale copy shipped inside an archive can
  // never outrank it. `current` only breaks ties.
  return out.sort((a, b) => (b.mtime === a.mtime ? (a.live === b.live ? 0 : a.live ? -1 : 1) : b.mtime - a.mtime));
}

/**
 * Has this host deployed before?
 *
 * This is the difference between "a brand-new deployment with nothing to lose"
 * and "the previous build — and possibly its database — is already gone". The
 * host keeps `hbuilds/last-source` and a `versions/` directory from the moment a
 * first deploy lands, so their presence is proof that a catalogue has existed
 * here. Without this check, a host that has deployed before but whose database
 * cannot be found would look exactly like a first boot and would be seeded —
 * the silent loss the owner forbade.
 */
export function deploymentHistory(cwd: string = process.cwd()): { seen: boolean; evidence: string[] } {
  const at = cwd.indexOf(MARKER);
  if (at === -1) return { seen: false, evidence: [] };
  const hbuilds = cwd.slice(0, at + MARKER.length - 1);
  const evidence: string[] = [];

  if (fs.existsSync(path.join(hbuilds, 'last-source'))) evidence.push('hbuilds/last-source');
  try {
    const versions = fs.readdirSync(path.join(hbuilds, 'versions')).filter((e) => e !== 'current');
    if (versions.length) evidence.push(`hbuilds/versions (${versions.length})`);
  } catch {
    /* none */
  }
  if (fs.existsSync(path.join(hbuilds, 'config'))) evidence.push('hbuilds/config');

  return { seen: evidence.length > 0, evidence };
}

/**
 * The policy. Returns 'failed' when a database exists and none can be adopted —
 * the caller must then refuse to open a database at all.
 */
export function adoptPreviousDatabase(target: string, cwd: string = process.cwd()): AdoptionResult {
  if (exists(target)) {
    let verified: ReturnType<typeof verifyDatabase>;
    try {
      verified = verifyDatabase(target);
    } catch (err) {
      const detail = message(err);
      return {
        status: 'failed',
        path: null,
        reason: 'the persistent database exists but could not be verified; refusing to initialise a new catalogue and preserving the original file',
        attempts: [{ file: target, ok: false, error: detail }],
        preserved: [target],
      };
    }

    // An existing file is authoritative only when it is a healthy ALAYA
    // catalogue database. A different SQLite file in the configured path
    // must never be silently extended with an empty products table or seeded.
    // The deployment backup gate applies the same requirement before publish.
    const problems = [
      ...(verified.integrity === 'ok' ? [] : [`integrity_check: ${verified.integrity}`]),
      ...(verified.foreignKeys === 'ok' ? [] : [`foreign_key_check: ${verified.foreignKeys}`]),
      ...(verified.tables.includes('products') ? [] : ['required products table is missing']),
    ];
    if (problems.length > 0) {
      const detail = problems.join('; ');
      return {
        status: 'failed',
        path: null,
        reason: `the persistent database exists but is not a verified ALAYA catalogue (${detail}); refusing to initialise or seed a replacement and preserving the original file`,
        integrity: verified.integrity,
        foreignKeys: verified.foreignKeys,
        counts: verified.counts,
        attempts: [{ file: target, ok: false, error: detail }],
        preserved: [target],
      };
    }

    return {
      status: 'existing',
      path: target,
      reason: 'the persistent ALAYA catalogue database is healthy and authoritative',
      integrity: verified.integrity,
      foreignKeys: verified.foreignKeys,
      counts: verified.counts,
      attempts: [],
      preserved: [],
    };
  }

  const sources = listPreviousDatabases(cwd);
  const preserved = sources.map((s) => s.file);

  if (sources.length === 0) {
    const history = deploymentHistory(cwd);
    if (history.seen) {
      // Deployed before, and no database anywhere: that is a lost catalogue, not
      // a first boot. Refuse, so seeding cannot manufacture a false "everything
      // is fine" site over the top of it.
      return {
        status: 'failed',
        path: null,
        reason:
          `this host has deployed before (${history.evidence.join(', ')}) but no database was found anywhere; ` +
          'refusing to seed a fresh catalogue in place of the missing one',
        attempts: [],
        preserved: [],
      };
    }
    return {
      status: 'fresh',
      path: target,
      reason: 'no previous database exists anywhere on this host (first deployment)',
      attempts: [],
      preserved: [],
    };
  }

  const attempts: SourceAttempt[] = [];
  // A verified but EMPTY database is not an answer while a populated one exists:
  // an archive can carry a seeded-but-unused file, and adopting it would
  // resurrect exactly what the owner deleted. Empty is a last resort.
  let emptyFallback: string | null = null;

  for (const source of sources) {
    try {
      const copied = consistentCopy(source.file, target);
      attempts.push({ file: source.file, ok: true });
      const populated = (copied.counts.products ?? 0) > 0;
      if (populated || sources.length === 1) {
        return {
          status: 'adopted',
          path: target,
          from: source.file,
          reason: 'adopted the database the previous deployment was serving',
          ...copied,
          attempts,
          preserved,
        };
      }
      emptyFallback = source.file;
      try {
        fs.unlinkSync(target); // nothing has opened it yet; keep looking
      } catch {
        /* ignore */
      }
    } catch (err) {
      attempts.push({ file: source.file, ok: false, error: message(err) });
    }
  }

  if (emptyFallback) {
    try {
      const copied = consistentCopy(emptyFallback, target);
      return {
        status: 'adopted',
        path: target,
        from: emptyFallback,
        reason: 'adopted a verified but empty previous database (no populated candidate existed)',
        ...copied,
        attempts,
        preserved,
      };
    } catch (err) {
      attempts.push({ file: emptyFallback, ok: false, error: message(err) });
    }
  }

  return {
    status: 'failed',
    path: null,
    reason:
      'a previous database exists but none could be verified; refusing to start a fresh catalogue so nothing is silently lost',
    attempts,
    preserved,
  };
}
