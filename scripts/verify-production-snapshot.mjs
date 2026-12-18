#!/usr/bin/env node
/**
 * Read-only production snapshot verifier for ALAYA INSIDER (ALY-001 / ALY-013).
 *
 * Usage:
 *   node scripts/verify-production-snapshot.mjs --dir <snapshot-dir> [--db <file>] [--manifest <file>]
 *
 * Guarantees:
 *   - Strictly read-only (opens SQLite with `{ readonly: true, fileMustExist: true }`).
 *   - Refuses to run against the active app DATABASE_PATH or live `./data/alaya.db`
 *     / `../alaya-data/alaya.db`.
 *   - Never creates schemas, never mutates rows, and prints IDs only (no title dumps)
 *     for U+FFFD matches.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const REPLACEMENT_CHAR = '\uFFFD';

function argValue(flag) {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && idx + 1 < process.argv.length ? process.argv[idx + 1] : null;
}

function canonicalPath(p) {
  const resolved = path.resolve(p);
  try {
    return fs.realpathSync(resolved).toLowerCase();
  } catch {
    return resolved.toLowerCase();
  }
}

function sha256File(filePath) {
  return createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function findManifest(snapshotDir, explicitManifest) {
  if (explicitManifest) {
    const abs = path.isAbsolute(explicitManifest)
      ? explicitManifest
      : path.join(snapshotDir, explicitManifest);
    if (!fs.existsSync(abs)) {
      throw new Error(`Manifest file not found: ${abs}`);
    }
    return abs;
  }
  for (const name of ['SHA256SUMS', 'sha256sums.txt', 'manifest.sha256', 'manifest.json']) {
    const candidate = path.join(snapshotDir, name);
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

function verifyManifest(snapshotDir, manifestPath) {
  const raw = fs.readFileSync(manifestPath, 'utf8').trim();
  const entries = [];
  if (manifestPath.endsWith('.json')) {
    const parsed = JSON.parse(raw);
    if (parsed?.format === 1 && Array.isArray(parsed?.parts) && !Array.isArray(parsed?.files)) {
      return { manifestPath, checked: 0, ok: true, offsiteBackupManifest: true, failures: [] };
    }
    if (Array.isArray(parsed?.files)) {
      for (const f of parsed.files) {
        const rel = f.path ?? f.p;
        const hash = f.sha256 ?? f.h;
        if (rel && hash) entries.push({ rel, hash: String(hash).toLowerCase() });
      }
    } else if (parsed && typeof parsed === 'object') {
      for (const [rel, val] of Object.entries(parsed)) {
        if (typeof val === 'string' && /^[0-9a-f]{64}$/i.test(val)) {
          entries.push({ rel, hash: val.toLowerCase() });
        }
      }
    }
  } else {
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const m = trimmed.match(/^([0-9a-fA-F]{64})\s+[* ]?(.+)$/);
      if (!m) {
        throw new Error(`Malformed SHA-256 manifest line: ${trimmed}`);
      }
      entries.push({ hash: m[1].toLowerCase(), rel: m[2].trim() });
    }
  }

  if (entries.length === 0) {
    throw new Error(`Manifest ${manifestPath} contained zero verifiable entries`);
  }

  const failures = [];
  for (const entry of entries) {
    const cleanRel = entry.rel.replace(/^\.\//, '');
    const target = path.resolve(snapshotDir, cleanRel);
    const snapNorm = canonicalPath(snapshotDir);
    const targetNorm = canonicalPath(target);
    if (targetNorm !== snapNorm && !targetNorm.startsWith(snapNorm + path.sep)) {
      throw new Error(`Unsafe manifest path outside snapshot directory: ${entry.rel}`);
    }
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      failures.push(`${cleanRel}: missing`);
      continue;
    }
    const actual = sha256File(target);
    if (actual !== entry.hash) {
      failures.push(`${cleanRel}: sha256 mismatch (expected ${entry.hash.slice(0, 12)}, got ${actual.slice(0, 12)})`);
    }
  }

  return {
    manifestPath,
    checked: entries.length,
    ok: failures.length === 0,
    failures,
  };
}

function findSnapshotDb(snapshotDir, explicitDb) {
  if (explicitDb) {
    return path.isAbsolute(explicitDb) ? explicitDb : path.join(snapshotDir, explicitDb);
  }
  for (const candidate of ['alaya.db', 'db.sqlite', 'database.db']) {
    const abs = path.join(snapshotDir, candidate);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return abs;
  }
  const dbFiles = fs
    .readdirSync(snapshotDir)
    .filter((f) => /\.(db|sqlite|sqlite3)$/i.test(f))
    .map((f) => path.join(snapshotDir, f))
    .filter((p) => fs.statSync(p).isFile());
  if (dbFiles.length === 1) return dbFiles[0];
  if (dbFiles.length > 1) {
    throw new Error(`Multiple SQLite files found in ${snapshotDir}; specify --db explicitly`);
  }
  throw new Error(`No SQLite database file found in snapshot directory: ${snapshotDir}`);
}

function assertNotLiveDatabase(dbPath) {
  const target = canonicalPath(dbPath);
  const blocked = [
    process.env.DATABASE_PATH ? canonicalPath(process.env.DATABASE_PATH) : null,
    canonicalPath(path.join(process.cwd(), 'data', 'alaya.db')),
    canonicalPath(path.join(process.cwd(), '..', 'alaya-data', 'alaya.db')),
  ].filter(Boolean);

  if (blocked.includes(target)) {
    throw new Error(
      `REFUSED: "${dbPath}" resolves to an active app DATABASE_PATH/live directory. Pass an offline snapshot directory copy only.`,
    );
  }
}

function scanReplacementIds(db, sql) {
  const ids = [];
  for (const row of db.prepare(sql).iterate()) {
    if (typeof row.title === 'string' && row.title.includes(REPLACEMENT_CHAR)) {
      ids.push(row.id);
    }
  }
  return { count: ids.length, ids };
}

function main() {
  const dirArg = argValue('--dir');
  if (!dirArg) {
    console.error(
      'Usage: node scripts/verify-production-snapshot.mjs --dir <snapshot-dir> [--db <file>] [--manifest <file>]',
    );
    process.exit(2);
  }

  const snapshotDir = path.resolve(dirArg);
  if (!fs.existsSync(snapshotDir) || !fs.statSync(snapshotDir).isDirectory()) {
    console.error(`Snapshot directory does not exist: ${snapshotDir}`);
    process.exit(2);
  }

  const dbPath = findSnapshotDb(snapshotDir, argValue('--db'));
  assertNotLiveDatabase(dbPath);

  const manifestPath = findManifest(snapshotDir, argValue('--manifest'));
  const manifestResult = manifestPath ? verifyManifest(snapshotDir, manifestPath) : null;
  if (manifestResult && !manifestResult.ok) {
    console.error(JSON.stringify({ ok: false, stage: 'manifest', manifest: manifestResult }, null, 2));
    process.exit(1);
  }

  let db;
  try {
    db = new Database(dbPath, { readonly: true, fileMustExist: true });
    const integrityRows = db.prepare('PRAGMA integrity_check').all();
    const integrityValues = integrityRows.map((r) => Object.values(r)[0]);
    if (integrityValues.length !== 1 || integrityValues[0] !== 'ok') {
      console.error(
        JSON.stringify(
          { ok: false, stage: 'integrity_check', dbPath, integrity: integrityValues },
          null,
          2,
        ),
      );
      process.exit(1);
    }

    const tables = new Set(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map((r) => r.name),
    );
    const required = ['products', 'categories', 'brands', 'collections', 'collection_products'];
    const missingTables = required.filter((t) => !tables.has(t));
    if (missingTables.length > 0) {
      console.error(
        JSON.stringify(
          { ok: false, stage: 'schema', dbPath, error: 'Database missing required catalogue tables', missingTables },
          null,
          2,
        ),
      );
      process.exit(1);
    }

    const productsByStatus = {};
    for (const row of db
      .prepare('SELECT status, COUNT(*) AS count FROM products WHERE deleted_at IS NULL GROUP BY status ORDER BY status')
      .all()) {
      productsByStatus[row.status ?? 'unknown'] = row.count;
    }
    const softDeletedProducts = db
      .prepare('SELECT COUNT(*) AS count FROM products WHERE deleted_at IS NOT NULL')
      .get().count;
    const totalAliveProducts = Object.values(productsByStatus).reduce((sum, n) => sum + n, 0);
    if (totalAliveProducts === 0 && softDeletedProducts === 0) {
      console.error(
        JSON.stringify(
          { ok: false, stage: 'catalogue', dbPath, error: 'Snapshot contains 0 products (empty database)' },
          null,
          2,
        ),
      );
      process.exit(1);
    }

    const categoriesCount = db.prepare('SELECT COUNT(*) AS count FROM categories').get().count;
    const brandsCount = db.prepare('SELECT COUNT(*) AS count FROM brands').get().count;
    const collections = db
      .prepare(
        `SELECT c.id, c.slug, c.is_active,
                COUNT(cp.product_id) AS linked_products,
                COUNT(CASE WHEN p.status = 'published' AND p.deleted_at IS NULL THEN 1 END) AS published_products
         FROM collections c
         LEFT JOIN collection_products cp ON cp.collection_id = c.id
         LEFT JOIN products p ON p.id = cp.product_id
         GROUP BY c.id, c.slug, c.is_active
         ORDER BY c.slug`,
      )
      .all();

    const affiliateLinksCount = tables.has('affiliate_links')
      ? db.prepare('SELECT COUNT(*) AS count FROM affiliate_links').get().count
      : 0;
    const affiliateClicksCount = tables.has('affiliate_clicks')
      ? db.prepare('SELECT COUNT(*) AS count FROM affiliate_clicks').get().count
      : 0;

    const duplicateProductSlugs = db
      .prepare(
        `SELECT LOWER(TRIM(slug)) AS slug_key, COUNT(*) AS count, GROUP_CONCAT(id) AS ids
         FROM products WHERE deleted_at IS NULL
         GROUP BY LOWER(TRIM(slug)) HAVING COUNT(*) > 1`,
      )
      .all();
    const duplicateCategorySlugs = db
      .prepare(
        `SELECT LOWER(TRIM(slug)) AS slug_key, COUNT(*) AS count, GROUP_CONCAT(id) AS ids
         FROM categories
         GROUP BY LOWER(TRIM(slug)) HAVING COUNT(*) > 1`,
      )
      .all();
    const duplicateCollectionSlugs = db
      .prepare(
        `SELECT LOWER(TRIM(slug)) AS slug_key, COUNT(*) AS count, GROUP_CONCAT(id) AS ids
         FROM collections
         GROUP BY LOWER(TRIM(slug)) HAVING COUNT(*) > 1`,
      )
      .all();

    const replacementCharTitles = {
      products: scanReplacementIds(db, 'SELECT id, name AS title FROM products WHERE deleted_at IS NULL'),
      brands: scanReplacementIds(db, 'SELECT id, name AS title FROM brands'),
      categories: scanReplacementIds(db, 'SELECT id, name AS title FROM categories'),
    };

    const report = {
      ok: true,
      readOnly: true,
      snapshotDir,
      dbPath,
      manifest: manifestResult ?? { present: false },
      integrityCheck: 'ok',
      counts: {
        productsTotalAlive: totalAliveProducts,
        productsByStatus,
        softDeletedProducts,
        categories: categoriesCount,
        brands: brandsCount,
        collectionsCount: collections.length,
        collections,
        affiliate_links: affiliateLinksCount,
        affiliate_clicks: affiliateClicksCount,
      },
      duplicateSlugs: {
        products: duplicateProductSlugs,
        categories: duplicateCategorySlugs,
        collections: duplicateCollectionSlugs,
      },
      replacementCharTitles,
    };

    console.log(JSON.stringify(report, null, 2));
  } catch (err) {
    console.error(
      JSON.stringify(
        { ok: false, stage: 'read', dbPath, error: err?.message || String(err) },
        null,
        2,
      ),
    );
    process.exit(1);
  } finally {
    db?.close();
  }
}

main();
