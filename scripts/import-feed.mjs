#!/usr/bin/env node
/**
 * IMPORT A WHOLE FEED IN ONE COMMAND.
 *
 * Owner, 2026-12-11: "either i need to upload ready to publish file or chunks
 * for 150 times". Uploading a 127 MB file, or 150 chunks by hand, is not a
 * workflow. This script is the same import the panel performs — the same
 * parser, the same image intake, the same writer, the same identity rules —
 * driven from the command line instead of the browser.
 *
 *   node scripts/import-feed.mjs <file.csv> [--dry-run] [--yes] [--limit N]
 *
 * WHAT IT DOES, IN THE ORDER THE PANEL DOES IT
 *
 *   1. Reads the CSV and proves it is the file the panel would accept (the
 *      parser decides, not this script).
 *   2. Fetches every supplier image into media storage, so no row is refused
 *      for pointing at an external URL. This is the slow part: a photo is
 *      fetched, validated and stored, one product at a time.
 *   3. Applies the rows through `applyRowLoop` — the exact function the API
 *      route calls — in batched transactions, so a crash costs one batch and
 *      not the whole run. Re-running is safe: identity is (sku, title), so a
 *      second run updates rather than duplicates.
 *
 * IT IS NOT A SECOND IMPORTER. Every rule (category must exist, brand
 * auto-creates, a duplicate title is refused, publication is the owner's
 * decision) is enforced by the library functions below, shared with the API.
 *
 * SAFETY: it prints the plan and does nothing until you pass --yes. --dry-run
 * writes nothing at all and reports exactly what a real run would do.
 *
 * WHICH DATABASE: whatever the app itself would open. It honours DATABASE_PATH,
 * DB_BACKEND=postgres and the same resolution the server uses — so it writes to
 * the catalogue your site reads, not to a copy.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The app's own modules: no re-implementation of any import rule.
import { parseImportCsv } from '../src/lib/product-import.ts';
import { estimateImportMiB } from '../src/lib/import-apply.ts';
// The import loop itself — shared with the panel's "import from a link" box, so
// the two doors cannot drift apart.
import { importCsvInBatches } from '../src/lib/feed-import.ts';
// The app's own boot path: schema, roles, the admin account, settings. Using it
// (rather than initialise-schema-only) means this script sees exactly the
// database the site does, including the user every audit entry is attributed to.
import { ensureDbReady } from '../src/lib/init.ts';
import { getDb } from '../src/lib/db.ts';
import { resolveDbLocation } from '../src/lib/db-path.ts';
// Images that arrived as FILES rather than links: one folder of part-NNN.zip
// volumes beside one manifest.csv, written by scripts/build-image-archive.mjs.
import { storeArchiveVolumes } from '../src/lib/supplier-image-archive-volumes.ts';
import { applyArchiveImages } from '../src/lib/supplier-image-archive.ts';

const BATCH = 380; // under the 400-image ceiling per intake run, and a sane tx size

/**
 * RESUME JOURNAL — how far this exact file has got.
 *
 * Keyed on the file's identity (byte size, row count and mtime), so a journal
 * from a DIFFERENT file is ignored rather than trusted: resuming at row 40,000
 * of the wrong file would silently skip 40,000 real products. Written after each
 * batch, so a dropped connection costs one batch, not the run.
 *
 * A comma-split of a CSV line was tried first and rejected: product names here
 * contain commas inside quotes, so the split produced the wrong cell and would
 * have skipped the wrong rows.
 */
function journalPath(file) {
  const candidate = `${file}.import-state.json`;
  try {
    fs.accessSync(path.dirname(candidate), fs.constants.W_OK);
    return candidate;
  } catch {
    return path.join(os.tmpdir(), `alaya-import-${path.basename(file)}.state.json`);
  }
}

/**
 * The journal must belong to the CATALOGUE, not just to the file.
 *
 * Before this, the fingerprint was the file alone, so a half-finished run
 * against one database left a journal that the next run against a FRESH
 * database trusted: it "resumed" past rows that were never written there and
 * reported success with a third of the catalogue silently missing. Folding the
 * database path into the fingerprint makes a different target a different
 * import — resume still works for the run it was written for, and nothing else.
 */
