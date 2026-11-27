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
import { createHash } from 'node:crypto';

const IDENTITY = '.build-identity.json';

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
  .filter((f) => f !== IDENTITY);

const entries = files.map((p) => {
  const body = fs.readFileSync(p);
  return { p, s: body.length, h: createHash('sha256').update(body).digest('hex') };
});
const digest = createHash('sha256')
  .update(entries.slice().sort((a, b) => (a.p < b.p ? -1 : a.p > b.p ? 1 : 0)).map((e) => `${e.p}\t${e.h}\t${e.s}\n`).join(''))
  .digest('hex');

const next = {
  identityVersion: 1,
  commit: git(['rev-parse', 'HEAD']).trim(),
  branch: git(['rev-parse', '--abbrev-ref', 'HEAD']).trim(),
  committedAt: git(['show', '-s', '--format=%cI', 'HEAD']).trim(),
  dirty: Boolean(dirty),
  generatedAt: new Date().toISOString(),
  generator: 'bake-committed-identity.mjs',
  note: 'Tree of the named commit, plus this file. Committed so a source restored without .git can be dated and tamper-checked.',
  fileCount: entries.length,
  digest,
  files: entries,
};

const serialized = `${JSON.stringify(next, null, 2)}\n`;
const current = fs.existsSync(IDENTITY) ? fs.readFileSync(IDENTITY, 'utf8') : '';
if (current === serialized) {
  console.log(`[build-identity] up to date (${entries.length} files, ${digest.slice(0, 16)}…)`);
  process.exit(0);
}
if (dirty) {
  if (!current) fs.writeFileSync(IDENTITY, serialized);
  console.log('[build-identity] tree is dirty: leaving the committed identity alone');
  process.exit(0);
}
fs.writeFileSync(IDENTITY, serialized);
console.log(`[build-identity] re-baked ${entries.length} files, ${digest.slice(0, 16)}…`);
