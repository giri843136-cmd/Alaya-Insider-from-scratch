/**
 * SOURCE IDENTITY — one place that answers "which commit is this build?".
 *
 * Owner requirement (2026-11-27, unchanged): a production build must carry a
 * traceable commit identity, and it must never carry a FALSE one. The escape
 * hatch `ALLOW_UNDATED_BUILD=1` is explicitly NOT to be used in production.
 *
 * Why this module exists
 * ----------------------
 * The Hostinger Node.js app is deployed as an ARCHIVE app. On a redeploy with
 * "Use previous files" Hostinger rebuilds from `hbuilds/last-source` — the
 * source of the last SUCCESSFUL deployment. That restored source has no `.git`
 * (the repo's `.git` is 250 MB; nobody ships it in an upload), so
 * `git rev-parse HEAD` fails and the postbuild marker refuses the build. That
 * is the whole 2026-11-27 incident:
 *
 *     ==> Restoring previous source
 *     ✓ Compiled successfully
 *     [build-marker] FATAL: cannot determine HEAD
 *     ERROR: Failed to build the application
 *
 * The resolution order is deliberately ordered by how much the identity can be
 * TRUSTED, not by convenience:
 *
 *   1. `git` in the build tree        — the commit the build machine is on.
 *   2. a BAKED identity file          — `.build-identity.json`, produced by
 *      `scripts/make-deploy-archive.mjs` from a clean git checkout, and
 *      RE-VERIFIED here by re-hashing every tracked file it lists. A baked file
 *      that no longer matches the source tree is REJECTED, so it can never
 *      date a build whose code has been edited since the bake.
 *   3. an explicit BUILD_SHA-style   — operator-asserted; accepted only as a
 *      environment variable                   full 40-hex commit sha.
 *   4. nothing                        — the marker refuses (exit 1) unless the
 *                                       environment opts in explicitly.
 *
 * Step 2 is what makes a git-less archive host able to build traceably without
 * weakening the owner's rule: the sha is genuine (cut from a real commit by git
 * itself) and verifiable (the tree digest is checked at build time).
 */
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const IDENTITY_FILE = '.build-identity.json';
export const HEX40 = /^[0-9a-f]{40}$/;
export const ENV_SHA_KEYS = ['BUILD_SHA', 'GITHUB_SHA', 'COMMIT_SHA', 'SOURCE_COMMIT', 'VERCEL_GIT_COMMIT_SHA'];

const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.avif',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.zip', '.gz', '.tar', '.tgz', '.br',
  '.xlsx', '.xls', '.pdf', '.db', '.sqlite', '.sqlite3', '.wasm', '.bin',
]);

/**
 * Strip CR bytes immediately before LF (`\r\n` -> `\n`) for non-binary files so
 * manifests baked on Windows (CRLF) match fresh Linux/macOS (LF) checkouts.
 */
export function normalizeLineEndingsBuffer(buf, relPath = '') {
  const ext = path.extname(relPath).toLowerCase();
  if (BINARY_EXTENSIONS.has(ext) || buf.includes(0)) {
    return buf;
  }
  let crlfCount = 0;
  for (let i = 0; i < buf.length - 1; i++) {
    if (buf[i] === 0x0d && buf[i + 1] === 0x0a) crlfCount += 1;
  }
  if (crlfCount === 0) return buf;
  const out = Buffer.allocUnsafe(buf.length - crlfCount);
  let w = 0;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0x0d && i + 1 < buf.length && buf[i + 1] === 0x0a) {
      continue;
    }
    out[w++] = buf[i];
  }
  return out;
}

/** Canonical entry `{ p, h, s }` using line-ending-normalized content for text files. */
export function fileIdentityEntry(absPath, relPath = absPath) {
  const canonical = normalizeLineEndingsBuffer(fs.readFileSync(absPath), relPath);
  return {
    p: relPath,
    h: createHash('sha256').update(canonical).digest('hex'),
    s: canonical.length,
  };
}

/** sha256 of a file's line-ending-normalized bytes, hex. */
export function hashFile(absPath, relPath = absPath) {
  return fileIdentityEntry(absPath, relPath).h;
}

/**
 * Canonical tree digest over the recorded entries.
 * Lines are `path \t sha256 \t size`, sorted by path, so the digest depends on
 * file CONTENT, file SIZE and the SET of paths — and on nothing else (no
 * timestamps, no ordering, no machine specifics).
 */
export function treeDigest(entries) {
  const lines = [...entries]
    .sort((a, b) => (a.p < b.p ? -1 : a.p > b.p ? 1 : 0))
    .map((e) => `${e.p}\t${e.h}\t${e.s}\n`)
    .join('');
  return createHash('sha256').update(lines).digest('hex');
}

