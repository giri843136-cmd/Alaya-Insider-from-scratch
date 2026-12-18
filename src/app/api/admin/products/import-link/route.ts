/**
 * IMPORT FROM A LINK — the owner's one-click path.
 *
 * Owner's problem: the feed is 188 MB and the upload box takes 2 MB, so the only
 * way to load 56,769 products was a terminal. This endpoint removes that: paste
 * the CSV's link (the same Google Drive link already shared), and the server
 * downloads it and imports it through the SAME loop the CLI uses.
 *
 * Deliberately separate from `/api/products/import` rather than bolted onto it.
 * That route's contract is "a file the browser uploaded", with byte and row
 * ceilings sized for that; widening those ceilings for this would weaken the
 * upload path. Here there is no upload at all — the limits are a download size,
 * a time budget, and admin auth.
 *
 * TWO MODES, because one request should not hold a web connection for an hour:
 *
 *   POST { url, mode: 'preview' } → parses the downloaded file and reports what
 *        it WOULD do. Writes nothing.
 *   POST { url, mode: 'import' }  → imports a bounded slice (a few minutes of
 *        work), then reports how many rows remain. Call again to continue.
 *
 * Progress is a journal row keyed on the link + the row count, so repeated
 * calls resume instead of redoing work — the same idea as the CLI's journal,
 * stored in the database because a serverless host has no writable disk.
 */
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { ensureDbReady } from '@/lib/init';
import { getDb } from '@/lib/db';
import {
  fetchCsvFromLink,
  importCsvInBatches,
  importArchiveInBatches,
  surveyArchive,
  splitCsvLines,
  LINK_IMPORT_TIME_BUDGET_MS,
  ARCHIVE_IMPORT_TIME_BUDGET_MS,
} from '@/lib/feed-import';
import { parseImportCsv } from '@/lib/product-import';
import { revalidateCatalogue } from '@/lib/revalidate';
import { isPermittedSupplierImageLink } from '@/lib/linked-supplier-images';

export const runtime = 'nodejs';
export const maxDuration = 800;

/**
 * A slice per call: enough to make progress, short enough to answer.
 *
 * Sized by MEASUREMENT on the real 197 MB feed, not by taste. With pictures
 * shown as supplier links a row costs ~2.5 ms, so 10,000 rows is ~25 s — a fifth
 * of the 15-minute budget and far inside `maxDuration`. The ceiling that decides
 * it is MEMORY: the import grows ~55 KB of uncollected heap per row on this
 * Node, so 10,000 rows peaks near +600 MB — safe on a small host — while 30,000
 * reached ~+2 GB and the process was killed.
 *
 * Small slices are not felt by the owner: the panel's Import button LOOPS until
 * the file is done. He presses once; 56,769 rows is six bounded requests.
 */
const SLICE_ROWS = 10_000;

type Body = {
  url?: unknown;
  mode?: unknown;
  images?: unknown;
};

/**
 * How a permitted supplier CDN link should be treated.
 *
 *   'link'    show the shop's own URL and let the visitor's browser fetch it.
 *             Nothing is downloaded, so a CDN that answers this server with 403
 *             is irrelevant — and so is a 53,487-file download.
 *   'download' (default) the historical behaviour: fetch each picture and store
 *             a copy. Right when the CDN does serve this host (Ajio), and the
 *             only way to hold the file.
 */
type Images = 'link' | 'download';

function parseBody(raw: unknown): { url: string; mode: 'preview' | 'import'; images: Images } {
  const body = (raw ?? {}) as Body;
  const url = typeof body.url === 'string' ? body.url.trim() : '';
  if (!url) throw new Error('Paste the CSV link first.');
  const mode = body.mode === 'import' ? 'import' : 'preview';
  const images: Images = body.images === 'link' ? 'link' : 'download';
  return { url, mode, images };
}

/**
 * Journal: how far this exact FILE has got in this database.
 *
 * Keyed on the URL **and the content** (row count + a hash of the bytes), not the
 * URL alone: the owner reuses links — a Drive file gets replaced, a feed is
 * regenerated at the same address. A URL-only key would read the old file's
 * "done" marker and skip the new file entirely, reporting success over an
 * untouched catalogue. Content changes ⇒ different import.
 */
function journalKey(url: string, rows: number, digest: string): string {
  return `link-import:${url}:${rows}:${digest}`;
}

/** Stable, short content fingerprint. Not a security hash — an identity tag. */
function contentDigest(csv: string): string {
  let h1 = 0x811c9dc5;
  for (let i = 0; i < csv.length; i++) {
    h1 ^= csv.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193) >>> 0;
  }
  return h1.toString(16).padStart(8, '0');
}

/**
 * The same fingerprint over raw bytes.
 *
 * A zip link never produces the CSV as a string here — that is the point of the
 * streaming path — so the identity has to be computable from the file we actually
 * downloaded. Hashing the ARCHIVE is if anything the stronger identity: two
 * different zips of the same CSV are different files.
 */
