/**
 * TASK 18 unit 4 (companion fix per owner ruling 2026-09-24) — the SNAPSHOT
 * opportunist. The snapshot script has been dormant since Sep 5 because
 * SNAPSHOT_DIR is unset and nothing schedules it; hPanel cron is not
 * established, so the trigger follows the same pattern as the click
 * retention sweep: self-triggering, at most once per day, marker-guarded
 * against thrash.
 *
 * Owner ruling, verbatim semantics: "let the unset variable keep it a
 * no-op until I set it, rather than failing." So an unset SNAPSHOT_DIR is a
 * quiet `ran: false, reason: 'disabled'` — never an error, never a log
 * storm. When the owner sets SNAPSHOT_DIR, the FIRST opportunistic trigger
 * of each day takes the snapshot; the rest of the day is one indexed SELECT.
 *
 * The marker lives in the same click_maintenance table (key
 * 'snapshot_daily'), created on demand. The admin/cron snapshot endpoints
 * stay independent (explicit triggers always run) — the opportunist only
 * adds the unattended path.
 *
 * Trigger attachment: the opportunist is invoked from the same guarded
 * places as the retention sweep (analytics read post-auth, insert path) —
 * see clicks/route.ts handleEvent. VACUUM INTO is online-safe (read of the
 * live DB), so a snapshot during traffic is consistent by SQLite design.
 */
import { runSnapshotUnderPolicy, type SnapshotResult } from './snapshot';
import { ensureMaintenanceSchema } from './click-integrity';

export const SNAPSHOT_OPP_TAG = 'snapshot_daily';

interface DbLike {
  prepare: (sql: string, ...args: any[]) => { run: (...p: any[]) => any; get: (...p: any[]) => any };
}

export interface SnapshotOppOutcome {
  ran: boolean;
  reason?: 'already-ran-today' | 'disabled';
  result?: SnapshotResult;
}

function ranToday(db: DbLike): boolean {
  const marker = db.prepare(`SELECT last_run_at FROM click_maintenance WHERE key = ?`).get(SNAPSHOT_OPP_TAG) as any;
  return !!(marker && marker.last_run_at && String(marker.last_run_at).slice(0, 10) === new Date().toISOString().slice(0, 10));
}

function stampToday(db: DbLike): void {
  db.prepare(
    `INSERT INTO click_maintenance (key, last_run_at) VALUES (?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET last_run_at = datetime('now')`,
  ).run(SNAPSHOT_OPP_TAG);
}

/**
 * At most one snapshot per day. env carries SNAPSHOT_DIR/SNAPSHOT_KEEP/
 * DATABASE_PATH; appRoot is the policy boundary; dbPath is used only for the
 * no-SNAPSHOT_DIR early-out shape (policy re-resolves from env).
 */
export async function maybeRunSnapshot(opts: {
  env: { SNAPSHOT_DIR?: string; SNAPSHOT_KEEP?: string; DATABASE_PATH?: string };
  appRoot: string;
  db: DbLike;
}): Promise<SnapshotOppOutcome> {
  const { env, appRoot, db } = opts;
  try {
    ensureMaintenanceSchema(db);
    // Unset env = DISABLED: a no-op by design, never an error (owner ruling).
    if (!env.SNAPSHOT_DIR || !String(env.SNAPSHOT_DIR).trim()) {
      return { ran: false, reason: 'disabled' };
    }
    if (ranToday(db)) {
      return { ran: false, reason: 'already-ran-today' };
    }
    const result = await runSnapshotUnderPolicy(env, appRoot);
    if (result.ok) {
      stampToday(db);
      return { ran: true, result };
    }
    // Policy refusal (dir inside app root, unwritable, etc.): do NOT stamp
    // the marker — retry tomorrow, log once via the returned reason.
    return { ran: false, reason: 'disabled', result };
  } catch {
    // The opportunist must never break whatever read or beacon triggered it.
    return { ran: false, reason: 'disabled' };
  }
}
