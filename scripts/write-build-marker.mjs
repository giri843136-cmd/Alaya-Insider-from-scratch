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
 * script runs for every build path (Turbopack or webpack).
 *
 * CANNOT-LIE properties: the file is written INSIDE .next after the build,
 * so only a runtime started from this exact build output can read it; the
 * edge rewrites cache headers, so headers could never date a build — this
 * marker can.
 *
 * ── 2026-11-27: PRODUCTION CANNOT ALWAYS SEE GIT ────────────────────────────
 * The owner's Hostinger deployment builds from a restored SOURCE SNAPSHOT
 * (`hbuilds/source`, "Restoring previous source"), which contains no `.git`:
 *
 *     [build-marker] FATAL: cannot determine HEAD (Command failed: git rev-parse HEAD).
 *     ERROR: Failed to build the application
 *
 * A correct Next.js build was thrown away because the build machine had no
 * repository metadata. That failure also blocks every env-var change from
 * being applied, because those ride on a successful publish.
 *
 * The rule the owner set still stands — never stamp a sha that could be false.
 * So identity is resolved in three ordered steps, and the marker always says
 * which one produced it:
 *
 *   1. `git` on a branch            → sha,            buildSource: "git"
 *   2. BUILD_SHA / GITHUB_SHA / …   → sha,            buildSource: "env"
 *   3. neither                      → **the owner's rule still wins: exit 1**,
 *                                     UNLESS the environment explicitly opts in
 *                                     with ALLOW_UNDATED_BUILD=1, in which case
 *                                     the marker records sha: null,
 *                                     buildSource: "no-git" and a reason, and the
 *                                     build proceeds.
 *
 * The opt-in exists because a publish-mode host can never satisfy step 1 or 2 for
 * a code change that has not been deployed yet — the deploy that would add the
 * escape hatch is the deploy it is blocking. It is deliberately not a default:
 * GUARANTEE 4a (app-rev.guard) still asserts that an unreachable HEAD fails
 * loudly, and remains green.
 *
 * A detached HEAD or a remote/tag ref is still refused by step 1 and falls
 * through to steps 2–3 instead of aborting the deploy.
 */
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const HEX40 = /^[0-9a-f]{40}$/;
const ENV_SHA_KEYS = ['BUILD_SHA', 'GITHUB_SHA', 'COMMIT_SHA', 'SOURCE_COMMIT', 'VERCEL_GIT_COMMIT_SHA'];

/** Step 1: a real branch commit. Returns { sha } or { reason }. */
function fromGit() {
  try {
    const sha = execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
    const headDesc = execSync('git describe --all --exact', {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
    if (/^(tags\/|remotes\/)/.test(headDesc)) {
      return { reason: `HEAD resolves to ${headDesc} — not a branch commit` };
    }
    if (!HEX40.test(sha)) {
      return { reason: `'git rev-parse HEAD' returned "${sha}" — not a commit sha` };
    }
    return { sha };
  } catch (err) {
    const message = String((err && err.message) || err).split('\n')[0];
    return { reason: `git metadata unavailable (${message})` };
  }
}

/** Step 2: an explicit identifier supplied by the build environment. */
function fromEnv(env = process.env) {
  for (const name of ENV_SHA_KEYS) {
    const value = String(env[name] || '').trim().toLowerCase();
    if (HEX40.test(value)) return { sha: value, via: name };
  }
  return null;
}

function resolveIdentity(env = process.env) {
  const git = fromGit();
  if (git.sha) return { sha: git.sha, buildSource: 'git' };

  const envSha = fromEnv(env);
  if (envSha) return { sha: envSha.sha, buildSource: 'env', reason: `git gave no identity; using ${envSha.via}` };

  return {
    sha: null,
    buildSource: 'no-git',
    reason: `${git.reason}; no BUILD_SHA/GITHUB_SHA/COMMIT_SHA in the environment either`,
  };
}

const identity = resolveIdentity();

// The owner's rule runs FIRST, before anything touches .next: a build that cannot
// be dated must fail without leaving a marker behind (GUARANTEE 4a).
if (identity.sha === null && process.env.ALLOW_UNDATED_BUILD !== '1') {
  console.error(`[build-marker] FATAL: cannot determine HEAD (${identity.reason}).`);
  console.error('[build-marker] A build must be traceable to a commit; refusing to stamp a placeholder.');
  console.error('[build-marker] On a host that builds without .git, set ALLOW_UNDATED_BUILD=1 to stamp an');
  console.error('[build-marker] explicitly undated marker instead (sha=null, buildSource="no-git").');
  process.exit(1);
}

const marker = {
  markerVersion: 1,
  sha: identity.sha,
  builtAt: new Date().toISOString(),
  node: process.version,
  buildSource: identity.buildSource,
  ...(identity.reason ? { reason: identity.reason } : {}),
};

const out = path.join(process.cwd(), '.next', 'build-marker.json');
try {
  fs.writeFileSync(out, JSON.stringify(marker, null, 2) + '\n');
} catch (err) {
  console.error('[build-marker] FAILED to write marker:', err && err.message);
  process.exit(1);
}

if (marker.sha) {
  console.log(`[build-marker] wrote ${out} (sha=${marker.sha}, via ${marker.buildSource}, builtAt=${marker.builtAt})`);
} else if (process.env.ALLOW_UNDATED_BUILD === '1') {
  console.warn(`[build-marker] WARN: build identity unknown — ${identity.reason}`);
  console.warn(`[build-marker] ALLOW_UNDATED_BUILD=1, so ${out} was written with sha=null. ` +
    'This build cannot be dated to a commit; /api/version will say so.');
}
