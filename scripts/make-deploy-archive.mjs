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
import { gzipSync } from 'node:zlib';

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

function tarHeader(nameBuf, size, mode, mtimeSec, typeflag = '0') {
  const hdr = Buffer.alloc(512, 0);
  nameBuf.subarray(0, 100).copy(hdr, 0);
  hdr.write(`${(mode & 0o7777).toString(8).padStart(7, '0')}\0`, 100, 8, 'ascii');
  hdr.write('0000000\0', 108, 8, 'ascii');
  hdr.write('0000000\0', 116, 8, 'ascii');
  hdr.write(`${size.toString(8).padStart(11, '0')}\0`, 124, 12, 'ascii');
  hdr.write(`${Math.max(0, mtimeSec).toString(8).padStart(11, '0')}\0`, 136, 12, 'ascii');
  hdr.fill(0x20, 148, 156);
  hdr.write(typeflag, 156, 1, 'ascii');
  hdr.write('ustar\0', 257, 6, 'ascii');
  hdr.write('00', 263, 2, 'ascii');
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += hdr[i];
  hdr.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');
  return hdr;
}

function paxRecord(key, value) {
  const body = ` ${key}=${value}\n`;
  let len = Buffer.byteLength(body, 'utf8') + 1;
  while (true) {
    const line = `${len}${body}`;
    const actual = Buffer.byteLength(line, 'utf8');
    if (actual === len) return Buffer.from(line, 'utf8');
    len = actual;
  }
}

function buildDeterministicTarGz(rootDir, relFiles) {
  const chunks = [];
  const pushPadded = (buf) => {
    chunks.push(buf);
    const rem = buf.length % 512;
    if (rem) chunks.push(Buffer.alloc(512 - rem, 0));
  };

  const sorted = [...relFiles]
    .map((p) => p.replace(/\\/g, '/'))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  for (const rel of sorted) {
    const abs = path.join(rootDir, rel);
    const stat = fs.statSync(abs);
    if (!stat.isFile()) continue;
    const data = fs.readFileSync(abs);
    const posix = Buffer.from(rel, 'utf8');
    const mode = (stat.mode & 0o111) !== 0 ? 0o755 : 0o644;
    const mtimeSec = Math.floor(stat.mtimeMs / 1000);

    if (posix.length > 100 || rel !== posix.toString('ascii')) {
      const paxData = paxRecord('path', rel);
      const paxName = Buffer.from(`PaxHeader/${path.basename(rel)}`.slice(0, 95), 'utf8');
      chunks.push(tarHeader(paxName, paxData.length, 0o644, mtimeSec, 'x'));
      pushPadded(paxData);
    }

    chunks.push(tarHeader(posix, data.length, mode, mtimeSec, '0'));
    if (data.length) pushPadded(data);
  }

  chunks.push(Buffer.alloc(1024, 0));
  return gzipSync(Buffer.concat(chunks));
}

// ── 5. Pack tracked files + the identity file ──────────────────────────────
fs.mkdirSync(path.dirname(outPath), { recursive: true });
try {
  const archiveBytesBuf = buildDeterministicTarGz(ROOT, [...tracked, IDENTITY_FILE]);
  fs.writeFileSync(outPath, archiveBytesBuf);
} finally {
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
