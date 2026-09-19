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

let sha = 'unknown';
try {
  sha = execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
    .toString()
    .trim();
} catch {
  // Not a git checkout — keep 'unknown'; builtAt still dates the build.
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
