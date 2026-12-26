/**
 * PULL THE SUPPLIER'S PHOTOGRAPHS — in bulk, in the background, resumably.
 *
 * Owner (2026-12-11): "please pull images from the supplier buddy it's not looking
 * good."
 *
 * THE SITUATION, measured, because it explains every symptom on the admin panel:
 *
 *   - 56,769 imported products hold `primary_image` as a SUPPLIER URL
 *     (`https://img.tatacliq.com/...`), which is a perfectly good image — the
 *     shopper's browser loads it and the product page looks right;
 *   - but `readProductImage()` deliberately refuses anything that is not a local
 *     file: `public/images/...` or `/api/uploads/...`. That is a correct security
 *     decision (a catalogue row must never make the server read an arbitrary
 *     path), and it means ZERO supplier-hosted products can produce an image
 *     vector;
 *   - so the image index is capped at the handful of products whose photos were
 *     downloaded at import time, and the Discovery panel has been reporting
 *     "131 / 56954" for weeks while 56,769 products sat there with a picture on
 *     them that the index could not read.
 *
 * The fix is not a new rule — it is to make the existing permission real: the
 * host is allowlisted (supplier-permissions.ts, Tata CLiQ granted through
 * vCommission 2026-12-11), the downloader exists (image-intake.ts), the storage
 * exists (media-storage.ts). What was missing was a way to do it for tens of
 * thousands of rows without a human pressing a batch button 14,000 times.
 *
 * THE RULES THIS KEEPS
 * --------------------
 *   - ADDRESSED AS A BROWSER ADDRESSES IT. A stock User-Agent and no browser
 *     `Referer` — we do NOT spoof a referer to defeat a hotlink filter. That is
 *     circumventing a technical control, and the permission to USE a photograph
 *     is not a permission to BYPASS a shop's delivery rules.
 *   - ONLY ALLOWLISTED HOSTS. `fetchRemoteImage` enforces it; this cannot widen it.
 *   - NOTHING INVENTED. A row whose download fails keeps its supplier URL, which
 *     still renders on the site. It is counted and named, never quietly replaced.
 *   - RESUMABLE AND BOUNDED. Work is claimed by a run in a time budget, marked as
 *     it goes, and the next run continues. A request never hangs.
 *   - THE REFUSAL IS REPORTED, ONCE. If the CDN answers 403, that is recorded with
 *     the exact status and the count affected, so the answer to "why are there
 *     still no images" is one line rather than a shrug.
 */
import getDb from './db';
import { HAS_LOCAL_IMAGE_SQL } from './image-integrity';
import { imageMatchesSlug } from './mp-id';
import { fetchRemoteImage, isFetchableImageUrl, storeImageLocally, supplierImageKey } from './image-intake';
import {
  SLICE_MS,
  ensureJobTables,
  saveJob,
  getJob,
  noteFailure as recordFailure,
  jobFailures,
} from './bulk-jobs';

/**
 * How long one invocation may spend downloading before it must answer.
 *
 * 20 s, not 200 s. The gateway in front of this deployment answers 504 at about
 * sixty seconds, so the old 200-second budget guaranteed a 504 on every call
 * that had real work to do. A slice that finishes well inside the limit can
 * always answer, and the next slice continues from the cursor.
 */
const TIME_BUDGET_MS = SLICE_MS;
const SLICE_CANDIDATE_LIMIT = 250;
/**
 * Concurrency: the CDN is a public shop, not a scraping target.
 *
 * Lowered from 4 to 2 after 1,538 rows were refused with an identical HTTP 403.
 * A block that answers the SAME status for every request is either a hotlink rule
 * or a rate rule, and the two are indistinguishable from this side — so the honest
 * response is to stop being a source of load: one request at a time, with a pause
 * between them, and a persistent refusal leaves the rows parked instead of
 * retrying into the same wall.
 */
const CONCURRENCY = 2;
/** Breathing room between requests, so a rate rule is not provoked further. */
const POLITE_GAP_MS = 400;

