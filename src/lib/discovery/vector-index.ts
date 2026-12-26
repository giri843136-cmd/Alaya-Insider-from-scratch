import {atelierPhotos} from './atelier-photos';
import {photoResolver} from '../supplier-photo-lookup';
/**
 * VECTOR INDEX — brute-force cosine over the published catalogue.
 *
 * Why not a vector database: the live catalogue is 786 products (verified via
 * /api/version, 2026-12-09). A full scan is 786 × 768 multiply-adds ≈ 600k
 * flops — under a millisecond in a tight loop, and it needs no service, no
 * extra credential and no data leaving the host. Adding pgvector or an
 * external index would buy accuracy identical at this size and cost a new
 * moving part. `MAX_CANDIDATES` below is the tripwire: if the catalogue ever
 * outgrows a scan, queries are capped and the response says so rather than
 * silently degrading.
 *
 * The index is built per (provider, model) and memoised for the process; it
 * rebuilds when the catalogue revision changes, so a price/publish edit does
 * not require a restart to change rankings.
 */

import getDb from '../db';

import { LOCAL_IMAGE_MODEL, cacheGet, cachePut, subjectId, providerConfig, imageProviderConfig } from './provider';
import { fenceCatalogueText } from './prompt-fence';
import { HAS_LOCAL_IMAGE_SQL } from '../image-integrity';

/**
 * How many published products the similarity index may hold.
 *
 * RAISED FROM 5,000 (2026-12-11). Measured on the live site: the index reported
 * `indexed: 262, published: 5000, truncated: true` while the catalogue held
 * **56,954** published products. Similarity search was therefore ranking a
 * 0.46% slice — and the slice was chosen by `ORDER BY p.id`, i.e. insertion
 * order, so it was an arbitrary sample rather than a useful one.
 *
 * 60,000 covers this catalogue with headroom. The cost is bounded where it
 * matters: the vectors live in `discovery_cache` in SQLite (never re-embedding
 * a subject it has seen), so raising the ceiling costs one first-build pass and
 * then nothing per request.
 */
export const MAX_CANDIDATES = 60_000;

/**
 * Below this cosine similarity, a neighbour is not a neighbour.
 *
 * (Kept for the EMBEDDING path — a real model's scores are meaningful and this
 * floor is a sensible cut. The local hash provider, which this constant was
 * originally tuned for, no longer ranks anything: see lexical.ts for why a
 * threshold could not rescue that space.)
 *
 * RAISED FROM 0.12 (2026-12-11). With the local hash fallback (no Gemini key),
 * every product's vector is a signed bag-of-words over a 256-bucket space. Two
 * UNRELATED products written in the same house style — same supplier, same
 * category boilerplate, similar length — land at nearly the same point, so 0.12
 * admitted anything at all. Observed live: a ceramic vase's "similar products"
 * were window curtains, a cushion cover, a sweatshirt and a co-ord set.
 *
 * 0.35 is a floor, not a promise of quality: it stops the catalogue flooding the
 * panel with products that share nothing but sentence shape. A real embedding
 * (Gemini configured) sails past it, because genuine neighbours score far higher.
 *
 * MEASURED, for the record: on the real 56,769-row feed the local hash space
 * scores 187 products above 0.25 for "white ceramic vase", 27 above 0.35, and
 * the ones at the top include sneakers. No single floor separates that space —
 * 0.35 admits luggage, 0.45 empties the list. Hence BM25, not a new number.
 */
export const DEFAULT_MIN_SIMILARITY = 0.35;

export interface IndexedProduct {
  /** `products.id` — TEXT uuid. Typed as `string` on purpose: coercing it to a
   *  number yields NaN, which silently disabled the "never your own
   *  alternative" exclusion (fixed 2026-12-09). */
  id: string;
  slug: string;
  name: string;
  vector: Float32Array;
}

export interface IndexResult {
  products: IndexedProduct[];
  /** Rows that could not be vectorised at all (should stay 0). */
  skipped: number;
  /** True when the catalogue exceeded MAX_CANDIDATES and was truncated. */
  truncated: boolean;
  total: number;
  provider: string;
  model: string;
  builtAt: number;
}

const memo = new Map<string, IndexResult>();

/**
 * Text that represents a product, drawn only from columns that exist.
 *
 * JSON COLUMNS ARE PARSED, NOT CONCATENATED. `tags`, `benefits`-style fields and
 * friends are stored as JSON text with a default of '[]', so passing the raw
 * column fed the literal two-character string `[]` — and every empty structure of
 * punctuation — into the embedding of EVERY product. That is noise in the vector
 * and, worse, it is noise that is identical across the catalogue: it pulls all
 * product text vectors toward each other, which is precisely the "everything
 * looks like everything" failure measured elsewhere in this module.
 *
 * A JSON array becomes its human values ("leather, everyday, gift"); anything
 * unparseable is used as-is rather than dropped, because a plain string tag is
 * still a real word about the product.
 */
function readable(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) {
    return value.map((v) => String(v).trim()).filter(Boolean).join(', ');
  }
  const text = String(value).trim();
  if (!text) return '';
  if (text === '[]' || text === '{}' || text === 'null') return '';
  if (text.startsWith('[') || text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed.map((v) => String(v).trim()).filter(Boolean).join(', ');
      if (parsed && typeof parsed === 'object') return Object.values(parsed).map((v) => String(v)).join(' ');
      return String(parsed ?? '');
    } catch {
      // Not JSON after all — a genuine string that happens to start with a bracket.
      return text;
    }
  }
  return text;
}

export function productText(row: Record<string, any>): string {
  const parts = [
    row.name,
    row.brand_name,
    row.category_name,
    row.subcategory_name,
    row.short_description,
    readable(row.tags),
    row.best_for,
    row.why_we_recommend,
  ];
  // FENCED at composition time, so the local descriptor and any remote model
  // receive the identical neutralised, length-capped string. Fencing later would
  // leave the two paths disagreeing about what the product "is".
  return fenceCatalogueText(parts.filter(Boolean).join(' · ')).text;
}

