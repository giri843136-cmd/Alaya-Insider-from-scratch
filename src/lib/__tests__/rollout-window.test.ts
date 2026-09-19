/**
 * Rollout-window check (owner-mandated, 2026-09-19) — the one fact the
 * original TASK 11 attempt was missing, now enforced by tests.
 *
 * Contract: only a marker-confirmed deploy authorizes cache verification.
 * PENDING inside the window, CONFIRMED on sha match, EXPIRED after the
 * window with no match (report UNPROVEN — never a pass).
 */
import { rolloutStatus, rolloutMessage } from '@/lib/rollout-window';

const BASE = 1_700_000_000_000;
const WINDOW = 10 * 60 * 1000;
const opts = (over: Partial<Parameters<typeof rolloutStatus>[0]>) => ({
  expectedSha: 'a'.repeat(40),
  observedSha: null,
  startedAt: BASE,
  now: BASE,
  ...over,
});

describe('rollout window (deploy confirmation before verification)', () => {
  it('CONFIRMED: marker matches the pushed sha — verification may proceed', () => {
    const sha = 'a'.repeat(40);
    expect(rolloutStatus(opts({ observedSha: sha }))).toBe('CONFIRMED');
    expect(rolloutMessage('CONFIRMED', opts({ observedSha: sha }))).toMatch(/may proceed/);
  });

  it('PENDING: marker differs but time remains — keep polling, do NOT verify', () => {
    expect(rolloutStatus(opts({ observedSha: 'b'.repeat(40), now: BASE + 60_000 }))).toBe('PENDING');
    expect(rolloutMessage('PENDING', opts({ observedSha: 'b'.repeat(40) }))).toMatch(/do NOT verify/);
  });

  it('PENDING: null marker (old build without a marker) counts as not-yet, not as failure to wait', () => {
    expect(rolloutStatus(opts({ observedSha: null, now: BASE + 60_000 }))).toBe('PENDING');
  });

  it('EXPIRED at exactly the window boundary with no match — UNPROVEN, never a pass', () => {
    expect(rolloutStatus(opts({ now: BASE + WINDOW }))).toBe('EXPIRED');
    expect(rolloutMessage('EXPIRED', opts({}))).toMatch(/UNPROVEN/);
  });

  it('a match at the last instant still CONFIRMS (match beats the boundary)', () => {
    expect(rolloutStatus(opts({ observedSha: 'a'.repeat(40), now: BASE + WINDOW }))).toBe('CONFIRMED');
  });

  it('a stale marker (old sha) inside the window stays PENDING', () => {
    expect(rolloutStatus(opts({ observedSha: 'c'.repeat(40), now: BASE + WINDOW - 1 }))).toBe('PENDING');
  });
});
