import getDb from './db';

// better-sqlite3 infers a different bind-parameter tuple for each SQL string.
 // These two fixed revision statements bind no values, so expose the driver's
 // statement methods as variadic at this narrow adapter boundary. Using
 // unknown[] here is not assignable to better-sqlite3's inferred tuple union
 // under strictFunctionTypes.
type RevisionReader = {
  prepare: (sql: string) => { get: (...params: any[]) => unknown };
};
type RevisionWriter = {
  prepare: (sql: string) => {
    get: (...params: any[]) => unknown;
    run: (...params: any[]) => unknown;
  };
};

/** Read the shared, monotonic content revision from the persistent database. */
export function getCatalogueRevision(db: RevisionReader = getDb()): number | null {
  try {
    const row = db.prepare('SELECT revision FROM catalogue_revision WHERE singleton = 1').get() as { revision?: number | string } | undefined;
    const value = Number(row?.revision);
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  } catch {
    // Old schemas and transient read errors use the bounded cache-TTL fallback.
    return null;
  }
}

/** Called after a successful content write, never before the data commit. */
export function bumpCatalogueRevision(db: RevisionWriter = getDb()): number | null {
  try {
    db.prepare('UPDATE catalogue_revision SET revision = revision + 1 WHERE singleton = 1').run();
    return getCatalogueRevision(db);
  } catch {
    // A cache clock failure must never turn an already-committed admin write into a 500.
    return null;
  }
}
