/**
 * TASK 18 unit 3 — click-data integrity (owner ruling 2026-09-24).
 *
 * The problem: GET /api/clicks answers 204 with no credentials, so the
 * earning panel was writable by anyone who can type a URL. The defence is
 * NOT an error (a beacon must never 500 and must never block navigation) —
 * it is: accept only event shapes this site actually produces, refuse
 * everything else SILENTLY BUT COUNTED, bound the rate per client, and
 * expire the data on a stated retention window.
 *
 * WHAT IS STORED (the privacy surface, stated once, here):
 *   - affiliate_clicks / amazon_clicks: product id (or outbound-link id),
 *     destination type, store, source page, device class, truncated UA,
 *     geo country. NO IP, NO cookie, NO fingerprint, NO visitor id;
 *     the schema's ip_hash column stays EMPTY (guard-pinned).
 *   - click_rejections: reason + a salted SHA-256 client key. The key is
 *     derived from IP+UA with the server's AUTH_SECRET as salt and is NOT
 *     reversible without that secret; it is used ONLY for rate limiting and
 *     is never written to the event tables. Rejections are purged on the
 *     same retention window as events.
 *
 * RETENTION: 180 days (CLICK_RETENTION_DAYS) via purgeExpiredClickData().
 * Call sites: the CRON_SECRET-gated maintenance path (RUNBOOK) or any admin
 * action; the purge is idempotent and cheap.
 *
 * THE HONEST CEILING (ledger, not code): none of this filters bots. A
 * determined adversary with many IPs can still inflate counts. Beacon
 * counts without bot filtering are a DIRECTIONAL SIGNAL, NOT A BILL.
 */

import crypto from 'crypto';
import { getAuthSecret } from './auth-secret';
import { getClientIP } from './rate-limit';

export const CLICK_RATE_LIMIT = 5; // events per client per window that land
export const CLICK_RATE_WINDOW_SECONDS = 60; // 5/min ≈ 7,200/day per client — far above any human click rate
export const CLICK_RETENTION_DAYS = 180;

const STATIC_SOURCE_PAGES = [
  '/',
  '/products',
  '/journal',
  '/brands',
  '/collections',
  '/categories',
  '/about',
  '/contact',
  '/discover',
  '/saved',
  '/search',
];

/** Salted, non-reversible client key: IP+UA through SHA-256 with the server secret as salt. */
export function clientKey(req: { headers: { get(name: string): string | null } }): string {
  // Use the same edge-trusted address policy as every other public endpoint:
  // prefer Hostinger's single X-Real-IP, accept only a single-value XFF fallback,
  // and never let the caller choose the left-most value of a proxy chain.
  const ip = getClientIP(req as Request);
  const ua = req.headers.get('user-agent') || '';
  return crypto.createHash('sha256').update(`${ip}|${ua}|${getAuthSecret()}`).digest('hex');
}

/**
 * True when source_page is a route this site can actually serve. Dynamic
 * entity routes are checked against EXISTING published/active rows — a
 * fabricated or draft slug is not a page a visitor could have clicked from.
 */
export function isAllowedSourcePage(sourcePage: string, db: {
  prepare: (sql: string) => { get: (...p: any[]) => any };
}): boolean {
  if (!sourcePage) return false;
  if (sourcePage.length > 200) return false;
  // Reject anything URL-shaped that is not a local path (no scheme/host).
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(sourcePage) || sourcePage.includes('://')) return false;
  if (!sourcePage.startsWith('/')) return false;

  // Static routes first.
  if (STATIC_SOURCE_PAGES.includes(sourcePage)) return true;

  // Entity routes: the slug must exist as servable content.
  const seg = sourcePage.split('?')[0].split('#')[0].replace(/\/+$/, '').split('/').filter(Boolean);
  if (seg[0] === 'category' && seg.length >= 2 && seg.length <= 4) {
    const leafSlug = seg[seg.length - 1];
    return !!db.prepare('SELECT 1 FROM categories WHERE slug = ?').get(leafSlug);
  }
  if (seg.length !== 2) return false;
  const [head, slug] = seg;

  switch (head) {
    case 'product':
      return !!db.prepare(`SELECT 1 FROM products WHERE slug = ? AND status = 'published' AND deleted_at IS NULL`).get(slug);
    case 'compare':
      return !!db.prepare(`SELECT 1 FROM comparisons WHERE slug = ? AND status = 'published'`).get(slug);
    case 'journal':
      return !!db.prepare(`SELECT 1 FROM articles WHERE slug = ? AND status = 'published' AND deleted_at IS NULL`).get(slug);
    case 'collection':
    case 'collections':
      return !!db.prepare(`SELECT 1 FROM collections WHERE slug = ? AND is_active = 1`).get(slug);
    case 'brand':
      return !!db.prepare(`SELECT 1 FROM brands WHERE slug = ?`).get(slug);
    default:
      return false;
  }
}

