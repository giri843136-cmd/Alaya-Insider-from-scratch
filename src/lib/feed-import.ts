/**
 * ONE IMPORT ENGINE, THREE DOORS.
 *
 * The panel's upload box, the CLI (`npm run import:feed`) and the new
 * "import from a link" box all have to do exactly the same thing to a row:
 * fetch its image, parse it, and write it through `applyRowLoop`. Before this
 * module the CLI carried its own copy of that loop, which is the classic way a
 * second door drifts from the first — one gets a fix, the other keeps the bug.
 *
 * So the loop lives here once and everything calls it:
 *
 *   - `importCsvInBatches`  — a whole CSV in memory: used when the file came
 *     from a link, from an archive, or from the CLI.
 *   - `fetchCsvFromLink`    — download a CSV from the owner's Drive (or any
 *     `https` link) without going through a browser upload at all.
 *
 * WHAT THIS FILE DOES NOT DO: decide policy. Category existence, duplicate
 * titles, brand creation, publication — all of that is `parseImportCsv` and
 * `applyRowLoop`, unchanged. This is sequencing, not rules.
 */
import { parseImportCsv } from './product-import';
import { assertPublicRemoteUrl } from './remote-fetch-guard';
import { buildIdentityMaps, applyRowLoop, type IdentityMaps } from './import-apply';
import { intakeImages, driveImageId } from './image-intake';
import { validateProductPublish } from './product-write-validation';
import { driveDownloadUrl, isGoogleDriveLink } from './image-intake';
import { countPermittedSupplierLinks, isPermittedSupplierImageLink } from './linked-supplier-images';
import { findZipEntry, listZipEntries } from './supplier-image-archive';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import type Database from 'better-sqlite3';

/**
 * Count permitted supplier links in one CSV chunk.
 *
 * Deliberately a text scan, not a parse: this runs on every batch solely to
 * report a number, and a second full parse of 197 MB to produce a progress line
 * would cost more than the import. The URLs it finds are the ones the parser will
 * accept, because both use `isPermittedSupplierImageLink` — the same allowlist.
 */
