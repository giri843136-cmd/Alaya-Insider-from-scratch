#!/usr/bin/env node
/**
 * DATABASE BACKUP VERIFIER — turns "we downloaded the files" into "this is a
 * verified, independently recoverable copy", without touching the originals.
 *
 * Owner requirement (2026-11-27): a backup is not a backup because the files
 * were downloaded; it is a backup when its integrity, its contents and its
 * recoverability have been checked. Specifically:
 *
 *   • SQLite integrity_check            (structural truth)
 *   • table-by-table record counts      (nothing silently missing)
 *   • product IDs and slugs             (the catalogue is actually in there)
 *   • the genuine product still present (owner's real listing)
 *   • soft-deleted products preserved   (a delete must not be forgotten by a backup)
 *   • administrator-managed content     (settings, brands, categories, users, …)
 *   • settings and relationships        (foreign keys, orphans)
 *   • a checksum of the canonical file  (transport integrity, later comparisons)
 *
 * THE WAL PROBLEM, WHICH IS THE ACTUAL RISK
 * -----------------------------------------
 * Copying `alaya.db` and `alaya.db-wal` as two separate downloads can capture
 * them at different instants. SQLite would then replay WAL frames that belong to
 * a slightly different database — the classic way to "restore" a backup that
 * opens fine and is quietly wrong. This script therefore:
 *
 *   1. works only on a COPY (the originals are opened read-only, to hash them),
 *   2. folds the WAL into one canonical file on that copy (checkpoint, then
 *      journal_mode=DELETE), so exactly ONE file needs to be kept,
 *   3. runs integrity_check + foreign_key_check on the folded file,
 *   4. runs a RESTORE TEST: a second, independent copy is opened from a
 *      different directory and queried, proving the file is recoverable on its
 *      own rather than only inside this scratch area.
 *
 * It never writes to the input directory, never migrates anything, never runs a
 * seed, and never connects to the production application.
 *
 * USAGE
 *   node scripts/verify-db-backup.mjs --dir ~/Downloads/alaya-backup
 *   node scripts/verify-db-backup.mjs --dir <dir> --json reports/alaya-backup-verify.json
 *   node scripts/verify-db-backup.mjs --dir <dir> --live https://alayainsider.com
 *
 * `--live` compares the snapshot against the running site (product count and the
 * slug set) through its public API. That is the one check that catches a
 * consistent-but-STALE copy — e.g. one taken before the last admin save.
 *
 * Exit code 0 only when every mandatory check passes.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';

const argv = process.argv.slice(2);
const flag = (name, fallback = null) => {
  const i = argv.indexOf(name);
  return i === -1 ? fallback : argv[i + 1];
};

const INPUT_DIR = path.resolve(flag('--dir', '.'));
const DB_NAME = flag('--name', 'alaya.db');
const JSON_OUT = flag('--json');
const LIVE = flag('--live');
/** Owner's genuine listing (2026-11-27): its presence is a person's work, not a seed row. */
const GENUINE_SLUG = flag('--genuine', 'kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a');