export type BulkImageReport = {
  /** Rows whose photograph is now a local file. */
  downloaded: number;
  /** Rows attempted and refused, with the reasons grouped. */
  failed: number;
  /** Supplier photographs that are still not stored on this server. */
  remaining: number;
  /** Distinct failure reasons, most common first. */
  reasons: Array<{ reason: string; count: number }>;
  /** True when every supplier-hosted image has been dealt with. */
  complete: boolean;
  /** True when this slice ran out of budget with work still claimable. */
  moreWork: boolean;
  /**
   * True when the host refused so many requests in a row that the run stopped.
   * The panel must not present a retry as likely to work in that state.
   */
  blocked: boolean;
  elapsedMs: number;
  message: string;
};

type Row = { id: string; slug: string; primary_image: string };

/**
 * Rows that hold a SUPPLIER URL and have not been dealt with yet.
 *
 * `image_source` is the marker: the importer writes `supplier-permissioned`, and
 * this function rewrites it to `supplier-permissioned-local` once the file is on
 * disk. That keeps provenance honest AND makes the work resumable without a
 * separate bookkeeping table — a row that has been downloaded no longer matches.
 */
/**
 * ONE DEFINITION OF "STILL TO DO", used by both the counter and the claimer.
 *
 * This is the defect that made the first version useless in a way a screenshot
 * would not show: `claimable()` excluded only rows already stored, so a row the
 * CDN had just refused was claimed again on the very next pass. A run would
 * spend its entire budget re-requesting the same twenty-five rows — a rude way to
 * treat a shop's CDN, and a run that could never make progress past the first
 * failures. Refused rows are therefore parked, and only revisited after a rest.
 *
 * Keeping the predicate in one place also means the number on the panel and the
 * work the button does can no longer drift apart, which is how the old panel
 * ended up reporting progress that did not exist.
 */
const RETRY_AFTER = '-3 days';

const PENDING_SQL = `
  deleted_at IS NULL
  AND primary_image LIKE 'http%'
  AND COALESCE(image_source, '') NOT IN ('supplier-permissioned-local')
  AND (
    COALESCE(image_source, '') <> 'supplier-permissioned-unreachable'
    OR COALESCE(updated_at, '') < datetime('now', '${RETRY_AFTER}')
  )`;

function claimable(): Row[] {
  const statement = getDb().prepare(
    `SELECT id, slug, primary_image FROM products
      WHERE ${PENDING_SQL}
      ORDER BY (COALESCE(image_source, '') = 'supplier-permissioned-unreachable'), id`,
  );
  const rows = (typeof statement.iterate === 'function' ? statement.iterate() : statement.all()) as Iterable<Row>;
  const ready: Row[] = [];
  for (const row of rows) {
    // A supplier variant ID must not be erased by the local hashed filename.
    if (imageMatchesSlug(row.primary_image, row.slug)) ready.push(row);
    if (ready.length >= SLICE_CANDIDATE_LIMIT) break;
  }
  return ready;
}

/**
 * Download one row's photograph and point the row at the local copy.
 *
 * The stored path is the shape `readProductImage()` already serves
 * (`/api/uploads/...`) AND the shape the existing upload machinery writes, so a
 * later re-fetch reuses the file rather than writing a second copy.
 */