function catalogueRevision(): string {
  try {
    const r = getDb().prepare('SELECT revision FROM catalogue_revision LIMIT 1').get() as { revision?: number } | undefined;
    return String(r?.revision ?? 0);
  } catch {
    return '0';
  }
}

/**
 * Load the vectors that are stored for this (provider, model), over the
 * published catalogue.
 *
 * This is a CACHE READ. It never calls a model: a build-on-demand index would
 * turn a status page into an unbounded job, and with a remote provider it would
 * spend API credit on page loads.
 *
 * That also means the index can be smaller than the catalogue, and on this site
 * it was (262 of 56,954 — see MAX_CANDIDATES below). The answer to that is not a
 * bigger cache; it is to stop ranking a cache. `discovery/lexical.ts` ranks
 * every published product with BM25 and is what a visitor gets when no
 * embedding key is configured. The shortfall here is reported in `skipped`.
 */
export function getIndex(provider: string, model: string): IndexResult {
  const key = `${provider}|${model}|${catalogueRevision()}`;
  const hit = memo.get(key);
  if (hit && Date.now()-hit.builtAt<300000) return hit;

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT p.id, p.slug, p.name, b.name AS brand_name, c.name AS category_name,
              sc.name AS subcategory_name, p.short_description, p.tags, p.best_for,
              p.why_we_recommend
         FROM products p
    LEFT JOIN brands b ON b.id = p.brand_id
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN categories sc ON sc.id = p.subcategory_id
        WHERE p.status = 'published' AND p.deleted_at IS NULL
        ORDER BY p.id
        LIMIT ?`,
    )
    .iterate(MAX_CANDIDATES + 1) as Iterable<Record<string, any>>;

  // Keep vectors only. Materializing 57k rows of long descriptions before
  // scoring can push the server past its memory allowance on a cold request.
  let truncated = false;
  let total = 0;
  const products: IndexedProduct[] = [];
  let skipped = 0;
  for (const row of rows) {
    if(total===MAX_CANDIDATES){truncated=true;break;}
    total++;
    const subject = subjectId(productText(row));
    const vec = cacheGet('text', subject, provider, model);
    if (!vec) {
      // Counted, never silently dropped: the admin screen shows this number, so
      // a gap is visible instead of mysterious. It is also why the LOCAL
      // provider no longer depends on this index — see lexical.ts, which ranks
      // the whole catalogue without needing a stored vector per product.
      skipped += 1;
      continue;
    }
    products.push({
      id: row.id,
      slug: row.slug,
      name: row.name,
      vector: Float32Array.from(vec),
    });
  }

  const result: IndexResult = {
    products,
    skipped,
    truncated,
    total,
    provider,
    model,
    builtAt: Date.now(),
  };
  memo.clear();
  memo.set(key, result);
  return result;
}

export function invalidateIndex(): void {
  memo.clear();
}

/**
 * Embed and cache every published product that is missing from the index.
 *
 * Runs in small batches so a 786-product catalogue cannot blow a request
 * timeout, and it RETURNS what it did — the admin screen shows coverage
 * climbing. `embed` is injected so this stays provider-agnostic and testable
 * without a network.
 */
/**
 * BATCH-AWARE TEXT BACKFILL.
 *
 * WHY THIS WAS REWRITTEN (owner, 2026-12-12 — "Indexing… round 7", index still
 * reading 0 / 56954):
 *
 * The old loop called `embed` once per product. That is one HTTPS round trip to
 * Google per product: 57,000 of them for a full pass. It cannot finish in any
 * number of presses, and it provokes the provider's per-minute throttle, so the
 * handful of rows it did reach were often rejected and written as local
 * word-match vectors — an index that looked populated and answered worse.
 *
 * The fix is not a longer budget, it is fewer requests. Missing rows are
 * collected first (a cheap cache read each), then embedded in batches through an
 * optional `embedBatch`. Everything expensive happens after the skip, and a
 * batch that the provider throttles leaves its rows UNINDEXED so the next slice
 * retries them properly instead of baking in a degraded vector.
 */
export async function backfillIndex(
  provider: string,
  model: string,
  embed: (text: string) => Promise<{
    ok: boolean; vector: number[]; provider: string; model: string;
    remote?: boolean; error?: string; note?: string;
  }>,
  opts: {
    /** How many NEW rows this call may embed. The whole point of a slice. */
    limit?: number;
    /** How many catalogue rows this call may LOOK AT at all. */
    scanLimit?: number;
    /**
     * WHERE TO START LOOKING — the durable cursor.
     *
     * Without it every call re-read the catalogue from row 1, skipped the rows
     * already done, filled its slice from the NEXT batch, and stopped. So a run
     * costing 100 embeddings, a round costing 400, and the same 950 rows re-skipped
     * eight times. Progress was real but self-limiting: the catalogue ahead of the
     * skip point could never be reached, which is exactly the owner's report —
     * "indx keep on failing its not continuing".
     *
     * `afterId` is the last product id this routine examined. The caller stores it
     * (see bulk-jobs) and passes it back, so each slice starts where the last one
     * stopped and the catalogue is swept once, not re-walked forever.
     */
    afterId?: string | null;
    /** Optional slice deadline signal; stops issuing further batches when aborted. */
    signal?: AbortSignal;
    /** Preferred: many texts per request. Falls back to `embed` when absent. */
    embedBatch?: (
      texts: string[],
      opts?: { signal?: AbortSignal },
    ) => Promise<Array<{
      ok: boolean; vector: number[]; provider: string; model: string;
      remote?: boolean; error?: string; note?: string;
    }>>;
  } = {},
): Promise<{
  embedded: number;
  skipped: number;
  failed: number;
  remaining: number;
  rateLimited: boolean;
  throttled: number;
  /** Why vectors could not be stored, when that is the reason nothing moved. */
  writeError: string | null;
  /**
   * The id to pass back as `afterId` next time. Null means the sweep reached the
   * end of the catalogue and the next slice must start from the beginning again.
   */
  nextCursor: string | null;
  /** True when this slice reached the last row — the sweep wrapped. */
  wrapped: boolean;
  /** Catalogue rows this slice examined — the denominator of a fruitless pass. */
  scanned: number;
  /** Rows within that window that still had no vector. */
  missingInWindow: number;
  /** When Google named a retry delay (e.g. 47s), in ms. Null when it named none. */
  retryAfterMs: number | null;
  /**
   * True when the embedder fell back to the local model for any item, and why.
   * Carried out of the slice so a fruitless run can name the cause instead of
   * reporting a count that reads identically for every possible failure.
   */
  degraded: boolean;
  fallbackModel: string | null;
  fallbackReason: string | null;
}> {
  /**
   * BOUNDED ON BOTH SIDES — and this is what the process was dying of.
   *
   * THE OUTAGE (owner, 2026-12-12, hosting access log):
   *
   *     Dec 12, 12:20  POST /api/admin/discovery/run-all   35.4 s  503
   *     Dec 12, 12:44  POST /api/admin/discovery/run-all   13.6 s  503
   *     Dec 12, 12:27  GET  /api/admin/discovery            3.3 s  503
   *     Dec 12, 12:08  GET  /brand/la-girl (a CRAWLER)    249 ms  503
   *
   * The third and fourth lines are the diagnosis. A public brand page with no
   * admin involvement, answered in a quarter of a second, cannot time out — it was
   * refused because THE PROCESS HAD DIED and the host was restarting it. These were
   * not slow requests, they were requests arriving at a corpse.
   *
   * The cause was this function, rewritten by me that morning. Batching was added
   * correctly, but the loop that was supposed to bound a slice was lost in the
   * rewrite:
   *
   *   - it loaded ALL 57,636 published products (with JOINs) into an array;
   *   - `limit` was still accepted and then used nowhere, so a call embedded EVERY
   *     uncached product, in batches, with no ceiling;
   *   - each cache read and write went through better-sqlite3's SYNCHRONOUS
   *     prepare/run, which does not yield to the event loop, so the server stopped
   *     answering anything at all while it worked.
   *
   * Fixing the table migration earlier let the writes START SUCCEEDING for the
   * first time — which is why an outage appeared at exactly this point. Success is
   * what made the unbounded loop expensive.
   *
   * Both bounds are now enforced: at most `limit` new embeddings, and at most
   * `scanLimit` rows examined. The caller slices, so a request stays short and the
   * event loop keeps breathing.
   */
  const db = getDb();
  const limit = Math.max(0, opts.limit ?? Number.MAX_SAFE_INTEGER);
  const scanLimit = Math.max(1, opts.scanLimit ?? 20_000);

  // Cheap columns only, and a bounded window. `p.*` would pull the article HTML of
  // every product into memory for no reason.
  const rows = db
    .prepare(
      `SELECT p.id, p.slug, p.name, b.name AS brand_name, c.name AS category_name,
              sc.name AS subcategory_name, p.short_description, p.tags, p.best_for,
              p.why_we_recommend
         FROM products p
    LEFT JOIN brands b ON b.id = p.brand_id
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN categories sc ON sc.id = p.subcategory_id
        WHERE p.status = 'published' AND p.deleted_at IS NULL
          AND (? IS NULL OR p.id > ?)
        ORDER BY p.id
        LIMIT ?`,
    )
    .iterate(opts.afterId ?? null, opts.afterId ?? null, scanLimit) as Iterable<Record<string, any>>;

  let embedded = 0;
  let skipped = 0;
  let failed = 0;
  let rateLimited = false;
  let throttled = 0;
  let writeError: string | null = null;
  /** Set when any item came back from the local model instead of Gemini. */
  let usedFallback = false;
  let fallbackModel: string | null = null;
  let fallbackReason: string | null = null;

  // PHASE 1 — decide what needs work, WITHOUT embedding anything, and STOP once
  // the slice is full. The previous version kept collecting past the limit and then
  // embedded all of it.
  const missing: Array<{ row: Record<string, any>; text: string; subject: string }> = [];
  /**
   * THE LAST ROW ACTUALLY DEALT WITH — not the last row looked at.
   *
   * These differ, and the difference silently loses products. A slice with
   * `limit = 100` over a `scanLimit = 20,000` window finds 100 missing rows early
   * and stops collecting; the loop has still WALKED the whole 20,000 window to
   * count skips. Using the window's last id as the cursor therefore jumped the
   * resume point to row 20,000, and every genuinely-missing row between the
   * hundredth and the twenty-thousandth was stepped over and never visited again.
   *
   * (`rows` is scanned lazily here: the break happens as soon as the slice is
   * full, so the position recorded is the last row this loop examined for a
   * decision, which is exactly where the next slice must start.)
   */
  /**
   * EVERY SUBJECT THAT ALREADY HAS A VECTOR UNDER ANY MODEL — read ONCE per slice.
   *
   * This is a set rather than a per-row lookup on purpose: asking the database once
   * per product made a 20,000-row window 20,000 queries, which is what got this test
   * OOM-killed. A bounded window plus a single indexed query keeps it cheap.
   */
  const coveredSubjects = (() => {
    const set = new Set<string>();
    try {
      const seen = db
        .prepare(
          "SELECT DISTINCT subject FROM discovery_cache WHERE kind = 'text'",
        )
        .all() as Array<{ subject?: string }>;
      for (const r of seen) if (r.subject) set.add(String(r.subject));
    } catch {
      /* an unreadable cache just means "nothing is covered" */
    }
    return set;
  })();

  let scanned=0;
  let lastExamined: string | null = null;
  for (const row of rows) {
    if (missing.length >= limit) break;
    scanned++;
    lastExamined = row.id as string;
    const text = productText(row);
    if (!text.trim()) {
      failed++;
      continue;
    }
    const subject = subjectId(text);
    /**
     * ANY MODEL COUNTS AS DONE — not only the one configured right now.
     *
     * Asking only for the current model made rows written by a DEGRADED embedder
     * permanently invisible: the batch call falls back to the local hash model under
     * rate limiting and keys its vector `local-hash-256`, so the next slice asked
     * for a `gemini` vector, found none, re-embedded the row, and rewrote it under
     * `local-hash-256` again — forever. The run reported thousands embedded while
     * the stored row count never changed and the cursor kept circling.
     */
    if (coveredSubjects.has(subject)) {
      skipped++;
      continue;
    }
    missing.push({ row, text, subject });
  }

  /**
   * PHASE 1b — REUSE WHAT IS ALREADY PAID FOR.
   *
   * The cache holds 915 description vectors written before the product-text
   * format changed. Their `subject` key names the OLD text, so a lookup by the
   * current key misses and the row looks unindexed — but the VECTOR itself is
   * perfectly good: same product, same model, same dimensions.
   *
   * Re-embedding 57,000 products because their cache key moved would burn the
   * owner's API quota to recompute an answer already stored. So for each missing
   * row, look for a vector under the row's SLUG (which is what older writers keyed
   * on) under the SAME model, and adopt it by rewriting the row under the current
   * subject key. Same cost as the skip check we already pay.
   */
  const reachedEnd=scanned < scanLimit && missing.length < limit;
  const adopted = { count: 0 };
  if (missing.length > 0) {
    try {
      const bySlug = db.prepare(
        'SELECT vector, dim FROM discovery_cache WHERE kind = ? AND subject = ? AND provider = ? AND model = ?',
      );
      const stillMissing: typeof missing = [];
      for (const m of missing) {
        const legacy = bySlug.get('text', m.row.slug, provider, model) as { vector?: Buffer } | undefined;
        if (!legacy?.vector) {
          stillMissing.push(m);
          continue;
        }
        const buf = Buffer.isBuffer(legacy.vector) ? legacy.vector : Buffer.from(legacy.vector);
        const vec: number[] = new Array(buf.length / 4);
        for (let i = 0; i < vec.length; i++) vec[i] = buf.readFloatLE(i * 4);
        // Written under the CURRENT key and the model that produced it. The old row
        // is left in place: it costs one row, and deleting another writer's record
        // to tidy up is how a migration loses data it did not understand.
        const put = cachePut('text', m.subject, provider, model, vec, m.row.slug);
        if (put.ok) adopted.count++;
        else stillMissing.push(m);
      }
      missing.length = 0;
      missing.push(...stillMissing);
    } catch {
      /* no legacy rows to adopt: proceed with a real embed */
    }
  }

  /** How long Google asked us to wait before the next slice, in ms (0 when it named none). */
  let retryAfterMs = 0;

  // PHASE 2 — embed the slice, in batches, and stop at the ceiling.
  const write = (m: { row: Record<string, any>; subject: string }, r: {
    ok: boolean; vector: number[]; provider: string; model: string; error?: string;
  }) => {
    if (!r.ok || !r.vector.length) {
      failed++;
      if (!fallbackReason && r.error) fallbackReason = String(r.error).slice(0, 200);
      return;
    }
    // A DEGRADED ANSWER IS A CAUSE, NOT A SUCCESS. `embedTextBatch` falls back to
    // the local hash model when Gemini errors, so a run can "store" hundreds of
    // word-match vectors that are not what search needs. Recording it lets the run
    // say so rather than reporting a green count.
    if (r.provider && r.provider !== provider) {
      usedFallback = true;
      fallbackModel = r.model;
    }
    // The cache key must name the model that ACTUALLY produced the vector,
    // because the embedder may have degraded to local mid-run.
    const put = cachePut('text', m.subject, r.provider, r.model, r.vector, m.row.slug);
    if (put.ok) {
      embedded++;
    } else {
      failed++;
      if (!writeError) writeError = put.error ?? 'the vector could not be stored';
    }
  };

  if (opts.embedBatch && missing.length > 0) {
    const BATCH = 100;
    for (let i = 0; i < missing.length; i += BATCH) {
      if (embedded >= limit) break;
      if (opts.signal?.aborted) {
        throttled += missing.length - i;
        break;
      }
      const chunk = missing.slice(i, i + BATCH);
      let results: Awaited<ReturnType<NonNullable<typeof opts.embedBatch>>>;
      try {
        results = await opts.embedBatch(chunk.map((m) => m.text), { signal: opts.signal });
      } catch {
        results = chunk.map(() => ({
          ok: false,
          vector: [],
          provider,
          model,
          error: opts.signal?.aborted ? 'budget_deadline_exceeded' : undefined,
        }));
      }
      // RECORD THE WAIT GOOGLE NAMED. The provider states it in the refusal
      // ("Google asks for 47s") and the runner surfaces it, so the press can
      // wait for the real window to refill instead of guessing a small delay
      // and earning another 429 on the way.
      for (const r of results) {
        if (r?.error === 'gemini_http_429') rateLimited = true;
        const m = /Google asks for\s+(\d+)s/.exec(String(r?.note ?? '') + ' ' + String(r?.error ?? ''));
        if (m) retryAfterMs = Math.max(retryAfterMs, parseInt(m[1], 10) * 1000);
      }
      for (let j = 0; j < chunk.length; j += 1) {
        const r = results[j] ?? { ok: false, vector: [], provider, model };
        // A throttled or unanswered item is NOT written as a local fallback: it
        // stays missing so a later slice retries it remotely and the index is not
        // quietly diluted with word-match vectors.
        if (
          !r.ok &&
          (r.provider === 'gemini' ||
            String(r.error ?? '').includes('throttl') ||
            r.error === 'budget_deadline_exceeded')
        ) {
          throttled++;
          continue;
        }
        write(chunk[j], r);
      }
    }
  } else {
    for (let i = 0; i < missing.length; i += 1) {
      if (embedded >= limit) break;
      if (opts.signal?.aborted) {
        throttled += missing.length - i;
        break;
      }
      write(missing[i], await embed(missing[i].text));
    }
  }

  // Rows that still have no vector, counted honestly so the bar can be trusted.
  let remaining = 0;
  for (const m of missing) {
    if (!cacheGet('text', m.subject, provider, model)) remaining++;
  }

  /**
   * The next cursor. Rows are ordered by id, so the last one examined is the
   * resume point. `scanned < scanLimit` means the sweep reached the end of the
   * catalogue, so the next slice starts again from the top and catches anything
   * that was skipped, failed, or added since.
   */
  /**
   * Resume from the last row EXAMINED. `wrapped` means this slice walked to the end
   * of the catalogue, so the next sweep starts at the top to catch rows that failed
   * and products added since.
   */
  const lastRow = lastExamined;
  const wrapped = reachedEnd;

  invalidateIndex();
  return {
    embedded,
    skipped,
    failed,
    remaining,
    rateLimited,
    throttled,
    writeError,
    nextCursor: wrapped ? null : lastRow,
    wrapped,
    scanned,
    missingInWindow: missing.length,
    retryAfterMs: retryAfterMs > 0 ? retryAfterMs : null,
    degraded: usedFallback,
    fallbackModel: usedFallback ? fallbackModel : null,
    fallbackReason,
  };
}

/**
 * How many rows a backfill pass may LOOK AT.
 *
 * This used to be `max(MAX_CANDIDATES, 20000)` = 60,000, while the production
 * catalogue is 57,636 published products and MAX_CANDIDATES caps the built index
 * at 60,000 — so a pass that started from row 0 had to re-read and re-embed the
 * SAME first rows every time, and the rows past the cap could never be reached
 * at all. That is the "imagesMissing never reaches zero" shape: the index looked
 * permanently incomplete no matter how many times the backfill ran.
 *
 * The scan is now large enough for the whole catalogue, and the loops skip rows
 * that already have a vector before doing any expensive work, so a pass costs
 * one cheap cache read per row plus the handful that still need embedding.
 */
/**
 * WHAT IS ACTUALLY INDEXABLE, and how much of it is done.
 *
 * The admin panel used to divide BOTH index sizes by every published product, so
 * a text index covering 552 of 552 describable rows read as "552 / 56954 (1%)"
 * and an image index at 155 of 155 illustrated rows read as "155 / 56954 (0%)".
 * Both bars were red for a reason that had nothing to do with the index: most of
 * this catalogue cannot be indexed in that modality AT ALL.
 *
 *   - a product is TEXT-indexable when it has a name (all of them) — the text
 *     index is the one that can reach the whole catalogue;
 *   - a product is IMAGE-indexable only when it carries a photograph. Dividing by
 *     the whole catalogue made 100% coverage of the illustrated set look like 0%,
 *     which is the number that sent the owner round the backfill button twice.
 *
 * This reports each index against the set it can possibly cover, and keeps
 * `published` alongside so the site's real reach is still visible.
 */
export function indexCoverage(): {
  published: number;
  text: { indexed: number; indexable: number; percent: number };
  image: { indexed: number; indexable: number; percent: number; stale: number };
} {
  const db = getDb();
  let published = 0;
  let imageIndexable = 0;
  try {
    published = Number(
      (db.prepare("SELECT COUNT(*) AS n FROM products WHERE status='published' AND deleted_at IS NULL").get() as any)?.n ?? 0,
    );
    imageIndexable = Number(
      (
        db
          .prepare(
            `SELECT COUNT(*) AS n FROM products
              WHERE status='published' AND deleted_at IS NULL AND primary_image<>''`,
          )
          .get() as any
      )?.n ?? 0,
    );
  } catch {
    /* an unreadable catalogue reports zeros rather than throwing at a page */
  }

  const cfg = providerConfig();
  const imageCfg = imageProviderConfig();

  /**
   * COUNT WITH SQL. NEVER BUILD THE INDEX TO COUNT IT.
   *
   * This called `getIndex()` / `getImageIndex()`, which load every cached vector,
   * build a Float32Array for each and total ~60,000 rows — synchronously, inside a
   * request whose only job is to display two numbers. That is the memory that
   * killed the process (see the hosting log in memory-bounds.guard.test.ts) and it
   * is also why this figure could read 0 while 915 vectors sat in the table: the
   * number came from a full rebuild, so any mismatch between the rebuild's key and
   * the writer's key was reported as "nothing indexed".
   *
   * A count is a SQL question. Building is what a shopper's search does, once, when
   * someone actually searches.
   */
  const counts = (() => {
    try {
      const rows = db
        .prepare('SELECT kind, model, COUNT(*) AS n FROM discovery_cache GROUP BY kind, model')
        .all() as Array<{ kind: string; model: string; n: number }>;
      /**
       * COUNT DISTINCT ROWS, NOT ONE MODEL'S SLICE OF THEM.
       *
       * `sum('text', cfg.model)` counted only vectors carrying the configured model.
       * A degraded embedder writes under `local-hash-256`, so those rows were real,
       * stored, and searchable — and still reported as missing, which is how the
       * panel showed 1,453 of 56,954 while thousands more sat in the table under a
       * second model name. Counting every model gives the true number of products
       * that have a description vector at all.
       */
      const distinct = (kind: string) =>
        Number(
          (db.prepare('SELECT COUNT(DISTINCT subject) AS n FROM discovery_cache WHERE kind = ?').get(kind) as any)?.n ??
            0,
        );
      // What the photo query can actually read: a stored vector whose inputs
      // match the CURRENT image, under either usable descriptor (local or the
      // configured one). Rows whose image was swapped are stale, not done.
      // Stream current sources without loading vector blobs. Exact-ID recovery
      // must count by the same rule used for ranking, including changed galleries.
      const resolve=photoResolver(db);
      const candidates=db.prepare(`SELECT p.slug,p.primary_image,p.gallery_images,c.inputs
        FROM discovery_cache c JOIN products p ON p.slug=c.subject
        WHERE c.kind='image' AND p.status='published' AND p.deleted_at IS NULL AND p.primary_image<>''
        AND ((c.provider='local' AND c.model=?) OR (c.provider=? AND c.model=?))`);
      const current=new Set<string>();
      for(const row of candidates.iterate(LOCAL_IMAGE_MODEL,imageCfg.name,imageCfg.model) as Iterable<{slug:string;primary_image:string;gallery_images:string;inputs:string|null}>){
        if(current.has(row.slug))continue;
        if((row.inputs && resolve(row)===row.inputs) ||
          (row.inputs===null && row.primary_image.startsWith('/images/')))current.add(row.slug);
      }
      const live={n:current.size};
      // Vectors that exist but are no longer served — a different model, or a
      // photograph that has moved since the vector was written. Reported as
      // stale, never as indexed, so the bar cannot claim a finished photo index
      // beside a query that reads nothing.
      const anyWithVector = Number(
        (db.prepare(`SELECT COUNT(DISTINCT subject) AS n FROM discovery_cache WHERE kind = 'image'`).get() as any)?.n ?? 0,
      );
      const stale = Math.max(0, anyWithVector - Number(live.n));
      return { text: distinct('text'), image: Number(live.n), imageStale: stale };
    } catch {
      return { text: 0, image: 0, imageStale: 0 };
    }
  })();

  const textIndexed = counts.text;

  const pct = (n: number, of: number) => (of > 0 ? n >= of ? 100 : Math.min(99, Math.round((n / of) * 100)) : 0);
  return {
    published,
    // Every published product has a name, so the text index's ceiling is the
    // catalogue itself.
    text: { indexed: textIndexed, indexable: published, percent: pct(textIndexed, published) },
    image: {
      indexed: counts.image,
      indexable: imageIndexable,
      percent: pct(counts.image, imageIndexable),
      stale: counts.imageStale,
    },
  };
}

function backfillScanLimit(): number {
  return Math.max(MAX_CANDIDATES, 250_000);
}

export interface RankedHit {
  product: IndexedProduct;
  similarity: number;
}

/** Cosine similarity. Both sides are already L2-normalised, so it is a dot product. */
export function cosine(a: Float32Array | number[], b: Float32Array | number[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let dot = 0;
  for (let i = 0; i < n; i++) dot += (a as any)[i] * (b as any)[i];
  return dot;
}

/**
 * Rank the index against a query vector.
 *
 * `minSimilarity` exists because a hashed-word descriptor gives every product a
 * non-zero score with every query; without a floor, "unrelated" results would
 * be presented as matches. The floor is a ranking cut, NOT a confidence, and
 * the UI never shows the number.
 */
export function rank(
  query: Float32Array | number[],
  index: IndexResult,
  opts: { limit?: number; minSimilarity?: number; excludeIds?: string[] } = {},
): RankedHit[] {
  const limit = Math.max(1, Math.min(opts.limit ?? 24, 100));
  const floor = opts.minSimilarity ?? 0;
  const exclude = new Set(opts.excludeIds || []);
  const hits: RankedHit[] = [];
  for (const p of index.products) {
    if (exclude.has(p.id)) continue;
    const s = cosine(query, p.vector);
    if (s < floor) continue;
    hits.push({ product: p, similarity: s });
  }
  hits.sort((a, b) => b.similarity - a.similarity);
  return hits.slice(0, limit);
}

// ─── Image index ────────────────────────────────────────────────────────────

export interface IndexedImage {
  /** `products.id` — TEXT uuid, same rule as {@link IndexedProduct}. */
  id: string;
  slug: string;
  name: string;
  vector: Float32Array;
}

export interface ImageIndexResult {
  products: IndexedImage[];
  /** Candidate rows with no stored vector (honest shortfall, not zero). */
  skipped: number;
  total: number;
  provider: string;
  model: string;
  builtAt: number;
  /**
   * Candidate rows that DO have an image vector, but written by a different
   * descriptor/model. They are invisible to this query and need a backfill, and
   * they are counted apart from `skipped` so a descriptor upgrade reads as
   * "21 vectors are stale" rather than "21 products have no picture".
   */
  staleVectors: number;
}

const starterPhotos=new Map(atelierPhotos.map(([slug,source,values])=>[slug,{source,values}]));
const imageMemo = new Map<string, ImageIndexResult>();

/**
 * The image index. Kept separate from the text index because the two spaces
 * are not comparable: a photo can only be matched against other images, and a
 * query can only be matched against text. Mixing them would produce scores
 * that look meaningful and are not.
 */
export function getImageIndex(provider: string, model: string): ImageIndexResult {
  const key = `${provider}|${model}|${catalogueRevision()}`;
  const hit = imageMemo.get(key);
  if (hit && Date.now()-hit.builtAt<30_000) return hit;
  // Walk one joined index instead of two SQL requests per SKU. Only vectors for
  // the current photo can rank. Do not silently cap photos at the text limit.
  const db=getDb();
  const rows=db.prepare(`SELECT p.id,p.slug,p.name,p.primary_image,p.gallery_images,
      c.vector,c.inputs FROM products p LEFT JOIN discovery_cache c
      ON c.kind='image' AND c.subject=p.slug AND c.provider=? AND c.model=?
    WHERE p.status='published' AND p.deleted_at IS NULL AND p.primary_image<>''`);
  const cataloguePhoto=photoResolver(db);
  const products: IndexedImage[] = [];
  let total=0,staleVectors=0;
  const iterator=typeof rows.iterate==='function'?rows.iterate(provider,model):rows.all(provider,model);
  for (const row of iterator as Iterable<{id:string;slug:string;name:string;primary_image:string;gallery_images:string;vector:Buffer;inputs:string}>) {
    total++;
    // Some supplier servers refuse scheduled requests. Never bind a starter
    // descriptor to a changed image, a different model or an unpublished SKU.
    const seed=provider==='local'&&model===LOCAL_IMAGE_MODEL?starterPhotos.get(row.slug):undefined;
    if(!row.vector&&!seed)continue;
    const source=cataloguePhoto(row);
    const bytes=row.vector;
    if(!bytes||!row.inputs||source!==row.inputs||bytes.length%4){
      if(bytes)staleVectors++;
      if(!seed||seed.source!==source)continue;
      products.push({id:row.id,slug:row.slug,name:row.name,vector:Float32Array.from(seed.values)});
      continue;
    }
    const vector=new Float32Array(bytes.length/4);
    for(let i=0;i<vector.length;i++)vector[i]=bytes.readFloatLE(i*4);
    products.push({id:row.id,slug:row.slug,name:row.name,vector});
  }
  const result: ImageIndexResult = {
    products, skipped:total-products.length, total, provider, model, builtAt: Date.now(),staleVectors,
  };
  // Only retain one descriptor space on memory-constrained workers.
  imageMemo.clear();
  imageMemo.set(key,result);
  return result;
}

/**
 * Is there an image vector for this product under ANY provider/model?
 *
 * Used only for reporting. A hit here means the bytes were read and a vector was
 * written once, so the row is illustrated — it is simply not usable by a query
 * keyed on the current descriptor.
 */
export function cacheGetAnyImageVector(slug: string): boolean {
  try {
    const row = getDb()
      .prepare("SELECT 1 FROM discovery_cache WHERE kind = 'image' AND subject = ? LIMIT 1")
      .get(slug);
    return Boolean(row);
  } catch {
    return false;
  }
}

export function invalidateImageIndex(): void {
  imageMemo.clear();
}

/**
 * Resolve a stored `primary_image` to bytes on the host.
 *
 * Two storage shapes coexist (documented in the preservation report): bundled
 * originals live under `public/`, live imports live in the uploads directory.
 * A path that escapes its root is refused — a catalogue row must never be able
 * to make the server read an arbitrary file.
 */
export async function readProductImage(primaryImage: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const fs = await import('node:fs');
  const path = await import('node:path');
  if (!primaryImage || typeof primaryImage !== 'string') return null;
  if (primaryImage.startsWith('/api/uploads/')) {
    const { openServedMedia } = await import('../media-serve');
    const served = openServedMedia(path.basename(primaryImage));
    if (!served.ok) return null;
    return { bytes: new Uint8Array(served.buffer), mime: served.mime };
  }
  if (!primaryImage.startsWith('/images/')) return null;
  // Reject traversal shape BEFORE the path is built, rather than only checking
  // containment afterwards. Two independent guards, so neither has to be
  // perfect: a `.` or `..` segment, a backslash, a NUL, or a `//` is refused
  // outright; and the resolved path must still sit under the public root after
  // symlink resolution.
  if (/[\u0000\\]/.test(primaryImage) || primaryImage.split('/').some((seg) => seg === '..' || seg === '.')) {
    return null;
  }
  const root = path.join(process.cwd(), 'public');
  const full = path.normalize(path.join(root, primaryImage));
  if (!full.startsWith(root + path.sep)) return null;
  try {
    // Symlinks are the remaining way out of the root: resolve the real path and
    // re-check containment against the same boundary.
    const real = fs.realpathSync(full);
    const realRoot = fs.realpathSync(root);
    if (!real.startsWith(realRoot + path.sep)) return null;
    const buf = fs.readFileSync(real);
    const ext = path.extname(real).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp'
      : ext === '.gif' ? 'image/gif' : 'image/jpeg';
    return { bytes: new Uint8Array(buf), mime };
  } catch {
    return null;
  }
}

