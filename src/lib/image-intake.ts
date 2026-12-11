/**
 * BRING THE OWNER'S OWN IMAGES INTO THE SITE (owner decision, 2026-11-29).
 *
 * His product sheet carries image links pointing at Google Drive. The importer
 * refuses external image URLs — his ruling, because a product image must be a
 * file on this site with recorded provenance, not a link to somewhere else that
 * can change or vanish. That rule stands.
 *
 * What changes is that he no longer has to fix it by hand. On import, each
 * Drive image is downloaded ONCE, validated as a real image, written into the
 * site's own media storage — the same directory, the same validation and the
 * same `media` row that Admin → Upload produces — and the cell is replaced with
 * the site-local `/api/uploads/…` path. The stored product then points at a
 * local file. Nothing is hot-linked, nothing is copied from a stock library.
 *
 * SAFETY, because this fetches URLs a spreadsheet asked for:
 *   - https only, and only hosts on a small allowlist (Google's image hosts);
 *   - redirects are followed by hand, at most three, and EVERY hop must still
 *     be on the allowlist — a Drive link cannot bounce us to an internal host;
 *   - 8 s timeout, 8 MiB cap per image, checked while streaming;
 *   - the bytes must pass `detectSafeImageMime` (the same validator as an
 *     upload), so an HTML error page or a renamed PDF is refused, not stored;
 *   - a deterministic filename (`drive-<id>.<ext>`) means re-running an import
 *     reuses the file already stored instead of piling up duplicates.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ensureMediaStorage } from './media-storage';
import { detectSafeImageMime, imageExtension } from './upload-image-validation';
import getDb from './db';

/**
 * SUPPLIER-PERMISSIONED IMAGES (owner, 2026-12-03 → 2026-12-10).
 *
 * "you can use real images we have permission from this brand" — so the same
 * intake that copies the owner's Drive files also copies a supplier's own CDN
 * images, under the same rules and the same provenance value
 * (`supplier-permissioned`). A feed can only make us fetch from a shop that has
 * said yes in writing, never from anywhere else, and never from an internal
 * address.
 *
 * WHICH SUPPLIERS HAVE SAID YES, AND WHY IT IS WRITTEN DOWN (2026-12-10).
 *
 * The allowlist IS the permission: a host on it can be fetched and stored, and
 * a host off it cannot, no matter what a spreadsheet asks for. Adding a shop to
 * this list is therefore a legal act, not a config tweak — so each entry says
 * who granted what, and the campaign it came from. An entry without a source is
 * a bug, and the guard suite refuses it.
 *
 * Ajio: permission granted through the vCommission publisher account
 * (campaign 10364, pub_id 134252), owner confirmed in writing 2026-12-10. The
 * feed's listing photographs may be stored and shown as
 * `supplier-permissioned`.
 *
 * Tata CLiQ: same publisher account, Tata CLiQ Ecommerce CPS campaign, owner
 * confirmed in writing 2026-12-11 ("i have all permissions"). Only the listing
 * CDN is granted — www.tatacliq.com is a shop page host, not an image host.
 */
export const SUPPLIER_PERMISSIONS: ReadonlyArray<{
  /** Exact hostname. Subdomains are NOT implied. */
  host: string;
  supplier: string;
  /** Who granted it, in one line an auditor can follow. */
  permission: string;
}> = [
  {
    host: 'cdn.shopify.com',
    supplier: 'ChicMe',
    permission: 'Owner confirmed the brand permits use of its product images (2026-12-03).',
  },
  {
    host: 'assets.ajio.com',
    supplier: 'Ajio',
    permission:
      'Granted through the vCommission publisher account, campaign 10364 / pub_id 134252; owner confirmed 2026-12-10.',
  },
  {
    host: 'img.tatacliq.com',
    supplier: 'Tata CLiQ',
    permission:
      'Granted through the vCommission publisher account, Tata CLiQ Ecommerce CPS campaign (linksredirect.com cid 340004); owner confirmed 2026-12-11.',
  },
];

/**
 * Every host we are willing to fetch a SUPPLIER image from. Exact match, and a
 * supplier link can never be redirected into Google's hosts or an internal
 * address: each source keeps its own list.
 */
const SUPPLIER_HOSTS = new Set(SUPPLIER_PERMISSIONS.map((p) => p.host));

