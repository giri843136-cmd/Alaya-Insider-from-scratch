#!/usr/bin/env node
/**
 * BAKE THE COMMITTED IDENTITY — so a git-less restore still verifies.
 *
 * `.build-identity.json` is committed, because Hostinger's "previous deployment
 * source" restore has no .git. A committed manifest goes stale the moment a file
 * changes, so this re-bakes it from `git ls-files` whenever git is available
 * (i.e. on a developer machine or a git checkout) and does nothing otherwise —
 * on the host, the committed copy is verified file by file, as intended.
 *
 * The manifest never lists itself, so committing it does not change the digest
 * it declares. If the tree is dirty the file is left untouched: a manifest
 * describing uncommitted work would be a guess, and the build would be right to
 * refuse it.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileIdentityEntry, IDENTITY_FILE, treeDigest } from './lib/source-identity.mjs';

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}

try {
  git(['rev-parse', 'HEAD']);
} catch {
  console.log('[build-identity] no git metadata: keeping the committed identity');
  process.exit(0);
}

const dirty = git(['status', '--porcelain']).trim();
const files = git(['ls-files', '-z'])
  .split('\0')
  .filter(Boolean)
  .filter((f) => f !== IDENTITY_FILE);

const entries = files.map((p) => fileIdentityEntry(p, p));
const digest = treeDigest(entries);

const head = git(['rev-parse', 'HEAD']).trim();
const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']).trim();
const committedAt = git(['show', '-s', '--format=%cI', 'HEAD']).trim();
const isDirty = Boolean(dirty);

const currentRaw = fs.existsSync(IDENTITY_FILE) ? fs.readFileSync(IDENTITY_FILE, 'utf8') : '';
if (currentRaw) {
  try {
    const prev = JSON.parse(currentRaw);
    if (
      prev &&
      prev.identityVersion === 1 &&
      prev.commit === head &&
      prev.branch === branch &&
      prev.digest === digest &&
      prev.dirty === isDirty
    ) {
      console.log(`[build-identity] up to date (${entries.length} files, ${digest.slice(0, 16)}…)`);
      process.exit(0);
    }
  } catch {
    /* re-bake malformed manifest */
  }
}

const next = {
  identityVersion: 1,
  commit: head,
  branch,
  committedAt,
  dirty: isDirty,
  generatedAt: new Date().toISOString(),
  generator: 'bake-committed-identity.mjs',
  note: 'Tree of the named commit, plus this file. Committed so a source restored without .git can be dated and tamper-checked.',
  fileCount: entries.length,
  digest,
  files: entries,
};

const serialized = `${JSON.stringify(next, null, 2)}\n`;
if (currentRaw === serialized) {
  console.log(`[build-identity] up to date (${entries.length} files, ${digest.slice(0, 16)}…)`);
  process.exit(0);
}
if (dirty) {
  if (!currentRaw) fs.writeFileSync(IDENTITY_FILE, serialized);
  console.log('[build-identity] tree is dirty: leaving the committed identity alone');
  process.exit(0);
}
fs.writeFileSync(IDENTITY_FILE, serialized);
console.log(`[build-identity] re-baked ${entries.length} files, ${digest.slice(0, 16)}…`);
