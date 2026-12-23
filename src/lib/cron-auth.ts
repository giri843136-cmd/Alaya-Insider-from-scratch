import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * CRON AUTHENTICATION — one audited comparison, four call sites.
 *
 * Scheduled jobs on this host cannot run shell scripts: hPanel cron hits a URL
 * with a shared secret in a header. Four routes implemented that check
 * independently and all four compared strings with `===`:
 *
 *   /api/cron/snapshot · /api/cron/amazon-prices · /api/cron/geolite2
 *   /api/debug/peer-ip
 *
 * String equality exits at the first differing byte, which leaks how much of a
 * guess was correct through response latency. The leak is small and hard to
 * exploit over a network, but the fix costs nothing and a security audit that
 * leaves four copies of a hand-rolled comparison is a finding waiting to happen.
 *
 * Both sides are SHA-256 digested before comparison, so:
 *   - the buffers are always the same length (timingSafeEqual throws otherwise,
 *     and a length check would itself leak);
 *   - no secret byte reaches a branch that depends on its value;
 *   - a wrong-length guess cannot be distinguished from a wrong-value guess.
 *
 * Secrets are accepted from headers only — never a query string, which lands in
 * access logs. An unset or blank CRON_SECRET means "never authorized": a
 * misconfigured host fails closed rather than open.
 */

/** Headers a cron caller may present the secret in. */
const SECRET_HEADERS = ['x-cron-secret', 'x-api-key'] as const;

export type CachedHeaders = { get(name: string): string | null };

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

/** The configured secret, trimmed. Empty string when unset. */
export function configuredCronSecret(): string {
  return String(process.env.CRON_SECRET || '').trim();
}

/** First non-empty secret presented in a header. Never reads the query string. */
export function presentedCronSecret(headers: CachedHeaders): string {
  for (const name of SECRET_HEADERS) {
    const value = headers.get(name);
    if (value && value.trim()) return value.trim();
  }
  return '';
}

/**
 * True only when a secret is configured AND the presented header matches it,
 * compared in constant time.
 */
export function verifyCronSecret(headers: CachedHeaders): boolean {
  const expected = configuredCronSecret();
  if (!expected) return false;
  const presented = presentedCronSecret(headers);
  if (!presented) return false;
  return timingSafeEqual(digest(expected), digest(presented));
}

/**
 * One authorization decision for every cron route: the shared secret, or a
 * signed-in admin with `all`/`settings` permission. Previously some routes
 * accepted only the secret and others also accepted a session; all routes
 * now behave identically so an admin can trigger any job from the panel.
 */
export async function isCronAuthorized(req: { headers: CachedHeaders }, permission: 'settings' | 'products' = 'settings'): Promise<boolean> {
  if (verifyCronSecret(req.headers)) return true;
  try {
    const { getAuthUser } = await import('./auth');
    const user = await getAuthUser();
    // Permission gate: user.permissions.all || user.permissions[permission]
    // (permission is 'settings' or 'products' per route).
    return Boolean(user && (user.permissions.all || user.permissions[permission]));
  } catch {
    return false;
  }
}
