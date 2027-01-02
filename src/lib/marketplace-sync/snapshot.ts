/**
 * MARKETPLACE SYNC — the feed snapshot.
 *
 * THE PROBLEM this exists for, in the owner's words: "make sure everything is
 * updated". A sync that trusts whatever it downloaded this minute has two ways to
 * be wrong, and both are silent:
 *
 *   1. the download failed, so there is nothing to run and the site quietly keeps
 *      last week's prices while the workflow reports success;
 *   2. the download was TRUNCATED, which parses perfectly well into a smaller
 *      catalogue — indistinguishable from "half the shop was delisted".
 *
 * So every download is stored before it is used, with its size, its exact bytes
 * and whether it arrived whole. A run then works from the newest COMPLETE
 * snapshot, within `SYNC_CADENCE.maxSnapshotAgeHours`, and reports its age. Past
 * that age it refuses: a stale price presented as current is the defect this
 * whole feature exists to prevent.
 *
 * The bytes are stored gzip-compressed exactly as received (never re-serialised),
 * so "what did the marketplace say on that day" is answerable months later.
 */
import { gzipSync, gunzipSync } from 'node:zlib';
import getDb from '../db';
import { SYNC_CADENCE } from './vcommission-adapter';

export type Snapshot = {
  id: string;
  source: string;
  origin: string;
  bytes: number;
  rowCount: number;
  complete: boolean;
  fetchedAt: string;
  /** Hours since the download; fractional. */
  ageHours: number;
  body: Buffer;
};

type SnapshotRow = {
  id: string; source: string; origin: string; bytes: number; row_count: number;
  body: Buffer | null; complete: number; fetched_at: string;
};

/** Store one download. Returns the id. Never throws — a journal is not the lede. */
export function saveSnapshot(input: {
  source: string;
  origin: string;
  body: Buffer;
  rowCount: number;
  complete: boolean;
  now?: Date;
}): string | null {
  try {
    const db = getDb();
    const id = `${input.source}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    db.prepare(`
      INSERT INTO marketplace_feed_snapshot (id, source, origin, bytes, row_count, body, complete, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, input.source, input.origin, input.body.length, input.rowCount,
      input.complete ? gzipSync(input.body) : null,
      input.complete ? 1 : 0,
      (input.now ?? new Date()).toISOString(),
    );
    pruneSnapshots(db, input.source);
    return id;
  } catch {
    // A missing snapshot table (an un-migrated host) must not stop a sync that
    // could otherwise run; it only costs the audit trail.
    return null;
  }
}

/** Keep the journal useful and bounded. */
function pruneSnapshots(db: ReturnType<typeof getDb>, source: string): void {
  try {
    db.prepare(`
      DELETE FROM marketplace_feed_snapshot
       WHERE source = ? AND id NOT IN (
         SELECT id FROM marketplace_feed_snapshot WHERE source = ? ORDER BY fetched_at DESC LIMIT ?
       )
    `).run(source, source, SYNC_CADENCE.keepSnapshots);
  } catch {
    /* pruning is housekeeping, never a reason to fail a run */
  }
}

/** The newest COMPLETE snapshot, or null when there is none. */
export function latestSnapshot(source: string): Snapshot | null {
  try {
    const row = getDb().prepare(`
      SELECT id, source, origin, bytes, row_count, body, complete, fetched_at
        FROM marketplace_feed_snapshot
       WHERE source = ? AND complete = 1 AND body IS NOT NULL
       ORDER BY fetched_at DESC LIMIT 1
    `).get(source) as SnapshotRow | undefined;
    if (!row || !row.body) return null;

    const fetchedAt = String(row.fetched_at);
    const ageHours = Math.max(0, (Date.now() - Date.parse(fetchedAt)) / 3_600_000);
    return {
      id: row.id,
      source: row.source,
      origin: row.origin,
      bytes: Number(row.bytes),
      rowCount: Number(row.row_count),
      complete: row.complete === 1,
      fetchedAt,
      ageHours: Math.round(ageHours * 10) / 10,
      body: gunzipSync(row.body),
    };
  } catch {
    return null;
  }
}

export type SnapshotDecision =
  | { usable: true; snapshot: Snapshot; stale: boolean; note: string }
  | { usable: false; reason: string };

/**
 * Should this run use the stored snapshot instead of a fresh download?
 *
 * `downloaded` is the result of trying the network just now. Fresh bytes always
 * win. When there are none, the stored one is used only inside the freshness
 * window — and the note says how old it is, in hours, so the operator reading the
 * report knows exactly what they are looking at.
 */
export function chooseSnapshot(
  source: string,
  downloaded: { body: Buffer; rowCount: number; complete: boolean; origin: string; /** When the network made the file, if known. */ generatedAt?: string } | null,
  options: { dryRun?: boolean } = {},
): SnapshotDecision {
  const savedId = downloaded && !options.dryRun
    ? saveSnapshot({ source, origin: downloaded.origin, body: downloaded.body, rowCount: downloaded.rowCount, complete: downloaded.complete, now: downloaded.generatedAt ? new Date(downloaded.generatedAt) : undefined })
    : null;

  if (downloaded && downloaded.complete) {
    // Use the actual fresh bytes, not a second database read that could return
    // an older snapshot after a failed save, a timestamp tie, or a dry run.
    return {
      usable: true, snapshot: {
        id: savedId ?? 'live', source, origin: downloaded.origin, bytes: downloaded.body.length,
        rowCount: downloaded.rowCount, complete: true,
        fetchedAt: downloaded.generatedAt ?? new Date().toISOString(),
        ageHours: downloaded.generatedAt ? Math.round(Math.max(0, Date.now() - Date.parse(downloaded.generatedAt)) / 360_000) / 10 : 0,
        body: downloaded.body,
      },
      stale: false, note: 'fresh download',
    };
  }

  const stored = latestSnapshot(source);
  if (!stored) {
    return {
      usable: false,
      reason: downloaded
        ? 'the download was incomplete and there is no complete snapshot to fall back to'
        : 'no feed was downloaded and no complete snapshot is stored for this source',
    };
  }

  const stale = stored.ageHours > SYNC_CADENCE.maxSnapshotAgeHours;
  if (stale) {
    return {
      usable: false,
      reason: `the newest complete snapshot is ${stored.ageHours}h old, past the ${SYNC_CADENCE.maxSnapshotAgeHours}h limit — `
        + 'refusing to write prices the marketplace may have changed. A stale price shown as current is worse than no update.',
    };
  }

  return {
    usable: true,
    snapshot: stored,
    stale: true,
    note: `using the snapshot stored ${stored.ageHours}h ago (${stored.rowCount} rows) — the live download did not complete`,
  };
}