function catalogueKey() {
  try {
    return resolveDbLocation().path;
  } catch {
    return 'unknown-catalogue';
  }
}

function readJournal(file, fingerprint) {
  try {
    const j = JSON.parse(fs.readFileSync(journalPath(file), 'utf8'));
    if (j.fingerprint === fingerprint) return j.rowsDone || 0;
  } catch {
    /* no journal, or unreadable: start at the beginning */
  }
  return 0;
}

function writeJournal(file, fingerprint, rowsDone, total) {
  try {
    fs.writeFileSync(journalPath(file), JSON.stringify({ fingerprint, rowsDone, total, at: new Date().toISOString() }));
  } catch {
    /* a read-only directory must not stop an import that is otherwise fine */
  }
}

/**
 * The user every audit entry is attributed to.
 *
 * An administrator if there is one, otherwise the oldest account. The id is a
 * real row, because activity_logs.user_id is a foreign key and a made-up id is
 * refused by the database — correctly.
 */
function resolveActor(db) {
  // Roles live in their own table (users.role_id) — the administrator is found
  // by role name, falling back to the oldest account.
  const admin =
    db.prepare(`SELECT u.id, u.email FROM users u
                  LEFT JOIN roles r ON r.id = u.role_id
                 WHERE LOWER(COALESCE(r.name,'')) IN ('admin','administrator','owner','superadmin')
                 ORDER BY u.created_at LIMIT 1`).get() ||
    db.prepare('SELECT id, email FROM users ORDER BY created_at LIMIT 1').get();
  if (!admin) {
    console.error(
      'No user account exists in this database, so there is nobody to attribute the import to\n' +
      '(activity_logs.user_id is a foreign key to users). Start the app once so its admin\n' +
      'account is seeded, or point DATABASE_PATH at the catalogue you mean to import into.',
    );
    process.exit(1);
  }
  return admin;
}

function usage() {
  console.log(`
Import a whole feed CSV into the catalogue, in one command.

  node scripts/import-feed.mjs <file.csv> [options]

  --dry-run        fetch and parse nothing, write nothing; print the projected plan
  --yes            actually write (without it, the script stops after the plan)
  --limit N        stop after N rows, for a pilot run
  --batch N        rows per transaction (default ${BATCH})
  --skip-images    reuse images already stored and only write product rows
  --no-resume      re-process every batch even if its products are already imported
  --no-images      do not fetch images at all (rows with external images will be refused)
  --images <dir>   store pictures from a multi-volume archive built by
                   scripts/build-image-archive.mjs, before any download is tried
  --linked-images  show a PERMITTED supplier CDN link as the image instead of
                   refusing rows whose picture this server cannot download.
                   Nothing is fetched and nothing is stored; the shop serves the
                   picture to each visitor's browser. The row must already carry
                   image_source=supplier-permissioned.

Examples
  node scripts/import-feed.mjs data/imports/tatacliq-feed-01-full/PUBLISH-READY.csv --dry-run
  node scripts/import-feed.mjs data/imports/tatacliq-feed-01-full/PUBLISH-READY.csv --limit 50 --yes
  node scripts/import-feed.mjs data/imports/tatacliq-feed-01-full/PUBLISH-READY.csv --yes

When the supplier CDN refuses this server (HTTP 403), build the pictures where
they CAN be fetched, then import the feed with them in one command:

  node scripts/build-image-archive.mjs <file.csv> --out images --check
  node scripts/build-image-archive.mjs <file.csv> --out images
  node scripts/import-feed.mjs <file.csv> --images images --yes

Or, when the CDN refuses this server and you would rather not download 53,000
pictures at all, display the permitted links:

  node scripts/import-feed.mjs <file.csv> --linked-images --yes

Via npm, put a bare -- before the flags or npm will eat --yes itself:
  npm run import:feed data/imports/tatacliq-feed-01-full/PUBLISH-READY.csv -- --yes
`);
}

