import { createHmac } from 'node:crypto';
import getDb from './db';

type RateLimitDb = { exec(sql: string): unknown; prepare(sql: string): any };
type RateLimitResult = { allowed: boolean; remaining: number };
const WINDOW_DEFAULT = 60_000;
const CLEANUP_INTERVAL = 60_000;

function digestKey(key: string): string {
  // AUTH_SECRET is already mandatory in a serving production process. HMAC
  // prevents a database reader from enumerating IPv4 addresses and matching
  // stored limiter buckets back to visitor IPs.
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret && process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SECRET is required to hash rate-limit bucket identifiers.');
  }
  return createHmac('sha256', secret || 'alaya-local-rate-limit-test-only')
    .update(String(key))
    .digest('hex');
}

/** Exported for regression tests using two independent connections to one DB. */
export function createPersistentRateLimiter(
  db: RateLimitDb,
  clock: () => number = Date.now,
): (key: string, maxRequests?: number, windowMs?: number) => RateLimitResult {
  db.exec(`
    CREATE TABLE IF NOT EXISTS api_rate_limits (
      bucket_hash TEXT PRIMARY KEY,
      request_count INTEGER NOT NULL DEFAULT 0,
      reset_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_api_rate_limits_reset_at ON api_rate_limits(reset_at);
  `);
  const consume = db.prepare(`
    INSERT INTO api_rate_limits (bucket_hash, request_count, reset_at)
    VALUES (?, 1, ?)
    ON CONFLICT(bucket_hash) DO UPDATE SET
      request_count = CASE WHEN api_rate_limits.reset_at <= ? THEN 1
        ELSE api_rate_limits.request_count + 1 END,
      reset_at = CASE WHEN api_rate_limits.reset_at <= ? THEN excluded.reset_at
        ELSE api_rate_limits.reset_at END
    RETURNING request_count, reset_at
  `);
  const cleanExpired = db.prepare('DELETE FROM api_rate_limits WHERE reset_at <= ?');
  let lastCleanupAt = 0;
  return (key, maxRequests = 10, windowMs = WINDOW_DEFAULT) => {
    const now = clock();
    const maximum = Math.max(1, Math.floor(Number.isFinite(maxRequests) ? maxRequests : 10));
    const duration = Math.max(1, Math.floor(Number.isFinite(windowMs) ? windowMs : WINDOW_DEFAULT));
    if (now - lastCleanupAt >= CLEANUP_INTERVAL) {
      cleanExpired.run(now);
      lastCleanupAt = now;
    }
    const row = consume.get(digestKey(key), now + duration, now, now) as
      | { request_count: number; reset_at: number }
      | undefined;
    if (!row || !Number.isFinite(row.request_count)) return { allowed: false, remaining: 0 };
    const count = Number(row.request_count);
    return { allowed: count <= maximum, remaining: Math.max(0, maximum - count) };
  };
}

// Bounded fallback only for the opt-in Postgres compatibility path until its
// migration includes api_rate_limits. Keys remain hashed, not stored raw.
const localStore = new Map<string, { count: number; resetAt: number }>();
let lastLocalCleanup = 0;
function localRateLimit(key: string, maxRequests = 10, windowMs = WINDOW_DEFAULT): RateLimitResult {
  const now = Date.now();
  if (now - lastLocalCleanup >= CLEANUP_INTERVAL) {
    for (const [bucket, value] of localStore) if (value.resetAt <= now) localStore.delete(bucket);
    lastLocalCleanup = now;
  }
  const digest = digestKey(key);
  const maximum = Math.max(1, Math.floor(Number.isFinite(maxRequests) ? maxRequests : 10));
  const duration = Math.max(1, Math.floor(Number.isFinite(windowMs) ? windowMs : WINDOW_DEFAULT));
  const entry = localStore.get(digest);
  if (!entry || entry.resetAt <= now) {
    localStore.set(digest, { count: 1, resetAt: now + duration });
    return { allowed: true, remaining: maximum - 1 };
  }
  entry.count += 1;
  return { allowed: entry.count <= maximum, remaining: Math.max(0, maximum - entry.count) };
}

let limiterDatabase: RateLimitDb | null = null;
let persistentLimiter: ReturnType<typeof createPersistentRateLimiter> | null = null;
export function rateLimit(key: string, maxRequests = 10, windowMs = WINDOW_DEFAULT): RateLimitResult {
  if ((process.env.DB_BACKEND || 'sqlite').toLowerCase() === 'postgres') {
    return localRateLimit(key, maxRequests, windowMs);
  }
  try {
    const db = getDb() as unknown as RateLimitDb;
    if (db !== limiterDatabase || !persistentLimiter) {
      limiterDatabase = db;
      persistentLimiter = createPersistentRateLimiter(db);
    }
    return persistentLimiter(key, maxRequests, windowMs);
  } catch {
    // Fail closed: security-sensitive endpoints must not become unthrottled
    // when their shared rate-limit store cannot be reached.
    return { allowed: false, remaining: 0 };
  }
}

/**
 * Hostinger Node.js hosting passes the visitor address in X-Real-IP when its
 * CDN is enabled. Prefer that single edge-derived address. The CDN also
 * appends its trusted last hop to X-Forwarded-For; only accept a single-entry
 * XFF as a compatibility fallback. Never select the leftmost/client-supplied
 * entry from a multi-hop chain.
 *
 * Hostinger documents direct-origin requests as bypassing its CDN; the origin
 * must not be exposed as an alternate public path if these headers are used
 * for security-sensitive throttling.
 */
export const IP_UNTRUSTABLE = 'ip-untrustable';
const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const IPV6_RE = /^[0-9a-f:]{2,45}$/i;

export function getClientIP(req: Request): string {
  const realIp = req.headers.get('x-real-ip');
  if (realIp !== null) {
    const value = realIp.trim();
    return isPlausibleIP(value) ? value : IP_UNTRUSTABLE;
  }

  const xff = req.headers.get('x-forwarded-for');
  if (!xff) return IP_UNTRUSTABLE;
  const values = xff.split(',').map((value) => value.trim()).filter(Boolean);
  // With no X-Real-IP, a multi-element chain cannot be safely attributed to
  // the visitor. Do not trust the left-most value supplied by a client.
  if (values.length !== 1) return IP_UNTRUSTABLE;
  return isPlausibleIP(values[0]) ? values[0] : IP_UNTRUSTABLE;
}

function isPlausibleIP(value: string): boolean {
  if (!value) return false;
  const v4 = value.match(IPV4_RE);
  if (v4) return v4.slice(1).every((octet) => Number.parseInt(octet, 10) <= 255);
  return value.includes(':') && IPV6_RE.test(value);
}
