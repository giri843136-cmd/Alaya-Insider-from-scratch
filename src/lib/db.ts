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

let db: Database.Database;

export function getDb(): Database.Database {
  if (backend === 'postgres') {
    if (!pgDb) pgDb = createPgDatabase();
    // The shim reproduces the slice of the better-sqlite3 surface the codebase
    // uses; the cast is the seam, and it is deliberately the only one.
    return pgDb as unknown as Database.Database;
  }
  if (!db) {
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
    db.pragma('journal_mode = WAL');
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
