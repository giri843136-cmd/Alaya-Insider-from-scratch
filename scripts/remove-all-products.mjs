#!/usr/bin/env node
/**
 * remove-all-products.mjs — take every product off the storefront, reversibly.
 *
 * OWNER INSTRUCTION (2026-11-19): "all are dummy products just remove them."
 *
 * WHY THIS IS A SOFT DELETE, NOT A DELETE.
 * Two facts about this codebase decide the mechanism:
 *
 *   1. `src/lib/seed-demo.ts` re-seeds the demo catalogue whenever the
 *      products table is EMPTY (`COUNT(*) > 0` guard). Destroying every row
 *      therefore does not leave an empty site — the next boot puts the demo
 *      products straight back. A hard purge can only ever be a no-op here.
 *   2. The admin DELETE handler (`/api/admin/products/[id]`) already defines
 *      "removed" for this site: `deleted_at = now(), status = 'archived'` —
 *      hidden from every public query (78 of them filter `deleted_at IS NULL`),
 *      restorable from the recycle bin for 90 days.
 *
 * So this script applies exactly that state, in one transaction, to every
 * product that is still live. Rows stay on disk, which is also what keeps the
 * seed guard from firing.
 *
 * SAFETY
 *   - Default run is a REPORT. It writes nothing.
 *   - `--apply` writes a full-row JSON backup FIRST (data/product-removal-backups/),
 *     re-reads it, and refuses to continue unless the row count matches.
 *   - `--undo` (or `--undo <file>`) replays the newest backup: the products
 *     this script archived are un-archived. Rows edited since keep their edits.
 *   - It never deletes a row, never purges, never touches seeds, articles or
 *     affiliate links. It reports which collections/comparisons lose their
 *     products, and only changes them with `--cascade` (see below).
 *
 * `--cascade` (optional). A collection left with zero products renders its
 * pinned empty state ("No products in this collection yet"); a comparison left
 * with fewer than two live members renders title-only (also pinned, and P8
 * keeps it out of the sitemap). Both are honest but thin, so `--cascade`
 * hides them from navigation the site's own way: `collections.is_active = 0`,
 * `comparisons.status = 'draft'`. Nothing is deleted; both are one UPDATE away
 * from coming back.
 *
 * USAGE
 *   node scripts/remove-all-products.mjs                  # report only
 *   node scripts/remove-all-products.mjs --apply           # archive all products
 *   node scripts/remove-all-products.mjs --apply --cascade # + hide emptied collections/comparisons
 *   node scripts/remove-all-products.mjs --undo            # restore newest backup
 *
 * DATABASE: $DATABASE_PATH, else ./data/alaya.db (the app's own default).
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import Database from 'better-sqlite3';

const ARGS = process.argv.slice(2);
const APPLY = ARGS.includes('--apply');
const UNDO = ARGS.includes('--undo');
const CASCADE = ARGS.includes('--cascade');
const UNDO_FILE = (() => {
  const i = ARGS.indexOf('--undo');
  if (i === -1) return null;
  const next = ARGS[i + 1];
  return next && !next.startsWith('--') ? next : null;
})();

const DB_PATH = path.resolve(process.cwd(), process.env.DATABASE_PATH || './data/alaya.db');
const BACKUP_DIR = path.resolve(process.cwd(), 'data/product-removal-backups');

if (ARGS.includes('--help') || ARGS.includes('-h')) {
  console.log(`remove-all-products.mjs — take every product off the storefront, reversibly.

  (no flag)               report what a removal would do; writes nothing
  --apply                 back up every row, then archive all products
  --cascade               also hide collections / comparisons left with no products
  --undo [file]           restore from the newest backup (or the given one)

Database: $DATABASE_PATH, else ./data/alaya.db`);
  process.exit(0);
}

if (!fs.existsSync(DB_PATH)) {
  console.error(`No database at ${DB_PATH}.`);
  console.error('Set DATABASE_PATH (the app defaults to ./data/alaya.db) and run again.');
  process.exit(1);
}

const db = new Database(DB_PATH);
db.pragma('foreign_keys = ON');

// An empty file (or a DB the app has never booted against) opens fine and then
// fails on the first query — say so in words instead of a SQLite stack.
const hasProducts = db
  .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'products'`)
  .get();
if (!hasProducts) {
  console.error(`${DB_PATH} has no products table.`);
  console.error('That database has never been initialised by the app — start it once, or point');
  console.error('DATABASE_PATH at the real data/alaya.db.');
  db.close();
  process.exit(1);
}
const uuid = () => crypto.randomUUID();

// ── UNDO ────────────────────────────────────────────────────────────────────
function newestBackup() {
  if (!fs.existsSync(BACKUP_DIR)) return null;
  const files = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.json') && !f.endsWith('.undone.json'))
    .map((f) => ({ f, t: fs.statSync(path.join(BACKUP_DIR, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  return files.length ? path.join(BACKUP_DIR, files[0].f) : null;
}

if (UNDO) {
  const file = UNDO_FILE ? path.resolve(process.cwd(), UNDO_FILE) : newestBackup();
  if (!file || !fs.existsSync(file)) {
    console.error('No backup to undo from. Pass a path: --undo data/product-removal-backups/<file>.json');
    process.exit(1);
  }
  const payload = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rows = payload.products || [];
  const restore = db.prepare(
    `UPDATE products SET deleted_at = ?, status = ?, updated_at = datetime('now') WHERE id = ?`
  );
  let restored = 0;
  const tx = db.transaction(() => {
    for (const r of rows) restored += restore.run(r.deleted_at ?? null, r.status ?? 'published', r.id).changes;
  });
  tx();
  console.log(`Undo from ${path.relative(process.cwd(), file)}`);
  console.log(`  backup rows : ${rows.length}`);
  console.log(`  restored    : ${restored}`);
  console.log('  Rows that no longer exist were skipped — nothing was re-created.');

  if (payload.cascade) {
    const restoreCollection = db.prepare(
      `UPDATE collections SET is_active = 1, updated_at = datetime('now') WHERE id = ?`
    );
    const restoreComparison = db.prepare(
      `UPDATE comparisons SET status = 'published', updated_at = datetime('now') WHERE id = ?`
    );
    const c1 = payload.cascade.collections || [];
    const c2 = payload.cascade.comparisons || [];
    const tx2 = db.transaction(() => {
      for (const id of c1) restoreCollection.run(id);
      for (const id of c2) restoreComparison.run(id);
    });
    tx2();
    console.log(`  collections reactivated: ${c1.length} · comparisons republished: ${c2.length}`);
  }
  // A consumed backup is renamed, never deleted: `--undo` again walks back to
  // the next-newest one instead of replaying this one forever.
  if (!UNDO_FILE) fs.renameSync(file, file.replace(/\.json$/, '.undone.json'));
  db.close();
  process.exit(0);
}

// ── REPORT / APPLY ──────────────────────────────────────────────────────────
const live = db.prepare(`SELECT * FROM products WHERE deleted_at IS NULL`).all();
const archivedAlready = db
  .prepare(`SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NOT NULL`)
  .get().n;

console.log(`Database : ${DB_PATH}`);
console.log(`Live     : ${live.length} products`);
console.log(`Archived : ${archivedAlready} products (already off the storefront)`);

if (live.length) {
  const byDept = db
    .prepare(
      `SELECT COALESCE(c.name, '(no category)') AS dept, COUNT(*) AS n
         FROM products p LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.deleted_at IS NULL
        GROUP BY dept ORDER BY n DESC`
    )
    .all();
  console.log('\nLive products by department:');
  for (const r of byDept) console.log(`  ${String(r.n).padStart(3)}  ${r.dept}`);
}

// ── DEPENDENTS (what a removal would thin out) ──────────────────────────────
// Scanned from the LIVE rows, so the same function reports the "before" picture
// and decides the "after" one: it is called again once the archive has landed,
// which is the only moment the cascade decision can be correct.
function scanDependents() {
  const liveIn = db.prepare(
    `SELECT COUNT(*) AS n FROM collection_products cp
       JOIN products p ON p.id = cp.product_id
      WHERE cp.collection_id = ? AND p.deleted_at IS NULL`
  );
  const collections = db
    .prepare(`SELECT id, name, slug, is_active FROM collections ORDER BY name`)
    .all()
    .map((c) => ({ ...c, liveN: liveIn.get(c.id).n }));

  const comparisons = db
    .prepare(`SELECT id, title, slug, product_ids, status FROM comparisons ORDER BY title`)
    .all()
    .map((r) => {
      let ids = [];
      try {
        ids = JSON.parse(r.product_ids || '[]');
      } catch {
        ids = [];
      }
      const list = Array.isArray(ids) ? ids : [];
      const liveN = list.length
        ? db
            .prepare(
              `SELECT COUNT(*) AS n FROM products
                WHERE id IN (${list.map(() => '?').join(',')})
                  AND status = 'published' AND deleted_at IS NULL`
            )
            .get(...list).n
        : 0;
      return { ...r, total: list.length, liveN };
    });

  return {
    collections,
    comparisons,
    thinningCollections: collections.filter((c) => c.liveN === 0),
    thinningComparisons: comparisons.filter((c) => c.liveN < 2 && c.total > 0),
  };
}

let deps = scanDependents();

if (deps.collections.length) {
  console.log('\nCollections:');
  for (const c of deps.collections) {
    console.log(
      `  ${c.name} — ${c.liveN} live product(s)${c.liveN === 0 ? ' → pinned empty state' : ''}` +
        `${c.is_active ? '' : ' (already inactive)'}`
    );
  }
}
if (deps.comparisons.length) {
  console.log('\nComparisons:');
  for (const c of deps.comparisons) {
    console.log(
      `  ${c.title} — ${c.liveN} of ${c.total} member(s) live${c.liveN < 2 ? ' → title-only (out of sitemap)' : ''}`
    );
  }
}

if (!APPLY) {
  console.log('\nREPORT ONLY — nothing written.');
  if (live.length) {
    console.log(`Run with --apply to archive these ${live.length} products (reversible via --undo).`);
    if (deps.thinningCollections.length || deps.thinningComparisons.length) {
      console.log('Add --cascade to also hide the collections/comparisons left with no products.');
    }
  } else {
    console.log('No live products left to archive.');
    if ((deps.thinningCollections.length || deps.thinningComparisons.length) && !CASCADE) {
      console.log('Add --apply --cascade to hide the emptied collections/comparisons.');
    }
  }
  db.close();
  process.exit(0);
}

// ── BACKUP FIRST ────────────────────────────────────────────────────────────
let backupFile = null;
if (live.length) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  backupFile = path.join(BACKUP_DIR, `products-${stamp}.json`);
  const payload = {
    takenAt: new Date().toISOString(),
    database: DB_PATH,
    reason: 'owner: all products are dummy — remove from storefront',
    mechanism: "deleted_at = now(), status = 'archived' (site soft delete / recycle bin)",
    count: live.length,
    products: live,
    cascade: null,
  };
  fs.writeFileSync(backupFile, JSON.stringify(payload, null, 1));

  const written = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
  if (written.count !== live.length || written.products.length !== live.length) {
    console.error('Backup verification failed — nothing was changed.');
    process.exit(1);
  }
  console.log(`\nBackup   : ${path.relative(process.cwd(), backupFile)} (${live.length} rows, verified by re-read)`);
}

// ── ARCHIVE ─────────────────────────────────────────────────────────────────
let archived = 0;
const cascadeIds = { collections: [], comparisons: [] };

if (live.length) {
  const archiveOne = db.prepare(
    `UPDATE products
        SET deleted_at = datetime('now'),
            status = 'archived',
            is_featured = 0, is_trending = 0, is_editors_pick = 0,
            updated_at = datetime('now')
      WHERE id = ? AND deleted_at IS NULL`
  );
  const log = db.prepare(
    `INSERT INTO activity_logs (id, user_id, action, entity_type, entity_id, details)
     VALUES (?, NULL, 'deleted', 'product', ?, ?)`
  );
  const tx = db.transaction(() => {
    for (const p of live) {
      archived += archiveOne.run(p.id).changes;
      log.run(uuid(), p.id, `Bulk removal (dummy catalogue): "${p.name}" archived from the storefront`);
    }
  });
  tx();
  console.log(`Archived : ${archived} products`);
}

if (CASCADE) {
  deps = scanDependents(); // AFTER the archive: the only correct moment
  const hideCollection = db.prepare(
    `UPDATE collections SET is_active = 0, updated_at = datetime('now') WHERE id = ? AND is_active = 1`
  );
  const draftComparison = db.prepare(
    `UPDATE comparisons SET status = 'draft', updated_at = datetime('now') WHERE id = ? AND status != 'draft'`
  );
  const tx = db.transaction(() => {
    for (const c of deps.thinningCollections) if (hideCollection.run(c.id).changes) cascadeIds.collections.push(c.id);
    for (const c of deps.thinningComparisons) if (draftComparison.run(c.id).changes) cascadeIds.comparisons.push(c.id);
  });
  tx();
  console.log(
    `Cascaded : ${cascadeIds.collections.length} collection(s) deactivated · ${cascadeIds.comparisons.length} comparison(s) drafted`
  );
  if (backupFile) {
    const payload = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
    payload.cascade = cascadeIds;
    fs.writeFileSync(backupFile, JSON.stringify(payload, null, 1));
  } else if (cascadeIds.collections.length || cascadeIds.comparisons.length) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(BACKUP_DIR, `cascade-${stamp}.json`);
    fs.writeFileSync(
      file,
      JSON.stringify({ takenAt: new Date().toISOString(), products: [], cascade: cascadeIds }, null, 1)
    );
    console.log(`Backup   : ${path.relative(process.cwd(), file)} (cascade ids only)`);
  }
}

// ── SUMMARY ─────────────────────────────────────────────────────────────────
const remaining = db.prepare(`SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NULL`).get().n;
const total = db.prepare(`SELECT COUNT(*) AS n FROM products`).get().n;
const articleRefs = db
  .prepare(
    `SELECT COUNT(*) AS n FROM articles
      WHERE status = 'published' AND deleted_at IS NULL
        AND related_products IS NOT NULL AND related_products NOT IN ('', '[]')`
  )
  .get().n;

console.log(`\nLive now : ${remaining}`);
console.log(`Rows kept: ${total} — the seed guard (COUNT(*) > 0) will NOT re-seed demo products.`);
if (articleRefs) {
  console.log(
    `Note     : ${articleRefs} published article(s) reference products. Their product blocks now render nothing; article text is untouched.`
  );
}
console.log('\nUndo any time: node scripts/remove-all-products.mjs --undo');
// Fold the WAL back into the main file: a copied data/alaya.db must carry the
// removal with it (a bare copy without the -wal sidecar would look untouched).
db.pragma('wal_checkpoint(TRUNCATE)');
db.close();
