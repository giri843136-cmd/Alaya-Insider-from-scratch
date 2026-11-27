#!/usr/bin/env node
/**
 * db-externalise.mjs — move a live SQLite database off the deployment directory,
 * safely, and prove the copy is sound before anything is switched over.
 *
 * Owner brief, 2026-11-27: "Persistent storage must be established first."
 * The host stores alaya.db INSIDE the app root (`database.external:false`), the
 * backup folder sits there too (`scripts/backup-db.sh`), and a deploy replaces
 * the whole tree — which is why 20 deleted products came back.
 *
 * This script does the parts a script can be trusted with:
 *
 *   inspect   read-only inventory of a database (tables, counts, tombstones,
 *             WAL state, integrity). Nothing is written.
 *   backup    online, WAL-consistent copy via SQLite's backup API — the file is
 *             produced as a single complete database, committed transactions
 *             included, WITHOUT stopping the app.
 *   verify    open a copy and prove it: integrity_check plus a table-by-table
 *             count comparison against a reference database.
 *   migrate   copy the live database to a directory outside the deployment,
 *             verify the copy, then print the exact DATABASE_PATH line and the
 *             rollback command. It NEVER deletes, truncates or overwrites a
 *             database, and it never creates an empty one.
 *
 * Deliberately absent: any DROP, TRUNCATE, mass DELETE, or "start the app to see
 * what happens". Starting the app is a human decision, taken after verify passes.
 *
 * Usage
 *   node scripts/db-externalise.mjs inspect --db ./data/alaya.db
 *   node scripts/db-externalise.mjs backup  --db ./data/alaya.db --to /home/uXXXX/alaya-data/backups/alaya-<stamp>.db
 *   node scripts/db-externalise.mjs verify  --file <copy> [--against ./data/alaya.db]
 *   node scripts/db-externalise.mjs migrate --db ./data/alaya.db --to-dir /home/uXXXX/alaya-data
 *
 * Exit codes: 0 success, 1 verification/refusal failure, 2 usage error.
 */
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';

const args = process.argv.slice(2);
const command = args[0];
const flag = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const has = (name) => args.includes(`--${name}`);

const GREEN = (s) => `\u001b[32m${s}\u001b[0m`;
const RED = (s) => `\u001b[31m${s}\u001b[0m`;
const DIM = (s) => `\u001b[2m${s}\u001b[0m`;

const die = (msg, code = 1) => {
  console.error(RED(`FAIL  ${msg}`));
  process.exit(code);
};
const ok = (msg) => console.log(GREEN(`PASS  ${msg}`));
const info = (msg) => console.log(`      ${msg}`);

/** Every user table and how many rows it holds. Read-only. */
function inventory(db) {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((r) => r.name);

  const counts = {};
  for (const table of tables) {
    try {
      counts[table] = db.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).get().n;
    } catch {
      counts[table] = null; // virtual/malformed table: report it, never hide it
    }
  }
  return { tables, counts };
}

function productBreakdown(db) {
  const one = (sql, ...params) => {
    try {
      return db.prepare(sql).get(...params)?.n ?? null;
    } catch {
      return null;
    }
  };
  return {
    total: one('SELECT COUNT(*) AS n FROM products'),
    live: one('SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NULL'),
    softDeleted: one('SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NOT NULL'),
    published: one("SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NULL AND status = 'published'"),
    tombstones: one('SELECT COUNT(*) AS n FROM product_deletions'),
    purged: one('SELECT COUNT(*) AS n FROM purged_products'),
  };
}

function markers(db) {
  try {
    return db
      .prepare("SELECT key, value FROM site_settings WHERE key IN ('shipped_catalogue_seeded','demo_seed_completed') ORDER BY key")
      .all();
  } catch {
    return [];
  }
}

function integrity(db) {
  try {
    const rows = db.prepare('PRAGMA integrity_check').all();
    return rows.map((r) => Object.values(r)[0]).join('; ');
  } catch (e) {
    return `integrity_check failed: ${e.message}`;
  }
}

function openReadOnly(file) {
  if (!fs.existsSync(file)) die(`no database at ${file}`);
  return new Database(file, { readonly: true, fileMustExist: true });
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}_${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
}

