/**
 * Deploy fingerprint, WRITER side (owner-mandated, 2026-09-19).
 *
 * Runs immediately after `next build` (chained in package.json) and stamps
 * .next/build-marker.json with the commit sha this build was produced from.
 * The READER is src/lib/build-marker.ts; the marker is served (admin-session
 * gated) by GET /api/admin/build.
 *
 * Why a postbuild script and not a webpack hook: Next 16 builds with
 * Turbopack by default and a webpack done-hook crashed the worker pool
 * ("Call retries were exceeded") on the owner's machine — a bundler plugin
 * is also the wrong tool for a bundler-agnostic guarantee. A postbuild
 * script runs for every build path (Turbopack or webpack), and a nonzero
 * exit here fails the build visibly instead of shipping an undateable one.
 *
 * CANNOT-LIE properties: the file is written INSIDE .next after the build,
 * so only a runtime started from this exact build output can read it; the
 * edge rewrites cache headers, so headers could never date a build — this
 * marker can.
 */
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

// Fail LOUD on an undateable build (owner rule, 2026-09-21): a placeholder
// sha would make every downstream consumer (x-app-rev canary, rollout
// verification) silently wrong — the failure mode that cost a week.
// Detached/tag states are refused explicitly; every other failure is fatal.
let sha;
try {
  const out = execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
    .toString()
    .trim();
  // Refuse tag and remote-ref states; a normal branch (heads/...) passes.
  // Detached HEAD makes --exact fail, which the catch below turns fatal.
  const headDesc = execSync('git describe --all --exact', {
    stdio: ['ignore', 'pipe', 'ignore'],
  })
    .toString()
    .trim();
  if (/^(tags\/|remotes\/)/.test(headDesc)) {
    console.error(`[build-marker] REFUSING: HEAD resolves to ${headDesc} — not a branch commit.`);
    process.exit(1);
  }
  if (!/^[0-9a-f]{40}$/.test(out)) {
    console.error(`[build-marker] REFUSING: 'git rev-parse HEAD' returned "${out}" — not a commit sha.`);
    process.exit(1);
  }
  sha = out;
} catch (err) {
  console.error('[build-marker] FATAL: cannot determine HEAD (' + (err && err.message) + ').');
  console.error('[build-marker] A build must be traceable to a commit; refusing to stamp a placeholder.');
  process.exit(1);
}

const marker = {
  markerVersion: 1,
  sha,
  builtAt: new Date().toISOString(),
  node: process.version,
};

const out = path.join(process.cwd(), '.next', 'build-marker.json');
try {
  fs.writeFileSync(out, JSON.stringify(marker, null, 2) + '\n');
  console.log(`[build-marker] wrote ${out} (sha=${sha}, builtAt=${marker.builtAt})`);
} catch (err) {
  console.error('[build-marker] FAILED to write marker:', err && err.message);
  process.exit(1);
}