function countPermittedSupplierLinksInChunk(chunk: string): number {
  const urls = chunk.match(/https?:\/\/[^\s,"|;]+/gi) || [];
  return countPermittedSupplierLinks(
    urls.map((url) => ({ primary_image: url })),
  );
}

/** Rows per transaction. Under the 400-image ceiling of one intake run. */
export const IMPORT_BATCH_SIZE = 380;

/**
 * Refuse an absurd download before it eats the host's memory.
 *
 * The big feed is ~188 MB; 512 MB leaves room for a larger one without letting
 * a wrong link (a video, a zip, a Drive folder) pull a gigabyte into a web
 * request.
 */
export const MAX_LINK_CSV_BYTES = 512 * 1024 * 1024;

/** How long a whole link import may spend before it must stop and report. */
export const LINK_IMPORT_TIME_BUDGET_MS = 15 * 60 * 1000;

/**
 * The budget for ONE streamed request, deliberately far shorter than the one
 * above.
 *
 * A streamed zip is a single long response. Measured here it took 356 s for
 * 56,769 rows, but the production host sits behind LiteSpeed, whose proxy
 * timeout is not ours to read — a request that outlives it fails at the EDGE
 * while the import keeps writing, and the panel is told "that did not work"
 * about an import that half succeeded. Four minutes leaves a wide margin under
 * any proxy default, and costs the owner nothing: the panel's press LOOPS, and
 * the journal makes each follow-up request resume exactly where the last stopped.
 */
export const ARCHIVE_IMPORT_TIME_BUDGET_MS = 4 * 60 * 1000;

export type BatchImportOptions = {
  userId: string;
  batchSize?: number;
  /** Skip image downloading entirely (rows with external images are then refused). */
  noImages?: boolean;
  /** Reuse images already stored and only write product rows. */
  skipImages?: boolean;
  /**
   * Show a PERMITTED supplier CDN link as the image instead of refusing the row
   * because no copy could be downloaded. See `linked-supplier-images.ts`.
   *
   * A caller turns this on deliberately for one import. It is NOT implied by
   * `noImages` or by a failed download: an import that says "download the
   * pictures" and cannot must still report that honestly, not silently switch to
   * displaying a link and call it success.
   */
  allowSupplierImageLinks?: boolean;
  /**
   * Pictures that arrived as FILES, not links (a multi-volume archive the owner
   * built where the supplier CDN could be reached). Called with each batch's CSV
   * before any download is attempted, and must return it with the image cells it
   * can resolve rewritten to site-local paths.
   *
   * It is per BATCH on purpose: the whole file is 197 MB, and rewriting it in one
   * `String.replace` would hold three copies of it in memory on a small server.
   * A batch is ~1.3 MB, so peak memory does not grow with the catalogue.
   */
  imagesFromFiles?: (chunk: string) => string;
  /** Called after each batch, for a progress line. Never throws. */
  onProgress?: (p: BatchProgress) => void;
  /** Stop after this many rows (a pilot run). 0/undefined = all of them. */
  limit?: number;
  /**
   * Start at this 0-based row index. Complements `limit`: a caller holding the
   * whole file can take any window of it without re-slicing the CSV itself.
   */
  offset?: number;
  /** Wall-clock ceiling for the image work; the loop stops cleanly when hit. */
  timeBudgetMs?: number;
};

export type BatchProgress = {
  processed: number;
  total: number;
  created: number;
  updated: number;
  refused: number;
  imagesStored: number;
  imagesFailed: number;
};

export type BatchImportResult = BatchProgress & {
  /** First refusals, trimmed — enough to act on, not a 56k-row dump. */
  refusals: Array<{ name: string; error: string }>;
  /**
   * What happened to publication. The feed files carry `status=draft`, so rows
   * import and then do not appear on the site — the exact gap between "imported"
   * and "for sale". This is the honest count, not a promise.
   */
  publish: {
    /** Rows the file asked to publish. */
    requested: number;
    /** Of those, how many the site's own publish gate accepts. */
    ready: number;
    /** Of those, how many it would refuse — with the distinct reasons. */
    blocked: number;
    reasons: Array<{ reason: string; count: number }>;
  };
  /** True when `limit` or `timeBudgetMs` stopped the run early. */
  incomplete: boolean;
  /** Set when a batch could not be written after retries. Nothing after it ran. */
  lastError?: string;
  /** Rows left for a follow-up run. */
  remaining: number;
  /**
   * Images the import will display as a permitted supplier CDN link rather than
   * a stored copy. Non-zero only when the caller asked for that explicitly.
   */
  linkedImages: number;
};

export type Refusal = { name: string; error: string };

/**
 * Split a CSV into a header plus data lines.
 *
 * Deliberately does NOT split on commas: product names in these files contain
 * quoted commas, and a naive split silently cuts the wrong cell — which is how
 * an importer "skips" rows that were never malformed.
 */
export function splitCsvLines(csv: string): { header: string; lines: string[]; trailingNewline: boolean } {
  const normalized = csv.replace(/^\uFEFF/, '');
  const trailingNewline = /\r?\n$/.test(normalized);
  const records: string[] = [];
  let start = 0;
  let inQuotes = false;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (ch === '"') {
      if (inQuotes && normalized[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === '\n' && !inQuotes) {
      let end = i;
      if (end > start && normalized[end - 1] === '\r') end -= 1;
      records.push(normalized.slice(start, end));
      start = i + 1;
    }
  }
  if (start < normalized.length) {
    let end = normalized.length;
    if (end > start && normalized[end - 1] === '\r') end -= 1;
    records.push(normalized.slice(start, end));
  }
  if (records.length && records[records.length - 1] === '') records.pop();
  const header = records.shift() ?? '';
  return { header, lines: records, trailingNewline };
}

/**
 * ONE batch, end to end: images → parse → write → judge → count.
 *
 * Extracted from the loop so the string path and the STREAM path cannot drift:
 * a rule fixed here is fixed for both. Returns false when the batch could not be
 * written (the caller stops and reports `lastError`).
 */
async function runBatch(
  db: Database.Database,
  chunk: string,
  rowsInChunk: number,
  opts: BatchImportOptions,
  identity: IdentityMaps,
  result: BatchImportResult,
  counters: { linkedImages: number },
): Promise<boolean> {
  const originalCsv = chunk;
  // 0. pictures that are already FILES (see the note in importCsvInBatches).
  if (opts.imagesFromFiles) chunk = opts.imagesFromFiles(chunk);

  // 1. images, exactly as the route does it (see the note in importCsvInBatches)
  let resolveImageUrl: ((url: string) => string | null) | undefined;
  if (opts.allowSupplierImageLinks) {
    counters.linkedImages += countPermittedSupplierLinksInChunk(chunk);
  } else if (!opts.noImages) {
    const intake = await intakeImages(chunk, opts.skipImages ? { maxImages: 0 } : {});
    chunk = intake.csv;
    result.imagesStored += intake.stored;
    result.imagesFailed += intake.failed;
    resolveImageUrl = (u: string) => {
      const id = driveImageId(u);
      if (id && intake.byId[id]) return intake.byId[id];
      for (const token of u.match(/[A-Za-z0-9_-]{20,}/g) || []) {
        if (intake.byId[token]) return intake.byId[token];
      }
      return null;
    };
  }

  // 2. parse, then write, in one transaction per batch.
  const parsed = parseImportCsv(chunk, {
    resolveImageUrl,
    originalCsv,
    allowSupplierImageLinks: opts.allowSupplierImageLinks === true,
  });
  const outcomes: Array<{ name?: string; error?: unknown; updated?: boolean; productId?: string }> = [];
  // A write failure (SQLITE_BUSY from a visitor-facing reader, a full disk) must
  // not read as "every remaining row was refused": retry, then stop and say so.
  let written = false;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3 && !written; attempt++) {
    outcomes.length = 0;
    try {
      db.transaction(() => {
        applyRowLoop(db, parsed.rows, opts.userId, identity, outcomes as never);
      })();
      written = true;
    } catch (e: unknown) {
      lastError = e;
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
  }
  if (!written) {
    result.incomplete = true;
    result.lastError = lastError instanceof Error ? lastError.message : String(lastError ?? 'write failed');
    return false;
  }

  for (const r of outcomes) {
    if (r.error) {
      result.refused++;
      if (result.refusals.length < 25) {
        result.refusals.push({ name: String(r.name ?? '(unnamed)'), error: String(r.error) });
      }
      continue;
    }
    if (r.updated) result.updated++;
    else result.created++;

    // Ask the SITE's gate whether this row would go live.
    if (r.productId) judgePublication(db, r.productId, result.publish);
  }

  result.processed += rowsInChunk;
  result.remaining = Math.max(0, result.total - result.processed);

  // Rows live in the WAL once the batch commits. Handing the pages back keeps a
  // long import at a flat resident size instead of creeping upward.
  try {
    db.pragma('wal_checkpoint(PASSIVE)');
  } catch {
    /* a checkpoint that cannot run must not stop an import that worked */
  }

  try {
    opts.onProgress?.({ ...result });
  } catch {
    /* progress reporting must never break an import */
  }
  return true;
}

/**
 * Import rows in batches, through the same functions the panel uses.
 *
 * Idempotent by construction: identity is (sku, title), so running the same
 * file twice updates rather than duplicates. That is what makes a resumed or
 * repeated link import safe.
 */
export async function importCsvInBatches(
  db: Database.Database,
  csv: string,
  opts: BatchImportOptions,
): Promise<BatchImportResult> {
  const { header, lines } = splitCsvLines(csv);
  /**
   * The window this call owns: [first, end). `offset` exists so a caller holding
   * the whole file can take any window WITHOUT cutting a copy of it — cutting a
   * 30,000-row slice of a 197 MB feed builds a 104 MB string, which is how a
   * link import ran a dev server out of memory. Only one batch is ever in hand.
   */
  const first = Math.max(0, Math.min(opts.offset ?? 0, lines.length));
  const windowEnd =
    opts.limit && opts.limit > 0 ? Math.min(first + opts.limit, lines.length) : lines.length;
  const total = windowEnd - first;
  const batchSize = Math.max(1, opts.batchSize ?? IMPORT_BATCH_SIZE);
  // `timeBudgetMs: 0` means NO time is available (a caller that must not start
  // work). Treating 0 as falsy would turn "don't run" into "run forever".
  const deadline = opts.timeBudgetMs != null ? Date.now() + opts.timeBudgetMs : Infinity;

  const result: BatchImportResult = {
    processed: 0,
    total,
    created: 0,
    updated: 0,
    refused: 0,
    imagesStored: 0,
    imagesFailed: 0,
    refusals: [],
    publish: { requested: 0, ready: 0, blocked: 0, reasons: [] },
    incomplete: false,
    remaining: 0,
    linkedImages: 0,
  };
  const counters = { linkedImages: 0 };
  const identity = buildIdentityMaps(db);

  for (let offset = 0; offset < total; offset += batchSize) {
    // Time budget is checked BETWEEN batches, so a stop never leaves a
    // half-written transaction behind.
    if (Date.now() >= deadline) {
      result.incomplete = true;
      break;
    }

    const slice = lines.slice(first + offset, Math.min(first + offset + batchSize, windowEnd));
    const chunk = `${header}\n${slice.join('\n')}\n`;
    const ok = await runBatch(db, chunk, slice.length, opts, identity, result, counters);
    if (!ok) break;
  }

  if (first + result.processed < lines.length) result.incomplete = true;
  result.remaining = Math.max(0, lines.length - (first + result.processed));
  result.linkedImages = counters.linkedImages;
  return result;
}

/**
 * The CSV inside a zip, one LINE at a time.
 *
 * The single place the archive's bytes become text. `importArchiveInBatches` and
 * `surveyArchive` both consume this, so "how a zip is read" has one answer: a
 * 1 MB inflate window, whole lines only, a TextDecoder that carries a split
 * multi-byte character to the next window. Nothing here ever holds the file.
 */
async function* archiveCsvLines(entry: {
  name: string;
  method: number;
  payload: Buffer;
}): AsyncGenerator<string> {
  const decoder = new TextDecoder('utf-8');
  const source: AsyncIterable<Buffer> =
    entry.method === 0
      ? Readable.from([entry.payload])
      : Readable.from([entry.payload]).pipe(zlib.createInflateRaw({ chunkSize: 1024 * 1024 }));

  let pending = '';
  let inQuotes = false;
  const extractRecords = (buf: string, eof: boolean): { records: string[]; rest: string } => {
    const out: string[] = [];
    let start = 0;
    for (let i = 0; i < buf.length; i++) {
      const ch = buf[i];
      if (ch === '"') {
        if (inQuotes && buf[i + 1] === '"') {
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === '\n' && !inQuotes) {
        const rec = buf.slice(start, i).replace(/\r$/, '');
        if (rec !== '') out.push(rec);
        start = i + 1;
      }
    }
    let rest = buf.slice(start);
    if (eof && rest.trim() !== '') {
      out.push(rest.replace(/\r$/, ''));
      rest = '';
    }
    return { records: out, rest };
  };

  for await (const piece of source) {
    pending += decoder.decode(piece, { stream: true });
    if (!pending.length) continue;
    const { records, rest } = extractRecords(pending, false);
    pending = rest;
    for (const rec of records) yield rec;
  }
  pending += decoder.decode();
  const tail = pending.replace(/^\uFEFF/, '');
  if (tail.trim() !== '') {
    const { records } = extractRecords(tail, true);
    for (const rec of records) yield rec;
  }
}

/** What a preview can say about a zip without writing anything. */
export type ArchiveSurvey = {
  header: string;
  rows: number;
  sample: string[];
  /** Rows that would be carried by a permitted supplier image link. */
  permittedLinks: number;
  entry: string;
  uncompressedSize: number;
};

/**
 * Read a zip's CSV without importing it: the header, the row count, the first
 * fifty rows, and how many supplier image links it carries.
 *
 * This exists because the panel's preview used to answer from a full string. On a
 * zip that string is the 384 MB heap spike, so the preview would have crashed
 * before the import ever started — a preview that cannot be bought cheaply is
 * worse than none.
 */
export async function surveyArchive(
  archive: Buffer,
  opts: { maxBytes?: number; sampleRows?: number } = {},
): Promise<ArchiveSurvey> {
  const maxBytes = opts.maxBytes ?? MAX_LINK_CSV_BYTES;
  const wantSample = opts.sampleRows ?? 50;
  const entry = findZipEntry(archive, (n) => /\.csv$/i.test(n), {
    maxArchiveBytes: maxBytes,
    maxEntryBytes: maxBytes,
    maxEntries: 200,
  });
  if (!entry) {
    throw new Error('That zip has no .csv in it. The import reads a CSV — put the CSV in the zip and share it again.');
  }

  let header = '';
  let rows = 0;
  let permittedLinks = 0;
  const sample: string[] = [];
  for await (const line of archiveCsvLines(entry)) {
    if (!header) {
      header = line.replace(/^\uFEFF/, '');
      continue;
    }
    rows++;
    if (sample.length < wantSample) sample.push(line);
    // Per line, not per file: a URL cannot span a newline, and a whole-file
    // regex on 188 MB is itself a megabyte-scale allocation per match attempt.
    for (const u of line.match(/https?:\/\/[^\s,"|;]+/gi) || []) {
      if (isPermittedSupplierImageLink(u)) permittedLinks++;
    }
  }

  return {
    header,
    rows,
    sample,
    permittedLinks,
    entry: entry.name,
    uncompressedSize: entry.uncompressedSize,
  };
}

/**
 * Import a link-served file WITHOUT holding it in memory.
 *
 * The panel's host gives a Node process a few hundred MB. Reading the owner's
 * 19.8 MB zip the obvious way costs 388 MB of heap before row one: the CSV is
 * inflated to a Buffer (188 MB), converted to a string (384 MB of UTF-16) and
 * then split again. That is a crash on the one import he was asked to press.
 *
 * This walks the archive as a STREAM: inflate a bounded piece, cut whole lines
 * off the end, import them as batches, keep the tail. Peak memory is one batch
 * plus one inflate window, whatever the file's size.
 *
 * SAME RULES as the string path, because it calls the same `runBatch`: identity
 * maps built once, three write retries, the publish gate asked per row, WAL
 * checkpointed per batch. It is a different way to READ the bytes, not a second
 * importer.
 */
export async function importArchiveInBatches(
  db: Database.Database,
  archive: Buffer,
  opts: BatchImportOptions & {
    /** 0-based row to start at, across the whole file. */
    offset?: number;
    /** Rows this call may import at most. 0/undefined = the whole file. */
    limit?: number;
  },
): Promise<BatchImportResult & { header: string; totalRows: number; fromArchiveEntry: string | null }> {
  const entry = findZipEntry(archive, (n) => /\.csv$/i.test(n), {
    maxArchiveBytes: MAX_LINK_CSV_BYTES,
    maxEntryBytes: MAX_LINK_CSV_BYTES,
    maxEntries: 200,
  });
  if (!entry) {
    const names =
      listZipEntries(archive, { maxArchiveBytes: MAX_LINK_CSV_BYTES, maxEntryBytes: MAX_LINK_CSV_BYTES, maxEntries: 200 })
        .slice(0, 5)
        .join(', ') || 'nothing';
    throw new Error(`That zip has no .csv in it (it holds: ${names}). The import reads a CSV — put the CSV in the zip and share it again.`);
  }

  const batchSize = Math.max(1, opts.batchSize ?? IMPORT_BATCH_SIZE);
  const timeBudgetMs = opts.timeBudgetMs;
  const deadline = timeBudgetMs != null ? Date.now() + timeBudgetMs : Infinity;
  const first = Math.max(0, opts.offset ?? 0);
  const windowEnd = opts.limit && opts.limit > 0 ? first + opts.limit : Infinity;

  const result: BatchImportResult & { header: string; totalRows: number; fromArchiveEntry: string | null } = {
    processed: 0,
    total: 0,
    created: 0,
    updated: 0,
    refused: 0,
    imagesStored: 0,
    imagesFailed: 0,
    refusals: [],
    publish: { requested: 0, ready: 0, blocked: 0, reasons: [] },
    incomplete: false,
    remaining: 0,
    linkedImages: 0,
    header: '',
    totalRows: 0,
    fromArchiveEntry: entry.name,
  };
  const counters = { linkedImages: 0 };


  let header: string | null = null;
  let index = 0; // 0-based row index within the FILE (header excluded)
  const identity = buildIdentityMaps(db);

  /** Import `take` rows, honouring the window. Returns false to stop the run. */
  const flush = async (take: string[]): Promise<boolean> => {
    const at = index;
    index += take.length;
    // Outside the requested window: counted, not written.
    if (index <= first || at >= windowEnd) return true;
    const clipped = take.slice(Math.max(0, first - at), Math.max(0, Math.min(take.length, windowEnd - at)));
    if (!clipped.length) return true;
    const ok = await runBatch(db, `${header}\n${clipped.join('\n')}\n`, clipped.length, opts, identity, result, counters);
    if (!ok) return false;
    if (Date.now() >= deadline) {
      result.incomplete = true;
      return false;
    }
    return true;
  };

  let buffer: string[] = [];
  for await (const line of archiveCsvLines(entry)) {
    if (header === null) {
      header = line;
      result.header = header;
      continue;
    }
    buffer.push(line);
    if (buffer.length >= batchSize) {
      const take = buffer;
      buffer = [];
      if (!(await flush(take))) {
        result.incomplete = true;
        result.totalRows = index;
        result.total = result.processed;
        result.remaining = Math.max(0, index - (first + result.processed));
        result.linkedImages = counters.linkedImages;
        return result;
      }
    }
  }
  if (buffer.length) {
    if (!(await flush(buffer))) {
      result.incomplete = true;
      result.totalRows = index;
      result.total = result.processed;
      result.remaining = Math.max(0, index - (first + result.processed));
      result.linkedImages = counters.linkedImages;
      return result;
    }
  }

  result.totalRows = index;
  result.total = index;
  result.remaining = Math.max(0, index - result.processed);
  if (result.remaining > 0) result.incomplete = true;
  result.linkedImages = counters.linkedImages;
  return result;
}

/**
 * Is this imported row actually publishable? Ask the site's own gate.
 *
 * The feed says what happened to the row, not what will happen on the site: a
 * `draft`, or a `published` row whose copy fails the claim gate, is not live.
 * Reasons are counted by KIND, not repeated per row, so 4,000 identical failures
 * read as one line with a number.
 */
function judgePublication(
  db: Database.Database,
  productId: string,
  tally: BatchImportResult['publish'],
): void {
  try {
    const row = db
      .prepare(
        `SELECT p.*, c.id AS category_id, b.id AS brand_id
           FROM products p
           LEFT JOIN categories c ON c.id = p.category_id
           LEFT JOIN brands b ON b.id = p.brand_id
          WHERE p.id = ?`,
      )
      .get(productId) as Record<string, unknown> | undefined;
    if (!row) return;
    if (String(row.status ?? '') !== 'published') return; // the file did not ask
    tally.requested++;
    const problems = validateProductPublish(row, row);
    if (!problems.length) {
      tally.ready++;
      return;
    }
    tally.blocked++;
    for (const reason of problems) {
      const key = reason.replace(/"[^"]*"/g, '"…"').slice(0, 120);
      const found = tally.reasons.find((x) => x.reason === key);
      if (found) found.count++;
      else tally.reasons.push({ reason: key, count: 1 });
    }
  } catch {
    // A publication probe must never fail an import that already wrote its rows.
  }
}

/* ── importing straight from a link ──────────────────────────────────────── */

export type LinkFetchResult = {
  csv: string;
  /** The bytes, so the caller can store or hash the original. */
  bytes: number;
  /** Where it really came from, after a Drive id was resolved to a download URL. */
  resolvedUrl: string;
  /**
   * Set when the link served an ARCHIVE and the CSV was read out of it.
   *
   * A 197 MB CSV cannot be uploaded through a door that stops at 100 MB, so the
   * only link a person can actually share is a zip. Refusing that with "that
   * link returned a web page" was simply wrong: it returned a zip, and the CSV
   * inside it is the file the import wants.
   */
  fromArchive?: { archive: string; entry: string; entries: number };
  /**
   * The archive ITSELF, still compressed, when the link served one.
   *
   * `csv` is '' in that case — inflating a 188 MB entry only to throw the string
   * away is the 388 MB heap spike this field exists to avoid. The caller streams
   * the archive with `importArchiveInBatches` instead.
   */
  archiveBuffer?: Buffer;
  /** Name and sizes of the CSV inside `archiveBuffer`, decided without inflating it. */
  archiveEntry?: { name: string; method: number; uncompressedSize: number; entries: number };
};

/**
 * Turn any link the owner might paste into a direct download URL.
 *
 * Google Drive's share links (`/file/d/<id>/view`) serve an HTML viewer, not
 * the file, so they must be rewritten to the `uc?export=download` form. A
 * Drive file large enough to need a virus-scan interstitial is handled by
 * `fetchCsvFromLink` (it looks for the confirm token).
 */
export function toDownloadUrl(raw: string): string {
  const url = raw.trim();
  if (!/^https?:\/\//i.test(url)) {
    throw new Error('That is not a link — paste an https:// address to the CSV');
  }
  if (isGoogleDriveLink(url)) {
    const id = driveImageId(url);
    if (!id) {
      throw new Error(
        'That Google Drive link does not contain a file id. Use Share → Copy link on the FILE itself, not on the folder.',
      );
    }
    return driveDownloadUrl(id);
  }
  return url;
}

/**
 * The URLs worth asking for a Drive file, best first.
 *
 * `drive.usercontent.google.com/download` is what the virus-scan page itself
 * posts to, and it serves the bytes to a plain server-side fetch. The legacy
 * `drive.google.com/uc?export=download` form is kept second: it still works for
 * small files in some regions, so removing it would trade one failure for
 * another. Both are built from the file id, never from the pasted text.
 */
function driveFetchUrls(url: string): string[] {
  const id = driveImageId(url);
  if (!id) return [url];
  const fileId = encodeURIComponent(id);
  return [
    `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`,
    url,
  ];
}

/**
 * What Drive's virus-scan interstitial is actually asking for.
 *
 * The page is a FORM, and Drive's own signature is not in the fields a plain
 * scan for `confirm` picks up. Newer pages post to
 * `https://drive.usercontent.google.com/download` with a set of hidden inputs
 * (`id`, `export`, `confirm`, `uuid`, `at`, `resourcekey`, …). The old code read
 * only the confirm token and re-requested the DEPRECATED `drive.google.com/uc`
 * URL, which answers the same interstitial again — so the owner was told his own
 * link "returned a web page" while a browser opened the file fine.
 *
 * This rebuilds the submission: the action URL, plus every hidden field on the
 * form, as a GET. That is what pressing the button does.
 */
function driveConfirmRequest(html: string): string | null {
  // 1. The form itself, when the page has one.
  const formMatch = /<form[^>]*id="download-form"[^>]*>([\s\S]*?)<\/form>/i.exec(html)
    ?? /<form[^>]*action="[^"]*download[^"]*"[^>]*>([\s\S]*?)<\/form>/i.exec(html);
  if (formMatch) {
    const openTag = html.slice(0, formMatch.index).concat(formMatch[0].slice(0, formMatch[0].indexOf('>') + 1));
    const action = /action="([^"]+)"/i.exec(openTag)?.[1]
      ?? /action="([^"]+)"/i.exec(formMatch[0])?.[1];
    if (action) {
      try {
        const target = new URL(action.replace(/&amp;/g, '&'), 'https://drive.google.com');
        // GET submission: every hidden input becomes a query parameter.
        for (const input of formMatch[0].matchAll(/<input[^>]+>/gi)) {
          const tag = input[0];
          const name = /name="([^"]+)"/i.exec(tag)?.[1];
          const value = /value="([^"]*)"/i.exec(tag)?.[1] ?? '';
          if (name && !target.searchParams.has(name)) {
            target.searchParams.set(name.replace(/&amp;/g, '&'), value.replace(/&amp;/g, '&'));
          }
        }
        return target.toString();
      } catch {
        /* fall through to the confirm-token shape */
      }
    }
  }

  // 2. No usable form: the confirm token alone, as before.
  const patterns = [
    /name="confirm"\s+value="([^"]+)"/i,
    /confirm=([0-9A-Za-z_-]{4,})/,
  ];
  for (const p of patterns) {
    const m = html.match(p);
    if (m) return m[1];
  }
  return null;
}

