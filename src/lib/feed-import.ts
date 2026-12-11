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
import { buildIdentityMaps, applyRowLoop } from './import-apply';
import { intakeImages, driveImageId } from './image-intake';
import { validateProductPublish } from './product-write-validation';
import { driveDownloadUrl, isGoogleDriveLink } from './image-intake';
import { countPermittedSupplierLinks } from './linked-supplier-images';
import { readZip } from './supplier-image-archive';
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
  const all = normalized.split(/\r?\n/);
  // A trailing newline produces one empty final element; drop it so a 56,769-row
  // file reports 56,769 and not 56,770.
  if (all.length && all[all.length - 1] === '') all.pop();
  const header = all.shift() ?? '';
  return { header, lines: all, trailingNewline };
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
  let linkedImages = 0;
  const identity = buildIdentityMaps(db);

  for (let offset = 0; offset < total; offset += batchSize) {
    // Time budget is checked BETWEEN batches, so a stop never leaves a
    // half-written transaction behind.
    if (Date.now() >= deadline) {
      result.incomplete = true;
      break;
    }

    const slice = lines.slice(first + offset, Math.min(first + offset + batchSize, windowEnd));
    let chunk = `${header}\n${slice.join('\n')}\n`;

    // 0. pictures that are already FILES. This runs first, exactly as the panel
    //    does it: a file supplied in the archive is on disk before the download
    //    pass, so a link that can still be fetched is REUSED rather than
    //    downloaded a second time, and a link the CDN refuses is already resolved.
    if (opts.imagesFromFiles) chunk = opts.imagesFromFiles(chunk);

    // 1. images, exactly as the route does it
    //
    //    SKIPPED when the caller is displaying permitted supplier links: there is
    //    nothing to download, and asking the CDN 53,487 times to be told 403
    //    53,487 times is the flail this option exists to end. The count is
    //    reported as `linkedImages` instead, so the run still says what it did.
    let resolveImageUrl: ((url: string) => string | null) | undefined;
    if (opts.allowSupplierImageLinks) {
      linkedImages += countPermittedSupplierLinksInChunk(chunk);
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

    // 2. parse, then write, in one transaction per batch — a crash costs one
    //    batch, and a re-run picks up from the same place.
    const parsed = parseImportCsv(chunk, {
      resolveImageUrl,
      allowSupplierImageLinks: opts.allowSupplierImageLinks === true,
    });
    const outcomes: Array<{ name?: string; error?: unknown; updated?: boolean; productId?: string }> = [];
    // A write failure (SQLITE_BUSY from a visitor-facing reader, a full disk)
    // must not read as "every remaining row was refused": retry the batch, then
    // stop and say so, leaving the watermark at the last good batch so the next
    // call resumes exactly there.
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
      break;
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

      // Ask the SITE's gate whether this row would go live. Judging here, with
      // the same function the product editor calls, is the difference between
      // "imported 56,769" and "56,769 are actually for sale".
      if (r.productId) judgePublication(db, r.productId, result.publish);
    }

    result.processed += slice.length;
    // Absolute within the caller's WINDOW, never the whole file: the route adds
    // its own start row, so a resume point cannot double-count.
    result.remaining = Math.max(0, total - result.processed);

    // Rows live in the WAL once the batch commits. Handing the pages back keeps
    // a long import at a flat resident size instead of creeping upward.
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
  }

  if (result.processed < lines.length) result.incomplete = true;
  result.remaining = lines.length - result.processed;
  result.linkedImages = linkedImages;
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
  try {
    // Drive's `uc?export=download` endpoint is the OLD one and answers an HTML
    // consent/viewer page to non-browser clients. `drive.usercontent.google.com`
    // is the endpoint Drive's own interstitial posts to and it returns the file
    // itself. Ask there first; the old shape stays as the fallback so a link
    // that works today cannot regress.
    const candidates = isGoogleDriveLink(url) ? driveFetchUrls(url) : [url];
    let res = await fetchImpl(candidates[0], { redirect: 'follow', signal: controller.signal });
    let buf = await readCappedBytes(res, maxBytes);

    // If the modern endpoint handed back a page, try the other shape before
    // starting the interstitial dance — cheaper than parsing a form that may
    // not be there.
    for (const alt of candidates.slice(1)) {
      if (!looksLikeHtml(buf.toString('utf8'))) break;
      res = await fetchImpl(alt, { redirect: 'follow', signal: controller.signal });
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
        res = await fetchImpl(next, { redirect: 'follow', signal: controller.signal });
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
        res = await fetchImpl(next, { redirect: 'follow', signal: controller.signal });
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
    const archive = readCsvFromArchive(buf, maxBytes);
    if (archive) {
      return { csv: archive.csv, bytes: archive.bytes, resolvedUrl: url, fromArchive: archive.source };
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
 * A CSV that arrived inside a zip.
 *
 * A 197 MB catalogue compresses to ~20 MB and fits where the raw file cannot, so
 * a zip is the only link a person can actually share. Everything about which
 * file is "the CSV" is decided here, and every outcome says what it saw:
 *
 *   - exactly one .csv → that one;
 *   - several → the LARGEST, because a zip that also carries a manifest.csv or a
 *     README has one obvious candidate and several small ones; the choice is
 *     reported, never silent;
 *   - none → the entry names, so the next step is obvious.
 *
 * The ceilings are the link import's own: this is one file travelling the same
 * road as a bare CSV, not an image archive for a web request.
 */
function readCsvFromArchive(
  buf: Buffer,
  maxBytes: number,
): { csv: string; bytes: number; source: { archive: string; entry: string; entries: number } } | null {
  if (!looksLikeZip(buf)) return null;

  let entries;
  try {
    entries = readZip(buf, { maxArchiveBytes: maxBytes, maxEntryBytes: maxBytes, maxEntries: 200 });
  } catch (e: unknown) {
    throw new Error(
      `That link served a zip this import could not read (${(e as Error).message}). ` +
        'Zip the CSV alone and share that, or paste the CSV\'s own link.',
    );
  }

  const files = entries.filter((e) => !e.name.endsWith('/'));
  const csvs = files.filter((e) => /\.csv$/i.test(e.name));
  const archive = files.find((e) => /\.zip$/i.test(e.name)) ? 'nested' : 'zip';

  if (!csvs.length) {
    const named = files.slice(0, 5).map((f) => f.name).join(', ') || 'nothing';
    throw new Error(
      `That zip has no .csv in it (it holds: ${named}). The import reads a CSV — put the CSV in the zip and share it again.`,
    );
  }

  // The biggest file is the catalogue; the others (manifest, README, sample) are
  // smaller by construction. Ties are broken by name so two runs agree.
  const chosen = csvs.slice().sort((a, b) => b.data.length - a.data.length || a.name.localeCompare(b.name))[0];
  return {
    csv: chosen.data.toString('utf8'),
    bytes: chosen.data.length,
    source: { archive, entry: chosen.name, entries: csvs.length },
  };
}
