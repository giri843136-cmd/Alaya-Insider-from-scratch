import { randomUUID } from 'node:crypto';

const RETENTION_DAYS = 90;
const MAX_PRUNE_ROWS_PER_RUN = 5_000;
const PRUNE_INTERVAL_MS = 24 * 60 * 60 * 1000;

type SearchLogDb = { prepare(sql: string): any };

let lastPruneAt = 0;

/**
 * Keep search analytics useful without retaining likely personal data. Email
 * addresses, phone-like number sequences and long credential-like tokens are
 * redacted before a query is stored.
 */
export function sanitizeSearchLogQuery(input: unknown): string {
  if (typeof input !== 'string') return '';
  const bounded = input.trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!bounded) return '';
  return bounded
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted]')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '[redacted]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[redacted]')
    .trim();
}

/** Remove at most 5,000 rows older than 90 days; repeated runs drain backlog. */
export function pruneSearchLogs(db: SearchLogDb): number {
  const result = db.prepare(`
    DELETE FROM search_logs
    WHERE id IN (
      SELECT id FROM search_logs
      WHERE created_at < datetime('now', '-${RETENTION_DAYS} days')
      ORDER BY created_at ASC
      LIMIT ${MAX_PRUNE_ROWS_PER_RUN}
    )
  `).run();
  return Number(result.changes || 0);
}

/** Store privacy-filtered search terms and periodically enforce retention. */
export function recordSearchLog(db: SearchLogDb, query: unknown, resultsCount: number): void {
  const now = Date.now();
  if (now - lastPruneAt >= PRUNE_INTERVAL_MS) {
    try {
      pruneSearchLogs(db);
    } catch {
      // Analytics cleanup must never make customer search unavailable.
    } finally {
      lastPruneAt = now;
    }
  }

  const safeQuery = sanitizeSearchLogQuery(query);
  if (!safeQuery || safeQuery === '[redacted]') return;
  try {
    db.prepare('INSERT INTO search_logs (id, query, results_count) VALUES (?, ?, ?)')
      .run(randomUUID(), safeQuery, Math.max(0, Math.floor(Number(resultsCount) || 0)));
  } catch {
    // Analytics is best-effort; a logging failure must not fail search.
  }
}

/** Test seam for deterministic retention assertions. */
export function resetSearchLogRetentionClock(): void {
  lastPruneAt = 0;
}
