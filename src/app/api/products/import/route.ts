import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { parseImportCsv, columnReport, applyColumnMapping, splitCsvLine } from '@/lib/product-import';
import { buildIdentityMaps, buildTargetedIdentityMaps, supportsTargetedIdentity, estimateTargetedImportMiB, safeTargetedChunkSize, targetedTransactionReserveMiB, assertTargetedIdentityHeadroom, TargetedIdentityMemoryRefusal, applyRowLoop, summarizePreview, estimateImportMiB, safeChunkSize, findCategoryId, type RowOutcome, type IdentityMaps } from '@/lib/import-apply';
import { resolveImportBudget } from '@/lib/import-budget';
import { summarizeImportBlockers } from '@/lib/import-blockers';
import { intakeImages, findDriveImageUrls, driveImageId, type ImageIntakeReport } from '@/lib/image-intake';
import { detectFileFormat, shapeRefusal } from '@/lib/import-file-shape';
import { xlsxToCsv, XlsxError } from '@/lib/xlsx-to-csv';
import { invalidateSearchIndex } from '@/lib/search-index';
import { invalidateIndex } from '@/lib/discovery/vector-index';
import { invalidateContent } from '@/lib/revalidate';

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


/**
 * The image refusal keeps its rule; its REMEDY changes once copying is on. With
 * intake enabled a Drive link that still appears here is one that could not be
 * downloaded — the reason is printed above — not a chore to do by hand.
 */
const IMAGE_FIX_WITH_COPY =
  'Google Drive links are copied into your media library automatically on every run. A link still listed here could not be downloaded — the reason for each is above. Re-share the file as “Anyone with the link”, or upload it in Admin → Media and paste the /… path.';

function withImageFix(blockers: ReturnType<typeof summarizeImportBlockers>, copying: boolean) {
  if (!copying) return blockers;
  return blockers.map((b) => (/outside the site/i.test(b.title) ? { ...b, fix: IMAGE_FIX_WITH_COPY } : b));
}

/** Small payload: counts plus the first few failures with their reasons. */
function imageIntakeSummary(report: ImageIntakeReport | null, leftover = 0) {
  if (!report) return undefined;
  return {
    found: report.found,
    stored: report.stored,
    reused: report.reused,
    failed: report.failed,
    deferred: report.deferred,
    unregistered: report.unregistered,
    leftover,
    ...(report.unregisteredReason ? { unregisteredReason: report.unregisteredReason } : {}),
    failures: report.outcomes
      .filter((o) => o.status === 'failed')
      .slice(0, 10)
      .map((o) => ({ url: o.sourceUrl, reason: o.reason })),
  };
}

