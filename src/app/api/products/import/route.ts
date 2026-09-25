import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { parseImportCsv } from '@/lib/product-import';
import { buildIdentityMaps, applyRowLoop, summarizePreview, memoryBudgetMiB, estimateImportMiB, type RowOutcome } from '@/lib/import-apply';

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
    if (parsed.rows.length > ROW_CEILING) {
      return NextResponse.json(
        { error: `CSV carries ${parsed.rows.length} rows — the per-submission limit is ${ROW_CEILING}. Split the file into chunks of ≤${ROW_CEILING} rows and import them in order.` },
        { status: 413 },
      );
    }
    const OVERFLOW_WARN = 1000;

    // ── PRE-FLIGHT MEMORY BUDGET (UNIT D3): refuse BEFORE the transaction —
    // failing before any write is acceptable; failing halfway, or squeezing
    // the visitor-serving heap on shared hosting, is not. The estimate is
    // from the MEASURED breakdown: ~3.8 KiB/row + ~0.75 KiB/catalogue-product.
    const db = getDb();
    const catalogueSize = (db.prepare('SELECT COUNT(*) AS n FROM products').get() as any).n as number;
    const projectedMiB = estimateImportMiB(parsed.rows.length, catalogueSize);
    const budgetMiB = memoryBudgetMiB();
    if (projectedMiB > budgetMiB) {
      return NextResponse.json(
        {
          error:
            `Import refused by the pre-flight memory budget: ${parsed.rows.length} rows against a ${catalogueSize}-product catalogue ` +
            `projects ~${projectedMiB} MiB, over the ${budgetMiB} MiB budget (IMPORT_MEM_BUDGET_MIB). ` +
            `Split the file into smaller chunks — nothing was written.`,
        },
        { status: 413 },
      );
    }

    const identity = buildIdentityMaps(db);

    // ── PREVIEW MODE (UNIT B): identical core, ZERO durable writes. ──
    const url = new URL(req.url);
    if (url.searchParams.get('preview') === '1' || url.searchParams.get('preview') === 'true') {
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
