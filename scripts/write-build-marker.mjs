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
 * The owner's Hostinger app is an ARCHIVE deployment. Its redeploy ("Use
 * previous files") rebuilds from `hbuilds/last-source`, which has no `.git`:
 *
 *     ==> Restoring previous source
 *     [build-marker] FATAL: cannot determine HEAD (Command failed: git rev-parse HEAD).
 *     ERROR: Failed to build the application
 *
 * A correct Next.js build was thrown away because the build machine had no
 * repository metadata. That failure also blocked every env-var change from
 * being applied, because Hostinger applies those through a successful publish.
 *
 * The rule the owner set still stands — never stamp a sha that could be false.
 * Identity now resolves through `scripts/lib/source-identity.mjs`, in order of
 * how much it can be TRUSTED:
 *
 *   1. `git` on a branch            → sha,  buildSource: "git"
 *   2. a BAKED `.build-identity.json` → sha, buildSource: "baked-identity",
 *      (cut from a commit by that commit's own git, and RE-VERIFIED here by
 *       re-hashing every file it lists; a tree that has changed since the bake
 *       is REJECTED)
 *   3. BUILD_SHA / GITHUB_SHA / …    → sha, buildSource: "env"
 *   4. none                          → **the owner's rule still wins: exit 1**,
 *      UNLESS the environment explicitly opts in with ALLOW_UNDATED_BUILD=1, in
 *      which case the marker records sha: null, buildSource: "no-git" and a
 *      reason, and the build proceeds.
 *
 * ALLOW_UNDATED_BUILD is NOT to be used in production (owner instruction,
 * 2026-11-27): an archive deploy is made traceable by baking an identity, not
 * by declaring the build undated. GUARANTEE 4a (app-rev.guard) still asserts
 * that an unreachable HEAD fails loudly, and remains green.
 */
import fs from 'fs';
import path from 'path';

import {
  ENV_SHA_KEYS,
  IDENTITY_FILE,
  fromEnv,
  fromGit,
  verifyBakedIdentity,
} from './lib/source-identity.mjs';

const identity = (() => {
  const git = fromGit();
  if (git.sha) return { sha: git.sha, buildSource: 'git' };

  const baked = verifyBakedIdentity();
  if (baked.ok) {
    return {
      sha: baked.sha,
      buildSource: baked.buildSource,
      treeVerified: baked.treeVerified,
      digest: baked.digest,
      filesChecked: baked.filesChecked,
      committedAt: baked.committedAt,
      reason: baked.reason,
    };
  }

  const envSha = fromEnv();
  if (envSha) {
    return {
      sha: envSha.sha,
      buildSource: 'env',
      reason: `git gave no identity and ${IDENTITY_FILE} was not usable (${baked.reason}); using ${envSha.via}`,
    };
  }

  return {
    sha: null,
    buildSource: 'no-git',
    reason: `${git.reason}; ${baked.reason}; no ${ENV_SHA_KEYS.join('/')} in the environment either`,
  };
})();

// The owner's rule runs FIRST, before anything touches .next: a build that cannot
// be dated must fail without leaving a marker behind (GUARANTEE 4a).
if (identity.sha === null && process.env.ALLOW_UNDATED_BUILD !== '1') {
  console.error(`[build-marker] FATAL: cannot determine HEAD (${identity.reason}).`);
  console.error('[build-marker] A build must be traceable to a commit; refusing to stamp a placeholder.');
  console.error(`[build-marker] Archive deploys stay traceable by shipping ${IDENTITY_FILE}:`);
  console.error('[build-marker]   node scripts/make-deploy-archive.mjs   (bakes + verifies it before packing)');
  console.error('[build-marker] ALLOW_UNDATED_BUILD=1 is explicitly NOT for production use.');
  process.exit(1);
}

const marker = {
  markerVersion: 1,
  sha: identity.sha,
  builtAt: new Date().toISOString(),
  node: process.version,
  buildSource: identity.buildSource,
  ...(identity.treeVerified ? { treeVerified: true, treeDigest: identity.digest, filesChecked: identity.filesChecked } : {}),
  ...(identity.committedAt ? { committedAt: identity.committedAt } : {}),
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
  const extra = marker.treeVerified ? `, tree verified over ${marker.filesChecked} files` : '';
  console.log(`[build-marker] wrote ${out} (sha=${marker.sha}, via ${marker.buildSource}${extra}, builtAt=${marker.builtAt})`);
} else if (process.env.ALLOW_UNDATED_BUILD === '1') {
  console.warn(`[build-marker] WARN: build identity unknown — ${identity.reason}`);
  console.warn(`[build-marker] ALLOW_UNDATED_BUILD=1, so ${out} was written with sha=null. ` +
    'This build cannot be dated to a commit; /api/version will say so.');
}