/**
 * npm run import:feed <file> --yes
 *
 * npm treats anything after the script name that looks like a flag as ITS OWN
 * flag: `--yes` becomes npm_config_yes and never reaches this process, so the
 * documented one-line command used to print the plan and silently import
 * nothing. `--dry-run` only appeared to work for the same reason (npm set
 * npm_config_dry_run). Read both forms: real argv first, then npm's env
 * translation, so `npm run import:feed … --yes` and a direct
 * `npx tsx scripts/import-feed.mjs … --yes` both do what they say.
 *
 * Note npm's `--no-x` becomes npm_config_x=false, which is how --no-images and
 * --no-resume survive the same trip.
 */
const envFlag = (name) => {
  const key = `npm_config_${name.replace(/-/g, '_')}`;
  const v = process.env[key];
  return v === 'true' || v === '1' ? true : v === 'false' || v === '0' ? false : undefined;
};

function arg(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  if (at !== -1) {
    const v = process.argv[at + 1];
    if (v && !v.startsWith('--')) return v;
  }
  const fromEnv = process.env[`npm_config_${name.replace(/-/g, '_')}`];
  return fromEnv && !fromEnv.startsWith('--') ? fromEnv : fallback;
}

function has(name) {
  if (process.argv.includes(`--${name}`)) return true;
  if (name.startsWith('no-')) {
    // --no-images: npm strips it to npm_config_images=false
    return envFlag(name.slice(3)) === false;
  }
  return envFlag(name) === true;
}