function contentDigestBytes(buf: Buffer): string {
  let h1 = 0x811c9dc5;
  for (let i = 0; i < buf.length; i++) {
    h1 ^= buf[i];
    h1 = Math.imul(h1, 0x01000193) >>> 0;
  }
  return `${buf.length.toString(16)}-${h1.toString(16).padStart(8, '0')}`;
}

function readJournal(url: string, rows: number, digest: string): number {
  try {
    const db = getDb();
    const row = db
      .prepare('SELECT value FROM site_settings WHERE key = ?')
      .get(journalKey(url, rows, digest)) as { value?: string } | undefined;
    const n = Number(row?.value ?? 0);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function writeJournal(url: string, rows: number, digest: string, done: number): void {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO site_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    ).run(journalKey(url, rows, digest), String(done));
  } catch {
    /* a journal that cannot be written must not fail an import that worked */
  }
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { url: string; mode: 'preview' | 'import'; images: 'link' | 'download' };
  try {
    body = parseBody(await req.json().catch(() => ({})));
  } catch (e: unknown) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }

  await ensureDbReady();
  const db = getDb();

  // 1. Download the file from the link.
  //
  //    TWO shapes come back. A bare CSV is a string, as before. A ZIP hands back
  //    the compressed bytes and the located CSV entry, because inflating a
  //    188 MB entry into a Buffer and then into a 384 MB string is what a
  //    200 MB-heap host cannot do — measured at 388 MB before the first row.
  let csv = '';
  let bytes = 0;
  let fromArchive: { archive: string; entry: string; entries: number } | undefined;
  let archive: Buffer | undefined;
  try {
    const fetched = await fetchCsvFromLink(body.url);
    csv = fetched.csv;
    bytes = fetched.bytes;
    fromArchive = fetched.fromArchive;
    archive = fetched.archiveBuffer;
  } catch (e: unknown) {
    return NextResponse.json(
      { error: (e as Error).message, stage: 'download' },
      { status: 502 },
    );
  }

  // Identity of the BYTES, so a replaced file at the same URL is a new import.
  const digest = archive ? contentDigestBytes(archive) : contentDigest(csv);

  /**
   * A zip is never materialised as one string. `totalRows` is unknown until the
   * stream reaches the end of the file, so the outer loop runs it ONCE with no
   * row limit: the time budget bounds the request instead. Resuming is the
   * journal's job — the stream skips rows below `resumeFrom` without writing.
   */
  // 2. Preview: what would happen, writing nothing.
  //
  //    The numbers the owner sees are the whole FILE's, not a sample's: 56,769
  //    rows and 113,538 links was the answer he was given, and it has to keep
  //    being true however the bytes arrive.
  if (body.mode === 'preview') {
    let rows: number;
    let sample: string;
    let permittedLinks: number;
    if (archive) {
      const survey = await surveyArchive(archive);
      rows = survey.rows;
      sample = `${survey.header}\n${survey.sample.join('\n')}\n`;
      permittedLinks = survey.permittedLinks;
    } else {
      const shape = splitCsvLines(csv);
      rows = shape.lines.length;
      sample = `${shape.header}\n${shape.lines.slice(0, 50).join('\n')}\n`;
      permittedLinks = (csv.match(/https?:\/\/[^\s,"|;]+/gi) || []).filter((u) =>
        isPermittedSupplierImageLink(u),
      ).length;
    }
    if (!rows) {
      return NextResponse.json(
        { error: 'That file has a header but no rows — check it is the CSV you meant.', stage: 'download' },
        { status: 400 },
      );
    }
    // Parse a sample for the refusal report, but count the whole file.
    const parsed = parseImportCsv(sample, { resolveImageUrl: () => null });
    const needsImage = parsed.rows.filter((r) => r.errors.length).length;
    return NextResponse.json({
      mode: 'preview',
      rows,
      bytes,
      sampleChecked: parsed.rows.length,
      sampleNeedsImage: needsImage,
      permittedLinks,
      fromArchive: fromArchive ?? null,
      resumeFrom: readJournal(body.url, archive ? 0 : rows, digest),
      note:
        (fromArchive
          ? `Read ${fromArchive.entry} out of the zip you linked (${fromArchive.entries} CSV file(s) in it). `
          : '') +
        'Preview only — nothing was written. ' +
        (permittedLinks
          ? `This file carries ${permittedLinks} permitted supplier image link(s). Choose "show the supplier's ` +
            'pictures" to import with no downloads, or "download copies" to fetch and store each one.'
          : 'Import downloads each row\'s image and writes in batches; call again with mode "import" to ' +
            'start, and repeat to continue.'),
    });
  }

  // 3. Import, resuming where the last call stopped.
  //
  //    One loop for both shapes; the difference is only how the bytes are read.
  let result;
  if (archive) {
    // A zip is STREAMED: rows are unknown until the end of the file, so there is
    // no slice and no row count to clamp against. The time budget bounds the
    // request, and the journal — written from inside `onProgress`, so a timeout
    // still leaves an accurate resume point — bounds the whole import.
    //
    // The budget is FOUR minutes, not fifteen: one long response is a thing a
    // reverse proxy can cut at the edge while the import keeps writing, which
    // would tell the owner "that did not work" about work that mostly happened.
    // The panel loops, so shorter requests cost nothing but a round trip.
    const startAt = readJournal(body.url, 0, digest);
    let last = startAt;
    try {
      result = await importArchiveInBatches(db, archive, {
        userId: user.id,
        offset: startAt,
        timeBudgetMs: ARCHIVE_IMPORT_TIME_BUDGET_MS,
        allowSupplierImageLinks: body.images === 'link',
        noImages: body.images === 'link',
        onProgress: (p) => {
          last = startAt + (p.processed || 0);
          writeJournal(body.url, 0, digest, last);
        },
      });
    } catch (e: unknown) {
      writeJournal(body.url, 0, digest, last);
      return NextResponse.json(
        { error: (e as Error).message, stage: 'import', resumeFrom: last },
        { status: 500 },
      );
    }
    const rows = result.totalRows;
    const progressed = startAt + (result.processed || 0);
    const isComplete = !result.incomplete && progressed >= rows;
    const done = isComplete ? Math.min(progressed, rows) : progressed;
    writeJournal(body.url, 0, digest, done);
    revalidateCatalogue();
    return NextResponse.json({
      mode: 'import',
      rows: isComplete ? rows : Math.max(progressed, rows),
      processed: done,
      remaining: isComplete ? 0 : Math.max(1, rows - done),
      done: isComplete,
      created: result.created,
      updated: result.updated,
      refused: result.refused,
      imagesStored: result.imagesStored,
      imagesFailed: result.imagesFailed,
      linkedImages: result.linkedImages,
      publish: result.publish,
      refusals: result.refusals,
      fromArchive: fromArchive ?? null,
      resumeFrom: done,
      note:
        isComplete
          ? `All ${rows.toLocaleString()} rows imported. Products keep the status the file gave them.`
          : `Imported through row ${done.toLocaleString()} in this pass. ` +
            'Press Import again to carry on — nothing already imported is repeated.',
    });
  }

  const { header, lines } = splitCsvLines(csv);
  const startAt = Math.min(readJournal(body.url, lines.length, digest), lines.length);
  if (startAt >= lines.length) {
    return NextResponse.json({
      mode: 'import',
      done: true,
      rows: lines.length,
      processed: lines.length,
      note: 'This link is already fully imported. Nothing left to do.',
    });
  }

  const sliceEnd = Math.min(startAt + SLICE_ROWS, lines.length);

  /**
   * The loop is handed the WHOLE file and a window, never a pre-cut slice of it.
   * `lines.slice(30_000)` on a 197 MB feed builds a 104 MB string before a single
   * row is written; beside the 197 MB CSV that is what ran a server out of
   * memory. The loop already joins one batch (~1.3 MB) at a time, so passing the
   * file through costs nothing.
   */
  try {
    result = await importCsvInBatches(db, csv, {
      userId: user.id,
      offset: startAt,
      limit: sliceEnd - startAt,
      timeBudgetMs: LINK_IMPORT_TIME_BUDGET_MS,
      allowSupplierImageLinks: body.images === 'link',
      // With links there is nothing to fetch; skipping the pass keeps a slice of
      // rows to seconds instead of thousands of refusals.
      noImages: body.images === 'link',
    });
  } catch (e: unknown) {
    return NextResponse.json(
      { error: (e as Error).message, stage: 'import', resumeFrom: startAt },
      { status: 500 },
    );
  }

  // `processed` is already absolute within the file's rows when no offset is
  // used; with one, the loop reports the window it covers, so add the start.
  const done = Math.min(startAt + (result.processed || 0), lines.length);
  writeJournal(body.url, lines.length, digest, done);

  // The rows are committed. Purge the public caches or the catalogue stays as it
  // was until the next deploy — the classic "I imported 5,000 products and none
  // of them are on the site" bug.
  revalidateCatalogue();

  return NextResponse.json({
    mode: 'import',
    rows: lines.length,
    processed: done,
    remaining: lines.length - done,
    done: done >= lines.length,
    created: result.created,
    updated: result.updated,
    refused: result.refused,
    imagesStored: result.imagesStored,
    imagesFailed: result.imagesFailed,
    publish: result.publish,
    refusals: result.refusals,
    resumeFrom: done,
    note:
      done >= lines.length
        ? 'All rows imported. Products keep the status the file gave them.'
        : `Call again to continue from row ${done.toLocaleString()}.`,
  });
}