/** Retention purge. Idempotent; returns what it removed (for the admin log). */
export function purgeExpiredClickData(db: {
  prepare: (sql: string) => { run: (...p: any[]) => any };
}): { clicks: number; rejections: number } {
  const clicks = db.prepare(
    `DELETE FROM affiliate_clicks WHERE clicked_at < datetime('now', ?)`,
  ).run(`-${CLICK_RETENTION_DAYS} days`).changes;
  const amazon = db.prepare(
    `DELETE FROM amazon_clicks WHERE created_at < datetime('now', ?)`,
  ).run(`-${CLICK_RETENTION_DAYS} days`).changes;
  const rejections = db.prepare(
    `DELETE FROM click_rejections WHERE created_at < datetime('now', ?)`,
  ).run(`-${CLICK_RETENTION_DAYS} days`).changes;
  return { clicks: clicks + amazon, rejections };
}

/** Fixed-window rate limit on the client key. Window state lives in
 * click_rate_limits and is purged with the same retention sweep.
 */
export function rateLimited(db: {
  prepare: (sql: string, ...args: any[]) => { run: (...p: any[]) => any; get: (...p: any[]) => any };
}, key: string): boolean {
  db.prepare(
    `DELETE FROM click_rate_limits WHERE window_start < datetime('now', ?)`,
  ).run(`-${CLICK_RATE_WINDOW_SECONDS} seconds`);
  const row = db.prepare(`SELECT hits FROM click_rate_limits WHERE client_hash = ?`).get(key) as any;
  if (!row) {
    db.prepare(`INSERT INTO click_rate_limits (client_hash, window_start, hits) VALUES (?, datetime('now'), 1)`).run(key);
    return false;
  }
  if (row.hits >= CLICK_RATE_LIMIT) return true;
  db.prepare(`UPDATE click_rate_limits SET hits = hits + 1 WHERE client_hash = ?`).run(key);
  return false;
}

/**
 * TASK 18 unit 4 — the SELF-TRIGGERING maintenance opportunist (owner
 * ruling 2026-09-24: hPanel cron is not established, so expiry runs
 * opportunistically at most once per day, from the admin analytics read and
 * from the insert path, guarded by a marker so it cannot thrash).
 *
 * Mechanism: a tiny click_maintenance table records last_run_at per task;
 * maybePurgeExpiredClickData() runs the purge only when the recorded date
 * is not today. Cost when already run today: one indexed SELECT — no write,
 * no thrash. The purge itself (purgeExpiredClickData) is best-effort: any
 * failure is swallowed and the marker stays untouched so the next day
 * retries. The marker write and the purge are not transactional by design —
 * a crash between them only means a repeat purge tomorrow, which is
 * idempotent (DELETE by date).
 */
export function ensureMaintenanceSchema(db: { prepare: (sql: string) => { run: (...p: any[]) => any } }): void {
  db.prepare(
    `CREATE TABLE IF NOT EXISTS click_maintenance (
      key TEXT PRIMARY KEY,
      last_run_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
  ).run();
}

export interface OpportunistOutcome {
  ran: boolean;
  reason?: 'already-ran-today' | 'disabled';
  result?: { clicks: number; rejections: number };
}

export function maybePurgeExpiredClickData(db: {
  prepare: (sql: string, ...args: any[]) => { run: (...p: any[]) => any; get: (...p: any[]) => any };
}): OpportunistOutcome {
  try {
    ensureMaintenanceSchema(db);
    const marker = db.prepare(`SELECT last_run_at FROM click_maintenance WHERE key = 'retention_purge'`).get() as any;
    if (marker && marker.last_run_at && marker.last_run_at.slice(0, 10) === new Date().toISOString().slice(0, 10)) {
      return { ran: false, reason: 'already-ran-today' };
    }
    const result = purgeExpiredClickData(db as any);
    db.prepare(
      `INSERT INTO click_maintenance (key, last_run_at) VALUES ('retention_purge', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET last_run_at = datetime('now')`,
    ).run();
    return { ran: true, result };
  } catch {
    // The opportunist must never break the read or the beacon that triggered it.
    return { ran: false, reason: 'disabled' };
  }
}
