import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { parseImportCsv, columnReport, applyColumnMapping } from '@/lib/product-import';
import { buildIdentityMaps, applyRowLoop, summarizePreview, memoryBudgetMiB, estimateImportMiB, findCategoryId, type RowOutcome } from '@/lib/import-apply';

/**
 * Canonical product import entry point. The admin-namespaced route
 * (/api/admin/products/import) re-exports this POST verbatim — one
 * implementation, two gated entry points. The public route stays auth-gated.
 *
 * MODES (UNIT B, owner 2026-09-25 — the owner must see what WILL happen
 * before anything happens):
 *   default     — applies the CSV in ONE transaction. Contract unchanged:
 *                 same outcomes, same response shape as before the core was
 *                 extracted into src/lib/import-apply.ts (git owns history).
 *   ?preview=1  — writes NOTHING: the SAME decision core runs inside a
 *                 transaction that always rolls back; the rollback is PROVEN
 *                 (row counts before == after) or the route refuses with 500
 *                 rather than lie; the response carries the per-row outcomes
 *                 plus the counts summary (would-insert / would-update /
 *                 refused-archived / refused-duplicate-asin / title-ambiguity
 *                 / unknown-category / unknown-brand / malformed-row) with
 *                 the row numbers behind each.
 *
 * Ceilings (UNIT 1, enforced here): 2 MB per submission, 5000 rows.
 * P4 rulings live in the shared core: unknown category/brand REFUSED (never
 * auto-created); commercial fields are never invented (NULL stays NULL);
 * ASIN is the stable external key (alive match updates in place, archived
 * match refused, same-ASIN-in-file refused on both rows); the title fallback
 * is a named refusal, never a silent re-suffix.
 */
