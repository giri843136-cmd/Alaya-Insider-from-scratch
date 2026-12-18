#!/usr/bin/env node
/**
 * ALY-015 Mojibake title inspection & conservative cleanup CLI.
 *
 * Dry-run by default: lists every product/brand/category title containing U+FFFD
 * from `--db <path>`, proposes ONLY non-invented repairs (marking ambiguous
 * replacements as NEEDS_MANUAL_REVIEW), and writes an RFC-4180 CSV report.
 *
 * `--apply` refuses unless `ALAYA_SNAPSHOT_VERIFIED=1` is set AND creates a
 * verified SQLite backup copy before applying `SAFE_STRIP` rows only.
 */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const REPLACEMENT_CHAR = '\uFFFD';

function argValue(flag) {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && idx + 1 < process.argv.length ? process.argv[idx + 1] : null;
}

function hasFlag(flag) {
  return process.argv.includes(flag);
}

function canonicalPath(p) {
  const resolved = path.resolve(p);
  try {
    return fs.realpathSync(resolved).toLowerCase();
  } catch {
    return resolved.toLowerCase();
  }
}

function csvCell(raw) {
  let s = String(raw ?? '');
  if (/^[\s]*[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Conservatively classify a title containing U+FFFD without inventing words:
 * - Only standalone replacement-char sequences bounded by whitespace or string
 *   edges (e.g. `"Nordic \uFFFD Lamp"`, `"\uFFFD Studio Lamp"`, `"Kettle \uFFFD"`)
 *   are eligible for `SAFE_STRIP`.
 * - Any U+FFFD touching letters/digits on either side (e.g. `"Caf\uFFFD"`,
 *   `"10\uFFFDml"`) could mask accented letters (`e`/`a`/`u`) or symbols
 *   (`°`/`×`), so it is marked `NEEDS_MANUAL_REVIEW` and never auto-edited.
 */
export function classifyTitleRepair(original) {
  if (!original.includes(REPLACEMENT_CHAR)) {
    return { status: 'CLEAN', proposedTitle: original };
  }
  // Check whether every U+FFFD token is isolated by whitespace or string boundaries.
  const adjacentToWordChar = /(?:[^\s\uFFFD]\uFFFD|\uFFFD[^\s\uFFFD])/.test(original);
  if (adjacentToWordChar) {
    return { status: 'NEEDS_MANUAL_REVIEW', proposedTitle: 'NEEDS_MANUAL_REVIEW' };
  }
  const cleaned = original
    .replace(/\uFFFD+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!cleaned) {
    return { status: 'NEEDS_MANUAL_REVIEW', proposedTitle: 'NEEDS_MANUAL_REVIEW' };
  }
  return { status: 'SAFE_STRIP', proposedTitle: cleaned };
}

function collectAffected(db) {
  const queries = [
    { table: 'products', sql: 'SELECT id, slug, name FROM products WHERE deleted_at IS NULL ORDER BY id' },
    { table: 'brands', sql: 'SELECT id, slug, name FROM brands ORDER BY id' },
    { table: 'categories', sql: 'SELECT id, slug, name FROM categories ORDER BY id' },
  ];
  const findings = [];
  for (const q of queries) {
    for (const row of db.prepare(q.sql).iterate()) {
      if (typeof row.name === 'string' && row.name.includes(REPLACEMENT_CHAR)) {
        const decision = classifyTitleRepair(row.name);
        findings.push({
          table: q.table,
          id: row.id,
          slug: row.slug,
          originalTitle: row.name,
          proposedTitle: decision.proposedTitle,
          status: decision.status,
        });
      }
    }
  }
  return findings;
}

function assertNotDefaultLivePath(dbPath) {
  const target = canonicalPath(dbPath);
  const blocked = [
    canonicalPath(path.join(process.cwd(), 'data', 'alaya.db')),
    canonicalPath(path.join(process.cwd(), '..', 'alaya-data', 'alaya.db')),
  ];
  if (blocked.includes(target)) {
    throw new Error(`REFUSED: "${dbPath}" points inside active runtime DB location — work on a verified snapshot copy.`);
  }
}

async function main() {
  const dbArg = argValue('--db');
  if (!dbArg) {
    console.error(
      'Usage: node scripts/cleanup-mojibake-titles.mjs --db <path> [--report <csvPath>] [--apply]',
    );
    process.exit(2);
  }

  const dbPath = path.resolve(dbArg);
  if (!fs.existsSync(dbPath) || !fs.statSync(dbPath).isFile()) {
    console.error(`Database file not found: ${dbPath}`);
    process.exit(2);
  }

  const applyMode = hasFlag('--apply');
  if (applyMode) {
    if (process.env.ALAYA_SNAPSHOT_VERIFIED !== '1') {
      console.error(
        'REFUSED: --apply blocked unless ALAYA_SNAPSHOT_VERIFIED=1 is explicitly set after verifying production snapshot & restore proof.',
      );
      process.exit(2);
    }
    assertNotDefaultLivePath(dbPath);
  }

  const reportPath = path.resolve(
    argValue('--report') || path.join(path.dirname(dbPath), 'mojibake-cleanup-report.csv'),
  );

  // Scan read-only first so dry-run never touches DB bytes.
  const roDb = new Database(dbPath, { readonly: true, fileMustExist: true });
  let findings;
  try {
    findings = collectAffected(roDb);
  } finally {
    roDb.close();
  }

  const header = ['table', 'id', 'slug', 'original_title', 'proposed_title', 'status'];
  const csvLines = [
    header.join(','),
    ...findings.map((f) =>
      [f.table, f.id, f.slug, f.originalTitle, f.proposedTitle, f.status].map(csvCell).join(','),
    ),
  ];
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, `${csvLines.join('\n')}\n`, 'utf8');

  const safeCount = findings.filter((f) => f.status === 'SAFE_STRIP').length;
  const manualCount = findings.filter((f) => f.status === 'NEEDS_MANUAL_REVIEW').length;

  if (!applyMode) {
    console.log(
      JSON.stringify(
        {
          mode: 'dry-run',
          dbPath,
          reportPath,
          totalAffected: findings.length,
          safeStripCount: safeCount,
          needsManualReviewCount: manualCount,
          appliedCount: 0,
        },
        null,
        2,
      ),
    );
    return;
  }

  // Backup BEFORE opening writable connection in --apply mode.
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = `${dbPath}.pre-mojibake-${stamp}.bak`;
  const rwDb = new Database(dbPath, { fileMustExist: true });
  try {
    await rwDb.backup(backupPath);
    const verifyBackup = new Database(backupPath, { readonly: true, fileMustExist: true });
    try {
      const check = verifyBackup.prepare('PRAGMA integrity_check').get();
      if (Object.values(check)[0] !== 'ok') {
        throw new Error(`Backup integrity check failed for ${backupPath}`);
      }
    } finally {
      verifyBackup.close();
    }

    const safeRows = findings.filter((f) => f.status === 'SAFE_STRIP');
    const applyTx = rwDb.transaction((rows) => {
      let updated = 0;
      for (const row of rows) {
        if (!['products', 'brands', 'categories'].includes(row.table)) continue;
        const res = rwDb
          .prepare(`UPDATE ${row.table} SET name = ?, updated_at = datetime('now') WHERE id = ?`)
          .run(row.proposedTitle, row.id);
        updated += res.changes;
      }
      return updated;
    });
    const appliedCount = applyTx(safeRows);

    console.log(
      JSON.stringify(
        {
          mode: 'apply',
          dbPath,
          backupPath,
          reportPath,
          totalAffected: findings.length,
          safeStripCount: safeCount,
          needsManualReviewCount: manualCount,
          appliedCount,
        },
        null,
        2,
      ),
    );
  } finally {
    rwDb.close();
  }
}

main().catch((err) => {
  console.error(err?.message || String(err));
  process.exit(1);
});