/**
 * Embed every published product's image that is not yet cached.
 *
 * Skipped honestly: a product with no servable image is counted, not faked.
 */
export async function backfillImageIndex(
  _provider: string,
  _model: string,
  embed: (bytes: Uint8Array, mime: string, opts?: { signal?: AbortSignal }) => Promise<{
    ok: boolean; vector: number[]; provider: string; model: string; error?: string;
  }>,
  opts: {
    limit?: number;
    signal?: AbortSignal;
    /**
     * SHARED STATE ACROSS SLICES OF A PRESS.
     *
     * `usedModels` resets every call, so a press that degrades on the first
     * slice knows about it only within that slice — the next slice (the same
     * 20-second budget, the same catalogue) sees an empty model list, concludes
     * it is healthy, and skips every row that was embedded by the configured
     * model, writing no local fallback. The local index stays empty forever
     * and photo search serves nothing while the coverage bar reads 185 / 185.
     *
     * A shared object carrying `press.degraded` is how the press carries its
     * own history: once a slice has seen the embedder refuse, the skip check
     * requires a LOCAL vector for every row, in every remaining slice.
     */
    press?: { degraded: boolean; probed?: boolean };
  } = {},
): Promise<{
  embedded: number; skipped: number; missingImage: number; failed: number; remaining: number;
  /**
   * Items the provider REFUSED (429/5xx) and that were left for a later slice.
   *
   * Without this the caller can only say "nothing was stored", which reads the same
   * whether the catalogue is finished or Google is refusing every request — and the
   * run reports a hard-coded zero for it. That silence is what kept a plainly broken
   * sweep looking healthy.
   */
  throttled: number;
  /** Why an image vector could not be stored, when that is what stopped progress. */
  writeError: string | null;
  /** Models that the embedder actually reported, in first-seen order. */
  usedModels: string[];
  /** True when the configured model was NOT the one that produced the vectors. */
  degraded: boolean;
  fallbackModel: string | null;
  /**
   * Why the configured embedder failed, in its own words (e.g.
   * `gemini_http_400`). Null when nothing fell back. Reported so "the AI
   * embedder is failing" comes with a cause instead of leaving the operator to
   * guess.
   */
  fallbackReason: string | null;
}> {
  // ONLY ROWS THAT CAN BE DESCRIBED. An image vector is produced from a
  // photograph, so a product with no picture can never be indexed and does not
  // belong in this scan at all. Selecting the whole catalogue meant the loop
  // spent its `limit` budget on rows with nothing to embed: on the production
  // catalogue 20 of 57,636 products carry an image, so a "backfill 40" pass was
  // 40 rows read, ~0 embedded, and the counter never moved.
  //
  // The LOCAL predicate, not the "has some image data" one: only a file on THIS server can be
  // read and embedded. Counting supplier URLs here selected 56,954 rows, every one
  // of which `readProductImage` would refuse, so the loop spent its whole scan on
  // rows that could never produce a vector.
  const rows = getDb()
    .prepare(
      `SELECT id, slug, primary_image FROM products
        WHERE status = 'published' AND deleted_at IS NULL AND ${HAS_LOCAL_IMAGE_SQL}
        ORDER BY id LIMIT ?`,
    )
    .all(backfillScanLimit()) as Record<string, any>[];

  let embedded = 0, skipped = 0, missingImage = 0, failed = 0, remaining = 0, throttled = 0;
  let writeError: string | null = null;
  const limit = opts.limit ?? Number.MAX_SAFE_INTEGER;
  const usedModels: string[] = [];
  /**
   * WHY THE EMBEDDER FAILED, kept once.
   *
   * `embed()` degrades to the local descriptor when Gemini errors, and the old
   * code threw that reason away: it reported "degraded" with no cause, so the
   * operator could see something was wrong but never what. One representative
   * message turns "the AI embedder is failing" into "gemini_http_400 — this model
   * does not accept images".
   */
  let fallbackReason: string | null = null;

  for (const row of rows) {
    // SKIP BEFORE THE EXPENSIVE WORK. Reading the image bytes and then checking
    // `embedded >= limit` meant a batch of 40 re-read EVERY already-indexed image
    // on every run — 145 pointless decodes once the catalogue was mostly done,
    // which is why a finished batch still took 14 seconds. The cache is keyed on
    // the model the INDEX is read with, so a hit here is a genuine "already done".
    //
    // THE SKIP MUST MATCH THE PRESS'S DECLINE. A row that was embedded by the
    // configured model while the provider was healthy is NOT "done" for a press
    // that has begun refusing: a query that falls back to the local descriptor
    // can never read those gemini-tagged bytes, so the press must re-embed and
    // store the LOCAL fallback — the only index that can serve a local query.
    // Keying the skip on the configured model alone meant a degraded press
    // reported "everything is indexed" while the local index it was about to
    // serve stayed empty: photo search returned nothing while the coverage bar
    // read 185 / 185.
    const press = opts.press;
    /**
     * THE FIRST ROW OF A FRESH PRESS IS THE PROBE.
     *
     * The press cannot know whether the configured model is answering without
     * asking it — and the press would happily skip a whole catalogue of
     * gemini-tagged rows before ever asking, reporting "nothing to do" while
     * the local index (the one a degraded query can use) stays empty. The
     * first row is always attempted; the skip resumes from the next row. The
     * result orients every remaining row: if it came back under another model,
     * the press is degraded from then on.
     */
    const probe = press != null && press.probed !== true;
    if (!probe) {
      const pressDegraded = press ? press.degraded : false;
      const healthy = !pressDegraded && usedModels.every((m) => m === _model);
      const done = healthy
        ? cacheGet('image', row.slug, _provider, _model, row.primary_image) != null
        : cacheGet('image', row.slug, 'local', LOCAL_IMAGE_MODEL, row.primary_image) != null;
      if (done) {
        skipped++;
        continue;
      }
    }
    if (embedded >= limit || opts.signal?.aborted) {
      remaining++;
      continue;
    }
    // Cheap pre-check against whatever the last embedder reported; the
    // authoritative key comes back from the embedder itself below.
    const img = await readProductImage(row.primary_image);
    if (!img) {
      missingImage++;
      continue;
    }
    const r = await embed(img.bytes, img.mime, { signal: opts.signal });
    if (!r.ok || !r.vector.length) {
      // A refusal is not the same event as a bad answer: one means "ask later".
      if (
        String(r.error ?? '').includes('http_429') ||
        String(r.error ?? '').includes('http_5') ||
        r.error === 'budget_deadline_exceeded'
      ) {
        throttled++;
      } else {
        failed++;
      }
      continue;
    }
    if (r.error && !fallbackReason) fallbackReason = r.error;
    if (opts.press && opts.press.probed !== true) opts.press.probed = true;
    // KEY FROM THE EMBEDDER, not from the caller. The vector was produced by
    // `r.provider`/`r.model`; writing it under any other name creates a row
    // that exists and is never found. (This exact bug made image search return
    // zero products while the admin panel reported 21 indexed.)
    if (!usedModels.includes(r.model)) usedModels.push(r.model);
    if (r.model !== _model) {
      // This slice has seen the configured model refuse (the embedder reported
      // another producer). The press carries that for its remaining slices.
      if (opts.press) opts.press.degraded = true;
    }
    // KEYED ON THE PRODUCER. When Gemini is failing, `r.model` is the local
    // colour grid, while the index is read back under the CONFIGURED model.
    // Storing such a row under the configured name creates a vector that
    // exists and can never be found again — the exact silent-empty-index
    // failure this function must not repeat. Rows written under a fallback
    // model are therefore reported as degraded so the operator sees that the
    // image index is not yet usable by an AI query.
    // Same rule as the text path: only a VERIFIED write counts. An image vector
    // that failed to store must not be reported as indexed, or the image bar
    // stalls at its old value while the run claims to be working.
    const put = cachePut('image', row.slug, r.provider, r.model, r.vector, row.primary_image);
    if (put.ok) {
      embedded++;
    } else {
      failed++;
      if (!writeError) writeError = put.error ?? 'the image vector could not be stored';
    }
  }

  // Compare each produced model against what the caller asked for. A stored
  // vector under any other model is unreachable by a query keyed on the
  // configured one, so it counts as degraded rather than done.
  const fallbacks = usedModels.filter((m) => m !== _model);
  invalidateImageIndex();
  invalidateIndex();
  return {
    embedded, skipped, missingImage, failed, remaining,
    throttled,
    writeError,
    usedModels,
    degraded: fallbacks.length > 0,
    fallbackModel: fallbacks[0] ?? null,
    fallbackReason,
  };
}
