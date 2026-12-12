/**
 * STALE-TAB PROTECTION.
 *
 * Two people — or one person with two tabs — editing the same product is the
 * classic way a newer value silently becomes an older one: tab A loaded the row
 * at 10:00, tab B saved a price at 10:05, tab A saves its whole form at 10:06
 * and the 10:05 price is gone. Nothing errors, nothing logs, and the owner sees
 * "my change reverted itself".
 *
 * The check is deliberately OPT-IN: a payload without the token behaves exactly
 * as it did before, so every existing caller, script and test keeps working.
 * The admin editor sends the `updated_at` it loaded, and a mismatch is a 409
 * with a human sentence rather than a silent overwrite.
 *
 * Why `updated_at` and not a new version column: it already exists on every
 * editable table, it is already bumped by every write path (`datetime('now')`),
 * and adding a parallel version counter would be a second source of truth for
 * the same fact.
 */

export type ConflictCheck = { conflict: true; message: string } | { conflict: false };

/** The token a client may echo back. Absent/null/empty means "do not check". */
export function versionTokenFrom(payload: any): string | null {
  const raw = payload?.expected_updated_at ?? payload?._expected_updated_at;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * Compare what the client last saw with what the database holds now.
 *
 * Compared at SECOND resolution: SQLite stores `YYYY-MM-DD HH:MM:SS`, while a
 * client may hand back an ISO string with milliseconds or a `T`/`Z`. A
 * millisecond difference must not be reported as a conflict — only a genuinely
 * different write should be.
 */
export function checkVersionConflict(
  storedUpdatedAt: string | null | undefined,
  clientToken: string | null,
): ConflictCheck {
  if (!clientToken) return { conflict: false };

  /**
   * Split a timestamp into its second and optional sub-second parts.
   * SQLite writes `YYYY-MM-DD HH:MM:SS` (or `.SSS` after the 2026-11-26 change);
   * a client may hand back ISO-8601 with `T` and `Z`, and millisecond digits
   * beyond three are not meaningful for comparison.
   */
  const parts = (v: string | null | undefined): { sec: string; ms: string } => {
    if (!v) return { sec: '', ms: '' };
    const s = String(v).trim();
    const m = s.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d+))?/);
    if (!m) return { sec: s, ms: '' };
    return { sec: `${m[1]} ${m[2]}`, ms: m[3] ? m[3].slice(0, 3).padEnd(3, '0') : '' };
  };

  const stored = parts(storedUpdatedAt);
  const client = parts(clientToken);
  if (stored.sec === '' || stored.sec === client.sec) {
    // Same second (or no stored value): only a difference in sub-second
    // precision — when BOTH sides carry it — counts as a different write.
    if (stored.sec !== '' && stored.ms && client.ms && stored.ms !== client.ms) {
      return {
        conflict: true,
        message:
          'This record changed after you opened it — another tab, another device, or an import saved a newer version. ' +
          'Nothing was overwritten. Reload the page to see the current values, then re-apply your change.',
      };
    }
    return { conflict: false };
  }
  return {
    conflict: true,
    message:
      'This record changed after you opened it — another tab, another device, or an import saved a newer version. ' +
      'Nothing was overwritten. Reload the page to see the current values, then re-apply your change.',
  };
}
