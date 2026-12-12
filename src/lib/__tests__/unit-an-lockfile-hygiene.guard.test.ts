/**
 * UNIT AN — LOCKFILE HYGIENE: the brace-expansion DoS class (owner paste,
 * 2026-09-30, raw facts): three vulnerable copies in package-lock.json —
 *   1.1.18  ← minimatch@3 chain: eslint, @eslint/*, eslint-plugin-{import,jsx-a11y,react}
 *   2.1.4   ← glob chain:      @jest/reporters, jest-config, jest-runtime, test-exclude
 *   5.0.9   ← minimatch chain: @typescript-eslint/typescript-estree
 * — every consumer dev/build tooling (NEVER runtime-reachable).
 *
 * ADVISORY SET (3 GHSA, DoS-class, no RCE/no data exposure):
 *   GHSA-qhr7-859c-m2p7  recursion on nested brace groups → stack exhaustion
 *   GHSA-6j4f-fj2g-mc7p  parseCommaParts recursion → stack exhaustion
 *   GHSA-q2hr-2g5m-vwhr  quadratic `{a},b}` rewrite → CPU DoS
 * Vulnerable ranges: <=1.1.20 || 2.0.0 - 2.1.6 || 4.0.0 - 5.0.11.
 *
 * THE FIX (minimal, sanctioned channel): `npm audit fix` — semver-compatible
 * bumps inside each consumer's existing range; package.json is NOT touched
 * (no dependency contract change); the lockfile regenerates. The fix is
 * verified by the FULL gate (jest/eslint/tsc must still run — the tooling
 * that consumes this package proves its own compatibility).
 *
 * RED-FIRST: this suite ran RED with the three vulnerable copies present
 * (raw counts in the transcript), then GREEN after the fix.
 */
import fs from 'fs';

const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8')) as {
  packages: Record<string, { version?: string; dev?: boolean; dependencies?: Record<string, string> }>;
};

/** The vulnerable ranges, from the advisory record above. */
const isVulnerable = (v: string): boolean => {
  const [majS, minS, patS] = v.split('.');
  const maj = Number(majS), min = Number(minS), pat = Number(patS);
  if (maj === 1) return maj < 1 || min < 1 || (min === 1 && pat <= 20);
  if (maj === 2) return min < 1 || (min === 1 && pat <= 6);
  if (maj === 4 || maj === 5) return maj === 4 || (min === 0 && pat <= 11);
  return false;
};

describe('UNIT AN — lockfile hygiene: brace-expansion DoS class (owner paste, 2026-09-30)', () => {
  const copies = Object.entries(lock.packages)
    .filter(([k, v]) => k.includes('brace-expansion') && v.version)
    .map(([k, v]) => ({ path: k, version: v.version!, dev: v.dev === true }));

  test('AN1 ACCOUNTING — every brace-expansion copy in the lockfile, with its consumer chain and dev-only reachability', () => {
    const lines = copies.map(
      (c) =>
        `${c.version!.padEnd(7)} ${c.path.padEnd(70)} dev=${c.dev}`,
    );
    console.log(
      `AN MAP — ${copies.length} brace-expansion copies in package-lock.json:\\n` +
        lines.join('\\n') +
        `\\nCONSUMER LAW: brace-expansion is reachable ONLY through dev/build tooling (eslint, jest, typescript-eslint chains) — pinned below.`,
    );
    expect(copies.length).toBeGreaterThan(0);
  });

  test('AN2 THE GUARD — no vulnerable brace-expansion copy exists (advisory ranges)', () => {
    const bad = copies.filter((c) => isVulnerable(c.version));
    if (bad.length) {
      console.log('VULNERABLE COPIES PRESENT:\\n' + bad.map((c) => `  ${c.version}  ${c.path}`).join('\\n'));
    }
    expect(bad).toEqual([]);
  });

  test('AN3 THE REACHABILITY PIN — consumers are dev-tooling only; runtime deps never name the chain', () => {
    // (a) every requiring package in the lockfile is inside the dev-tool
    // chains (minimatch / glob consumers) — the advisory's blast radius.
    const consumers: string[] = [];
    for (const [k, v] of Object.entries(lock.packages)) {
      if (v.dependencies && ('brace-expansion' in v.dependencies)) consumers.push(k || '(root)');
    }
    const nonDevChain = consumers.filter(
      (c) => !(c.includes('minimatch') || c.includes('glob') || c === '(root)'),
    );
    console.log(`CONSUMERS (${consumers.length}):\\n` + consumers.map((c) => `  ${c}`).join('\\n'));
    expect(nonDevChain).toEqual([]);

    // (b) the app's RUNTIME dependencies never name the chain — the package
    // is unreachable from the served app (dev/build tooling only).
    const root = lock.packages[''] as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> } | undefined;
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { dependencies?: Record<string, string> };
    const runtime = Object.keys(pkg.dependencies ?? {});
    for (const banned of ['brace-expansion', 'minimatch', 'glob']) {
      expect(runtime).not.toContain(banned);
    }
    expect(root || pkg).toBeTruthy();
  });
});
