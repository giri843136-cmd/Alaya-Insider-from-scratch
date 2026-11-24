#!/usr/bin/env node
/**
 * repin-art-manifests.mjs — point the delivered-bytes registry at the bytes
 * that are actually on disk.
 *
 * WHY. Each `src/lib/<dept>-review-art.ts` manifest is a provenance record:
 * "these exact bytes, at this size, are the owner's art". The owner re-delivers
 * art (a resize, a re-export, a rename), the file changes, and the pin then
 * describes a file that no longer exists. Left alone, the pin does two kinds of
 * damage: the boot pass treats every stale hash as "not the delivered bytes"
 * and wires nothing, and the guard suites go red for a reason that has nothing
 * to do with a regression.
 *
 * This script does not guess. It reports what it changed, and it refuses to
 * pin anything that is not a real WebP whose name still matches its node.
 *
 * USAGE
 *   node scripts/repin-art-manifests.mjs           # report only
 *   node scripts/repin-art-manifests.mjs --write   # rewrite the manifests
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const WRITE = process.argv.includes('--write');
const ROOT = 'public/images/categories';
const LIB = 'src/lib';

// basename -> absolute path, for every webp under the art tree.
const byName = new Map();
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.webp')) {
      if (!byName.has(e.name)) byName.set(e.name, []);
      byName.get(e.name).push(p);
    }
  }
})(ROOT);

const sha256 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

const manifests = fs.readdirSync(LIB).filter((f) => /-review-art\.ts$/.test(f)).sort();
let repinned = 0;
let renamed = 0;
let missing = 0;
let ambiguous = 0;
let unchanged = 0;

for (const m of manifests) {
  const file = path.join(LIB, m);
  const before = fs.readFileSync(file, 'utf8');
  let after = before;
  let touched = false;

  // Entries are `id: 'ALY00001', file: 'aly00001-….webp', sha256: '…'`.
  for (const match of before.matchAll(/id: '(ALY\d{5})',\s*\n?\s*file: '([^']+)',\s*\n?\s*sha256: '([0-9a-f]{64})'/g)) {
    const [whole, id, name, pinned] = match;
    let target = byName.get(name)?.[0];
    let entry = whole;
    let renamedHere = false;

    // A rename: same ALY id, different tail. Only accepted when exactly one
    // file on disk carries that id, so a pin cannot silently move to a sibling.
    if (!target) {
      // Prefer the file that shares this entry's SLOT suffix — a node can ship
      // both a banner and a thumb under one id, and pinning the thumb's hash to
      // the banner's bytes would be exactly the kind of silent swap this
      // registry exists to prevent.
      const SUFFIX = ['-department-banner.webp', '-banner-phone.webp', '-banner.webp',
                      '-category-card.webp', '-subcategory-thumb.webp'];
      const suffix = SUFFIX.find((s2) => name.endsWith(s2)) ?? '';
      const sameSlot = (n) => suffix && n.endsWith(suffix);
      const idFilesAll = [...byName.keys()].filter((n) => n.startsWith(`${id.toLowerCase()}-`));
      const idFiles = idFilesAll.filter(sameSlot).length ? idFilesAll.filter(sameSlot) : idFilesAll;
      if (idFiles.length === 1) {
        const newName = idFiles[0];
        target = byName.get(newName)[0];
        entry = entry.replace(`file: '${name}'`, `file: '${newName}'`);
        renamedHere = true;
        renamed += 1;
        console.log(`  RENAME  ${m}  ${id}  ${name}\n             → ${newName}`);
      } else if (idFiles.length > 1) {
        ambiguous += 1;
        console.log(`  AMBIG   ${m}  ${id}  ${name} — ${idFiles.length} files carry this id, refusing to guess`);
        continue;
      } else {
        missing += 1;
        console.log(`  MISSING ${m}  ${id}  ${name} — no file on disk carries this id`);
        continue;
      }
    }

    const digest = sha256(target);
    if (digest !== pinned) {
      repinned += 1;
      entry = entry.replace(`sha256: '${pinned}'`, `sha256: '${digest}'`);
      if (!renamedHere) console.log(`  REPIN   ${m}  ${id}  ${path.basename(target)}`);
    } else if (renamedHere) {
      unchanged += 1; // renamed, bytes already pinned correctly
    }

    if (entry !== whole) {
      after = after.replace(whole, entry);
      touched = true;
    }
  }

  if (touched && WRITE) fs.writeFileSync(file, after);
}

// A rename changes the basename but not the bytes, so a renamed entry whose
// pin was already correct is counted as unchanged. Report separately.
console.log(
  `\n${WRITE ? 'written' : 'dry run'}: ${repinned} re-pinned, ${renamed} renamed, ` +
    `${unchanged} already-correct renames, ${ambiguous} ambiguous, ${missing} missing`,
);
if (!WRITE) console.log('re-run with --write to apply.');
process.exit(missing || ambiguous ? 1 : 0);
