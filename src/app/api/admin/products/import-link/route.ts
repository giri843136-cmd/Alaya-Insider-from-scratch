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
  splitCsvLines,
  LINK_IMPORT_TIME_BUDGET_MS,
} from '@/lib/feed-import';
import { parseImportCsv } from '@/lib/product-import';
import { revalidateCatalogue } from '@/lib/revalidate';

export const runtime = 'nodejs';
export const maxDuration = 800;

/** A slice per call: enough to make progress, short enough to answer. */
const SLICE_ROWS = 4000;

type Body = {
  url?: unknown;
  mode?: unknown;
};

function parseBody(raw: unknown): { url: string; mode: 'preview' | 'import' } {
  const body = (raw ?? {}) as Body;
  const url = typeof body.url === 'string' ? body.url.trim() : '';
  if (!url) throw new Error('Paste the CSV link first.');
  const mode = body.mode === 'import' ? 'import' : 'preview';
  return { url, mode };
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
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { url: string; mode: 'preview' | 'import' };
  try {
    body = parseBody(await req.json().catch(() => ({})));
  } catch (e: unknown) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }

  await ensureDbReady();
  const db = getDb();

  // 1. Download the file from the link.
  let csv: string;
  let bytes: number;
  try {
    const fetched = await fetchCsvFromLink(body.url);
    csv = fetched.csv;
    bytes = fetched.bytes;
  } catch (e: unknown) {
    return NextResponse.json(
      { error: (e as Error).message, stage: 'download' },
      { status: 502 },
    );
  }

  const { header, lines } = splitCsvLines(csv);
  if (!header || !lines.length) {
    return NextResponse.json(
      { error: 'That file has a header but no rows — check it is the CSV you meant.', stage: 'download' },
      { status: 400 },
    );
  }

  // Identity of the BYTES, so a replaced file at the same URL is a new import.
  const digest = contentDigest(csv);

  // 2. Preview: what would happen, writing nothing.
  if (body.mode === 'preview') {
    // Parse a sample for the refusal report, but count the whole file: the
    // number that matters to the owner is the file's size, not the sample's.
    const sample = `${header}\n${lines.slice(0, 50).join('\n')}\n`;
    const parsed = parseImportCsv(sample, { resolveImageUrl: () => null });
    const needsImage = parsed.rows.filter((r) => r.errors.length).length;
    return NextResponse.json({
      mode: 'preview',
      rows: lines.length,
      bytes,
      sampleChecked: parsed.rows.length,
      sampleNeedsImage: needsImage,
      resumeFrom: readJournal(body.url, lines.length, digest),
      note:
        'Preview only — nothing was written. Import downloads each row\'s image and ' +
        'writes in batches; call again with mode "import" to start, and repeat to continue.',
    });
  }

  // 3. Import a bounded slice, resuming where the last call stopped.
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
  const sliceCsv = `${header}\n${lines.slice(startAt, sliceEnd).join('\n')}\n`;

  let result;
  try {
    result = await importCsvInBatches(db, sliceCsv, {
      userId: user.id,
      timeBudgetMs: LINK_IMPORT_TIME_BUDGET_MS,
    });
  } catch (e: unknown) {
    return NextResponse.json(
      { error: (e as Error).message, stage: 'import', resumeFrom: startAt },
      { status: 500 },
    );
  }

  const done = startAt + result.processed;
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