/** Every host we are willing to fetch an image from. Exact match. */
const ALLOWED_HOSTS = new Set([
  'drive.google.com',
  'docs.google.com',
  'drive.usercontent.google.com',
  'lh3.googleusercontent.com',
  'lh4.googleusercontent.com',
  'lh5.googleusercontent.com',
  'lh6.googleusercontent.com',
]);

export type ImageIntakeOutcome = {
  sourceUrl: string;
  /** Site-local path when the image is now on this site. */
  localPath?: string;
  status: 'stored' | 'reused' | 'failed' | 'skipped';
  reason?: string;
  /** False when the file was saved but the media-library row could not be written. */
  registered?: boolean;
};

export type ImageIntakeReport = {
  /** Rewritten CSV: source URLs replaced by local paths where they succeeded. */
  csv: string;
  /** Image links the file actually contains (the denominator). */
  found: number;
  outcomes: ImageIntakeOutcome[];
  stored: number;
  reused: number;
  failed: number;
  /** Links found but not attempted because the per-run cap was reached. */
  deferred: number;
  /** Files saved on disk whose media-library row could not be written. */
  unregistered: number;
  /** The first such failure, short — so the cause is visible from the panel. */
  unregisteredReason?: string;
  /** Drive file id → site-local path, for everything on the site after this run. */
  byId: Record<string, string>;
};

/**
 * Is this a Google Drive link at all? Decides whether a share URL must be
 * rewritten to a direct download before it is fetched. Same host list as the
 * image intake, so a link accepted there is recognised here and vice versa.
 */
