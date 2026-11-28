/**
 * TASK 18 unit 4 (companion fix per owner ruling 2026-09-24) — the SNAPSHOT
 * opportunist. The snapshot script has been dormant since Sep 5 because
 * SNAPSHOT_DIR is unset and nothing schedules it; hPanel cron is not
 * established, so the trigger follows the same pattern as the click
 * retention sweep: self-triggering, at most once per day, marker-guarded
 * against thrash.
 *
 * An explicit SNAPSHOT_DIR always wins. When unset, the bootstrap marker in
 * the persistent root is the operator-independent enablement receipt; without
 * that marker the opportunist remains a quiet no-op (never a guessed path).
 * When a directory is enabled, the FIRST opportunistic trigger of each day
 * takes the snapshot; the rest of the day is one indexed SELECT.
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
import { resolveSnapshotDir } from './snapshot-policy';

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
    // An explicit SNAPSHOT_DIR always wins. When it is unset, use only the
    // deployment-external snapshots directory created and marked by the
    // persistent-root bootstrap. No marker means disabled — never guess.
    const resolved = resolveSnapshotDir(env.SNAPSHOT_DIR, { cwd: appRoot, env: process.env });
    if (!resolved.dir) {
      return { ran: false, reason: 'disabled' };
    }
    if (ranToday(db)) {
      return { ran: false, reason: 'already-ran-today' };
    }
    const result = await runSnapshotUnderPolicy(
      { ...env, SNAPSHOT_DIR: resolved.dir },
      appRoot,
    );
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