/** Step 1: a real branch commit from the build tree. */
export function fromGit(cwd = process.cwd()) {
  try {
    const sha = execSync('git rev-parse HEAD', { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    let headDesc = '';
    try {
      headDesc = execSync('git describe --all --exact', { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch {
      headDesc = '';
    }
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

/**
 * Step 2: a baked identity, ACCEPTED ONLY IF the source tree still matches it.
 * Every failure mode returns `{ ok: false, reason }` — never a partial sha.
 */
export function verifyBakedIdentity(cwd = process.cwd()) {
  const file = path.join(cwd, IDENTITY_FILE);
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    return { ok: false, reason: `no ${IDENTITY_FILE} (${String((err && err.message) || err).split('\n')[0]})` };
  }

  if (!raw || raw.identityVersion !== 1) {
    return { ok: false, reason: `${IDENTITY_FILE} has an unsupported identityVersion` };
  }
  if (!HEX40.test(String(raw.commit || ''))) {
    return { ok: false, reason: `${IDENTITY_FILE} does not name a full 40-hex commit` };
  }
  if (raw.dirty !== false) {
    return { ok: false, reason: `${IDENTITY_FILE} was baked from a DIRTY tree — the sha would be a guess` };
  }
  if (!Array.isArray(raw.files) || raw.files.length === 0) {
    return { ok: false, reason: `${IDENTITY_FILE} lists no files, so nothing can be verified` };
  }

  // The digest recorded at bake time must reproduce from the recorded entries.
  const recorded = treeDigest(raw.files);
  if (recorded !== raw.digest) {
    return { ok: false, reason: `${IDENTITY_FILE} is internally inconsistent (digest does not match its own file list)` };
  }

  // And every entry must still match the bytes on disk right now.
  const mismatched = [];
  let checked = 0;
  for (const entry of raw.files) {
    if (!entry || typeof entry.p !== 'string' || path.isAbsolute(entry.p) || entry.p.split(/[\\/]/).includes('..')) {
      return { ok: false, reason: `${IDENTITY_FILE} contains an unsafe path entry` };
    }
    const abs = path.join(cwd, entry.p);
    let stat;
    try {
      stat = fs.statSync(abs);
    } catch {
      mismatched.push(`${entry.p} (missing)`);
      continue;
    }
    if (!stat.isFile()) {
      mismatched.push(`${entry.p} (changed)`);
      continue;
    }
    const actual = fileIdentityEntry(abs, entry.p);
    if (actual.s !== entry.s || actual.h !== entry.h) {
      let tag = 'changed';
      if (actual.s > 0 && actual.s <= 512) {
        try {
          if (fs.readFileSync(abs, 'utf8').startsWith('version https://git-lfs.github.com/spec/v1')) {
            tag = 'Git LFS pointer — checkout with lfs: true or run git lfs pull';
          }
        } catch {
          /* keep generic changed tag */
        }
      }
      mismatched.push(`${entry.p} (${tag})`);
      continue;
    }
    checked += 1;
  }

  if (mismatched.length > 0) {
    const sample = mismatched.slice(0, 5).join(', ');
    const more = mismatched.length > 5 ? ` (+${mismatched.length - 5} more)` : '';
    return {
      ok: false,
      reason: `source tree no longer matches ${IDENTITY_FILE}: ${mismatched.length} file(s) differ — ${sample}${more}`,
    };
  }

  return {
    ok: true,
    sha: String(raw.commit),
    buildSource: 'baked-identity',
    treeVerified: true,
    digest: raw.digest,
    filesChecked: checked,
    committedAt: raw.committedAt || null,
    reason: `verified ${checked} file(s) against ${IDENTITY_FILE} (baked from ${String(raw.commit).slice(0, 7)})`,
  };
}

/** Step 3: an explicit identifier supplied by the build environment. */
export function fromEnv(env = process.env) {
  for (const name of ENV_SHA_KEYS) {
    const value = String(env[name] || '').trim().toLowerCase();
    if (HEX40.test(value)) return { sha: value, via: name };
  }
  return null;
}

/**
 * Ordered resolution. Returns either `{sha, buildSource, ...}` or
 * `{sha: null, buildSource: 'none', reason}` — the caller decides what a null
 * means (the marker writer fails; next.config never compiles a false sha).
 */
export function resolveSourceIdentity({ cwd = process.cwd(), env = process.env } = {}) {
  const git = fromGit(cwd);
  if (git.sha) return { sha: git.sha, buildSource: 'git' };

  const baked = verifyBakedIdentity(cwd);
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

  const envSha = fromEnv(env);
  if (envSha) {
    return {
      sha: envSha.sha,
      buildSource: 'env',
      reason: `git gave no identity and ${IDENTITY_FILE} was not usable (${baked.reason}); using ${envSha.via}`,
    };
  }

  return {
    sha: null,
    buildSource: 'none',
    reason: `${git.reason}; ${baked.reason}; no BUILD_SHA/GITHUB_SHA/COMMIT_SHA in the environment either`,
  };
}
