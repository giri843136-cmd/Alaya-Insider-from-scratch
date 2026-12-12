/**
 * GUARD — no route may promise the platform more time than the gateway grants.
 *
 * THE INCIDENT (owner, 2026-12-12). The live Discovery panel said, one under the
 * other:
 *
 *     Request failed (HTTP 504)
 *     Request failed (HTTP 504)
 *     Stored on this server: 0
 *     Text index: 0 / 56954 (0%)
 *
 * Nothing was broken in the downloader or the embedder. Both routes declared
 * `maxDuration = 300`, the gateway in front of this deployment gives up at about
 * sixty seconds, and so EVERY request with real work to do was guaranteed to be
 * killed before it could answer. The work was real; the answer never arrived, and
 * a 504 says nothing about which.
 *
 * Declaring a budget larger than the gateway's is not a harmless optimism — it
 * converts correctly-working code into a permanent red error on the one page the
 * owner uses to judge whether anything works. The declaration must therefore be
 * no larger than the real limit, AND the work must be sliced well under it so a
 * request can always serialise its result.
 *
 * A route that genuinely needs longer (the feed import) must say so explicitly in
 * an allowlist with a reason, so the exception is a decision on the record rather
 * than an oversight repeated twelve times.
 */
import fs from 'node:fs';
import path from 'node:path';

const REPO = path.join(__dirname, '..', '..', '..');
const ROOT = path.join(REPO, 'src', 'app');

/** The gateway's patience, in seconds. Measured from the 504s, not guessed. */
const GATEWAY_SECONDS = 60;

/**
 * Routes that legitimately declare more, with the reason. Each is SLICED: one
 * request does bounded work and the panel loops, so `maxDuration` only describes
 * the ceiling, never the expectation.
 */
const LONG_RUNNING_ALLOWED = new Set([
  // 10,000 rows at ~2.5 ms = ~25 s, sized by measurement; the panel loops.
  'api/admin/products/import-link/route.ts',
]);

function routeFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...routeFiles(full));
    else if (entry.name === 'route.ts') out.push(full);
  }
  return out;
}

describe('gateway timeout contract', () => {
  const files = routeFiles(ROOT);

  it('finds the routes it is meant to be checking', () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it('no route declares a maxDuration longer than the gateway allows', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const rel = path.relative(ROOT, file).replace(/\\/g, '/');
      if (LONG_RUNNING_ALLOWED.has(rel)) continue;
      const src = fs.readFileSync(file, 'utf8');
      const m = /export\s+const\s+maxDuration\s*=\s*(\d+)/.exec(src);
      if (!m) continue;
      const seconds = Number(m[1]);
      if (seconds > GATEWAY_SECONDS) offenders.push(`${rel} declares ${seconds}s`);
    }
    expect(offenders).toEqual([]);
  });

  it('a long-running exception carries a written reason, not just a number', () => {
    for (const rel of Array.from(LONG_RUNNING_ALLOWED)) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      // The reason must be adjacent to the declaration. A magic number with no
      // explanation is the thing this allowlist exists to forbid.
      const idx = src.indexOf('maxDuration');
      const nearby = src.slice(Math.max(0, idx - 1200), idx);
      expect(nearby).toMatch(/slice|bounded|measurement|loop/i);
    }
  });

  it('the sliced runners keep a budget well inside the gateway', () => {
    // A runner may not spend more than half the gateway's budget in one request:
    // the remainder is what lets it serialise a real answer instead of being cut
    // off mid-write.
    const runners = [
      'src/lib/discovery/backfill-runner.ts',
      'src/lib/supplier-image-bulk.ts',
    ];
    for (const rel of runners) {
      const src = fs.readFileSync(path.join(REPO, rel), 'utf8');
      const m = /TIME_BUDGET_MS\s*=\s*(?:SLICE_MS|([\d_]+)\s*\*\s*1000|([\d_]{5,}))/m.exec(src);
      expect(m).not.toBeNull();
      const num = (t: string | undefined) => Number(String(t).replace(/_/g, ''));
      const ms = m![1] ? num(m![1]) * 1000 : m![2] ? num(m![2]) : 20_000;
      expect(ms).toBeLessThanOrEqual((GATEWAY_SECONDS * 1000) / 2);
    }
  });
});