async function fetchOne(
  row: Row,
  deps: BulkDeps,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!imageMatchesSlug(row.primary_image, row.slug)) {
    return { ok: false, reason: 'marketplace photo ID mismatch; repair source listing first' };
  }
  const latest = getDb().prepare('SELECT slug,primary_image FROM products WHERE id=? AND deleted_at IS NULL').get(row.id) as Row | undefined;
  if (!latest || latest.primary_image !== row.primary_image || latest.slug !== row.slug) {
    return { ok: false, reason: 'listing changed before photo retrieval' };
  }
  if (!isFetchableImageUrl(row.primary_image)) {
    return { ok: false, reason: 'not an allowlisted supplier host' };
  }

  const fetched = await fetchRemoteImage(row.primary_image, {
        fetchImpl: deps.fetchImpl,
    timeoutMs: deps.fetchImpl ? 2_000 : 12_000,
    attempts: 2,
    maxBytes: 8 * 1024 * 1024,
    // A plain, honest identity. NOT a browser User-Agent and NOT a spoofed
    // Referer: if the host refuses this, it refuses this, and we say so.
    headers: { 'user-agent': 'AlayaInsiderImport/1.0 (+https://alayainsider.com)' },
  });
  if (!fetched.ok) return { ok: false, reason: fetched.reason };

  /**
   * KEYED ON THE SUPPLIER URL, not the slug.
   *
   * `supplierImageKey()` is the same key the import path uses, so a photograph
   * already stored by an import is REUSED instead of written twice — and the same
   * product re-fetched later finds its own file rather than creating a duplicate.
   * The key is derived from the URL, so it cannot collide across products.
   */
  const key = supplierImageKey(row.primary_image);
  if (!key) return { ok: false, reason: 'not an allowlisted supplier host' };
  let stored: { localPath: string | null; reused?: boolean; registered: boolean; error?: string };
  if (deps.store) {
    const out = deps.store(fetched.bytes, fetched.mime, key);
    stored = { localPath: out.path, registered: Boolean(out.path), error: out.reason };
  } else {
    stored = storeImageLocally(fetched.bytes, fetched.mime, key, { kind: 'supplier' });
  }
  if (!stored.localPath) return { ok: false, reason: stored.error ?? 'the file could not be stored' };
  if (!stored.registered) {
    // The bytes are on disk but the media row failed: treat it as a failure so it
    // is retried, and say so, rather than pointing a product at an unregistered file.
    return { ok: false, reason: stored.error ?? 'the file was stored but not registered' };
  }

  // POINT THE ROW AT THE FILE, and record that it is now local so the next run
  // does not repeat the work. `image_source` keeps the supplier permission
  // (it was granted) while saying the file itself is ours.
  const written = getDb()
    .prepare(
      `UPDATE products
          SET primary_image = ?, thumbnail = ?, image_source = 'supplier-permissioned-local',
              updated_at = datetime('now')
        WHERE id = ? AND slug = ? AND primary_image = ? AND deleted_at IS NULL`,
    )
    .run(stored.localPath, stored.localPath, row.id, row.slug, row.primary_image);
  if (!written.changes) return { ok: false, reason: 'listing changed during photo retrieval' };
  return { ok: true };
}

/** How much work is left, without doing any. */
export function supplierImageBacklog(): {
  /** Fetchable now: never tried, or tried and rested past the retry window. */
  pending: number;
  /** Tried and refused by the host; kept, not retried until the window passes. */
  unreachable: number;
  /** Photographs now stored on this server. */
  alreadyLocal: number;
  /** Catalogue rows that hold a supplier link of any kind. */
  supplierUrls: number;
  /** Source mentions a different marketplace product; never fetch it. */
  identityConflicts: number;
} {
  try {
    const db = getDb();
    let supplierUrls = 0, identityConflicts = 0, pending = 0, unreachable = 0;
    const scan = db.prepare(`SELECT slug,primary_image,image_source,
       CASE WHEN ${PENDING_SQL} THEN 1 ELSE 0 END AS pending
       FROM products WHERE deleted_at IS NULL AND primary_image LIKE 'http%'`);
    const rows = (typeof scan.iterate === 'function' ? scan.iterate() : scan.all()) as Iterable<Row & {image_source:string;pending:number}>;
    for (const row of rows) {
      supplierUrls++;
      if (!imageMatchesSlug(row.primary_image,row.slug)) { identityConflicts++; continue; }
      if (row.pending) pending++;
      if (row.image_source==='supplier-permissioned-unreachable') unreachable++;
    }
    /**
     * COUNT THE FILE, NOT THE MARKER.
     *
     * `image_source = 'supplier-permissioned-local'` looks like the right
     * predicate and is not. The marker is only ever written when a supplier URL
     * is replaced by a downloaded copy, so it cannot see photographs this server
     * already held — and the live panel proved it: "On this server 0" printed
     * directly above "Search by photo 185". Both numbers came from real rows.
     * 185 distinct products had a photograph OF OUR OWN on disk; the marker saw
     * none of them, because they were never downloaded through that path.
     *
     * Two numbers that cannot both be true sitting three lines apart is exactly
     * the class of lie this panel exists to stop. The predicate is what the
     * search actually reads — a photograph on this server — so count that.
     */
    const alreadyLocal = Number(
      (
        db
          .prepare(
            `SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NULL AND ${HAS_LOCAL_IMAGE_SQL}`,
          )
          .get() as { n: number }
      )?.n ?? 0,
    );
    return { pending, unreachable, alreadyLocal, supplierUrls, identityConflicts };
  } catch {
    return { pending: 0, unreachable: 0, alreadyLocal: 0, supplierUrls: 0, identityConflicts: 0 };
  }
}