/**
 * Download a CSV from a link.
 *
 * Errors are written for the owner, not for a stack trace: every failure says
 * what to do about it (share the file as "Anyone with the link", paste the file
 * link not the folder link, and so on).
 */
export async function fetchCsvFromLink(
  raw: string,
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number; maxBytes?: number } = {},
): Promise<LinkFetchResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 120_000;
  const maxBytes = opts.maxBytes ?? MAX_LINK_CSV_BYTES;
  const url = toDownloadUrl(raw);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const fetchSafe = async (targetUrl: string): Promise<Response> => {
    const skipDns = Boolean(opts.fetchImpl);
    let current = targetUrl;
    for (let hop = 0; hop < 6; hop += 1) {
      await assertPublicRemoteUrl(current, { skipDns });
      const r = await fetchImpl(current, { redirect: 'manual', signal: controller.signal });
      if (r.status >= 300 && r.status < 400) {
        const loc = r.headers.get('location');
        if (!loc) return r;
        current = new URL(loc, current).toString();
        continue;
      }
      return r;
    }
    throw new Error('Too many redirects while downloading feed');
  };

  try {
    // Drive's `uc?export=download` endpoint is the OLD one and answers an HTML
    // consent/viewer page to non-browser clients. `drive.usercontent.google.com`
    // is the endpoint Drive's own interstitial posts to and it returns the file
    // itself. Ask there first; the old shape stays as the fallback so a link
    // that works today cannot regress.
    const candidates = isGoogleDriveLink(url) ? driveFetchUrls(url) : [url];
    let res = await fetchSafe(candidates[0]);
    let buf = await readCappedBytes(res, maxBytes);

    // If the modern endpoint handed back a page, try the other shape before
    // starting the interstitial dance — cheaper than parsing a form that may
    // not be there.
    for (const alt of candidates.slice(1)) {
      if (!looksLikeHtml(buf.toString('utf8'))) break;
      res = await fetchSafe(alt);
      buf = await readCappedBytes(res, maxBytes);
    }

    // Drive answers a big file with an HTML page instead of the bytes: a consent
    // wall, or the virus-scan interstitial that carries a signed form. Submit
    // that form the way the browser does — the ACTION URL plus its hidden
    // fields — and use the real bytes. Retrying the deprecated `uc` URL is what
    // told the owner his own link "returned a web page".
    if (looksLikeHtml(buf.toString('utf8')) && isGoogleDriveLink(url)) {
      const followUp = driveConfirmRequest(buf.toString('utf8'));
      if (followUp) {
        const next = /^https?:/i.test(followUp)
          ? followUp
          : (() => {
              const again = new URL(url);
              again.searchParams.set('confirm', followUp);
              return again.toString();
            })();
        res = await fetchSafe(next);
        buf = await readCappedBytes(res, maxBytes);
      }
    }

    // Some large files are still gated after the form (`uc?export=download`
    // keeps answering HTML for the first few tries). One more pass through the
    // SAME submission path costs one request and removes a whole class of
    // "works in my browser" reports.
    if (looksLikeHtml(buf.toString('utf8')) && isGoogleDriveLink(url)) {
      const followUp = driveConfirmRequest(buf.toString('utf8'));
      if (followUp) {
        const next = /^https?:/i.test(followUp)
          ? followUp
          : (() => {
              const again = new URL(url);
              again.searchParams.set('confirm', followUp);
              return again.toString();
            })();
        res = await fetchSafe(next);
        buf = await readCappedBytes(res, maxBytes);
      }
    }

    if (!res.ok) {
      throw new Error(
        `The link answered ${res.status}. ` +
          (res.status === 404
            ? 'Check the file still exists and the link is for the file, not a folder.'
            : res.status === 403
              ? 'Share the file as "Anyone with the link" and try again.'
              : 'Try the link in a browser to see what it returns.'),
      );
    }
    // An ARCHIVE is a perfectly good transport for a CSV that is too big to
    // upload. Read the CSV out of it rather than sending the owner to unzip and
    // re-upload a file he cannot upload in the first place.
    // An ARCHIVE is a perfectly good transport for a CSV that is too big to
    // upload. Locate the CSV in the central directory WITHOUT inflating it: the
    // caller streams it, so a 188 MB entry never becomes a 188 MB Buffer plus a
    // 384 MB string on a host capped at 200 MB of heap.
    const archive = looksLikeZip(buf) ? describeArchive(buf, maxBytes) : null;
    if (archive) {
      return {
        csv: '',
        bytes: archive.uncompressedSize,
        resolvedUrl: url,
        fromArchive: archive.source,
        archiveBuffer: buf,
        archiveEntry: archive.entry,
      };
    }

    const text = buf.toString('utf8');
    if (looksLikeHtml(text)) {
      throw new Error(
        'That link returned a web page, not a CSV. Use Share → Copy link on the file itself, ' +
          'and make sure the file is shared as "Anyone with the link".',
      );
    }
    const bytes = Buffer.byteLength(text, 'utf8');
    return { csv: text, bytes, resolvedUrl: url };
  } catch (e: unknown) {
    if (e instanceof Error && e.name === 'AbortError') {
      throw new Error(`The download did not finish within ${Math.round(timeoutMs / 1000)}s. Try again, or use the CLI.`);
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

function looksLikeHtml(text: string): boolean {
  const head = text.slice(0, 400).trimStart().toLowerCase();
  return head.startsWith('<!doctype html') || head.startsWith('<html') || head.startsWith('<?xml');
}

async function readCappedBytes(res: Response, maxBytes: number): Promise<Buffer> {
  const declared = Number(res.headers.get('content-length') || 0);
  if (declared && declared > maxBytes) {
    throw new Error(
      `That file is ${(declared / 1024 / 1024).toFixed(1)} MB — larger than the ${(maxBytes / 1024 / 1024).toFixed(0)} MB limit for a link import.`,
    );
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.byteLength > maxBytes) {
    throw new Error(`That file is larger than the ${(maxBytes / 1024 / 1024).toFixed(0)} MB limit for a link import.`);
  }
  return buf;
}

/** The first bytes of a file are `PK\x03\x04` when it is a zip. Signatures, not extensions. */
function looksLikeZip(buf: Buffer): boolean {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05);
}

/**
 * Locate the CSV inside a zip WITHOUT inflating it.
 *
 * A 197 MB catalogue compresses to ~20 MB and fits where the raw file cannot, so
 * a zip is the only link a person can actually share. Everything about which file
 * is "the CSV" is decided here, and every outcome says what it saw:
 *
 *   - exactly one .csv → that one;
 *   - several → the LARGEST, because a zip that also carries a manifest.csv or a
 *     README has one obvious candidate and several small ones; the choice is
 *     reported, never silent;
 *   - none → the entry names, so the next step is obvious.
 *
 * This reads the central directory only (see `findZipEntry`), so it costs the
 * compressed bytes — ~20 MB — and no more. The former version inflated every
 * entry here, which is what made a working download die at row zero.
 */
function describeArchive(
  buf: Buffer,
  maxBytes: number,
): {
  entry: { name: string; method: number; uncompressedSize: number; entries: number };
  source: { archive: string; entry: string; entries: number };
  uncompressedSize: number;
} | null {
  let entry;
  try {
    entry = findZipEntry(buf, (n) => /\.csv$/i.test(n), {
      maxArchiveBytes: maxBytes,
      maxEntryBytes: maxBytes,
      maxEntries: 200,
    });
  } catch (e: unknown) {
    throw new Error(
      `That link served a zip this import could not read (${(e as Error).message}). ` +
        "Zip the CSV alone and share that, or paste the CSV's own link.",
    );
  }

  if (!entry) {
    const named =
      listZipEntries(buf, { maxArchiveBytes: maxBytes, maxEntryBytes: maxBytes, maxEntries: 200 })
        .slice(0, 5)
        .join(', ') || 'nothing';
    throw new Error(
      `That zip has no .csv in it (it holds: ${named}). The import reads a CSV — put the CSV in the zip and share it again.`,
    );
  }

  const names = listZipEntries(buf, { maxArchiveBytes: maxBytes, maxEntryBytes: maxBytes, maxEntries: 200 });
  const csvCount = names.filter((n) => /\.csv$/i.test(n)).length;
  const archive = names.some((n) => /\.zip$/i.test(n)) ? 'nested' : 'zip';
  return {
    entry: { name: entry.name, method: entry.method, uncompressedSize: entry.uncompressedSize, entries: csvCount },
    source: { archive, entry: entry.name, entries: csvCount },
    uncompressedSize: entry.uncompressedSize,
  };
}
