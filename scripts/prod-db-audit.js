#!/usr/bin/env node
/**
 * READ-ONLY production-database audit — the owner-coupled ground truth
 * (owner ruling, 2026-09-23: "the first ground truth about prod instead of
 * another snapshot-shaped inference").
 *
 * USAGE (run on YOUR machine against a file YOU downloaded from hPanel —
 * nothing is uploaded, nothing is synced, the database is never written):
 *
 *   node scripts/prod-db-audit.js <path-to-downloaded-alaya.db>
 *
 * Example:
 *   node scripts/prod-db-audit.js C:\Users\Admin\Downloads\alaya.db
 *
 * GUARANTEES:
 *   - Opens the file with better-sqlite3 in READONLY mode (fileMustExist) —
 *     SQLite refuses any write from this connection.
 *   - Only SELECT / PRAGMA(quick_check) statements exist in this script.
 *   - No network calls of any kind.
 *   - Prints names, slugs, counts and dates — never secret values.
 */
const fs = require('fs');
const path = require('path');

// Resolve better-sqlite3 from THIS project's node_modules so the script runs
// from any working directory.
let Database;
try {
  Database = require(path.join(__dirname, '..', 'node_modules', 'better-sqlite3'));
} catch {
  console.error('better-sqlite3 not found — run this from a checkout of the repo (node_modules present).');
  process.exit(1);
}

const file = process.argv[2];
if (!file || !fs.existsSync(file)) {
  console.error('Usage: node scripts/prod-db-audit.js <path-to-downloaded-alaya.db>');
  process.exit(1);
}

// ── WAL sidecar safety (the local copy taught us: data/alaya.db sits next to
// a MULTI-MEGABYTE -wal file — recent transactions can live in the WAL, not
// in the main .db) ──
const walPath = file + '-wal', shmPath = file + '-shm';
const hasWal = fs.existsSync(walPath), hasShm = fs.existsSync(shmPath);
if (hasWal && !hasShm) {
  console.error('A -wal file is present WITHOUT its -shm sidecar.');
  console.error('A read-only open can fail or silently miss committed transactions.');
  console.error('FIX: from hPanel File Manager download alaya.db, alaya.db-wal AND alaya.db-shm');
  console.error('into the SAME folder, then re-run this script. Do not checkpoint on the server.');
  process.exit(2);
}

// READONLY + fileMustExist: a second belt beyond "this script has no writes".
let db;
try {
  db = new Database(path.resolve(file), { readonly: true, fileMustExist: true });
} catch (e) {
  console.error('READ-ONLY OPEN FAILED:', e.message);
  console.error('If this mentions the -shm/-wal sidecars, download all three files into one folder and re-run.');
  process.exit(2);
}

const one = (sql) => db.prepare(sql).get();
const count = (sql) => one(sql).cnt;
const all = (sql) => db.prepare(sql).all();

console.log('=== PROD DB GROUND TRUTH (READ-ONLY AUDIT) ===');
console.log('file  :', path.resolve(file));
console.log('mtime :', fs.statSync(file).mtime.toISOString());
console.log('sidecars: -wal =', hasWal ? fs.statSync(walPath).size + ' bytes (PRESENT)' : 'none',
  '| -shm =', hasShm ? 'present' : 'none');
console.log(hasWal
  ? 'note  : -wal present — the read INCLUDES WAL-resident (most recent) transactions.'
  : 'note  : no -wal sidecar — if the server had a -wal you did NOT download, its committed transactions are invisible to this audit. Download all three files.');
console.log('integrity (PRAGMA quick_check):', one('PRAGMA quick_check').quick_check);

console.log('\n-- PRODUCTS (the P0 classes) --');
console.log('total rows                :', count('SELECT COUNT(*) cnt FROM products'));
console.log('published, alive          :', count("SELECT COUNT(*) cnt FROM products WHERE status='published' AND deleted_at IS NULL"));
console.log('draft, alive              :', count("SELECT COUNT(*) cnt FROM products WHERE status='draft' AND deleted_at IS NULL"));
console.log('archived, alive           :', count("SELECT COUNT(*) cnt FROM products WHERE status='archived' AND deleted_at IS NULL"));
console.log('soft-deleted (any status) :', count('SELECT COUNT(*) cnt FROM products WHERE deleted_at IS NOT NULL'));
const otherAlive = count("SELECT COUNT(*) cnt FROM products WHERE deleted_at IS NULL AND status NOT IN ('published','draft','archived')");
if (otherAlive > 0) console.log('WARNING alive rows with other status:', otherAlive);

const dead = all("SELECT name, slug, status, deleted_at FROM products WHERE deleted_at IS NOT NULL ORDER BY deleted_at");
if (dead.length > 0) {
  console.log('\n-- SOFT-DELETED ROWS BY NAME (the original P0 census, on PROD data) --');
  for (const r of dead) console.log(`  ${r.deleted_at}  ${r.name}  (${r.slug}, status=${r.status})`);
} else {
  console.log('\n-- SOFT-DELETED ROWS BY NAME: none — prod holds no deleted_at graveyard --');
}

