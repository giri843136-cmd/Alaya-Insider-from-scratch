/**
 * Rollout-window check (owner-mandated, 2026-09-19) — the one fact the
 * original TASK 11 attempt was missing.
 *
 * The first attempt verified cache headers against a runtime whose build
 * could not be dated, so a header mismatch was unreadable: stall or edge
 * rewrite? The rule now: after pushing, POLL the build marker
 * (GET /api/admin/build → marker.sha) until it matches the pushed sha OR a
 * window (default 10 minutes) elapses. ONLY a marker-confirmed deploy may
 * proceed to cache verification; verification on an unconfirmed runtime is
 * UNPROVEN either way and must be reported as such, never as a pass.
 *
 * Pure logic lives here (unit-tested); the executable polling loop is
 * scripts/verify-rollout.mjs. The marker read itself requires an admin
 * session — the poller takes a curl invocation string from the operator.
 */

export interface RolloutOptions {
  /** Pushed commit sha we are waiting to see live. */
  expectedSha: string;
  /** Marker sha observed from GET /api/admin/build (null = no marker). */
  observedSha: string | null;
  /** Window start (ms epoch). */
  startedAt: number;
  /** Now (ms epoch). */
  now: number;
  /** Window length in ms (default 10 minutes). */
  windowMs?: number;
}

export type RolloutStatus =
  | 'PENDING' // still inside the window, marker not yet matching
  | 'CONFIRMED' // marker matches the pushed sha — deploy verified
  | 'EXPIRED'; // window elapsed without a match — deploy UNPROVEN, do not verify

export function rolloutStatus(opts: RolloutOptions): RolloutStatus {
  if (opts.observedSha && opts.observedSha === opts.expectedSha) {
    return 'CONFIRMED';
  }
  if (opts.now - opts.startedAt >= (opts.windowMs ?? 10 * 60 * 1000)) {
    return 'EXPIRED';
  }
  return 'PENDING';
}

export function rolloutMessage(status: RolloutStatus, opts: RolloutOptions): string {
  switch (status) {
    case 'CONFIRMED':
      return `Deploy CONFIRMED: build marker matches ${opts.expectedSha.slice(0, 12)}. Cache verification may proceed.`;
    case 'PENDING':
      return `Deploy pending: marker ${
        opts.observedSha ? opts.observedSha.slice(0, 12) : 'absent'
      } != expected ${opts.expectedSha.slice(0, 12)}; still inside the window — keep polling, do NOT verify yet.`;
    case 'EXPIRED':
      return `Deploy UNPROVEN: window elapsed without the marker matching ${opts.expectedSha.slice(0, 12)}. Report as unproven — cache verification on an undated runtime proves nothing.`;
  }
}
