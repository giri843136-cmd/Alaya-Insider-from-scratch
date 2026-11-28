/**
 * ADMIN INBOX — how many contact messages are waiting.
 *
 * MEASURED GAP (2026-11-19 trust audit): /api/contact stores every message in
 * `contact_submissions` and shows it on /admin/messages, which computes its own
 * unread count — but the NAV had no badge. An operator working in Products or
 * Import had to remember to visit Messages and look. The visitor, meanwhile, was
 * told their message had been received. That is the shape of a trust failure:
 * nothing errors, the record exists, and nobody reads it.
 *
 * This count is read by the admin layout on every navigation (one indexed COUNT
 * on a table that holds tens of rows), so the badge is server truth rather than a
 * client guess that goes stale.
 *
 * NEVER THROWS. The admin panel must open even when the database is unhappy —
 * a failed count is worth zero messages, not a blank screen.
 */
import getDb from './db';

export function countUnreadMessages(): number {
  try {
    const row = getDb()
      .prepare('SELECT COUNT(*) AS n FROM contact_submissions WHERE is_read = 0')
      .get() as { n?: number } | undefined;
    const count = Number(row?.n ?? 0);
    return Number.isFinite(count) && count > 0 ? count : 0;
  } catch {
    return 0;
  }
}