// ─── inspect ──────────────────────────────────────────────────────────────────
function cmdInspect() {
  const file = path.resolve(flag('db', process.env.DATABASE_PATH || './data/alaya.db'));
  const db = openReadOnly(file);
  const { tables, counts } = inventory(db);
  const products = productBreakdown(db);
  const journal = db.prepare('PRAGMA journal_mode').get();

  const report = {
    path: file,
    sizeBytes: fs.statSync(file).size,
    journalMode: Object.values(journal)[0],
    walFiles: ['-wal', '-shm'].filter((s) => fs.existsSync(file + s)),
    integrity: integrity(db),
    tables: counts,
    products,
    markers: markers(db),
    envDatabasePath: process.env.DATABASE_PATH || null,
  };

  if (has('json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`\nDatabase  ${file}`);
    console.log(`Size      ${(report.sizeBytes / 1024 / 1024).toFixed(2)} MB`);
    console.log(`Journal   ${report.journalMode}${report.walFiles.length ? ` (side files: ${report.walFiles.join(', ')})` : ''}`);
    console.log(`Integrity ${report.integrity}`);
    console.log(`Tables    ${tables.length}`);
    for (const t of tables) console.log(`  ${String(counts[t] ?? '?').padStart(8)}  ${t}`);
    console.log(`\nProducts  ${products.total} total · ${products.live} live · ${products.softDeleted} soft-deleted · ${products.published} published`);
    console.log(`Deletions ${products.tombstones} tombstones · ${products.purged} purged`);
    if (report.markers.length) {
      console.log('\nSeed markers');
      for (const m of report.markers) console.log(`  ${m.key} = ${m.value}`);
    } else {
      console.log('\nSeed markers  (none — a fresh database would be seeded on boot)');
    }
    console.log('');
  }
  db.close();
  if (report.integrity !== 'ok') die(`integrity_check reported: ${report.integrity}`);
}

// ─── backup ───────────────────────────────────────────────────────────────────
async function cmdBackup() {
  const file = path.resolve(flag('db', process.env.DATABASE_PATH || './data/alaya.db'));
  const to = path.resolve(flag('to', '') || die('backup needs --to <newfile.db>', 2));
  // Never overwrite, never delete — not even with a flag. A backup path that
  // already holds a file is either a previous backup (valuable) or something the
  // operator put there on purpose. Both deserve a human decision, so the script
  // stops and names the file the operator should move aside themselves.
  if (fs.existsSync(to)) {
    die(`${to} already exists — refusing to overwrite or delete an existing backup. Choose a new name, or move that file aside yourself.`);
  }

  fs.mkdirSync(path.dirname(to), { recursive: true });
  const src = openReadOnly(file);
  const expected = inventory(src);
  const expectedProducts = productBreakdown(src);

  // SQLite's online backup API: a consistent snapshot of a WAL database,
  // including every transaction committed before the call. No app downtime.
  await src.backup(to);
  src.close();
  ok(`backup written: ${to} (${(fs.statSync(to).size / 1024 / 1024).toFixed(2)} MB)`);

  const copy = new Database(to, { readonly: true, fileMustExist: true });
  const check = integrity(copy);
  if (check !== 'ok') die(`the copy fails integrity_check: ${check}`);
  const actual = inventory(copy);
  const actualProducts = productBreakdown(copy);
  copy.close();

  const diffs = [];
  for (const t of expected.tables) {
    if ((actual.counts[t] ?? -1) !== expected.counts[t]) diffs.push(`${t}: ${expected.counts[t]} → ${actual.counts[t]}`);
  }
  if (diffs.length) die(`row counts differ between source and copy: ${diffs.join(', ')}`);
  ok(`integrity_check ok, all ${expected.tables.length} tables match row-for-row`);
  ok(`products: ${actualProducts.total} total · ${actualProducts.live} live · ${actualProducts.softDeleted} soft-deleted · ${actualProducts.tombstones} tombstones`);
  console.log(DIM(`\n      Verify again later with: node scripts/db-externalise.mjs verify --file ${to} --against ${file}\n`));
}

// ─── verify ───────────────────────────────────────────────────────────────────
function cmdVerify() {
  const file = path.resolve(flag('file', '') || die('verify needs --file <db>', 2));
  const copy = openReadOnly(file);
  const check = integrity(copy);
  const { tables, counts } = inventory(copy);
  const products = productBreakdown(copy);
  if (check !== 'ok') die(`integrity_check: ${check}`);
  ok(`${file} opens and passes integrity_check`);
  info(`${tables.length} tables · ${products.total} products (${products.live} live, ${products.softDeleted} deleted) · ${products.tombstones} tombstones`);

  const against = flag('against');
  if (against) {
    const ref = openReadOnly(path.resolve(against));
    const refInv = inventory(ref);
    const refProducts = productBreakdown(ref);
    const diffs = [];
    for (const t of refInv.tables) {
      if ((counts[t] ?? -1) !== refInv.counts[t]) diffs.push(`${t}: ${refInv.counts[t]} → ${counts[t] ?? 'missing'}`);
    }
    for (const t of tables) if (!(t in refInv.counts)) diffs.push(`${t}: absent in reference`);
    ref.close();
    copy.close();
    if (diffs.length) die(`copy does not match the reference: ${diffs.join(', ')}`);
    ok(`matches ${against} table-for-table (${refProducts.total} products there, ${products.total} here)`);
    if (products.live < refProducts.live) die('the copy has FEWER live products than the source — do not switch over');
    ok('no live product lost');
    return;
  }
  copy.close();
}

// ─── migrate ──────────────────────────────────────────────────────────────────
async function cmdMigrate() {
  const file = path.resolve(flag('db', process.env.DATABASE_PATH || './data/alaya.db'));
  const dir = path.resolve(flag('to-dir', '') || die('migrate needs --to-dir <existing writable dir outside the app root>', 2));
  const appRoot = process.cwd();
  const target = path.join(dir, 'alaya.db');

  console.log(`\nSource  ${file}`);
  console.log(`Target  ${target}\n`);

  if (!fs.existsSync(dir)) die(`${dir} does not exist. Create it first and confirm it survives a deploy — this script will not guess a path for you.`);
  if (dir === appRoot || dir.startsWith(appRoot + path.sep)) {
    die(`${dir} is INSIDE the application root (${appRoot}). That is the bug, not the fix.`);
  }
  try {
    fs.accessSync(dir, fs.constants.W_OK);
  } catch {
    die(`${dir} is not writable by this process (${process.getuid?.() ?? 'unknown uid'})`);
  }
  if (fs.existsSync(target) && !has('resume')) {
    die(`${target} already exists. Refusing to guess whether it is a good database or an empty one — verify it with 'verify', or move it aside yourself.`);
  }

  const src = openReadOnly(file);
  const expected = inventory(src);
  const expectedProducts = productBreakdown(src);
  if (!expectedProducts.total) {
    src.close();
    die('the source database has NO products — a copy of it would be an empty store. Stopped.');
  }
  info(`source: ${expectedProducts.total} products (${expectedProducts.live} live), ${expected.tables.length} tables`);

  await src.backup(target);
  src.close();
  ok(`copied to ${target}`);

  const copy = new Database(target, { readonly: true, fileMustExist: true });
  const check = integrity(copy);
  const after = inventory(copy);
  const afterProducts = productBreakdown(copy);
  copy.close();
  if (check !== 'ok') die(`the copy fails integrity_check (${check}) — the source is untouched; delete the copy and investigate`);
  const diffs = expected.tables.filter((t) => (after.counts[t] ?? -1) !== expected.counts[t]);
  if (diffs.length) die(`row counts differ: ${diffs.join(', ')} — source untouched`);
  if (afterProducts.live !== expectedProducts.live) die('live product count differs — source untouched');
  ok(`integrity ok · ${after.tables.length} tables identical · ${afterProducts.total} products preserved (${afterProducts.live} live, ${afterProducts.softDeleted} soft-deleted, ${afterProducts.tombstones} tombstones)`);

  console.log(`
${GREEN('Next steps — do these on the host, in this order:')}

  1. Point the app at the copy (hPanel → environment variables):
       DATABASE_PATH=${target}

  2. Restart the Node process, then prove the app reads THIS file:
       curl -s https://alayainsider.com/api/version | grep -o '"database":{[^}]*}'
     Expect: "source":"env", "external":true

  3. Confirm the deployment directory no longer creates a database of its own:
       ls -l ${path.join(appRoot, 'data', 'alaya.db')}
     If it reappears after a restart, something is still using the old path — stop and investigate.

  4. Keep the original until step 3 passes. It has NOT been deleted, modified or moved by this script.

${DIM('Rollback: unset DATABASE_PATH (or point it back at ' + file + ') and restart. The original file is still where it was.')}
`);
}

// ─── compare ──────────────────────────────────────────────────────────────────
function cmdCompare() {
  const a = path.resolve(flag('a', '') || die('compare needs --a <db>', 2));
  const b = path.resolve(flag('b', '') || die('compare needs --b <db>', 2));
  const dbA = openReadOnly(a);
  const dbB = openReadOnly(b);
  const invA = inventory(dbA);
  const invB = inventory(dbB);
  const liveA = new Set(
    (dbA.prepare('SELECT slug FROM products WHERE deleted_at IS NULL').all() || []).map((r) => r.slug),
  );
  const liveB = new Set(
    (dbB.prepare('SELECT slug FROM products WHERE deleted_at IS NULL').all() || []).map((r) => r.slug),
  );
  dbA.close();
  dbB.close();

  const missing = [...liveA].filter((s) => !liveB.has(s));
  const extra = [...liveB].filter((s) => !liveA.has(s));
  console.log(`\nA ${a}\nB ${b}\n`);
  for (const t of invA.tables) {
    const av = invA.counts[t];
    const bv = invB.counts[t];
    console.log(`  ${av === bv ? ' ' : '≠'} ${String(av).padStart(8)} ${String(bv).padStart(8)}  ${t}`);
  }
  console.log(`\nLive products only in A: ${missing.length}${missing.length ? ` → ${missing.slice(0, 10).join(', ')}` : ''}`);
  console.log(`Live products only in B: ${extra.length}${extra.length ? ` → ${extra.slice(0, 10).join(', ')}` : ''}\n`);
  if (missing.length) die('A has live products that B does not — B is not a faithful copy');
  ok('B contains every live product in A');
}

// ─── main ─────────────────────────────────────────────────────────────────────
(async () => {
  switch (command) {
    case 'inspect':
      return cmdInspect();
    case 'backup':
      return cmdBackup();
    case 'verify':
      return cmdVerify();
    case 'migrate':
      return cmdMigrate();
    case 'compare':
      return cmdCompare();
    default:
      console.error(`db-externalise — see the header of this file for usage.`);
      process.exit(2);
  }
})().catch((e) => die(e?.stack || String(e)));