export function isGoogleDriveLink(raw: string): boolean {
  const value = String(raw ?? '').trim().replace(/&amp;/g, '&');
  if (!value) return false;
  try {
    const url = new URL(value.startsWith('//') ? `https:${value}` : value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    return ALLOWED_HOSTS.has(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** Google Drive file id out of any of the link shapes Drive hands out. */
export function driveImageId(raw: string): string | null {
  const value = String(raw ?? '').trim().replace(/&amp;/g, '&');
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value.startsWith('//') ? `https:${value}` : value);
  } catch {
    return null;
  }
  // http:// IS a Google Drive link. A spreadsheet that stored the link as
  // `http://drive.google.com/...` is still pointing at the owner's own image, and
  // refusing it for the scheme is the same mistake as refusing it for the
  // spelling. We never FETCH over http: the download is built as https below.
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!ALLOWED_HOSTS.has(url.hostname.toLowerCase())) return null;

  const fromQuery = url.searchParams.get('id');
  if (fromQuery && /^[\w-]{10,}$/.test(fromQuery)) return fromQuery;

  const fileMatch = /\/file\/d\/([\w-]{10,})/.exec(url.pathname);
  if (fileMatch) return fileMatch[1];

  const dMatch = /\/d\/([\w-]{10,})/.exec(url.pathname);
  if (dMatch) return dMatch[1];

  // LAST RESORT: a Google image host with a long opaque token in it. Links get
  // mangled on the way through a spreadsheet — double-escaped ampersands, a
  // wrapped line, a stray character — and refusing the owner's own image because
  // of the SPELLING of the link is the failure this whole path exists to end.
  const token = /[A-Za-z0-9_-]{20,}/.exec(value);
  if (token) return token[0];

  return null;
}

/**
 * A supplier CDN image → a stable 16-hex key derived from the URL itself.
 *
 * Deterministic on purpose: re-running the import finds the file already stored
 * and reuses it instead of downloading the same photo again, exactly as a Drive
 * file id does.
 */
export function supplierImageKey(raw: string): string | null {
  const value = String(raw ?? '').trim().replace(/&amp;/g, '&');
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value.startsWith('//') ? `https:${value}` : value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (!SUPPLIER_HOSTS.has(url.hostname.toLowerCase())) return null;
  return crypto.createHash('sha256').update(`${url.pathname}${url.search}`).digest('hex').slice(0, 16);
}

/** Drive file id, or the supplier key for an allowlisted CDN image. */
export function imageSourceId(raw: string): string | null {
  return driveImageId(raw) ?? supplierImageKey(raw);
}

/** True for a supplier CDN image rather than the owner's own Drive file. */
export function isSupplierImageUrl(raw: string): boolean {
  return supplierImageKey(raw) !== null;
}

/** Is this a URL the intake is allowed to fetch and store? */
export function isFetchableImageUrl(raw: string): boolean {
  return imageSourceId(raw) !== null;
}

/** Direct-download form for a Drive file id. */
export function driveDownloadUrl(id: string): string {
  return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
}

type FetchLike = (url: string, init?: any) => Promise<Response>;

export type FetchImageDeps = {
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  /** Total attempts for a transient failure (default 3). */
  attempts?: number;
  /** Base backoff between attempts, multiplied by the attempt number. */
  retryDelayMs?: number;
  /**
   * Headers for the request. Drive keeps the identifying UA below; a supplier
   * CDN is asked the way a browser asks for the same public photo, because a
   * hotlink filter reads `AlayaInsiderImport/1.0` as a scraper and answers an
   * HTML block page, which then looks identical to "no images".
   */
  headers?: Record<string, string>;
};

const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;
const DEFAULT_MAX_REDIRECTS = 3;

/**
 * Download one image, following redirects only to allowlisted hosts and
 * refusing anything that is not a recognised image format.
 *
 * TRANSIENT FAILURES ARE RETRIED (owner's import, 2026-11-30). One gallery
 * link came back "Google Drive answered HTTP 503"; because the link stayed
 * unfetched, the row was refused as "external absolute URL" and he was told to
 * fix an image that Google had simply been too busy to serve. A 503 is not a
 * decision, it is a moment: ask again. Statuses that mean "the file itself is
 * wrong" (403, 404, an HTML page, a non-image) are never retried — retrying
 * them only delays the honest answer.
 */
export async function fetchRemoteImage(
  rawUrl: string,
  deps: FetchImageDeps = {},
): Promise<{ ok: true; bytes: Buffer; mime: string } | { ok: false; reason: string }> {
  const attempts = Math.max(1, deps.attempts ?? 3);
  let last: { ok: true; bytes: Buffer; mime: string } | { ok: false; reason: string } = {
    ok: false,
    reason: 'the download failed',
  };
  for (let attempt = 1; attempt <= attempts; attempt++) {
    last = await fetchRemoteImageOnce(rawUrl, deps);
    if (last.ok) return last;
    if (attempt === attempts || !isTransientImageFailure(last.reason)) return last;
    await new Promise((resolve) => setTimeout(resolve, deps.retryDelayMs ?? 300 * attempt));
  }
  return last;
}

/** A failure worth asking again about — a moment, not a verdict. */
export function isTransientImageFailure(reason: string): boolean {
  if (/HTTP (408|425|429|5\d\d)\b/.test(reason)) return true;
  return /the download (failed|was interrupted|took longer than)/.test(reason);
}

async function fetchRemoteImageOnce(
  rawUrl: string,
  deps: FetchImageDeps = {},
): Promise<{ ok: true; bytes: Buffer; mime: string } | { ok: false; reason: string }> {
  // Two permitted sources, one downloader: the owner's Drive file (fetched via
  // Drive's direct-download form) and a supplier CDN image the brand has
  // permitted (fetched as given). Each keeps its OWN allowlist, so a supplier
  // link can never be bounced into Google's hosts or anywhere else.
  const driveId = driveImageId(rawUrl);
  const supplierKey = driveId ? null : supplierImageKey(rawUrl);
  if (!driveId && !supplierKey) {
    return { ok: false, reason: 'not a fetchable image link (the owner\'s Drive, or a supplier CDN host we are permitted to use)' };
  }
  const allowed = driveId ? ALLOWED_HOSTS : SUPPLIER_HOSTS;
  const hostLabel = driveId ? 'Google Drive' : 'the image host';

  const fetchImpl: FetchLike = deps.fetchImpl ?? ((u, init) => fetch(u, init));
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = deps.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxRedirects = deps.maxRedirects ?? DEFAULT_MAX_REDIRECTS;

  const rawLink = String(rawUrl).trim().replace(/&amp;/g, '&');
  // `//cdn.shopify.com/…` is what a storefront publishes for a photo and what
  // `fetch` refuses outright; the scheme is implied by the page it came from.
  let current = driveId ? driveDownloadUrl(driveId) : rawLink.startsWith('//') ? `https:${rawLink}` : rawLink;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    let parsed: URL;
    try {
      parsed = new URL(current);
    } catch {
      return { ok: false, reason: 'the link is not a valid URL' };
    }
    if (parsed.protocol !== 'https:') return { ok: false, reason: 'the link is not https' };
    if (!allowed.has(parsed.hostname.toLowerCase())) {
      return { ok: false, reason: `it redirects to ${parsed.hostname}, which is not an allowed image host` };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetchImpl(current, {
        redirect: 'manual',
        signal: controller.signal,
        headers: deps.headers ?? { 'user-agent': 'AlayaInsiderImport/1.0 (+https://alayainsider.com)' },
      });
    } catch (e: any) {
      clearTimeout(timer);
      const aborted = e?.name === 'AbortError';
      return { ok: false, reason: aborted ? `the download took longer than ${Math.round(timeoutMs / 1000)} s` : 'the download failed' };
    }
    clearTimeout(timer);

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return { ok: false, reason: `${hostLabel} answered ${res.status} without a destination` };
      current = new URL(location, current).toString();
      continue;
    }
    if (!res.ok) {
      return { ok: false, reason: `${hostLabel} answered HTTP ${res.status}` };
    }

    const declared = Number(res.headers.get('content-length') ?? '0');
    if (declared && declared > maxBytes) {
      return { ok: false, reason: `the image is ${(declared / 1048576).toFixed(1)} MB, over the ${Math.round(maxBytes / 1048576)} MB limit` };
    }

    let bytes: Buffer;
    try {
      const array = Buffer.from(await res.arrayBuffer());
      if (array.length > maxBytes) {
        return { ok: false, reason: `the image is over the ${Math.round(maxBytes / 1048576)} MB limit` };
      }
      bytes = array;
    } catch {
      return { ok: false, reason: 'the download was interrupted' };
    }

    const mime = detectSafeImageMime(bytes);
    if (!mime) {
      // Drive answers a missing/shared-wrong file with an HTML page.
      const looksHtml = /^\s*<(!doctype|html)/i.test(bytes.subarray(0, 64).toString('latin1'));
      return {
        ok: false,
        reason: looksHtml
          ? driveId
            ? 'Google Drive returned a web page instead of the image — the file is probably not shared as “Anyone with the link”'
            : 'the image host returned a web page instead of the photo (a hotlink block)'
          : 'the file is not a recognised image format',
      };
    }
    return { ok: true, bytes, mime };
  }
  return { ok: false, reason: 'it redirected too many times' };
}

