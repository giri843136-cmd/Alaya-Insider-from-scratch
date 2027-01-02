import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { createPgDatabase, type PgDatabase } from './pg/db-shim';
import { resolveDbLocation, describeDbLocation, resetDbLocationCache } from './db-path';

/**
 * Where the file lives is decided by src/lib/db-path.ts — an explicit
 * DATABASE_PATH wins, otherwise a directory NEXT TO the deployment is used so a
 * git deploy cannot replace the catalogue, and `./data/alaya.db` is the
 * fallback for hosts that cannot be helped. See that module for the owner
 * report this exists to fix.
 */
export { describeDbLocation, resetDbLocationCache };

/**
 * Postgres is opt-in, one environment variable at a time:
 *
 *   DB_BACKEND=postgres DATABASE_URL=postgres://... npm start
 *
 * SQLite stays the default so a fresh checkout, the test suite and the current
 * host keep working unchanged, and so a problem in the Postgres path can be
 * rolled back by unsetting a variable rather than reverting a commit.
 */
const backend = (process.env.DB_BACKEND || 'sqlite').toLowerCase();

let pgDb: PgDatabase | null = null;

let db: Database.Database | undefined;

type OpenDbRegistry = Set<{ db: Database.Database; filePath: string }>;

function trackTestDb(instance: Database.Database, filePath: string) {
  if (!process.env.JEST_WORKER_ID) return;
  const nodeFs = require('fs') as typeof import('fs') & {
    __alayaOpenDbs?: OpenDbRegistry;
    __alayaCloseDbsUnder?: (dir: string) => void;
  };
  if (!nodeFs.__alayaOpenDbs) nodeFs.__alayaOpenDbs = new Set();
  const resolved = path.resolve(filePath);
  nodeFs.__alayaOpenDbs.add({ db: instance, filePath: resolved });
  try {
    const real = nodeFs.realpathSync(resolved);
    if (real !== resolved) {
      nodeFs.__alayaOpenDbs.add({ db: instance, filePath: real });
    }
  } catch {
    /* file may not exist yet */
  }
  if (!nodeFs.__alayaCloseDbsUnder) {
    nodeFs.__alayaCloseDbsUnder = (target: string) => {
      const candidates = [path.resolve(target).toLowerCase()];
      try {
        const realTarget = nodeFs.realpathSync(target).toLowerCase();
        if (!candidates.includes(realTarget)) candidates.push(realTarget);
      } catch {
        /* target may not exist */
      }
      for (const item of [...(nodeFs.__alayaOpenDbs || [])]) {
        const itemPath = item.filePath.toLowerCase();
        const matches = candidates.some(
          (c) => itemPath === c || itemPath.startsWith(c + path.sep),
        );
        if (matches) {
          try {
            if (item.db.open) item.db.close();
          } catch {
            /* ignore already-closed handle */
          }
          nodeFs.__alayaOpenDbs?.delete(item);
        }
      }
    };
  }
}

export function closeDb(): void {
  try {
    (globalThis as any).__alayaCancelSeedRefresh?.();
  } catch {
    /* ignore */
  }
  if (db) {
    try {
      if (db.open) db.close();
    } catch {
      /* ignore already-closed handle */
    }
    db = undefined;
  }
  pgDb = null;
}

const PG_PRIMARY_KEYS: Record<string, string[]> = {
  supplier_signals: ['product_id', 'rail'],
  hero_settings: ['key'],
  site_settings: ['key'],
  amazon_price_cache: ['store', 'asin'],
  product_market_sync: ['product_id', 'source'],
  collection_products: ['collection_id', 'product_id'],
  click_rate_limits: ['client_hash'],
  api_rate_limits: ['bucket_hash'],
  backup_verification_leases: ['singleton'],
  catalogue_revision: ['singleton'],
  login_lockouts: ['identifier'],
  product_deletions: ['slug'],
  purged_products: ['product_id'],
  discovery_cache: ['id'],
  discovery_events: ['id'],
  automation_jobs: ['id'],
  automation_runs: ['id'],
  assistant_audit_logs: ['id'],
};

export function getDb(): Database.Database {
  if (backend === 'postgres') {
    if (!pgDb) pgDb = createPgDatabase({ primaryKeys: PG_PRIMARY_KEYS });
    // The shim reproduces the slice of the better-sqlite3 surface the codebase
    // uses; the cast is the seam, and it is deliberately the only one.
    return pgDb as unknown as Database.Database;
  }
  if (!db || !db.open) {
    const located = resolveDbLocation();
    if (located.recovery === 'failed') {
      // FAIL CLOSED. A database exists but could not be adopted or verified, so
      // opening (and therefore seeding) one would silently replace the owner's
      // catalogue with build-time seed data. Refuse, and say why.
      throw new Error(
        `database recovery failed: ${located.reason || 'the previous database could not be verified'}. ` +
          'Refusing to initialize a fresh catalogue so no production data is lost. ' +
          'The original files have been left untouched.',
      );
    }
    const dbPath = located.path;
    // Ensure the data directory exists
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    db = new Database(dbPath);
    trackTestDb(db, dbPath);
    db.pragma('journal_mode = WAL');
    // Give disk back after a large import. Without a limit the write-ahead log
    // keeps its largest size for ever: it held 620 MB on the live host.
    db.pragma('journal_size_limit = 67108864');
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');
    // Memory tuning for constrained hosting (shared hosting / small VPS):
    // cap page cache at 8MB instead of SQLite's ~2GB default ceiling,
    // and disable mmap so the database doesn't inflate process RSS.
    db.pragma('cache_size = -8000');
    db.pragma('mmap_size = 0');
  }
  return db;
}

export default getDb;