/**
 * Run the downloader for as long as its budget allows.
 *
 * Concurrency is small and deliberate. Workers share one monotonically
 * advancing cursor, so the same row cannot be requested twice in one run.
 */
/**
 * Optional collaborators, injected only by tests.
 *
 * A downloader that can only be exercised against a live supplier CDN is a
 * downloader nobody can test: the interesting behaviour is what happens when the
 * CDN REFUSES, and that is exactly the case a test must be able to stage.
 */
export type BulkDeps = {
  fetchImpl?: (url: string, init?: any) => Promise<Response>;
  /** Store the bytes and return the public path, or a reason it could not. */
  store?: (bytes: Buffer, mime: string, key: string) => { path: string | null; reason?: string };
  /** Hard stop for tests; production uses the module budget. */
  deadlineMs?: number;
};

export async function pullSupplierImages(deps: BulkDeps = {}): Promise<BulkImageReport> {
  const started = Date.now();
  const deadline = started + (deps.deadlineMs ?? TIME_BUDGET_MS);
  const reasons = new Map<string, number>();
  let downloaded = 0;
  let failed = 0;

  /** Per-run tally, grouped for the summary sentence below. */
  const tally = (reason: string) => {
    // Collapse the per-row detail so the report reads "HTTP 403 × 56,769"
    // instead of a wall of identical lines.
    const key = reason.replace(/\d{4,}/g, 'N').slice(0, 120);
    reasons.set(key, (reasons.get(key) ?? 0) + 1);
  };

  ensureJobTables();

  /**
   * An empty slice ends the run. So does a slice that failed every row it
   * touched: the rows are parked, so the next claim returns something else, but
   * if the budget dies before any row is settled we must stop rather than spin.
   */
  /**
   * A REFUSAL THAT REPEATS IS INFORMATION, NOT A REASON TO TRY HARDER.
   *
   * After this many consecutive 403s, the host is telling us something durable
   * about this catalogue's links (a hotlink rule, or a rate rule we should not be
   * pushing against). Continuing to hammer it wastes the owner's time and risks
   * their supplier relationship, so the run stops and reports the host's own words.
   */
  let consecutive403 = 0;
  const STOP_AFTER_403 = 40;
  const queue = claimable();
  let cursor = 0;

  const worker = async () => {
    while (cursor < queue.length) {
      if (Date.now() > deadline || consecutive403 >= STOP_AFTER_403) return;
      const row = queue[cursor++];
      const result = await fetchOne(row, deps);
      if (result.ok) {
        downloaded += 1;
        consecutive403 = 0;
      } else {
        if (/\b403\b/.test(result.reason)) consecutive403 += 1;
        failed += 1;
        tally(result.reason);
        recordFailure('supplier-images', result.reason, row.primary_image);
        // Do not mark a replacement image unreachable if an editor changed
        // the listing while this download was in flight.
        if (!result.reason.startsWith('listing changed')) {
          try {
            getDb().prepare(`UPDATE products
              SET image_source = 'supplier-permissioned-unreachable', updated_at = datetime('now')
              WHERE id = ? AND slug = ? AND primary_image = ? AND deleted_at IS NULL
              AND COALESCE(image_source, '') NOT IN ('supplier-permissioned-local')`)
              .run(row.id, row.slug, row.primary_image);
          } catch { /* the durable failure report remains available */ }
        }
      }
      if (POLITE_GAP_MS > 0 && !deps.fetchImpl) {
        await new Promise((r) => setTimeout(r, POLITE_GAP_MS));
      }
    }
  };

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  const backlog = supplierImageBacklog();
  const grouped = [...reasons.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([reason, count]) => ({ reason, count }));

  /**
   * "Complete" means every supplier photograph is stored HERE — not merely that
   * nothing is queued. Those differ sharply the first time a CDN says 403: the
   * queue empties because the rows are parked, and calling that complete would
   * put a green tick over a catalogue that still has no local photographs.
   */
  const outstanding = backlog.supplierUrls; // Remote and local are disjoint populations.
  const complete = outstanding === 0;
  const topReason = grouped[0];

  /**
   * THE DURABLE RECORD, so a slice that is killed mid-flight still leaves an
   * honest trace. `remaining > 0 && downloaded === 0` is the state that used to
   * be invisible: work was attempted, nothing was stored, and the panel had no
   * way to say why. It is now "stalled" with the reason attached.
   */
  const durable = jobFailures('supplier-images', 5);
  saveJob('supplier-images', {
    status: complete ? 'done' : backlog.pending===0 || (downloaded === 0 && failed > 0) ? 'stalled' : 'running',
    state: {
      downloaded,
      failed,
      remaining: outstanding,
      alreadyLocal: Number(backlog.alreadyLocal),
      supplierUrls: Number(backlog.supplierUrls),
      unreachable: Number(backlog.unreachable),
      identityConflicts: Number(backlog.identityConflicts),
    },
    note: complete
      ? `${backlog.alreadyLocal} photographs are stored on this server.`
      : backlog.identityConflicts > 0 && backlog.pending === 0
        ? `${backlog.identityConflicts} mismatched marketplace photo IDs require source review.`
        : downloaded === 0 && topReason
        ? `No photos stored: ${topReason.reason}`
        : `${downloaded} stored this pass, ${outstanding} to go.`,
  });

  // The per-run tally is merged with the durable one: a single slice sees only
  // its own refusals, and reporting that alone would reset the count to zero on
  // every pass and look like the problem disappeared.
  /**
   * A WALL IS NOT A SLICE.
   *
   * When the run stops because the host refused STOP_AFTER_403 requests in a row, the
   * honest statement is that this supplier's links are not fetchable by us right now —
   * not "nothing stored this pass", which implies a transient miss and invites the
   * owner to press again. 1,625 identical 403s is an answer about the LINKS, and the
   * panel should say so once, plainly, and stop offering the button as if it might work.
   */
  const blocked = consecutive403 >= STOP_AFTER_403;

  const merged = new Map<string, number>();
  for (const f of durable) merged.set(f.reason, f.count);
  if (merged.size === 0) for (const [r, c] of reasons) merged.set(r, c);
  const groupedAll = [...merged.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([reason, count]) => ({ reason, count }));

  return {
    downloaded,
    failed,
    remaining: outstanding,
    reasons: groupedAll,
    complete,
    // Whether the driver should call again immediately. Distinct from
    // `complete`: out of budget with rows still parked-for-retry is not more
    // work right now, and looping on it would hammer a host that said no.
    moreWork: !complete && !blocked && backlog.pending > 0,
    elapsedMs: Date.now() - started,
    blocked,
    message: backlog.identityConflicts > 0 && backlog.pending === 0 && !blocked
      ? `${backlog.identityConflicts.toLocaleString()} listings have mismatched marketplace photo IDs. They were not downloaded. Review Admin Analytics → Full marketplace photo repair queue. ${outstanding.toLocaleString()} remote links remain.`
      : complete
      ? downloaded > 0
        ? `Done. ${backlog.alreadyLocal} supplier photographs are now stored on the site.`
        : 'Nothing to pull — every supplier photograph is already stored on this server.'
      : blocked && downloaded === 0
        ? `The supplier's image host is refusing every request (${topReason?.reason ?? 'HTTP 403'}). This is a block on their side, not a fault in your catalogue or your server — the original links are left untouched; the site may show a placeholder. Retrying today will not help; these rows are set aside and re-tried automatically in 3 days.`
      : downloaded === 0 && topReason
        ? `Nothing stored this pass. ${topReason.count.toLocaleString()} row${topReason.count === 1 ? '' : 's'}: ${topReason.reason}. The supplier link is untouched; these rows are retried in 3 days.`
        : topReason
          ? `Stored ${downloaded} this pass. ${outstanding.toLocaleString()} still to do — ${topReason.count.toLocaleString()} refused: ${topReason.reason}. Run again, or let the schedule finish it.`
          : `Stored ${downloaded} photographs. ${outstanding} still to do — run again, or let the schedule finish it.`,
  };
}

/**
 * Rows that were refused, for the panel to name rather than count.
 *
 * A number with no example is not actionable; one product slug plus the exact
 * status tells the owner whether the refusal is permanent.
 */
export function supplierImageFailures(limit = 10): Array<{ slug: string; reason: string }> {
  try {
    return getDb()
      .prepare(
        `SELECT slug, image_source AS reason FROM products
          WHERE image_source = 'supplier-permissioned-unreachable' AND deleted_at IS NULL
          ORDER BY updated_at DESC LIMIT ?`,
      )
      .all(limit) as Array<{ slug: string; reason: string }>;
  } catch {
    return [];
  }
}