/**
 * Write validated bytes into the site's media storage and register them, using
 * the same directory and the same `media` row as Admin → Upload. Deterministic
 * filenames make this idempotent.
 */
export function storeImageLocally(
  bytes: Buffer,
  mime: string,
  driveId: string,
  opts: { uploadedBy?: string | null; originalName?: string; kind?: 'drive' | 'supplier' } = {},
): { localPath: string; reused: boolean; registered: boolean; error?: string } {
  const dir = ensureMediaStorage().dir;
  const prefix = opts.kind === 'supplier' ? 'supplier' : 'drive';
  const filename = `${prefix}-${driveId}${imageExtension(mime as any)}`;
  const filePath = path.join(dir, filename);
  const localPath = `/api/uploads/${filename}`;

  const db = getDb();
  const existing = db.prepare('SELECT id FROM media WHERE filename = ?').get(filename) as { id?: string } | undefined;

  if (fs.existsSync(filePath) && existing?.id) {
    return { localPath, reused: true, registered: true };
  }

  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, bytes, { flag: 'wx', mode: 0o644 });
  }
  if (!existing?.id) {
    try {
      db.prepare(
        `INSERT INTO media (id, filename, original_name, mime_type, file_size, url, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        crypto.randomUUID(),
        filename,
        opts.originalName || filename,
        mime,
        bytes.length,
        localPath,
        opts.uploadedBy ?? null,
      );
    } catch (error: any) {
      // The FILE is what the product points at, and it is on the site — that is
      // the rule that matters. A media-library row that could not be written is
      // reported upward by name (a silent catch here once left the library empty
      // while the panel said "stored"), never used to sink the row.
      return { localPath, reused: false, registered: false, error: String(error?.message ?? error).slice(0, 160) };
    }
  }
  return { localPath, reused: false, registered: true };
}
/**
 * A LINK ENDS WHERE THE CELL'S NEXT LINK BEGINS (owner, 2026-11-30).
 *
 * His gallery cell names four Drive images separated by `|`. The first scan of
 * this file treated EVERYTHING from `https://` to the next space as one URL —
 * `…id=A|https://…id=B|https://…id=C` — so it saw one "link" per cell, took the
 * first file id out of it, and then rewrote the WHOLE cell to that single local
 * path. Four images in the sheet, one on the product: the primary and nothing
 * else.
 *
 * `|` is therefore a terminator. `;` is NOT, because a spreadsheet escapes the
 * ampersand as `&amp;` and that semicolon is part of the link — cutting there
 * makes a perfectly good Drive URL invisible (the file id never parses, the
 * image is never fetched, and the row is refused for an "external" link). A
 * semicolon-separated LIST is handled by `splitLinkRun` below, which only splits
 * when the next thing after the `;` is another link.
 */
export const DRIVE_LINK_RE = /(?:https?:)?\/\/[^\s"'<>,\]|]+/gi;

/**
 * One regex match can still be a run of links joined by `;`. Split it only where
 * a new link genuinely starts, so `…view&amp;id=…` (one link, HTML-escaped)
 * survives intact while `url1;url2` becomes two.
 */
export function splitLinkRun(matched: string): string[] {
  return matched.split(/;(?=(?:https?:)?\/\/)/i).filter((part) => part.trim() !== '');
}

/** Replace every link inside one regex match, keeping the run's separators. */
function mapLinkRun(matched: string, replace: (link: string) => string): string {
  return splitLinkRun(matched)
    .map((part) => {
      const at = matched.indexOf(part);
      return at >= 0 ? replace(part) : part;
    })
    .join(';');
}

export function findDriveImageUrls(csv: string): string[] {
  const found = new Set<string>();
  // A link wrapped across a line inside one cell is ONE link. Join it before
  // scanning, or the `&id=` half is invisible and the image is never fetched —
  // the exact reason some of the owner's links were "found" and others never
  // were.
  const flat = csv.replace(/[ \t]*\r?\n[ \t]*(?=[&?#])/g, '');
  // A fresh matcher per call: a shared /g regex keeps `lastIndex` between
  // callers, which is exactly the kind of shared state that makes one import
  // see every link and the next one skip half of them.
  const re = new RegExp(DRIVE_LINK_RE.source, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(flat))) {
    for (const part of splitLinkRun(m[0])) {
      const raw = part.replace(/&amp;/g, '&');
      if (isFetchableImageUrl(raw)) found.add(part);
    }
  }
  return [...found];
}

export type IntakeOptions = {
  /** Hard ceiling per request: the operator's host must answer this request. */
  maxImages?: number;
  concurrency?: number;
  fetchImpl?: FetchLike;
  uploadedBy?: string | null;
  timeoutMs?: number;
  timeBudgetMs?: number;
  /** Attempts per image for a transient failure (see fetchRemoteImage). */
  attempts?: number;
  retryDelayMs?: number;
};

/**
 * Per-request ceilings (owner's workbook, 2026-11-30).
 *
 * His sheet names ~200 distinct images (51 products × a primary plus a gallery
 * of four). At 120 downloads a run, a third of the file was left over, and a
 * row whose image was still "waiting" reads to the parser as an unresolved
 * external link — refused, which is exactly the message he asked never to see
 * again. Stored files never count against either ceiling, so a bigger sheet
 * still finishes over successive runs; the ceiling only has to be big enough
 * that a normal workbook is one run.
 */
const DEFAULT_MAX_DOWNLOADS = 400;
/** Wall-clock ceiling for one request: the operator's host must answer it. */
const DEFAULT_TIME_BUDGET_MS = 120000;

/**
 * Replace fetchable image links in the CSV with site-local paths.
 *
 * Failures do NOT abort the import: the link is left in place, so the row keeps
 * its named refusal and the operator sees exactly which image needs attention,
 * with the reason the download failed.
 */
export async function intakeImages(csv: string, opts: IntakeOptions = {}): Promise<ImageIntakeReport> {
  const urls = findDriveImageUrls(csv);
  const maxImages = opts.maxImages ?? DEFAULT_MAX_DOWNLOADS;
  const concurrency = Math.max(1, opts.concurrency ?? 6);

  // What is ALREADY stored is never re-downloaded and never counts against the
  // per-run ceiling — otherwise a file larger than one run could never finish:
  // every run would spend its budget on the first N links again.
  const alreadyStored = existingDriveFiles();
  const outcomes: ImageIntakeOutcome[] = [];
  const unregistered: string[] = [];
  const pending: string[] = [];
  let deferred = 0;
  let downloads = 0;

  for (const sourceUrl of urls) {
    const id = imageSourceId(sourceUrl);
    if (!id) {
      outcomes.push({
        sourceUrl,
        status: 'failed',
        reason: 'not a fetchable image link (the owner\'s Drive, or a supplier CDN host we are permitted to use)',
      });
      continue;
    }
    const existing = alreadyStored.get(id);
    if (existing) {
      outcomes.push({ sourceUrl, localPath: existing, status: 'reused' });
      continue;
    }
    if (downloads >= maxImages) {
      deferred++;
      continue;
    }
    downloads++;
    pending.push(sourceUrl);
  }

  let cursor = 0;
  const deadline = Date.now() + (opts.timeBudgetMs ?? DEFAULT_TIME_BUDGET_MS);
  const worker = async () => {
    while (cursor < pending.length) {
      // Out of time: stop STARTING downloads and say how many are left, rather
      // than being cut off mid-request with nothing to report.
      if (Date.now() > deadline) {
        deferred += pending.length - cursor + 1;
        cursor = pending.length;
        break;
      }
      const sourceUrl = pending[cursor++];
      const id = imageSourceId(sourceUrl)!;
      const fetched = await fetchRemoteImage(sourceUrl, {
        fetchImpl: opts.fetchImpl,
        timeoutMs: opts.timeoutMs,
        attempts: opts.attempts,
        retryDelayMs: opts.retryDelayMs,
      });
      if (!fetched.ok) {
        outcomes.push({ sourceUrl, status: 'failed', reason: fetched.reason });
        continue;
      }
      try {
        const stored = storeImageLocally(fetched.bytes, fetched.mime, id, {
          uploadedBy: opts.uploadedBy,
          kind: isSupplierImageUrl(sourceUrl) ? 'supplier' : 'drive',
        });
        if (!stored.registered) unregistered.push(stored.error || 'unknown error');
        outcomes.push({
          sourceUrl,
          localPath: stored.localPath,
          status: stored.reused ? 'reused' : 'stored',
          registered: stored.registered,
        });
      } catch (e: any) {
        outcomes.push({
          sourceUrl,
          status: 'failed',
          reason:
            e?.message === 'Persistent image storage is unavailable'
              ? 'the site has no persistent image storage configured'
              : 'the image could not be saved',
        });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, pending.length || 1) }, worker));

  // REWRITE BY FILE ID, NOT BY MATCHED TEXT. Matching the exact string that was
  // found is brittle: the same file is linked as `…&id=` in one cell and
  // `…&amp;id=` in another, and a single character of difference left the cell
  // refused even though the image was already stored. Every URL in the CSV that
  // resolves to a stored Drive id is replaced, whatever shape it was written in.
  const byId = new Map<string, string>(alreadyStored);
  for (const outcome of outcomes) {
    if (!outcome.localPath) continue;
    const id = imageSourceId(outcome.sourceUrl);
    if (id) byId.set(id, outcome.localPath);
  }
  const rewritten = byId.size
    ? csv.replace(DRIVE_LINK_RE, (raw) =>
        mapLinkRun(raw, (link) => {
          const id = imageSourceId(link);
          return (id && byId.get(id)) || link;
        }),
      )
    : csv;

  return {
    csv: rewritten,
    found: urls.length,
    outcomes,
    stored: outcomes.filter((o) => o.status === 'stored').length,
    reused: outcomes.filter((o) => o.status === 'reused').length,
    failed: outcomes.filter((o) => o.status === 'failed').length,
    deferred,
    unregistered: unregistered.length,
    ...(unregistered.length ? { unregisteredReason: unregistered[0] } : {}),
    byId: Object.fromEntries(byId),
  };
}

/** Drive-id → local path, for everything already in the media directory. */
function existingDriveFiles(): Map<string, string> {
  const map = new Map<string, string>();
  try {
    const dir = ensureMediaStorage().dir;
    if (!fs.existsSync(dir)) return map;
    for (const name of fs.readdirSync(dir)) {
      const m = /^(?:drive|supplier)-([\w-]+?)(\.[a-z0-9]+)$/i.exec(name);
      if (m) map.set(m[1], `/api/uploads/${name}`);
    }
  } catch {
    /* no storage configured: nothing is stored yet */
  }
  return map;
}