async function main() {
  const file = process.argv[2];
  if (!file || file.startsWith('--')) {
    usage();
    process.exit(1);
  }
  if (!fs.existsSync(file)) {
    console.error(`No such file: ${file}`);
    process.exit(1);
  }

  const dryRun = has('dry-run');
  const confirmed = has('yes');
  const limit = Number(arg('limit', '0')) || 0;
  const batchSize = Number(arg('batch', String(BATCH))) || BATCH;
  const skipImages = has('skip-images');
  const noImages = has('no-images');
  const imagesDir = arg('images', '');
  const allowSupplierImageLinks = has('linked-images');
  // Resumable by default: a batch whose products are already in the catalogue is
  // skipped without re-fetching a single image. That is what makes a run that
  // dies at row 40,000 continue from row 40,000 instead of starting over.
  const resume = !has('no-resume');

  console.log(`\nFeed: ${file}`);
  console.log(`Size: ${(fs.statSync(file).size / 1024 / 1024).toFixed(1)} MiB`);

  const csvText = fs.readFileSync(file, 'utf8');
  const header = csvText.split('\n')[0];
  const allLines = csvText.slice(csvText.indexOf('\n') + 1).split('\n').filter((l) => l.trim());
  const total = limit ? Math.min(limit, allLines.length) : allLines.length;

  console.log(`Rows: ${allLines.length}${limit ? ` (this run: first ${total})` : ''}`);

  // Identity of this exact file: size + row count + mtime. A journal for a
  // different file is ignored.
  const stat = fs.statSync(file);
  // File identity AND target catalogue: see catalogueKey().
  const fingerprint = `${stat.size}:${allLines.length}:${Math.floor(stat.mtimeMs)}:${catalogueKey()}`;

  // ---- the plan, before anything is written -------------------------------
  ensureDbReady();
  const db = getDb();

  // Every write is journaled in activity_logs, whose user_id is a foreign key to
  // users. The panel has a logged-in admin; this script has to find one, or SQLite
  // refuses the write with "FOREIGN KEY constraint failed" AFTER the product row
  // is already inserted — a half-written row with a scary error. So the admin is
  // resolved up front, and the run refuses to start if there is none.
  const actor = resolveActor(db);
  console.log(`Acting as: ${actor.email} (${actor.id})`);

  const catalogueBefore = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  const projectedMiB = estimateImportMiB(total, catalogueBefore);
  console.log(`Catalogue now: ${catalogueBefore} products`);
  console.log(`Projected import work: ~${projectedMiB} MiB, ${Math.ceil(total / batchSize)} batches of ${batchSize}`);

  if (dryRun) {
    // Parse a small sample so the plan is grounded, not guessed.
    const sample = header + '\n' + allLines.slice(0, Math.min(50, total)).join('\n') + '\n';
    const parsed = parseImportCsv(sample, { resolveImageUrl: () => null });
    const bad = parsed.rows.filter((r) => r.errors.length);
    console.log(`\nSample of ${parsed.rows.length} rows: ${bad.length} would need an image fetched first.`);
    if (bad.length) {
      // Count the KINDS of problem, not each message with its URL in it.
      const kinds = new Map();
      for (const r of bad) {
        for (const e of r.errors) {
          const kind = String(e).includes('external absolute URL')
            ? 'image is still a supplier URL (fetched during the real run)'
            : String(e).replace(/"[^"]*"/g, '"…"').slice(0, 90);
          kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
        }
      }
      for (const [kind, n] of kinds) console.log(`  ${n}x ${kind}`);
    }
    console.log('\nDRY RUN — nothing was written. Re-run with --yes to import.');
    return;
  }

  if (!confirmed) {
    console.log('\nPlan only — nothing written. Re-run with --yes to import this file.');
    return;
  }

  // ---- the real run -------------------------------------------------------
  // The loop itself lives in src/lib/feed-import.ts so this script and the
  // panel's "import from a link" box run the SAME code. Resume is handled here
  // because it is a property of running the same FILE again, not of a row.
  const resumeFrom = resume ? readJournal(file, fingerprint) : 0;
  if (resumeFrom) {
    console.log(`Resuming: the first ${resumeFrom} rows of this file are already imported.`);
  }

  const started = Date.now();
  const startAt = Math.min(resumeFrom, total);
  let lastShown = -1;

  // ---- pictures that arrived as FILES ------------------------------------
  // Read BEFORE the loop and stored ONCE, not per batch: `storeArchiveImages`
  // reuses a file that is already on disk, so re-reading 27 volumes for every
  // one of 150 batches would do the same work 150 times. The per-batch hook then
  // only REWRITES the cells, which is a string operation.
  let imagesFromFiles;
  if (imagesDir) {
    const abs = path.resolve(imagesDir);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
      // npm treats `--images <dir>` as ITS OWN flag and sets npm_config_images,
      // exactly as it eats `--yes` — so the value arrives as garbage and the
      // folder path never reaches this process. Say the cure, not the symptom.
      const viaNpm = /^true$|^-/.test(imagesDir) || !imagesDir.includes(path.sep);
      console.error(
        `\n--images ${imagesDir}: not a folder.` +
          (viaNpm
            ? `\n\nIf you ran this through npm, put a bare -- before the flags or npm will eat\n--images itself:\n\n  npm run import:feed ${path.basename(file)} -- --images ${imagesDir === 'true' ? '<dir>' : imagesDir} --yes\n\nDirect invocation needs no such thing:\n\n  npx tsx scripts/import-feed.mjs ${path.basename(file)} --images <dir> --yes`
            : '\n\nPoint --images at the folder scripts/build-image-archive.mjs wrote (the one holding manifest.csv).'),
      );
      process.exit(1);
    }
    console.log(`\nImage archive: ${abs}`);
    const report = storeArchiveVolumes(abs, {
      readdir: (d) => fs.readdirSync(d),
      readFile: (f) => fs.readFileSync(f),
    }, { uploadedBy: actor.id });
    console.log(`  volumes read: ${report.volumesRead.length}`);
    console.log(`  pictures on the site: ${report.stored + report.reused} of ${report.claimed} (${report.stored} new, ${report.reused} already there)`);
    if (report.failed) {
      console.log(`  pictures that could NOT be stored: ${report.failed}`);
      for (const f of report.failures.slice(0, 5)) console.log(`    - ${f.reason}: ${f.sourceUrl.slice(0, 90)}`);
    }
    if (!report.byUrl.size) {
      console.error(
        '\nThe archive supplied no usable picture, so this run would refuse every row for an\n' +
          'external image URL. Nothing was imported. Fix the archive (or rebuild it with\n' +
          'scripts/build-image-archive.mjs) and run again.',
      );
      process.exit(1);
    }
    const missingInFile = allLines.filter((l) => /https:\/\/img\.tatacliq\.com\//i.test(l)).length;
    if (missingInFile === 0) console.log('  every image cell in this file already points at the site.');
    imagesFromFiles = (chunk) => applyArchiveImages(chunk, report.byUrl);
  }

  const result = await importCsvInBatches(db, header + '\n' + allLines.slice(startAt, total).join('\n') + '\n', {
    userId: actor.id,
    batchSize,
    noImages,
    skipImages,
    imagesFromFiles,
    allowSupplierImageLinks,
    onProgress: (p) => {
      const done = startAt + p.processed;
      const pct = ((done / total) * 100).toFixed(1);
      // Keep the terminal quiet: one line per whole percent, not per batch.
      if (Math.floor(Number(pct)) === lastShown) return;
      lastShown = Math.floor(Number(pct));
      if (resume) writeJournal(file, fingerprint, done, total);
      process.stdout.write(
        `\r  ${done}/${total} rows (${pct}%)  created ${p.created}  updated ${p.updated}  refused ${p.refused}  images ${p.imagesStored}`,
      );
    },
  });
  process.stdout.write('\n');

  const { created, updated, refused, imagesStored, imagesFailed, refusals } = result;
  if (result.linkedImages) {
    console.log(
      `\n  linked images: ${result.linkedImages} — each row points at the supplier's own CDN and\n` +
        '  the visitor\'s browser fetches it. Nothing was downloaded or stored. The shop can\n' +
        '  change that picture; to hold a copy, re-run with --images <dir>.',
    );
  }
  const processed = startAt + result.processed;
  const batchesSkipped = resumeFrom > 0 ? Math.ceil(startAt / batchSize) : 0;
  const rowsAlreadyPresent = startAt;

  if (result.incomplete && processed < total) {
    console.log(`\nStopped early after ${processed} of ${total} rows. The rest is untouched — re-run the same command to continue.`);
  }

  const secs = ((Date.now() - started) / 1000).toFixed(0);
  console.log(`\nDone in ${secs}s.`);
  console.log(`  created: ${created}`);
  console.log(`  updated: ${updated}`);
  console.log(`  refused: ${refused}`);
  console.log(`  images stored: ${imagesStored}${imagesFailed ? `, failed: ${imagesFailed}` : ''}`);
  if (batchesSkipped) {
    console.log(`  skipped (already imported): ${batchesSkipped} batches / ${rowsAlreadyPresent} rows`);
  }
  if (refusals.length) {
    console.log('\nFirst refusals (the rest are counted above):');
    for (const r of refusals) console.log(`  - ${String(r.name).slice(0, 60)}: ${String(r.error).slice(0, 120)}`);
  }

  // What the SITE will show, asked of the site's own publish gate.
  const pub = result.publish;
  if (pub.requested) {
    console.log(`\nPublication: ${pub.ready} of ${pub.requested} rows the file marks "published" pass the publish gate.`);
    if (pub.blocked) {
      console.log(`  ${pub.blocked} would be refused:`);
      for (const r of pub.reasons.slice(0, 6)) console.log(`    ${r.count}x ${r.reason}`);
    }
  } else {
    console.log('\nPublication: every row in this file is a DRAFT — imported, but not visible on the site.');
    console.log('  Change the status column to "published" and re-run to put them live.');
  }

  const after = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  console.log(`\nCatalogue now: ${after} products (${after - catalogueBefore} added).`);
  console.log('Nothing is published by this script: rows keep the status the file gave them.');
  if (refused && imagesFailed >= refused) {
    console.log(
      '\nEvery refusal is an image that could not be downloaded. The catalogue rows were not\n' +
      'written (an import never half-writes a product). Re-run when the supplier CDN is\n' +
      'reachable from this host: images already stored are never re-fetched, so a re-run\n' +
      'picks up exactly where this one stopped.',
    );
  }
}

main().catch((e) => {
  console.error('\nImport failed:', e?.message || e);
  process.exit(1);
});
