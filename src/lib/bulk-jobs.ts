/**
 * BULK WORK THAT SURVIVES THE REQUEST THAT STARTED IT.
 *
 * THE FAILURE THIS EXISTS TO END
 *
 * The owner pressed "Pull supplier images" and "Index everything" on the live
 * site and BOTH answered `HTTP 504`. The panel said "Stored on this server: 0"
 * and the text index stayed at `0 / 56954`. Nothing was broken in the downloader:
 * the requests were doing real work and the host's gateway killed them before
 * they could answer.
 *
 * Two separate mistakes, both mine:
 *
 *   1. THE BUDGET DID NOT MATCH THE HOST. The routes declared
 *      `maxDuration = 300` (five minutes). The gateway in front of this
 *      deployment gives up at about sixty. So a route was free to work for five
 *      minutes toward a deadline that had already passed at one. Every long
 *      request was therefore GUARANTEED to 504 — and a 504 tells the owner
 *      nothing about whether the work happened.
 *
 *   2. WORK ONLY EXISTED INSIDE THE REQUEST. Progress was written per row, so
 *      completed rows survived, but there was no record of the job itself: no
 *      way to ask "is this still running?", no place to keep the reason a row
 *      was refused, and no way for the next request to resume anything except
 *      by re-deriving the backlog from scratch.
 *
 * WHAT REPLACES IT
 *
 * A job row plus a cursor. A request does a small slice of work, saves the
 * cursor, and answers promptly — well inside the gateway's patience. A driver
 * calls the endpoint repeatedly (the browser, or the cron route with nobody
 * watching) and the job finishes across as many slices as it needs.
 *
 * The invariant that matters: `done` is only ever set from real progress, never
 * inferred. A job that is out of slices but has made no progress in a row gives
 * up honestly and reports why, instead of spinning and reporting success.
 */
import getDb from './db';

/** How long a single request may work before it must answer. */
export const SLICE_MS = 20_000;

export type JobKind = 'supplier-images' | 'text-index' | 'image-index';

export type Job = {
  kind: JobKind;
  status: 'idle' | 'running' | 'done' | 'stalled';
  /** Everything the progress bar needs, as JSON. */
  state: Record<string, number | string | null>;
  /** Human sentence for the panel. Never "success" unless it is one. */
  note: string;
  startedAt: string | null;
  updatedAt: string | null;
};

export function ensureJobTables(db = getDb()): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS bulk_jobs (
      kind       TEXT PRIMARY KEY,
      status     TEXT NOT NULL DEFAULT 'idle',
      state      TEXT NOT NULL DEFAULT '{}',
      note       TEXT NOT NULL DEFAULT '',
      started_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    -- One row per distinct refusal, with a count and a representative sample.
    -- WITHOUT THIS the panel can only say "413 rows were refused", which is the
    -- least useful possible sentence: the owner's next question is always "by
    -- what?", and the only honest answer was previously stored in a local
    -- variable that died with the request.
    CREATE TABLE IF NOT EXISTS bulk_job_failures (
      kind    TEXT NOT NULL,
      reason  TEXT NOT NULL,
      count   INTEGER NOT NULL DEFAULT 0,
      sample  TEXT NOT NULL DEFAULT '',
      last_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (kind, reason)
    );
  `);
}

export function getJob(kind: JobKind, connection?: ReturnType<typeof getDb>): Job {
  try {
    const db = connection ?? getDb();
    ensureJobTables(db);
    const row = db.prepare('SELECT * FROM bulk_jobs WHERE kind = ?').get(kind) as any;
    if (!row) return { kind, status: 'idle', state: {}, note: '', startedAt: null, updatedAt: null };
    let state: Record<string, number | string | null> = {};
    try {
      state = JSON.parse(row.state) || {};
    } catch {
      /* a corrupt state blob must not take the panel down */
    }
    return {
      kind,
      status: row.status,
      state,
      note: row.note,
      startedAt: row.started_at ?? null,
      updatedAt: row.updated_at ?? null,
    };
  } catch {
    return { kind, status: 'idle', state: {}, note: '', startedAt: null, updatedAt: null };
  }
}

export function saveJob(kind: JobKind, patch: Partial<Omit<Job, 'kind'>> & { state?: Record<string, unknown> }, connection?: ReturnType<typeof getDb>): void {
  try {
    const db = connection ?? getDb();
    ensureJobTables(db);
    const current = getJob(kind, db);
    const state = { ...current.state, ...(patch.state ?? {}) };
    db
      .prepare(
        `INSERT INTO bulk_jobs (kind, status, state, note, started_at, updated_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(kind) DO UPDATE SET
           status = excluded.status,
           state  = excluded.state,
           note   = excluded.note,
           started_at = COALESCE(bulk_jobs.started_at, excluded.started_at),
           updated_at = datetime('now')`,
      )
      .run(
        kind,
        patch.status ?? current.status,
        JSON.stringify(state),
        patch.note ?? current.note,
        patch.startedAt ?? current.startedAt ?? new Date().toISOString(),
      );
  } catch {
    /* bookkeeping must never break the work it is describing */
  }
}

/** Record one refusal, merging it with the same reason from earlier slices. */
export function noteFailure(kind: JobKind, reason: string, sample = ''): void {
  try {
    ensureJobTables();
    // Collapse per-URL detail: "HTTP 403 (MP000000009617804…)" is one reason,
    // not 413 reasons.
    const key = String(reason).replace(/\d{4,}/g, 'N').replace(/\s+/g, ' ').slice(0, 160);
    getDb()
      .prepare(
        `INSERT INTO bulk_job_failures (kind, reason, count, sample, last_at)
         VALUES (?, ?, 1, ?, datetime('now'))
         ON CONFLICT(kind, reason) DO UPDATE SET
           count = count + 1, sample = COALESCE(NULLIF(excluded.sample, ''), bulk_job_failures.sample),
           last_at = datetime('now')`,
      )
      .run(kind, key, String(sample).slice(0, 200));
  } catch {
    /* the counter is the record; losing one is not worth failing the slice */
  }
}

export function jobFailures(kind: JobKind, limit = 5): Array<{ reason: string; count: number; sample: string }> {
  try {
    ensureJobTables();
    return getDb()
      .prepare('SELECT reason, count, sample FROM bulk_job_failures WHERE kind = ? ORDER BY count DESC LIMIT ?')
      .all(kind, limit) as Array<{ reason: string; count: number; sample: string }>;
  } catch {
    return [];
  }
}

export function clearFailures(kind: JobKind): void {
  try {
    ensureJobTables();
    getDb().prepare('DELETE FROM bulk_job_failures WHERE kind = ?').run(kind);
  } catch {
    /* nothing to clear */
  }
}
