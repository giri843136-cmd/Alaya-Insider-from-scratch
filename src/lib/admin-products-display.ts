/**
 * INCIDENT 2026-09-24 — display + confirmation contract for the admin
 * products list, extracted so the rules are testable without a DOM.
 *
 * Price cell rule (owner question 5): a STORED 0 and an ABSENT price are not
 * the same thing, and NEITHER may ever be presented as an Amazon price.
 *   - null / undefined / non-numeric junk: no price was ever stored → '—'
 *     (absent-marker; the pre-fix tree already did this for null only);
 *   - stored 0: a zero was written into current_price — that is a data
 *     problem to fix in the editor, not a price to display. The pre-fix tree
 *     rendered it as "$0.00", which reads as an Amazon price of zero on the
 *     row the owner measured. It now renders as "no price";
 *   - any positive finite number renders as currency to two decimals.
 * Negative or NaN values are never rendered as prices either.
 */

export const PRICE_ABSENT = '—';
export const PRICE_UNSET = 'no price';

/**
 * RULING 1 (2026-09-25): the recycle-bin countdown. Whole days remaining
 * before the row becomes a purge candidate, from its deleted_at timestamp;
 * null for an alive row (no timer runs on live rows). Window = 90 days,
 * matching RESTORE_WINDOW_DAYS in product-purge.ts (pinned by test there).
 */
export const RECYCLE_WINDOW_DAYS = 90;

export function recycleDaysLeft(deletedAt: string | null | undefined, now: number = Date.now()): number | null {
  if (!deletedAt || typeof deletedAt !== 'string') return null;
  const t = Date.parse(deletedAt.endsWith('Z') || deletedAt.includes('+') ? deletedAt : deletedAt.replace(' ', 'T') + 'Z');
  if (Number.isNaN(t)) return null;
  const elapsedDays = Math.floor((now - t) / 86_400_000);
  return Math.max(0, RECYCLE_WINDOW_DAYS - elapsedDays);
}

/** The visible sentence the recycle-bin row renders — a silent timer is a defect. */
export function recycleCountdownLabel(daysLeft: number): string {
  return daysLeft === 1 ? '1 day before permanent deletion' : `${daysLeft} days before permanent deletion`;
}

/**
 * Shape of the `counts` block the admin list route attaches to EVERY
 * response (INCIDENT guard): catalogue-health tallies computed server-side,
 * independent of the request's filters. `published === 0` is the loud,
 * unswallowable alarm that the public catalogue is empty.
 */
export interface CatalogueCounts {
  published: number;
  draft: number;
  in_review: number;
  ready: number;
  archived: number;
  out_of_stock: number;
  expired: number;
  total: number;
  archivedDeleted: number;
}

export function formatPriceCell(value: unknown, currency: unknown = 'USD'): string {
  if (value === null || value === undefined) return PRICE_ABSENT;
  if (typeof value !== 'number' || !Number.isFinite(value)) return PRICE_ABSENT;
  if (value <= 0) return value === 0 ? PRICE_UNSET : PRICE_ABSENT;
  const code = typeof currency === 'string' ? currency.trim().toUpperCase() : '';
  if (code === 'INR') return `₹${value.toFixed(2)}`;
  if (code === 'USD') return `$${value.toFixed(2)}`;
  return /^[A-Z]{3}$/.test(code) ? `${code} ${value.toFixed(2)}` : `${value.toFixed(2)} (currency unknown)`;
}

/**
 * Bulk archive confirmation (owner guard 3): the dialog must NAME the exact
 * number of rows it will archive. A vague "are you sure" let a bulk archive
 * over 20 rows happen without the operator ever being told the width of the
 * action (the incident: all 20 rows soft-deleted through this path).
 */
export function confirmBulkArchiveMessage(count: number): string {
  const noun = count === 1 ? 'product' : 'products';
  return (
    `Archive ${count} ${noun}? This will hide ${count === 1 ? 'it' : 'all of them'} from the public catalogue ` +
    `immediately. They move to the Archived filter and can be restored from there.`
  );
}

/**
 * Gate for the bulk action: an empty selection must refuse (nothing to
 * confirm), and a real selection reports both the selected count and the size
 * of the current view, so "Archive (20)" over a 20-row view can never be read
 * as a partial action.
 */
export function bulkConfirmState(
  selectedIds: string[],
  viewRowCount: number,
): { allowed: boolean; message?: string; reason?: string } {
  if (!selectedIds || selectedIds.length === 0) {
    return { allowed: false, reason: 'No products selected — tick the rows to archive first.' };
  }
  return {
    allowed: true,
    message:
      `${confirmBulkArchiveMessage(selectedIds.length)} ` +
      `(${selectedIds.length} of ${viewRowCount} in the current view will be archived.)`,
  };
}