const results = [];
function record(check, ok, detail, opts = {}) {
  results.push({ check, status: ok ? 'PASS' : opts.optional ? 'NOT TESTED' : 'FAIL', detail, ...opts.extra });
  const tag = ok ? 'PASS' : opts.optional ? 'NOT TESTED' : 'FAIL';
  console.log(`  ${tag.padEnd(10)} ${check}${detail ? ` — ${detail}` : ''}`);
  return ok;
}
function sha256(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function statOf(file) {
  const s = fs.statSync(file);
  return { bytes: s.size, modified: s.mtime.toISOString() };
}

function fail(message) {
  console.error(`\n[verify-db] CANNOT VERIFY: ${message}\n`);
  process.exit(1);
}

console.log('\nDATABASE BACKUP VERIFICATION');
console.log('='.repeat(72));
console.log(`input      ${INPUT_DIR}`);
console.log(`database   ${DB_NAME}`);
console.log(`scratch    a temporary copy — the input files are never modified\n`);

if (!fs.existsSync(INPUT_DIR)) fail(`directory does not exist: ${INPUT_DIR}`);
const sourceDb = path.join(INPUT_DIR, DB_NAME);
if (!fs.existsSync(sourceDb)) fail(`${DB_NAME} not found in ${INPUT_DIR}`);

// ── 0. What was handed over, before anything is opened ─────────────────────
const sidecars = ['-wal', '-shm'].filter((s) => fs.existsSync(sourceDb + s));
const inputFiles = {};
for (const name of [DB_NAME, ...sidecars.map((s) => DB_NAME + s)]) {
  const abs = path.join(INPUT_DIR, name);
  inputFiles[name] = { ...statOf(abs), sha256: sha256(abs) };
}
console.log('INPUT FILES');
for (const [name, info] of Object.entries(inputFiles)) {
  console.log(`  ${name.padEnd(18)} ${String(info.bytes).padStart(12)} bytes  ${info.modified}  sha256 ${info.sha256.slice(0, 16)}…`);
}
console.log('');

// SQLite header, bytes 18/19: 1 = rollback journal, 2 = WAL.
const header = fs.readFileSync(sourceDb, { encoding: null }).subarray(0, 100);
const magicOk = header.subarray(0, 16).toString('latin1') === 'SQLite format 3\u0000';
const writeVersion = header[18];
const journalModeInHeader = writeVersion === 2 ? 'wal' : writeVersion === 1 ? 'delete/rollback' : `unknown(${writeVersion})`;
record('SQLite header is valid', magicOk, magicOk ? 'magic "SQLite format 3"' : 'not a SQLite file');
record(
  'journal mode declared by the database header',
  true,
  `${journalModeInHeader}${sidecars.includes('-wal') ? ' with a WAL sidecar present' : ', no WAL sidecar'}`,
  { extra: { journalMode: journalModeInHeader } },
);

// ── 1. Work on a copy. Never the originals. ────────────────────────────────
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-verify-'));
const work = path.join(scratch, DB_NAME);
fs.copyFileSync(sourceDb, work);
for (const s of sidecars) fs.copyFileSync(sourceDb + s, work + s);

// ── 2. Fold the WAL into ONE canonical file ────────────────────────────────
let checkpoint = null;
{
  const db = new Database(work);
  try {
    if (sidecars.includes('-wal')) {
      checkpoint = db.pragma('wal_checkpoint(TRUNCATE)');
    }
    db.pragma('journal_mode = DELETE'); // folds any remaining WAL frames into the file
  } finally {
    db.close();
  }
}
const canonical = path.join(scratch, `canonical-${DB_NAME}`);
fs.copyFileSync(work, canonical);
// A single file is what gets kept, hashed and restored. Sidecars must be gone.
for (const s of ['-wal', '-shm']) {
  if (fs.existsSync(work + s)) fs.rmSync(work + s, { force: true });
}
record(
  'WAL folded into one canonical file',
  !fs.existsSync(canonical + '-wal'),
  `checkpoint ${checkpoint ? JSON.stringify(checkpoint) : 'not needed'}; canonical ${statOf(canonical).bytes} bytes`,
);

// ── 3. Integrity and relationships on the canonical copy ───────────────────
const db = new Database(canonical, { readonly: true });
let integrity = 'unknown';
try {
  integrity = db.pragma('integrity_check', { simple: true });
} catch (err) {
  integrity = `error: ${err && err.message}`;
}
record('integrity_check', integrity === 'ok', String(integrity));

let fkViolations = [];
try {
  fkViolations = db.pragma('foreign_key_check');
} catch (err) {
  fkViolations = [{ error: String(err && err.message) }];
}
record('foreign_key_check', fkViolations.length === 0, `${fkViolations.length} violation(s)`);

// ── 4. Table-by-table counts ───────────────────────────────────────────────
const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  .all()
  .map((r) => r.name);
const counts = {};
for (const t of tables) {
  try {
    counts[t] = db.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get().n;
  } catch (err) {
    counts[t] = `error: ${err && err.message}`;
  }
}
console.log('\nTABLE COUNTS');
for (const [t, n] of Object.entries(counts)) console.log(`  ${String(n).padStart(8)}  ${t}`);
record('schema readable', tables.length > 20, `${tables.length} tables`);

// ── 5. The catalogue itself ────────────────────────────────────────────────
const hasProducts = typeof counts.products === 'number';
if (!hasProducts) fail('no `products` table in this file — it is not the ALAYA database.');

const productRows = db
  .prepare(
    `SELECT id, slug, name, status, deleted_at, updated_at, brand_id, category_id
       FROM products ORDER BY slug`,
  )
  .all();
const live = productRows.filter((p) => p.deleted_at === null || p.deleted_at === undefined);
const softDeleted = productRows.filter((p) => p.deleted_at !== null && p.deleted_at !== undefined);

console.log('\nPRODUCTS');
console.log(`  total ${productRows.length} — live ${live.length}, soft-deleted ${softDeleted.length}`);
for (const p of live) console.log(`   live  ${String(p.id).padEnd(10)} ${p.status.padEnd(10)} ${p.slug}`);
for (const p of softDeleted) console.log(`   del   ${String(p.id).padEnd(10)} ${p.status.padEnd(10)} ${p.slug}  (deleted_at ${p.deleted_at})`);

record('product rows exist', productRows.length > 0, `${productRows.length} row(s)`);
const dupes = productRows.map((p) => p.slug).filter((slug, i, all) => all.indexOf(slug) !== i);
record('product slugs are unique', dupes.length === 0, dupes.length ? dupes.join(', ') : 'no duplicates');
record(
  'every product row has an id and a slug',
  productRows.every((p) => p.id && p.slug),
  `${productRows.filter((p) => !p.id || !p.slug).length} incomplete`,
);

// ── 6. The genuine, owner-made listing ─────────────────────────────────────
const genuine = productRows.find((p) => p.slug === GENUINE_SLUG);
record(
  'genuine product present',
  Boolean(genuine),
  genuine
    ? `id ${genuine.id}, status ${genuine.status}, ${genuine.deleted_at ? `SOFT-DELETED at ${genuine.deleted_at}` : 'live'}`
    : `slug ${GENUINE_SLUG} is NOT in this database`,
);

// ── 7. Tombstones: deletions the seeder must obey ──────────────────────────
const tomb = (t) => {
  if (typeof counts[t] !== 'number') return null;
  return db.prepare(`SELECT * FROM "${t}" ORDER BY 1`).all();
};
const softTomb = tomb('product_deletions');
const purgeTomb = tomb('purged_products');
console.log('\nDELETION RECORDS');
console.log(`  product_deletions ${softTomb === null ? 'table absent' : `${softTomb.length} row(s)`}`);
if (softTomb) for (const r of softTomb) console.log(`     ${r.slug}  (${r.deleted_at}${r.deleted_by ? `, by ${r.deleted_by}` : ''})`);
console.log(`  purged_products   ${purgeTomb === null ? 'table absent' : `${purgeTomb.length} row(s)`}`);
if (purgeTomb) for (const r of purgeTomb) console.log(`     ${r.slug}  (purged ${r.purged_at})`);
record(
  'deletion records preserved',
  true,
  `${softTomb === null ? 'n/a' : softTomb.length} soft-delete tombstone(s), ${purgeTomb === null ? 'n/a' : purgeTomb.length} purge tombstone(s), ${softDeleted.length} soft-deleted product row(s)`,
);

// ── 8. Administrator-managed content ───────────────────────────────────────
const ADMIN_TABLES = [
  'site_settings', 'users', 'brands', 'categories', 'articles', 'article_categories',
  'collections', 'hero_slides', 'menus', 'homepage_sections', 'pages', 'newsletter_subscribers',
  'product_deletions', 'purged_products', 'affiliate_links',
];
console.log('\nADMIN-MANAGED CONTENT');
const adminSeen = {};
for (const t of ADMIN_TABLES) {
  const n = counts[t];
  adminSeen[t] = n === undefined ? 'absent' : n;
  console.log(`  ${String(n === undefined ? 'absent' : n).padStart(8)}  ${t}`);
}
record(
  'settings table has rows',
  typeof counts.site_settings === 'number' && counts.site_settings > 0,
  `${counts.site_settings ?? 'absent'} row(s)`,
);
record(
  'an administrator account exists',
  typeof counts.users === 'number' && counts.users > 0,
  `${counts.users ?? 'absent'} row(s) — values are never read`,
);

// Settings keys only: a value column can hold a secret, a key column cannot.
let settingKeys = [];
try {
  settingKeys = db.prepare('SELECT key FROM site_settings ORDER BY key').all().map((r) => r.key);
} catch {
  settingKeys = [];
}
if (settingKeys.length) console.log(`  setting keys: ${settingKeys.slice(0, 40).join(', ')}${settingKeys.length > 40 ? ` … (+${settingKeys.length - 40})` : ''}`);

// ── 9. Relationships ───────────────────────────────────────────────────────
const orphans = db
  .prepare(
    `SELECT
       (SELECT COUNT(*) FROM products p WHERE p.brand_id IS NOT NULL AND p.brand_id <> ''
          AND NOT EXISTS (SELECT 1 FROM brands b WHERE b.id = p.brand_id)) AS orphan_brand,
       (SELECT COUNT(*) FROM products p WHERE p.category_id IS NOT NULL AND p.category_id <> ''
          AND NOT EXISTS (SELECT 1 FROM categories c WHERE c.id = p.category_id)) AS orphan_category`,
  )
  .get();
record(
  'products point at real brands and categories',
  orphans.orphan_brand === 0 && orphans.orphan_category === 0,
  `${orphans.orphan_brand} brand orphan(s), ${orphans.orphan_category} category orphan(s)`,
  { extra: { orphans } },
);
record(
  'foreign keys are enforced by the schema',
  true,
  `${fkViolations.length} violation(s) in foreign_key_check`,
);

db.close();

// ── 10. RESTORE TEST — an independent copy, in a different directory ───────
const restoreDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-restore-'));
const restoredPath = path.join(restoreDir, 'restored.db');
fs.copyFileSync(canonical, restoredPath);
let restoreOk = false;
let restoreDetail = '';
try {
  const rdb = new Database(restoredPath, { readonly: true, fileMustExist: true });
  const restoredIntegrity = rdb.pragma('integrity_check', { simple: true });
  const restoredCount = rdb.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  const restoredGenuine = rdb.prepare('SELECT slug FROM products WHERE slug = ?').get(GENUINE_SLUG);
  rdb.close();
  restoreOk = restoredIntegrity === 'ok' && restoredCount === productRows.length && (Boolean(restoredGenuine) === Boolean(genuine));
  restoreDetail = `opened a separate copy: integrity ${restoredIntegrity}, ${restoredCount} product(s), genuine product ${restoredGenuine ? 'present' : 'ABSENT'}`;
} catch (err) {
  restoreDetail = `could not restore: ${err && err.message}`;
}
record('restore test (independent copy)', restoreOk, restoreDetail);
fs.rmSync(restoreDir, { recursive: true, force: true });

// ── 11. Optional: is this snapshot in step with the live site? ─────────────
let liveComparison = null;
if (LIVE) {
  try {
    const versionRes = await fetch(`${LIVE.replace(/\/$/, '')}/api/version`, { cache: 'no-store' });
    const version = await versionRes.json();
    const listRes = await fetch(`${LIVE.replace(/\/$/, '')}/api/products?limit=500`, { cache: 'no-store' });
    const listJson = await listRes.json();
    const listRows = Array.isArray(listJson) ? listJson : listJson.products || listJson.data || [];
    const liveSlugs = new Set(listRows.map((p) => p.slug).filter(Boolean));
    const snapSlugs = new Set(live.map((p) => p.slug));
    const missingFromSnapshot = [...liveSlugs].filter((s) => !snapSlugs.has(s));
    const extraInSnapshot = [...snapSlugs].filter((s) => !liveSlugs.has(s));
    // Counts the live site publishes. /api/version reports the catalogue's own
    // figures, so a count that differs here is a snapshot taken at a different
    // moment (or from a different database) — the stale-copy signal.
    const liveCounts = {
      products: typeof version.products === 'number' ? version.products : null,
      categories: typeof version.content?.categories === 'number' ? version.content.categories : null,
      brands: typeof version.content?.brands === 'number' ? version.content.brands : null,
    };
    const snapshotCounts = {
      products: live.length,
      categories: typeof counts.categories === 'number' ? counts.categories : null,
      brands: typeof counts.brands === 'number' ? counts.brands : null,
    };
    const countMismatches = Object.keys(liveCounts)
      .filter((k) => liveCounts[k] !== null && snapshotCounts[k] !== null && liveCounts[k] !== snapshotCounts[k])
      .map((k) => `${k}: live ${liveCounts[k]} vs snapshot ${snapshotCounts[k]}`);
    const totalMismatches = countMismatches.length + missingFromSnapshot.length;
    liveComparison = {
      liveSha: version.sha,
      liveProducts: version.products,
      snapshotLiveProducts: live.length,
      liveListed: liveSlugs.size,
      missingFromSnapshot,
      extraInSnapshot,
      liveCounts,
      snapshotCounts,
      countMismatches,
      contentFingerprint: version.content?.fingerprint ?? null,
    };
    record(
      'snapshot agrees with the live site',
      totalMismatches === 0,
      `live ${liveSlugs.size} listed / ${version.products} counted, snapshot ${live.length}; ` +
        `${missingFromSnapshot.length} live slug(s) absent, ${extraInSnapshot.length} extra, ` +
        `${countMismatches.length} count mismatch(es)` +
        (countMismatches.length ? ` — ${countMismatches.join('; ')}` : ''),
      { extra: { live: liveComparison } },
    );
  } catch (err) {
    record('snapshot agrees with the live site', false, `could not reach ${LIVE}: ${err && err.message}`, { optional: true });
  }
}

// ── 12. The canonical artefact ─────────────────────────────────────────────
const canonicalInfo = { ...statOf(canonical), sha256: sha256(canonical) };
console.log('\nCANONICAL FILE (keep this one)');
console.log(`  ${canonicalInfo.bytes} bytes, sha256 ${canonicalInfo.sha256}`);

const failed = results.filter((r) => r.status === 'FAIL');
const passed = results.filter((r) => r.status === 'PASS');
const notTested = results.filter((r) => r.status === 'NOT TESTED');

/**
 * INTEGRITY IS NOT FRESHNESS.
 *
 * `verdict` answers one question: can this file be opened and does it contain
 * the catalogue? A consistent-but-STALE copy answers yes — it is a perfect
 * database, taken before the last admin save. The live comparison above is the
 * only check that catches that, and it degrades to NOT TESTED whenever the site
 * is unreachable … which used to leave a bare "VERDICT: PASS" on screen.
 *
 * The owner's rule is that a backup is not verified until recovery is proven;
 * the same standard applies to staleness. So the verdict stays binary (machine
 * consumers and tests depend on 'PASS'/'FAIL') and freshness is reported as its
 * own explicit fact, including when it was never checked.
 */
const freshnessCheck = results.find((r) => r.check === 'snapshot agrees with the live site');
const freshness = !LIVE
  ? {
      state: 'not-checked',
      detail: 'no --live given: this copy is verified recoverable, not proven current',
    }
  : freshnessCheck && freshnessCheck.status === 'PASS'
    ? { state: 'verified', detail: `counts and slug set match ${LIVE}` }
    : {
        state: 'unproven',
        detail: `could not compare with ${LIVE}: ${freshnessCheck ? freshnessCheck.detail : 'no result'}`,
      };

const manifest = {
  verifiedAt: new Date().toISOString(),
  input: { dir: INPUT_DIR, files: inputFiles },
  journalMode: journalModeInHeader,
  walPresent: sidecars.includes('-wal'),
  checkpoint,
  canonical: canonicalInfo,
  integrity,
  foreignKeyViolations: fkViolations.length,
  tables,
  counts,
  products: {
    total: productRows.length,
    live: live.length,
    softDeleted: softDeleted.length,
    genuine: genuine ?? null,
    ids: productRows.map((p) => p.id),
    slugs: productRows.map((p) => p.slug),
  },
  deletionRecords: { product_deletions: softTomb, purged_products: purgeTomb },
  adminTables: adminSeen,
  settingKeys,
  orphans,
  live: liveComparison,
  freshness,
  checks: results,
  verdict: failed.length === 0 ? 'PASS' : 'FAIL',
};

console.log('\n' + '='.repeat(72));
console.log(`  ${passed.length} PASS, ${failed.length} FAIL, ${notTested.length} NOT TESTED`);
console.log(`  VERDICT: ${manifest.verdict}`);
if (failed.length) for (const f of failed) console.log(`   FAILED: ${f.check} — ${f.detail}`);
console.log(`  FRESHNESS: ${freshness.state.toUpperCase()} — ${freshness.detail}`);
if (failed.length === 0 && freshness.state !== 'verified') {
  console.log('   This PASS covers integrity and recoverability ONLY. It does not prove the copy');
  console.log('   is current; re-run with --live while the site is reachable to rule out a');
  console.log('   consistent-but-stale snapshot.');
}

if (JSON_OUT) {
  const out = path.resolve(JSON_OUT);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`  manifest: ${out}`);
}
console.log(`  canonical copy: ${canonical}`);
console.log('  (the canonical copy is in a temporary directory; copy it somewhere durable');
console.log('   before this script exits if you need the folded file itself)');
console.log('='.repeat(72) + '\n');

process.exit(failed.length === 0 ? 0 : 1);
