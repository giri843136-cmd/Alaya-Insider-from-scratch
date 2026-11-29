/**
 * DEPLOY STATUS — "is what I merged what is serving?"
 *
 * On 2026-11-29 main carried two merges production had never run while
 * `/api/version` reported `stale: false`. That field compares the running
 * process to the build ON DISK; it cannot see that the build is behind main. A
 * single "stale" boolean therefore told the truth and still misled.
 *
 * These tests pin the three distinct verdicts and — importantly — that an
 * unprovable column (gitless restore) reports nothing rather than inventing a
 * problem.
 */
import { deployVerdict } from '../deploy-status';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const C = 'c'.repeat(40);
const NOW = Date.parse('2026-11-29T07:00:00Z');

describe('deployVerdict', () => {
  it('says CURRENT only when served, disk and main all agree', () => {
    const verdict = deployVerdict({ servedSha: A, diskSha: A, headSha: A, mainSha: A, builtAt: '2026-11-29T06:50:00Z', now: NOW });
    expect(verdict.state).toBe('CURRENT');
    expect(verdict.reasons).toEqual([]);
    expect(verdict.builtAgeHours).toBeCloseTo(0.2, 1);
  });

  it('detects the 2026-11-29 incident: served == disk, but both behind main', () => {
    const verdict = deployVerdict({
      servedSha: A,
      diskSha: A,
      headSha: B,
      mainSha: B,
      builtAt: '2026-11-28T20:05:00Z',
      now: NOW,
    });
    expect(verdict.state).toBe('BEHIND');
    // The build is behind BOTH the checkout and main — reported once each.
    expect(verdict.reasons.join(' ')).toContain('BUILD-STALE');
    expect(verdict.reasons.join(' ')).toContain('DEPLOY-BEHIND');
    // …and the running process is NOT stale relative to its build.
    expect(verdict.reasons.join(' ')).not.toContain('SERVING-STALE');
    expect(verdict.builtAgeHours).toBeCloseTo(11, 0);
  });

  it('separates a half-restarted app from a stale build', () => {
    const verdict = deployVerdict({ servedSha: A, diskSha: B, mainSha: B, now: NOW });
    expect(verdict.state).toBe('BEHIND');
    expect(verdict.reasons).toHaveLength(1);
    expect(verdict.reasons[0]).toContain('SERVING-STALE');
    expect(verdict.reasons[0]).toContain('restart the app');
  });

  it('does not accuse a gitless restore of being behind', () => {
    // No HEAD and no origin/main: only comparison available is served vs disk.
    const verdict = deployVerdict({ servedSha: A, diskSha: A, headSha: null, mainSha: null, now: NOW });
    expect(verdict.state).toBe('CURRENT');
    expect(verdict.reasons).toEqual([]);
    expect(verdict.head).toBeNull();
    expect(verdict.main).toBeNull();
  });

  it('reports UNKNOWN when the process cannot state its own sha', () => {
    const verdict = deployVerdict({ servedSha: null, diskSha: C, now: NOW });
    expect(verdict.state).toBe('UNKNOWN');
    expect(verdict.reasons[0]).toMatch(/reports no sha/);
  });

  it('handles an unparseable builtAt without inventing an age', () => {
    expect(deployVerdict({ servedSha: A, diskSha: A, builtAt: 'not-a-date', now: NOW }).builtAgeHours).toBeNull();
    expect(deployVerdict({ servedSha: A, diskSha: A, builtAt: null, now: NOW }).builtAgeHours).toBeNull();
  });

  it('the CLI is read-only and points at the verifiable endpoint by default', () => {
    const fs = require('fs');
    const path = require('path');
    const cli = fs.readFileSync(path.join(process.cwd(), 'scripts/deploy-status.mjs'), 'utf8');
    expect(cli).toContain('/api/version');
    expect(cli).toContain('alayainsider.com');
    // No writes, no deletes, no shell-outs that mutate state.
    expect(cli).not.toMatch(/writeFile|unlink|rmSync|execSync/);
    // The judgement lives in one place, imported rather than duplicated.
    expect(cli).toContain("from '../src/lib/deploy-status.ts'");
  });
});