console.log('\n-- PER-BRAND COUNTS (alive rows; the P8 sitemap gate reads the same filter) --');
const brands = all(`
  SELECT COALESCE(NULLIF(b.name,''),'(no brand row)') AS brand, COALESCE(b.slug,'-') AS slug,
    SUM(CASE WHEN p.status='published' AND p.deleted_at IS NULL THEN 1 ELSE 0 END) AS published,
    SUM(CASE WHEN p.status='draft'     AND p.deleted_at IS NULL THEN 1 ELSE 0 END) AS draft,
    SUM(CASE WHEN p.status='archived'  AND p.deleted_at IS NULL THEN 1 ELSE 0 END) AS archived,
    SUM(CASE WHEN p.deleted_at IS NOT NULL THEN 1 ELSE 0 END) AS soft_deleted,
    COUNT(*) AS total
  FROM products p LEFT JOIN brands b ON b.id = p.brand_id
  GROUP BY b.id ORDER BY published DESC, brand
`);
for (const b of brands) {
  console.log(`  ${b.brand} (${b.slug}): published=${b.published} draft=${b.draft} archived=${b.archived} soft_deleted=${b.soft_deleted} total=${b.total}`);
}
const brandRows = count('SELECT COUNT(*) cnt FROM brands');
console.log('  brand rows in brands table:', brandRows,
  '| brands with ZERO published products:',
  count(`SELECT COUNT(*) cnt FROM brands b WHERE NOT EXISTS
    (SELECT 1 FROM products p WHERE p.brand_id = b.id AND p.status='published' AND p.deleted_at IS NULL)`));

console.log('\n-- ARTICLES WITH ZERO PRODUCT MARKERS --');
const arts = all("SELECT title, slug, status, content, related_products FROM articles WHERE deleted_at IS NULL");
const zeroMarkers = [];
const zeroRefs = [];
for (const a of arts) {
  const c = a.content || '';
  const hasMarker = /\[product:[a-z0-9-]+\]/i.test(c);
  const hasHref = /\/product\/[a-z0-9-]+/i.test(c);
  let rel = [];
  try { rel = JSON.parse(a.related_products || '[]'); } catch {}
  const hasRel = Array.isArray(rel) && rel.length > 0;
  if (!hasMarker) zeroMarkers.push(a);
  if (!hasMarker && !hasHref && !hasRel) zeroRefs.push(a);
}
console.log(`published+draft articles scanned: ${arts.length}`);
console.log(`zero [product:...] markers       : ${zeroMarkers.length}`);
for (const a of zeroMarkers) console.log(`   - ${a.title} (${a.slug}, status=${a.status})`);
console.log(`zero references of ANY kind      : ${zeroRefs.length}  (markers + related_products + /product/ links all absent)`);
for (const a of zeroRefs) console.log(`   - ${a.title} (${a.slug}, status=${a.status})`);

console.log('\n-- PRODUCTS WHOSE BRAND OR CATEGORY NO LONGER RESOLVES --');
const orphanish = all(`
  SELECT p.name, p.slug,
    CASE WHEN p.brand_id IS NOT NULL AND b.id IS NULL THEN 'brand' END ||
    CASE WHEN p.brand_id IS NOT NULL AND b.id IS NULL AND (p.category_id IS NOT NULL AND c.id IS NULL OR p.subcategory_id IS NOT NULL AND s.id IS NULL) THEN ' + ' END ||
    CASE WHEN p.category_id IS NOT NULL AND c.id IS NULL THEN 'category' END ||
    CASE WHEN p.category_id IS NOT NULL AND c.id IS NULL AND p.subcategory_id IS NOT NULL AND s.id IS NULL THEN ' + ' END ||
    CASE WHEN p.subcategory_id IS NOT NULL AND s.id IS NULL THEN 'subcategory' END AS broken
  FROM products p
  LEFT JOIN brands b ON b.id = p.brand_id
  LEFT JOIN categories c ON c.id = p.category_id
  LEFT JOIN categories s ON s.id = p.subcategory_id
  WHERE (p.brand_id IS NOT NULL AND b.id IS NULL)
     OR (p.category_id IS NOT NULL AND c.id IS NULL)
     OR (p.subcategory_id IS NOT NULL AND s.id IS NULL)
`);
if (orphanish.length === 0) {
  console.log('  none — every non-null brand/category/subcategory reference resolves.');
} else {
  for (const r of orphanish) console.log(`  ${r.name} (${r.slug}) — missing: ${r.broken}`);
}

console.log('\n=== END — paste this whole output back to the ledger. ===');
db.close();