/** The archive's own tally — kept apart from the link intake so neither can hide the other. */
function archiveSummary(report: { outcomes: Array<{ sourceUrl: string; status: string; reason?: string }> } | null, error: string | null) {
  if (!report) return error ? { error } : undefined;
  const counts = { stored: 0, reused: 0, failed: 0 };
  for (const o of report.outcomes) {
    if (o.status === 'stored') counts.stored += 1;
    else if (o.status === 'reused') counts.reused += 1;
    else counts.failed += 1;
  }
  return {
    ...counts,
    supplied: report.outcomes.length,
    failures: report.outcomes
      .filter((o) => o.status === 'failed')
      .slice(0, 10)
      .map((o) => ({ url: o.sourceUrl, reason: o.reason })),
  };
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    await ensureDbReady();

    // UNIT 1: the picker submits multipart/form-data (file field "file");
    // JSON {csv} remains accepted for API callers. The body is always read
    // as text — UTF-8, BOM stripped inside the parser.
    const contentType = req.headers.get('content-type') || '';
    let csv = '';
    let imageArchiveBytes: { bytes: Uint8Array } | null = null;
    let workbook: { sheetName: string; rows: number; columns: number } | null = null;
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const f = form.get('file');
      if (!(f instanceof File)) {
        return NextResponse.json({ error: 'Attach a .csv file in the "file" field' }, { status: 400 });
      }
      // The image archive is a SECOND, optional part of the same submission:
      // the file being imported stays the one in "file", and the pictures the
      // owner already has arrive beside it.
      const archive = form.get('images');
      if (archive instanceof File && archive.size > 0) {
        imageArchiveBytes = { bytes: new Uint8Array(await archive.arrayBuffer()) };
      }
      // BYTES BEFORE TEXT (owner report, 2026-11-29). `f.text()` decodes an
      // .xlsx as if it were UTF-8, which turns a ZIP archive into mojibake and
      // made the column check blame the operator's headers for a file that has
      // no columns at all. The extension is not evidence; these four bytes are.
      const bytes = new Uint8Array(await f.arrayBuffer());

      // AN EXCEL WORKBOOK IS A FIRST-CLASS UPLOAD (owner report, 2026-11-29).
      // The owner imports from Excel; telling him to re-save as CSV costs him a
      // step every time and cost him a day when he saved it wrong. An .xlsx is
      // read here, into exactly the CSV text the rest of this route understands,
      // so preview/apply/ceilings all behave identically.
      if (detectFileFormat(bytes) === 'xlsx') {
        try {
          const book = xlsxToCsv(bytes);
          csv = book.csv;
          workbook = { sheetName: book.sheetName, rows: book.rows, columns: book.columns };
        } catch (e) {
          const err = e as XlsxError;
          const code = err?.code || 'XLSX_CORRUPT';
          const known = code.startsWith('XLSX_');
          return NextResponse.json(
            {
              error: known
                ? `${err.message} Nothing was parsed or written.`
                : 'That workbook could not be read. Nothing was parsed or written.',
              code: known ? code : 'XLSX_CORRUPT',
              howTo:
                code === 'XLSX_TOO_LARGE'
                  ? 'Split the sheet, or export it as CSV UTF-8 and upload that file.'
                  : 'In Excel: File → Save As → "CSV UTF-8 (Comma delimited) (.csv)", then upload that file.',
            },
            { status: 422 },
          );
        }
      } else {
        const refusal = shapeRefusal(bytes);
        if (refusal) {
          // `error` describes; `howTo` instructs. They are kept apart so the
          // panel can render the instruction once, as its hint line.
          return NextResponse.json(
            { error: refusal.error, code: refusal.code, howTo: refusal.howTo, detected: 'not text' },
            { status: 422 },
          );
        }
        try {
          csv = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        } catch {
          // Many supplier CSVs are exported in Windows-1252 (em-dash 0x97, quotes, etc.).
          // Decode as windows-1252 when strict UTF-8 fails so U+FFFD never enters titles.
          csv = new TextDecoder('windows-1252').decode(bytes);
        }
      }
    } else {
      const body = await req.json();
      csv = typeof body?.csv === 'string' ? body.csv : '';
      // The JSON path can carry the same bytes base64'd or pasted. NUL never
      // appears in a real CSV, so its presence is the cheap proof of binary.
      if (csv.includes('\u0000')) {
        return NextResponse.json(
          {
            error: 'This content is binary, not CSV text, so there are no columns to read. Nothing was parsed or written.',
            code: 'BINARY_NOT_CSV',
            howTo: 'Open it in a spreadsheet and re-export as CSV.',
          },
          { status: 422 },
        );
      }
    }
    if (!csv.trim()) {
      return NextResponse.json({ error: 'csv is required' }, { status: 400 });
    }

    // ── UNIT E: the file-SHAPE contract, before any row parsing. ──
    const url = new URL(req.url);
    const isBatch = url.searchParams.get('batch') === '1';
    const preview = url.searchParams.get('preview') === '1' || url.searchParams.get('preview') === 'true';
    const defaultCategory = url.searchParams.get('defaultCategory') || undefined;
    const nameColumn = url.searchParams.get('nameColumn') || undefined;
    let nameMapping: { name: string; confirmed: boolean } | undefined;

    // Pre-parse mapping (title → name). Preview PROPOSES the mapping (and
    // computes with it) without confirmation; apply requires the explicit
    // nameColumn param as the operator's confirmation.
    const firstLine = csv.replace(/^\uFEFF/, '').split(/\r?\n/).find((l) => l.trim()) || '';
    const headerCells = splitCsvLine(firstLine).map((h) => h.trim().toLowerCase());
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
    const report = columnReport(splitCsvLine(mappedHeader).map((h) => h.trim().toLowerCase()), nameColumn);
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
    // UNIT H/I: batch uploads are sequenced server-side into safe-chunk
    // slices, so their ceiling is the byte limit and the batch row cap — the
    // per-slice memory gate owns the real safety boundary.
    const BATCH_ROWS_CEILING = 100000;
    if (Buffer.byteLength(csv, 'utf8') > BYTE_CEILING) {
      return NextResponse.json(
        { error: `CSV exceeds the 2 MB per-submission limit — split the file (chunked import: ${Math.ceil(Buffer.byteLength(csv, 'utf8') / BYTE_CEILING)} parts of ≤2 MB each)` },
        { status: 413 },
      );
    }
    // ── IMAGES FROM THE OWNER'S OWN DRIVE (owner decision, 2026-11-29) ──────
    // External image URLs stay refused — a product image must be a file on this
    // site. Rather than sending him off to upload 300 files by hand, each Drive
    // link is fetched ONCE, validated as a real image, and stored in the same
    // media directory Admin → Upload uses; the cell is then rewritten to the
    // site-local /api/uploads/… path. Filenames are derived from the Drive id,
    // so Preview and Apply reuse what is already stored instead of downloading
    // twice. `?fetchImages=0` turns this off.
    // Brands named in the file are created by the import (see ensureBrand) and
    // every created name is reported — never a silent addition to the catalogue.
    // In preview this happens inside the rolled-back transaction, so preview
    // still writes nothing.
    const previewBrands = new Set<string>();

    // ── IMAGES THAT ALREADY ARRIVED AS FILES (owner, 2026-12-11) ───────────
    // A supplier CDN can answer this server with 403 while serving the same
    // file to a browser (hotlink protection: the browser sends a Referer, this
    // server cannot). Rather than leave 83 products image-less, the owner's
    // browser-downloaded archive is accepted as the transport. It is read
    // FIRST, and a picture it supplies is already on disk before the download
    // pass runs — so a link that can still be fetched is REUSED, not duplicated.
    const originalCsv = csv;
    let archiveReport: Awaited<ReturnType<typeof import('@/lib/supplier-image-archive').storeArchiveImages>> | null = null;
    let archiveError: string | null = null;
    if (imageArchiveBytes) {
      try {
        const { readZip, readArchiveManifest, storeArchiveImages, applyArchiveImages } = await import('@/lib/supplier-image-archive');
        const entries = readZip(Buffer.from(imageArchiveBytes.bytes));
        const manifest = readArchiveManifest(entries);
        archiveReport = storeArchiveImages(entries, manifest, { uploadedBy: user.id });
        csv = applyArchiveImages(csv, archiveReport.byUrl);
      } catch (e: any) {
        // A refused archive must not silently become a link-only import: the
        // operator is told why, and the rows keep their honest refusal.
        archiveError = e?.message || 'the image archive could not be read';
      }
    }

    let imageIntake: ImageIntakeReport | null = null;
    if (url.searchParams.get('fetchImages') !== '0' && findDriveImageUrls(csv).length) {
      const cap = Number(url.searchParams.get('imageCap'));
      imageIntake = await intakeImages(csv, {
        uploadedBy: user.id,
        maxImages: Number.isFinite(cap) && cap > 0 ? Math.min(cap, 400) : undefined,
      });
      csv = imageIntake.csv;
    }

    // One place decides whether an external image is already on the site: the
    // parser, on the exact text it is about to refuse. That is why a link whose
    // file is stored can never be reported as "outside the site" again.
    const resolveImageUrl = imageIntake
      ? (u: string) => {
          const byId = imageIntake!.byId;
          // Normal path: the link is a Drive URL and its file id is stored.
          const id = driveImageId(u);
          if (id && byId[id]) return byId[id];
          // Fallback for a link this importer cannot parse as a Drive URL — an
          // odd escape, a wrapped line, a stray character. If the cell contains
          // ANY file id whose image is already stored, that is the image; a
          // stored file is proof enough, and refusing it would be the same
          // mistake twice.
          for (const token of u.match(/[A-Za-z0-9_-]{20,}/g) || []) {
            if (byId[token]) return byId[token];
          }
          return null;
        }
      : undefined;
    const parsed = parseImportCsv(csv, { resolveImageUrl, originalCsv });
    // "Leftover" means a link with NO stored image behind it — not a link whose
    // text shape the string rewriter could not match. The panel must not report
    // a problem the rows do not have.
    const leftoverImageLinks = imageIntake
      ? findDriveImageUrls(csv).filter((u) => {
          const id = driveImageId(u);
          return !id || !imageIntake!.byId[id];
        }).length
      : 0;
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
    // UNIT I: the 5,000-row ceiling guards the SINGLE-SHOT apply path only.
    // A ?batch=1 upload is sequenced into safe-chunk slices server-side (the
    // whole point), so its row ceiling is the BATCH_ROWS_CEILING — the file
    // still passes the per-slice memory gate slice by slice.
    const effectiveCeiling = isBatch ? BATCH_ROWS_CEILING : ROW_CEILING;
    if (parsed.rows.length > effectiveCeiling) {
      return NextResponse.json(
        { error: `CSV carries ${parsed.rows.length} rows — the per-submission limit is ${effectiveCeiling}${isBatch ? ' (batch mode)' : ''}. Split the file into chunks of ≤${effectiveCeiling} rows and import them in order.` },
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
    const fullProjection = estimateImportMiB(parsed.rows.length, catalogueSize);
    // Only the bounded, single-shot SQLite CSV path changes. Unknown/large,
    // explicit batch and streaming/PG imports retain the original full map/model.
    const targetedProjection = !isBatch ? estimateTargetedImportMiB(parsed.rows.length, catalogueSize) : Infinity;
    const targeted = targetedProjection < fullProjection && supportsTargetedIdentity(db);
    const projectedMiB = targeted ? targetedProjection : fullProjection;
    // Env var first, then the figure the operator recorded in Admin → Import
    // (src/lib/import-budget.ts). Both are read values — the rule this gate
    // enforces is "a limit nobody has read is not a limit", not "only env
    // vars count", and the panel now offers a way to read it and record it.
    const budgetMiB = resolveImportBudget(db).budgetMiB;
    if (budgetMiB === null) {
      return NextResponse.json(
        {
          error:
            `Import refused: the host memory limit is unknown — IMPORT_MEM_BUDGET_MIB is not set, and a limit nobody has read is not a limit. ` +
            `IMPORT_MEM_BUDGET_MIB is an hPanel environment variable (Hosting → hPanel → Advanced → Environment Variables; it is NOT a file in this app). ` +
            `Set it in MiB of total process RSS, BELOW the host's actual memory limit — the container has overhead beyond this process, so the budget must be a ceiling of its own, not equal to the plan's number. ` +
            `This import projects ~${projectedMiB} MiB on top of the ${+(process.memoryUsage().rss / (1024 * 1024)).toFixed(1)} MiB serving baseline. ` +
            `Next action: set the variable, then re-run the preview — or record the same figure in Admin → Products → Import, which needs no hPanel access (System Health shows which one is in force). Nothing was written.`,
          safeChunk: null,
        },
        { status: 413 },
      );
    }
    const baselineMiB = +(process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
    const safeChunk = targeted ? safeTargetedChunkSize(catalogueSize, budgetMiB, baselineMiB) : safeChunkSize(catalogueSize, budgetMiB, baselineMiB);
    const projectedTotalMiB = +(baselineMiB + projectedMiB).toFixed(1);
    if (projectedTotalMiB > budgetMiB) {
      return NextResponse.json(
        {
          error:
            `Import refused by the pre-flight memory budget: ${parsed.rows.length} rows against a ${catalogueSize}-product catalogue ` +
            `projects ~${projectedMiB} MiB on top of the measured ${baselineMiB} MiB serving baseline = ~${projectedTotalMiB} MiB total, over the ${budgetMiB} MiB host limit (IMPORT_MEM_BUDGET_MIB, an hPanel environment variable). ` +
            `The safe chunk size for this catalogue is ~${safeChunk} rows per submission${safeChunk === 0 ? (targeted ? ' — no bounded chunk fits the current measured serving baseline and transaction reserve; retry after memory is available or import on a verified host with sufficient headroom.' : ' — no chunk fits: the serving baseline plus the identity maps of this catalogue alone exceed the budget. Raise IMPORT_MEM_BUDGET_MIB (it must sit BELOW the actual host memory limit — the container has overhead beyond this process) or import from a host with a higher ceiling.') : ' — split the file into chunks of that size.'} ` +
            `Keep IMPORT_MEM_BUDGET_MIB below the host's actual memory limit: the container has overhead beyond this process. Next action: ${safeChunk === 0 ? (targeted ? 'retry when measured headroom is available or move the import' : 'raise the budget or move the import') : `split the file into ~${safeChunk}-row chunks and import them in order`}. Nothing was written.`,
          safeChunk,
        },
        { status: 413 },
      );
    }

    let identity:IdentityMaps;
    try {
      if(targeted){
        const reserve=targetedTransactionReserveMiB(parsed.rows.length,catalogueSize);
        identity=buildTargetedIdentityMaps(db,{rows:parsed.rows,checkMemory:()=>assertTargetedIdentityHeadroom(budgetMiB,reserve)});
      }else identity=buildIdentityMaps(db);
    }catch(error){
      if(error instanceof TargetedIdentityMemoryRefusal)return NextResponse.json({error:error.message,safeChunk:0},{status:413});
      throw error;
    }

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
        applyRowLoop(db, parsed.rows, user.id, identity, results, previewBrands);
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
          // Auto-classified / fallback placements, for one-click review before apply.
          review: report.review,
          // Grouped by CAUSE: "51 rows: image links point outside the site" is
          // actionable; the same sentence repeated 51 times is not.
          blockers: withImageFix(summarizeImportBlockers(report.rows as any), imageIntake !== null),
          ...(previewBrands.size ? { brandsCreated: [...previewBrands].sort() } : {}),
          ...(imageIntakeSummary(imageIntake, leftoverImageLinks) ? { images: imageIntakeSummary(imageIntake, leftoverImageLinks) } : {}),
          ...(archiveSummary(archiveReport, archiveError) ? { imageArchive: archiveSummary(archiveReport, archiveError) } : {}),
          ...(parsed.fileWarnings?.length ? { fileWarnings: parsed.fileWarnings } : {}),
          safeChunk,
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
    // UNIT H: ?batch=1 sequences a file LARGER than the safe chunk: apply
    // one slice per transaction (GC between slices), the per-slice budget
    // gate evaluated each time, per-slice results reported for progress.
    // ?resumeFrom=N starts at slice N — slices before it are skipped, so
    // what already landed is never re-imported.
    // Batch also engages when the test hook slice is smaller than the file
    // (deterministic slicing in tests); production uses safeChunk.
    const batchSliceRows = parseInt(String(process.env.IMPORT_BATCH_SLICE_ROWS ?? '0'), 10);
    const batchThreshold = batchSliceRows > 0 ? batchSliceRows : safeChunk;
    if (url.searchParams.get('batch') === '1' && parsed.rows.length > batchThreshold) {
      if (safeChunk <= 0) {
        return NextResponse.json(
          { error: `Batch refused: the catalogue's identity maps alone fit the budget worse than expected — raise IMPORT_MEM_BUDGET_MIB. Nothing was written.`, safeChunk },
          { status: 413 },
        );
      }
      // Test hook: deterministic slice size. Never set in production.
      const sliceRows = batchSliceRows > 0 ? batchSliceRows : safeChunk;
      const resumeFrom = Math.max(0, parseInt(String(url.searchParams.get('resumeFrom') ?? '0'), 10) || 0);
      const slices: typeof parsed.rows[] = [];
      for (let i = 0; i < parsed.rows.length; i += sliceRows) {
        slices.push(parsed.rows.slice(i, i + sliceRows));
      }
      const chunks: { index: number; rows: number; imported: number; updated: number; failed: number; rows_out: RowOutcome[] }[] = [];
      let chunkIndex = -1;
      let appliedSlices = 0;
      for (const slice of slices) {
        chunkIndex++;
        if (chunkIndex < resumeFrom) continue; // resume: skip landed slices
        // UNIT I item 7: yield the event loop BETWEEN slices (never before
        // the first). Each slice's transaction is one long synchronous block;
        // without this yield the batch holds the loop for its whole wall time
        // and every concurrent visitor request queues behind it — measured:
        // 1 event-loop turn across a 4-slice batch before this contract.
        if (appliedSlices > 0) {
          await new Promise((resolve) => setImmediate(resolve));
        }
        appliedSlices++;
        // Per-slice budget gate (same projection, slice-scoped rows).
        const sliceProjected = estimateImportMiB(slice.length, catalogueSize);
        const sliceTotal = +(baselineMiB + sliceProjected).toFixed(1);
        if (sliceTotal > budgetMiB) {
          return NextResponse.json(
            {
              error: `Batch stopped at slice ${chunkIndex}: the slice projects ~${sliceTotal} MiB total, over the ${budgetMiB} MiB host limit. Slices 0-${chunkIndex - 1} are committed; resume with resumeFrom=${chunkIndex}.`,
              safeChunk,
              chunks,
              nextChunk: chunkIndex,
            },
            { status: 413 },
          );
        }
        const sliceResults: RowOutcome[] = [];
        let sliceUpdated = 0;
        const sliceTx = db.transaction(() => {
          sliceUpdated = applyRowLoop(db, slice, user.id, identity, sliceResults, previewBrands);
        });
        sliceTx();
        const sliceImported = sliceResults.filter(r => r.ok).length;
        // An import IS a catalogue write. Until 2026-11-26 this path invalidated
        // nothing, so autocomplete kept serving the pre-import index and any
        // cached page kept the old listing until its own window expired — the
        // owner's "I imported it and it is not everywhere".
        if (sliceImported > 0) {
          invalidateSearchIndex();
      try { invalidateIndex(); } catch { /* discovery index must not block an import */ }
          invalidateContent('product');
        }
        chunks.push({
          index: chunkIndex,
          rows: slice.length,
          imported: sliceImported,
          updated: sliceUpdated,
          failed: sliceResults.length - sliceImported,
          rows_out: sliceResults.slice(),
        });
        // Drop references BEFORE the next slice: never two chunks in memory.
        sliceResults.length = 0;
        if (global.gc) { try { (global as any).gc(); } catch { /* not exposed */ } }
      }
      const totalImported = chunks.reduce((n, c) => n + c.imported, 0);
      return NextResponse.json({
        ok: true,
        batch: true,
        safeChunk,
        resumedFrom: resumeFrom,
        chunks,
        imported: totalImported,
        updated: chunks.reduce((n, c) => n + c.updated, 0),
        created: totalImported - chunks.reduce((n, c) => n + c.updated, 0),
        failed: chunks.reduce((n, c) => n + c.failed, 0),
        unknownColumns: parsed.unknownColumns,
        ...(workbook ? { workbook } : {}),
        ...(imageIntakeSummary(imageIntake, leftoverImageLinks) ? { images: imageIntakeSummary(imageIntake, leftoverImageLinks) } : {}),
      }, { status: 200 });
    }

    const results: RowOutcome[] = [];
    let updatedCount = 0;
    const tx = db.transaction(() => {
      updatedCount = applyRowLoop(db, parsed.rows, user.id, identity, results, previewBrands);
    });
    tx();

    const imported = results.filter(r => r.ok).length;
    // Same rule as the sliced path: a committed import must be visible to
    // search and to every page immediately, exactly like an admin save.
    if (imported > 0) {
      invalidateSearchIndex();
      try { invalidateIndex(); } catch { /* discovery index must not block an import */ }
      invalidateContent('product');
    }
    return NextResponse.json({
      ok: true,
      imported,
      updated: updatedCount,
      created: imported - updatedCount,
      failed: results.length - imported,
      ...(nameMapping ? { columnMapping: nameMapping } : {}),
      ...(defaultCategory ? { defaultCategory } : {}),
      ...(workbook ? { workbook } : {}),
      ...(parsed.fileWarnings?.length ? { fileWarnings: parsed.fileWarnings } : {}),
      ...(summarizeImportBlockers(results as any).length
        ? { blockers: withImageFix(summarizeImportBlockers(results as any), imageIntake !== null) }
        : {}),
      ...(previewBrands.size ? { brandsCreated: [...previewBrands].sort() } : {}),
      ...(imageIntakeSummary(imageIntake, leftoverImageLinks) ? { images: imageIntakeSummary(imageIntake, leftoverImageLinks) } : {}),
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
