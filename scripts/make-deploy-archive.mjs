#!/usr/bin/env node
/**
 * DEPLOY ARCHIVE MAKER — the only supported way to produce an upload for the
 * Hostinger archive deployment (owner incident, 2026-11-27).
 *
 * WHAT WENT WRONG, AND WHAT THIS PREVENTS
 * ---------------------------------------
 * The app is deployed as an ARCHIVE app. A redeploy with "Use previous files"
 * rebuilds from `hbuilds/last-source`, which contains no `.git`, so the
 * postbuild marker could not date the build and the publish failed — throwing
 * away a perfectly good `next build`, and blocking every environment-variable
 * change behind it (Hostinger applies those through a successful publish).
 *
 * This script produces an archive that is traceable WITHOUT git metadata on the
 * build machine:
 *
 *   1. It refuses to pack a DIRTY tree. A sha recorded against uncommitted
 *      edits would be a guess, and the owner's rule forbids guessing.
 *   2. It writes `.build-identity.json`: the commit, the branch, the commit
 *      date, and every tracked file with its size and sha256.
 *   3. It RE-READS that file through the same verifier the build uses, so the
 *      bakes that could never verify (missing file, changed file, bad digest)
 *      are rejected HERE instead of on the production build machine.
 *   4. Only then does it pack the tracked files. `data/*.db`, `node_modules`,
 *      `.next` and `.git` are excluded by construction (git tracks none of
 *      them — production data must never ride in a deploy).
 *
 * USAGE
 *   node scripts/make-deploy-archive.mjs                       # git-clean tree only
 *   node scripts/make-deploy-archive.mjs --out /tmp/alaya.tar.gz
 *   node scripts/make-deploy-archive.mjs --include-db data/alaya.db
 *   node scripts/make-deploy-archive.mjs --root /path/to/clean/clone   (tests)
 *
 * `--include-db` exists for exactly one situation: the FIRST data-preserving
 * deploy on a host whose database still lives inside the deploy directory.
 * That file is integrity-checked before it is packed, its sha256 is printed,
 * and the archive summary says plainly that a database is included. It is
 * never the default, because after the database is externalised no deploy
 * should carry data at all.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { IDENTITY_FILE, treeDigest, verifyBakedIdentity } from './lib/source-identity.mjs';

const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(name);
  return i === -1 ? null : argv[i + 1];
};

// `--root` exists so this can be exercised end-to-end against a throwaway
// repository in tests. It does not weaken anything: the identity is verified by
// the same reader the build uses, whichever directory is packed.
const ROOT = path.resolve(flag('--root') || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));

const outPath = path.resolve(flag('--out') || path.join(os.tmpdir(), 'alaya-deploy.tar.gz'));
const includeDb = flag('--include-db');

function git(args, opts = {}) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
}

function fail(message) {
  console.error(`\n[deploy-archive] REFUSED: ${message}\n`);
  process.exit(1);
}

// ── 1. The tree must be exactly the commit ──────────────────────────────────
let head;
try {
  head = git(['rev-parse', 'HEAD']).trim();
} catch {
  fail('this is not a git checkout, so no identity can be baked from it. Bake on a clean clone.');
}
if (!/^[0-9a-f]{40}$/.test(head)) fail(`HEAD is not a full commit sha ("${head}").`);

const dirty = git(['status', '--porcelain', '--untracked-files=no']).trim();
if (dirty) {
  fail(
    'tracked files have uncommitted changes, so the commit sha would not describe what is packed:\n' +
      dirty
        .split('\n')
        .slice(0, 20)
        .map((l) => `    ${l}`)
        .join('\n') +
      '\n  Commit them (or stash) and run this again.',
  );
}

const branch = (() => {
  try {
    return git(['rev-parse', '--abbrev-ref', 'HEAD']).trim() || null;
  } catch {
    return null;
  }
})();
const committedAt = git(['show', '-s', '--format=%cI', 'HEAD']).trim();
const gitTree = git(['rev-parse', 'HEAD^{tree}']).trim();

// ── 2. Every tracked file, with content hash ───────────────────────────────
const tracked = git(['ls-files', '-z']).split('\0').filter(Boolean);
if (tracked.length === 0) fail('git tracks no files here — nothing to deploy.');

const NEVR = new Set([IDENTITY_FILE]);
const entries = [];
let totalBytes = 0;
for (const rel of tracked) {
  const abs = path.join(ROOT, rel);
  let stat;
  try {
    stat = fs.statSync(abs);
  } catch {
    fail(`tracked file "${rel}" is missing from the working tree.`);
  }
  if (!stat.isFile()) continue;
  if (NEVR.has(rel)) continue;
  const h = createHash('sha256').update(fs.readFileSync(abs)).digest('hex');
  entries.push({ p: rel, h, s: stat.size });
  totalBytes += stat.size;
}

const identity = {
  identityVersion: 1,
  commit: head,
  branch,
  committedAt,
  gitTree,
  dirty: false,
  fileCount: entries.length,
  totalBytes,
  digest: treeDigest(entries),
  files: entries,
  generatedAt: new Date().toISOString(),
  generator: 'scripts/make-deploy-archive.mjs',
};

const identityPath = path.join(ROOT, IDENTITY_FILE);
fs.writeFileSync(identityPath, JSON.stringify(identity, null, 2) + '\n');

// ── 3. Verify through the SAME reader the build uses ───────────────────────
const verified = verifyBakedIdentity(ROOT);
if (!verified.ok) {
  fs.rmSync(identityPath, { force: true });
  fail(`the baked identity did not verify: ${verified.reason}`);
}
if (verified.sha !== head) {
  fs.rmSync(identityPath, { force: true });
  fail(`the baked identity verified to ${verified.sha} but HEAD is ${head}.`);
}

// ── 4. Optional: carry a database, integrity-checked first ─────────────────
let dbCarried = null;
if (includeDb) {
  const dbAbs = path.resolve(ROOT, includeDb);
  if (!fs.existsSync(dbAbs)) fail(`--include-db ${includeDb} does not exist.`);
  let integrity = null;
  try {
    const Database = (await import('better-sqlite3')).default;
    const db = new Database(dbAbs, { readonly: true, fileMustExist: true });
    integrity = db.pragma('integrity_check', { simple: true });
    db.close();
  } catch (err) {
    fail(`could not open ${includeDb} read-only for the integrity check: ${err && err.message}`);
  }
  if (integrity !== 'ok') fail(`${includeDb} failed integrity_check ("${integrity}") — a corrupt database must never ship.`);
  const bytes = fs.readFileSync(dbAbs);
  dbCarried = {
    as: 'data/alaya.db',
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes: bytes.length,
    integrity,
  };
  fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'data', 'alaya.db'), bytes);
}

// ── 5. Pack tracked files + the identity file ──────────────────────────────
const listPath = path.join(os.tmpdir(), `alaya-deploy-${process.pid}.list`);
fs.writeFileSync(listPath, [...tracked, IDENTITY_FILE].join('\0') + '\0');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
try {
  execFileSync('tar', ['--null', '-T', listPath, '-czf', outPath, '--sort=name', '--owner=0', '--group=0', '--numeric-owner'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'inherit'],
    maxBuffer: 64 * 1024 * 1024,
  });
} finally {
  fs.rmSync(listPath, { force: true });
  if (dbCarried) fs.rmSync(path.join(ROOT, 'data', 'alaya.db'), { force: true });
}

const archiveBytes = fs.statSync(outPath).size;
const archiveSha = createHash('sha256').update(fs.readFileSync(outPath)).digest('hex');

console.log('[deploy-archive] PACKED');
console.log(`  commit        ${head}${branch ? ` (${branch})` : ''}`);
console.log(`  committed     ${committedAt}`);
console.log(`  identity      ${IDENTITY_FILE} — verified over ${verified.filesChecked} file(s), digest ${verified.digest.slice(0, 16)}…`);
console.log(`  source files  ${entries.length} (${(totalBytes / 1024 / 1024).toFixed(1)} MiB tracked)`);
console.log(`  archive       ${outPath}`);
console.log(`  archive size  ${(archiveBytes / 1024 / 1024).toFixed(1)} MiB`);
console.log(`  archive sha256 ${archiveSha}`);
if (dbCarried) {
  console.log('');
  console.log('  !! THIS ARCHIVE CONTAINS A DATABASE — data/alaya.db');
  console.log(`     sha256 ${dbCarried.sha256}`);
  console.log(`     bytes  ${dbCarried.bytes}, integrity_check ${dbCarried.integrity}`);
  console.log('     Only for the first data-preserving deploy. Do not use again after the');
  console.log('     database has been moved outside the deployment directory.');
}
console.log('');
console.log('  Upload this file in hPanel → Deployments → Redeploy → "Upload new files".');
