import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-200k-bench-'));
const dbPath = path.join(tmpDir, 'stress-200k.db');
process.env.DATABASE_PATH = dbPath;
process.env.AUTH_SECRET = 'stress-200k-secret-0123456789abcdef';
process.env.ADMIN_SEED_PASSWORD = 'StressPassword123!';
process.env.IMPORT_MEM_BUDGET_MIB = '1024';

import { initializeDatabase, seedRoles, seedAdmin } from '@/lib/schema';
import { closeDb } from '@/lib/db';
import { parseImportCsv } from '@/lib/product-import';
import { buildIdentityMaps, applyRowLoop, safeChunkSize, type RowOutcome } from '@/lib/import-apply';

const TOTAL_VALID_TARGET = 200_000;
const UPLOAD_SIZE = 50_000; // 4 uploads x 50,000 = 200,000 rows, sliced per transaction
const SLICE_SIZE = 5_000;

function buildCsvChunk(startIdx: number, count: number, includeIntentionalErrors = false): string {
  const lines = ['name,category,brand,asin,status'];
  for (let i = 0; i < count; i++) {
    const n = startIdx + i;
    const asin = `B0${String(n).padStart(8, '0')}`;
    lines.push(`Stress Item ${n},Electronics,Stress Brand,${asin},draft`);
  }
  if (includeIntentionalErrors) {
    lines.push(`Bad Category Row,DoesNotExistCategory,Stress Brand,B9ERR00001,draft`);
    lines.push(`No Link Row,Electronics,Stress Brand,,draft`);
  }
  return lines.join('\n') + '\n';
}

function mb(bytes: number) {
  return +(bytes / (1024 * 1024)).toFixed(1);
}

async function run() {
  const t0 = Date.now();
  initializeDatabase();
  seedRoles();
  seedAdmin();

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');

  const admin = db.prepare(`SELECT id FROM users WHERE username = 'admin'`).get() as { id: string };
  if (!db.prepare(`SELECT id FROM categories WHERE slug = 'electronics' LIMIT 1`).get()) {
    db.prepare(`INSERT INTO categories (id, name, slug) VALUES ('cat-elec', 'Electronics', 'electronics')`).run();
  }
  db.prepare(`INSERT OR IGNORE INTO brands (id, name, slug) VALUES ('brand-stress', 'Stress Brand', 'stress-brand')`).run();

  const rssStart = mb(process.memoryUsage().rss);
  let peakRss = rssStart;
  let totalInserted = 0;
  let totalFailed = 0;
  let totalSlices = 0;

  for (let offset = 0; offset < TOTAL_VALID_TARGET; offset += UPLOAD_SIZE) {
    const csv = buildCsvChunk(offset, UPLOAD_SIZE, offset === 0);
    const parsed = parseImportCsv(csv);
    const identity = buildIdentityMaps(db);
    for (let s = 0; s < parsed.rows.length; s += SLICE_SIZE) {
      const slice = parsed.rows.slice(s, s + SLICE_SIZE);
      const results: RowOutcome[] = [];
      db.transaction(() => {
        applyRowLoop(db, slice, admin.id, identity, results);
      })();
      totalSlices++;
      totalInserted += results.filter((r) => r.ok && !r.updated).length;
      totalFailed += results.filter((r) => !r.ok).length;
      const rssNow = mb(process.memoryUsage().rss);
      if (rssNow > peakRss) peakRss = rssNow;
    }
    console.log(`[200k-bench] uploaded=${Math.min(offset + UPLOAD_SIZE, TOTAL_VALID_TARGET)}/${TOTAL_VALID_TARGET} elapsedMs=${Date.now() - t0} rssMiB=${mb(process.memoryUsage().rss)}`);
  }
  const importMs = Date.now() - t0;

  // Idempotent retry test on a 5,000-row slice (simulating ?resumeFrom= retry of already-landed slice)
  const tRetry = Date.now();
  const retryParsed = parseImportCsv(buildCsvChunk(0, SLICE_SIZE, false));
  console.log(`[200k-bench] retryParsed=${Date.now() - tRetry}ms rows=${retryParsed.rows.length}`);
  const tMap = Date.now();
  const retryIdentity = buildIdentityMaps(db);
  console.log(`[200k-bench] retryIdentity=${Date.now() - tMap}ms aliveIn=${retryIdentity.aliveByIndiaAsin.size} rssMiB=${mb(process.memoryUsage().rss)}`);
  const retryResults: RowOutcome[] = [];
  let retryUpdated = 0;
  const tLoop = Date.now();
  db.transaction(() => {
    retryUpdated = applyRowLoop(db, retryParsed.rows, admin.id, retryIdentity, retryResults);
  })();
  const retryMs = Date.now() - tRetry;
  console.log(`[200k-bench] retryDone loopMs=${Date.now() - tLoop} retryMs=${retryMs} retryUpdated=${retryUpdated} rssMiB=${mb(process.memoryUsage().rss)}`);

  const dbCountAfterRetry = (db.prepare(`SELECT COUNT(*) AS n FROM products`).get() as { n: number }).n;

  // Streaming CSV Export measurement across 200,000 rows using stmt.iterate()
  const tExp = Date.now();
  const preExportRss = mb(process.memoryUsage().rss);
  let exportedRows = 0;
  let exportedBytes = 0;
  const stmt = db.prepare(`SELECT name, slug, sku, status, click_count FROM products WHERE deleted_at IS NULL`);
  for (const row of stmt.iterate() as IterableIterator<Record<string, unknown>>) {
    const line = `${row.name},${row.slug},${row.sku},${row.status},${row.click_count}\n`;
    exportedBytes += Buffer.byteLength(line);
    exportedRows++;
  }
  const exportMs = Date.now() - tExp;
  const postExportRss = mb(process.memoryUsage().rss);
  const safeChunkAt200k = safeChunkSize(dbCountAfterRetry, 1024, postExportRss);

  db.close();
  closeDb();
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}

  console.log(JSON.stringify({
    totalValidTarget: TOTAL_VALID_TARGET,
    totalSlices,
    totalInserted,
    intentionalErrorRowsFailed: totalFailed,
    importMs,
    retryChunkRows: SLICE_SIZE,
    retryUpdated,
    retryCreatedDuplicates: retryResults.filter((r) => r.ok && !r.updated).length,
    retryMs,
    dbCountAfterRetry,
    exportedRows,
    exportedMiB: mb(exportedBytes),
    exportMs,
    rssStartMiB: rssStart,
    peakImportRssMiB: peakRss,
    preExportRssMiB: preExportRss,
    postExportRssMiB: postExportRss,
    safeChunkAt200k_1GiB: safeChunkAt200k,
  }, null, 2));
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
