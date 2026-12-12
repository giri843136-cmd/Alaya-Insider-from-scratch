import getDb from '@/lib/db';
import { memoryBudgetMiB } from '@/lib/import-apply';

/**
 * Where does the import memory budget come from? (owner report, 2026-11-26)
 *
 * The gate refuses every upload while the host's memory ceiling is unknown —
 * "a limit nobody has read is not a limit". On the owner's host that ceiling
 * was unreadable in practice: `IMPORT_MEM_BUDGET_MIB` is an hPanel environment
 * variable, and the panel answered the operator with a 413 he could not act on
 * from inside the app.
 *
 * So the limit can now ALSO be recorded in the app, by the operator, in
 * Admin → Import. That does not invent anything: the value is still a number a
 * human read off the host, and it is stored where it can be seen (System
 * Health shows which source is in force). Nothing recorded means the gate
 * still refuses exactly as before.
 *
 * Precedence is deliberate:
 *   1. `IMPORT_MEM_BUDGET_MIB`  — the deployment's own word; wins, always.
 *   2. `site_settings.import_mem_budget_mib` — what the operator recorded.
 *   3. nothing → null → the gate refuses.
 */

export type ImportBudgetSource = 'env' | 'setting' | null;

export interface ResolvedImportBudget {
  budgetMiB: number | null;
  source: ImportBudgetSource;
}

/** Sanity ceiling for a recorded value: 256 GiB, well past any real host. */
export const MAX_RECORDED_BUDGET_MIB = 262144;

/**
 * A budget is usable only as a positive, finite number of MiB. `0`, `-5`,
 * `NaN` and `` are all "nobody has read it", not "a tiny limit".
 */
export function parseBudgetMiB(raw: unknown): number | null {
  const n = parseFloat(String(raw ?? ''));
  if (!Number.isFinite(n) || n <= 0 || n > MAX_RECORDED_BUDGET_MIB) return null;
  return n;
}

/** The value recorded in Admin → Import, if any. Never throws. */
export function recordedBudgetMiB(db: any = getDb()): number | null {
  try {
    const row = db
      .prepare("SELECT value FROM site_settings WHERE key = 'import_mem_budget_mib'")
      .get() as { value?: string } | undefined;
    if (!row) return null;
    return parseBudgetMiB(row.value);
  } catch {
    return null;
  }
}

/**
 * The budget the IMPORT GATE must use — env first, recorded value second.
 * Callers must treat `budgetMiB === null` as "unknown → refuse".
 */
export function resolveImportBudget(db: any = getDb()): ResolvedImportBudget {
  const fromEnv = memoryBudgetMiB();
  if (fromEnv !== null) return { budgetMiB: fromEnv, source: 'env' };
  const recorded = recordedBudgetMiB(db);
  if (recorded !== null) return { budgetMiB: recorded, source: 'setting' };
  return { budgetMiB: null, source: null };
}

/**
 * The container ceiling Node itself can read (cgroups v2/v1 via
 * `process.constrainedMemory`). This is a MEASUREMENT, offered as a suggested
 * figure in the panel — never applied silently, because the container carries
 * overhead beyond this process and the gate needs a ceiling of its own.
 */
export function hostMemoryLimitMiB(): number | null {
  try {
    const fn = (process as any).constrainedMemory;
    if (typeof fn !== 'function') return null;
    const bytes = fn.call(process);
    if (typeof bytes !== 'number' || bytes <= 0) return null;
    return Math.floor(bytes / (1024 * 1024));
  } catch {
    return null;
  }
}

/**
 * A starting figure to offer the operator: the measured ceiling with headroom
 * for the container's own overhead. Returns null when the ceiling is not
 * readable or the suggestion would be below the measured serving baseline —
 * in which case there is no honest suggestion and the panel says so.
 */
export function suggestedBudgetMiB(hostMiB: number | null, servingBaselineMiB: number): number | null {
  if (hostMiB === null) return null;
  const suggested = Math.floor(hostMiB * 0.7);
  return suggested > servingBaselineMiB ? suggested : null;
}

/** Raises or clears the recorded value. `null` deletes the record. */
export function recordBudgetMiB(value: number | null, db: any = getDb()): void {
  if (value === null) {
    db.prepare("DELETE FROM site_settings WHERE key = 'import_mem_budget_mib'").run();
    return;
  }
  const parsed = parseBudgetMiB(value);
  if (parsed === null) {
    throw new Error(`Refusing to record ${value} — a budget must be a positive MiB figure.`);
  }
  db.prepare(
    `INSERT INTO site_settings (key, value, group_name, updated_at)
     VALUES ('import_mem_budget_mib', ?, 'system', datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(String(parsed));
}
