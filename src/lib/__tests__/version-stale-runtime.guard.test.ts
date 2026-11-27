/**
 * GUARD — a stale server must not be able to look healthy.
 *
 * Owner, 2026-11-27: "i cant see any changes" — twice, over hours. The fix was
 * merged and correct. The page came from a `next start` that had booted BEFORE
 * the `next build`, so it served the previous build's pages and chunks, while
 * `/api/version` reported the newer sha it read from disk. Nothing anywhere said
 * "this process is older than its own build", so the only available conclusion
 * was the wrong one: the fix didn't work.
 *
 * `assessRuntimeFreshness` exists to answer exactly that question, from two
 * independent witnesses (the sha compiled into the bundle, and the marker on
 * disk). Pinned here:
 *   1. a process older than the build is stale, and says why;
 *   2. a bundle that disagrees with the disk is stale, even if booted after;
 *   3. a healthy process is not nagged;
 *   4. a few seconds of clock skew between boot and build completion is not a
 *      false alarm — but minutes are;
 *   5. an unstamped build (no BUILD_SHA, no marker) is never accused of lying.
 */
import { assessRuntimeFreshness } from '@/lib/build-marker';

const SHA_OLD = 'a'.repeat(40);
const SHA_NEW = 'b'.repeat(40);
const BUILT_AT = '2026-11-27T07:01:40.100Z';
const BUILT_MS = Date.parse(BUILT_AT);

describe('a stale process confesses', () => {
  it('a server booted before the build on disk is stale, and says why', () => {
    // The real case: pid 83854 booted 06:58:02, the build landed 07:01:40.
    const r = assessRuntimeFreshness({
      startedAtMs: Date.parse('2026-11-27T06:58:02.000Z'),
      servedSha: SHA_OLD,
      diskSha: SHA_NEW,
      diskBuiltAt: BUILT_AT,
    });
    expect(r.stale).toBe(true);
    expect(r.reason).toBe('process-predates-build');
    expect(r.verdict).toContain('restart');
    expect(r.servedSha).toBe(SHA_OLD);
    expect(r.diskSha).toBe(SHA_NEW);
  });

  it('a bundle that disagrees with the disk is stale even if booted afterwards', () => {
    const r = assessRuntimeFreshness({
      startedAtMs: BUILT_MS + 60_000,
      servedSha: SHA_OLD,
      diskSha: SHA_NEW,
      diskBuiltAt: BUILT_AT,
    });
    expect(r.stale).toBe(true);
    expect(r.reason).toBe('bundle-differs-from-disk');
  });

  it('a healthy process is not nagged', () => {
    const r = assessRuntimeFreshness({
      startedAtMs: BUILT_MS + 30_000,
      servedSha: SHA_NEW,
      diskSha: SHA_NEW,
      diskBuiltAt: BUILT_AT,
    });
    expect(r.stale).toBe(false);
    expect(r.reason).toBeNull();
    expect(r.verdict).toBe('This process started from the build that is on disk.');
  });
});

describe('clock skew and missing stamps', () => {
  it('a couple of seconds between boot and build completion is not an alarm', () => {
    const r = assessRuntimeFreshness({
      startedAtMs: BUILT_MS - 2_000,
      servedSha: SHA_NEW,
      diskSha: SHA_NEW,
      diskBuiltAt: BUILT_AT,
    });
    expect(r.stale).toBe(false);
  });

  it('minutes of drift is an alarm', () => {
    const r = assessRuntimeFreshness({
      startedAtMs: BUILT_MS - 3 * 60_000,
      servedSha: SHA_NEW,
      diskSha: SHA_NEW,
      diskBuiltAt: BUILT_AT,
    });
    expect(r.stale).toBe(true);
  });

  it('no marker and no bundle stamp is "cannot date", not "lying"', () => {
    const r = assessRuntimeFreshness({
      startedAtMs: Date.parse('2026-11-27T07:30:00.000Z'),
      servedSha: null,
      diskSha: null,
      diskBuiltAt: null,
    });
    expect(r.stale).toBe(false);
    expect(r.reason).toBeNull();
  });

  it('reports timestamps both as ISO, whatever the local zone is', () => {
    const r = assessRuntimeFreshness({
      startedAtMs: Date.parse('2026-11-27T06:58:02.000Z'),
      servedSha: SHA_OLD,
      diskSha: SHA_NEW,
      diskBuiltAt: BUILT_AT,
    });
    expect(r.startedAt).toBe('2026-11-27T06:58:02.000Z');
  });
});