export async function POST(req: NextRequest) {
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    await ensureDbReady();

    // UNIT 1: the picker submits multipart/form-data (file field "file");
    // JSON {csv} remains accepted for API callers. The body is always read
    // as text — UTF-8, BOM stripped inside the parser.
    const contentType = req.headers.get('content-type') || '';
    let csv = '';
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const f = form.get('file');
      if (!(f instanceof File)) {
        return NextResponse.json({ error: 'Attach a .csv file in the "file" field' }, { status: 400 });
      }
      csv = await f.text();
    } else {
      const body = await req.json();
      csv = typeof body?.csv === 'string' ? body.csv : '';
    }
    if (!csv.trim()) {
      return NextResponse.json({ error: 'csv is required' }, { status: 400 });
    }

    // ── UNIT E: the file-SHAPE contract, before any row parsing. ──
    const url = new URL(req.url);
    const preview = url.searchParams.get('preview') === '1' || url.searchParams.get('preview') === 'true';
    const defaultCategory = url.searchParams.get('defaultCategory') || undefined;
    const nameColumn = url.searchParams.get('nameColumn') || undefined;
    let nameMapping: { name: string; confirmed: boolean } | undefined;

    // Pre-parse mapping (title → name). Preview PROPOSES the mapping (and
    // computes with it) without confirmation; apply requires the explicit
    // nameColumn param as the operator's confirmation.
    const firstLine = csv.replace(/^\uFEFF/, '').split(/\r?\n/).find((l) => l.trim()) || '';
    const headerCells = firstLine.split(',').map((h) => h.trim().toLowerCase());
    if (!headerCells.includes('name') && headerCells.includes('title')) {
      if (preview) {
        const mapped = applyColumnMapping(csv, { nameColumn: 'title' });
        csv = mapped.csv;
        nameMapping = { name: 'title', confirmed: false };
      } else if (!nameColumn) {
        return NextResponse.json(
          { error: 'File refused: a "title" column was detected but no "name" column. If title is the product name, re-submit with nameColumn=title to confirm the mapping. Nothing was parsed or written.' },
          { status: 422 },
        );
      }
    }
    if (nameColumn) {
      const mapped = applyColumnMapping(csv, { nameColumn });
      csv = mapped.csv;
      nameMapping = { name: nameColumn, confirmed: true };
    }

    // The ONE-LINE pre-parse column check (missing required columns are
    // refused here — never as 5,000 identical row errors). A missing
    // "category" is exempt when defaultCategory covers it: the default IS
    // the remedy, and the rows will carry the visible defaulted warning.
    const mappedHeader = csv.replace(/^\uFEFF/, '').split(/\r?\n/).find((l) => l.trim()) || '';
    const report = columnReport(mappedHeader.split(',').map((h) => h.trim().toLowerCase()), nameColumn);
    if (!report.ok) {
      const covered = report.missingRequired.filter(
        (c) => !(c === 'category' && defaultCategory),
      );
      if (covered.length > 0) {
        return NextResponse.json(
          { error: report.error, columnReport: { missingRequired: report.missingRequired, detected: report.detected } },
          { status: 422 },
        );
      }
    }

    // defaultCategory: explicitly named, MUST exist (never auto-created).
    // Applied to rows after parsing; visible in every outcome.
    if (defaultCategory) {
      const checkDb = getDb();
      const exists = findCategoryId(checkDb, defaultCategory);
      if (!exists) {
        return NextResponse.json(
          { error: `defaultCategory "${defaultCategory}" does not exist — create it in the admin first (the importer never auto-creates categories). Nothing was parsed or written.` },
          { status: 422 },
        );
      }
    }

    // UNIT 1 ceilings, enforced server-side (the client picker enforces the
    // same): oversized input is a named error, never a truncated import.
    const BYTE_CEILING = 2 * 1024 * 1024;
    const ROW_CEILING = 5000;
    if (Buffer.byteLength(csv, 'utf8') > BYTE_CEILING) {
      return NextResponse.json(
        { error: `CSV exceeds the 2 MB per-submission limit — split the file (chunked import: ${Math.ceil(Buffer.byteLength(csv, 'utf8') / BYTE_CEILING)} parts of ≤2 MB each)` },
        { status: 413 },
      );
    }
    const parsed = parseImportCsv(csv);
    if (!parsed.rows.length) {
      return NextResponse.json({ error: 'No data rows found — check the header row' }, { status: 400 });
    }
    if (!headerCells.includes('category') && defaultCategory) {
      for (const row of parsed.rows) {
        row.category = defaultCategory;
        // The parser's 'missing category' row error is RESOLVED by the
        // operator's explicit default — leaving it would refuse every row
        // at the loop door despite the remedy being applied.
        row.errors = row.errors.filter((e) => e !== 'missing category');
        row.warnings.push(`category defaulted to "${defaultCategory}" (file carries no category column)`);
      }
    }
    if (parsed.rows.length > ROW_CEILING) {
      return NextResponse.json(
        { error: `CSV carries ${parsed.rows.length} rows — the per-submission limit is ${ROW_CEILING}. Split the file into chunks of ≤${ROW_CEILING} rows and import them in order.` },
        { status: 413 },
      );
    }
    const OVERFLOW_WARN = 1000;

    // ── PRE-FLIGHT MEMORY BUDGET (UNIT D3 + G): refuse BEFORE the transaction
    // — failing before any write is acceptable; failing halfway, or getting
    // the web process killed while visitors are served, is not. The gate
    // compares TOTAL process RSS (the operator's real limit) against
    // baseline + projection: the projection is fit to measured deltas
    // (10 KiB/row + 1.45 KiB/product + 12.5 MiB tx floor, ×1.25 margin) and
    // deliberately over-predicts — an under-predicting gate creates false
    // confidence. NO invented default: with IMPORT_MEM_BUDGET_MIB unset the
    // limit is unknown, and an unknown limit refuses every import.
    const db = getDb();
    const catalogueSize = (db.prepare('SELECT COUNT(*) AS n FROM products').get() as any).n as number;
    const projectedMiB = estimateImportMiB(parsed.rows.length, catalogueSize);
    const budgetMiB = memoryBudgetMiB();
    if (budgetMiB === null) {
      return NextResponse.json(
        {
          error:
            `Import refused: the host memory limit is unknown — IMPORT_MEM_BUDGET_MIB is not set, and a limit nobody has read is not a limit. ` +
            `Set it to your hosting plan's documented Node memory ceiling (total process RSS, MiB). This import projects ~${projectedMiB} MiB on top of the serving baseline. Nothing was written.`,
        },
        { status: 413 },
      );
    }
    const baselineMiB = +(process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
    const projectedTotalMiB = +(baselineMiB + projectedMiB).toFixed(1);
    if (projectedTotalMiB > budgetMiB) {
      return NextResponse.json(
        {
          error:
            `Import refused by the pre-flight memory budget: ${parsed.rows.length} rows against a ${catalogueSize}-product catalogue ` +
            `projects ~${projectedMiB} MiB on top of the ${baselineMiB} MiB serving baseline = ~${projectedTotalMiB} MiB total, over the ${budgetMiB} MiB host limit (IMPORT_MEM_BUDGET_MIB). ` +
            `Split the file into smaller chunks — nothing was written.`,
        },
        { status: 413 },
      );
    }

    const identity = buildIdentityMaps(db);

    // ── PREVIEW MODE (UNIT B): identical core, ZERO durable writes. ──
    if (preview) {
      const snapshot = () => ({
        products: (db.prepare('SELECT COUNT(*) AS n FROM products').get() as any).n,
        activity_logs: (db.prepare('SELECT COUNT(*) AS n FROM activity_logs').get() as any).n,
      });
      const before = snapshot();

      // The REAL user id: insertProduct stamps created_by/updated_by and the
      // FK enforcement is on — but nothing persists, the tx ALWAYS throws
      // its sentinel to force the rollback.
      const results: RowOutcome[] = [];
      const ROLLBACK = Symbol('preview-rollback');
      const tx = db.transaction(() => {
        applyRowLoop(db, parsed.rows, user.id, identity, results);
        throw ROLLBACK;
      });
      try {
        tx();
      } catch (e) {
        if (e !== ROLLBACK) throw e;
      }

      // Write-nothing PROOF, not a claim: any drift between the snapshots
      // means this "preview" persisted something — refuse the whole report.
      const after = snapshot();
      for (const k of Object.keys(after) as (keyof typeof after)[]) {
        if (after[k] !== before[k]) {
          return NextResponse.json(
            { error: `preview integrity failure: ${k} count changed (${before[k]} → ${after[k]}) — report withheld` },
            { status: 500 },
          );
        }
      }

      const report = summarizePreview(parsed.rows, results);
      return NextResponse.json(
        {
          ok: true,
          preview: true,
          counts: report.counts,
          rowNumbers: report.rowNumbers,
          rows: report.rows,
          ...(nameMapping ? { columnMapping: nameMapping } : {}),
          ...(defaultCategory ? { defaultCategory } : {}),
          unknownColumns: parsed.unknownColumns,
          ...(parsed.rows.length > OVERFLOW_WARN
            ? { notice: `Large file (${parsed.rows.length} rows) previewed. Nothing was written.` }
            : {}),
        },
        { status: 200 },
      );
    }

    // ── APPLY MODE: the same loop, committed. ──
    const results: RowOutcome[] = [];
    let updatedCount = 0;
    const tx = db.transaction(() => {
      updatedCount = applyRowLoop(db, parsed.rows, user.id, identity, results);
    });
    tx();

    const imported = results.filter(r => r.ok).length;
    return NextResponse.json({
      ok: true,
      imported,
      updated: updatedCount,
      created: imported - updatedCount,
      failed: results.length - imported,
      ...(nameMapping ? { columnMapping: nameMapping } : {}),
      ...(defaultCategory ? { defaultCategory } : {}),
      unknownColumns: parsed.unknownColumns,
      rows: results,
      ...(parsed.rows.length > OVERFLOW_WARN
        ? { notice: `Large import (${parsed.rows.length} rows). Import ran in one transaction — a failed insert marks only its own row failed; verify the count before re-running anything.` }
        : {}),
    }, { status: 200 });
  } catch (e: any) {
    console.error('Product import error:', e);
    return NextResponse.json({ error: 'Failed to import products' }, { status: 500 });
  }
}
