/**
 * RUN THE BACKFILLS TO FINISH — the engine behind the one-click button.
 *
 * WHY THIS IS A LIBRARY AND NOT IN THE ROUTE
 * ------------------------------------------
 * Every outbound model call in this codebase must live in the provider, behind
 * the prompt fence, and import-security.test.ts enforces that by failing if an
 * embedder import appears anywhere else. A route that called `embedText` itself
 * would either break that guard or force it to be loosened — and a security guard
 * is never loosened to make a feature fit. So the looping lives here, next to the
 * provider, and the route only authorises and reports.
 *
 * WHY IT LOOPS
 * ------------
 * The panel used to expose a single batch: press, read a number, press again. On a
 * 57k catalogue that is dozens of presses, and each press re-read the whole
 * catalogue because the skip check ran after the expensive work. This function
 * loops until the work is finished or a time budget runs out, and every step is
 * idempotent, so calling it again — by a button, by cron, by anyone — is safe.
 *
 * WHAT IT WILL NOT DO
 * -------------------
 * It will not report success it does not have. `complete` is true only when both
 * indexes reach the set they can actually cover; when the AI embedder falls back
 * it says so and reports the embedder's own error rather than the reason being
 * swallowed.
 */
import { embedText, embedTextBatch, embedImage, imageProviderConfig, providerConfig, providerStatus } from './provider';
import getDb from '../db';
import { getJob, saveJob } from '../bulk-jobs';
import { backfillIndex, backfillImageIndex, indexCoverage, invalidateImageIndex, invalidateIndex } from './vector-index';

/** Stop starting new work after this long so a request can still answer. */
/**
 * 20 s, not 200 s.
 *
 * This is the figure that made every "Index everything" press return HTTP 504:
 * the runner was allowed to work for 200 seconds while the gateway in front of
 * the deployment gives up at about sixty. A route cannot answer a request the
 * gateway has already abandoned, and the owner sees a 504 with no indication
 * that anything happened. Each slice now finishes well inside the limit, records
 * its place, and the driver calls again.
 */
const TIME_BUDGET_MS = 20_000;
const PAGE = 100;

export type ModalityOutcome = {
  embedded: number;
  skipped: number;
  failed: number;
  remaining: number;
  /**
   * Items the provider THROTTLED (HTTP 429) or failed to answer. They are left
   * unindexed on purpose so a later slice retries them remotely; counting them
   * separately is what lets the panel say "the provider is rate-limiting us"
   * instead of showing a bar that mysteriously stops moving.
   */
  throttled: number;
  /** Catalogue rows this run examined. */
  scanned: number;
  /** Rows in those windows that still needed a vector. */
  missingFound: number;
  /** Why vectors could not be STORED, when that is what stopped the bar moving. */
  writeError: string | null;
  /**
   * When Google named a retry delay (e.g. "47s") for the most recent refused
   * slice, the milliseconds to wait. The panel uses it to wait for the real
   * refill instead of retrying inside the same exhausted minute.
   */
  retryAfterMs: number | null;
  rounds: number;
  degraded: boolean;
  fallbackModel: string | null;
  fallbackReason: string | null;
};

export type BackfillRun = {
  resumeAfter: number | null;
  elapsedMs: number;
  keyConfigured: boolean;
  text: ModalityOutcome;
  image: ModalityOutcome;
  coverage: ReturnType<typeof indexCoverage>;
  complete: boolean;
  ceiling: { imageIndexable: number; productsWithoutImages: number; note: string };
  /** The longest wait Google named in this run, in ms. Null when it named none. */
  retryAfterMs: number | null;
  message: string;
};

function emptyOutcome(): ModalityOutcome {
  return { embedded: 0, skipped: 0, failed: 0, remaining: 0, throttled: 0, scanned: 0, missingFound: 0, writeError: null, retryAfterMs: null, rounds: 0, degraded: false, fallbackModel: null, fallbackReason: null };
}

async function drainText(deadline: number, signal?: AbortSignal): Promise<ModalityOutcome> {
  const cfg = providerConfig();
  const out = emptyOutcome();
  // The resume point, restored from the last slice and saved as we go.
  const job = getJob('text-index');
  if (providerStatus().hasKey && Number(job.state.resumeAfter)>Date.now()) return out;
  let cursor: string | null = job.state.cursor ? String(job.state.cursor) : null;
  for (;;) {
    if (signal?.aborted || Date.now() > deadline) break;
    // The first call returns vectors immediately; the second is what makes the
    // catalogue reachable at all — one request per 100 products instead of one
    // per product. See embedTextBatch for why the per-item version could never
    // finish 57,000 rows.
    /**
     * PASS THE CURSOR BACK. This is what makes a run CONTINUE.
     *
     * Before this, every call started at row 1, skipped the already-done rows, and
     * filled its slice from the same place — so the index advanced to ~950 and then
     * circled, reporting "Indexed 0 so far" because the rows it looked at were all
     * already finished. The cursor is stored durably, so it survives the request
     * and the process.
     */
    const afterId = cursor;
    const r = await backfillIndex(cfg.name, cfg.model, (text) => embedText(text), {
      limit: PAGE,
      afterId,
      signal,
      embedBatch: (texts, batchOpts) => embedTextBatch(texts, { signal: batchOpts?.signal ?? signal }),
    });
    out.rounds += 1;
    out.embedded += r.embedded;
    out.skipped += r.skipped;
    out.failed += r.failed;
    out.remaining = r.remaining;
    // How far this slice looked, so a run that finds nothing can say WHY instead of
    // inviting another press with no information.
    out.scanned += r.scanned ?? 0;
    out.missingFound += r.missingInWindow ?? 0;
    /**
     * CARRY THE DIAGNOSIS OUT OF THE SLICE.
     *
     * `throttled`, `degraded` and `writeError` were all dropped on the floor here,
     * so every run reported a zero for them no matter what happened — and the one
     * question that mattered ("is Google refusing us?") was answered with a
     * hard-coded 0. A run that finds thousands of rows needing vectors and stores
     * none must be able to name the reason.
     */
    out.throttled += r.throttled ?? 0;
    if (!out.writeError && r.writeError) out.writeError = r.writeError;
    // CARRY THE WAIT GOOGLE NAMED OUT OF THE SLICE.
    if (r.retryAfterMs) out.retryAfterMs = Math.max(out.retryAfterMs ?? 0, r.retryAfterMs);
    out.degraded = out.degraded || Boolean(r.degraded);
    out.fallbackModel = out.fallbackModel ?? r.fallbackModel ?? null;
    out.fallbackReason = out.fallbackReason ?? r.fallbackReason ?? null;

    // ADVANCE AND PERSIST. Saving after each slice means a restart resumes rather
    // than re-walking, and a wrapped cursor sends the next sweep to the top of the
    // catalogue to pick up failures and new products.
    // Preserve the failed batch. The next scheduled attempt skips any rows already saved.
    if (r.rateLimited) {
      const refusals=Math.min(8,Number(job.state.refusals||0)+1);
      const backoff=Math.min(3600000,60000 * 2 ** (refusals-1));
      saveJob('text-index',{status:'stalled',state:{refusals,resumeAfter:Date.now()+Math.max(backoff,r.retryAfterMs||0)},
        note:'The provider rate-limited description indexing. Automatic retries are scheduled.'});
      break;
    }
    if (r.throttled && !r.embedded) break;
    cursor = r.nextCursor;
    saveJob('text-index', {
      status: 'running',
      state: { cursor: cursor ?? '', refusals:0, resumeAfter:0 },
      note: `${out.embedded} indexed this run.`,
    });

    /**
     * WHEN IS THE CATALOGUE ACTUALLY FINISHED?
     *
     * Only when a pass that reached the END of it (`wrapped`) examined its rows and
     * found NOTHING missing. That is the one local result that speaks for all 56,954
     * products.
     *
     * Everything else keeps walking. An empty slice says nothing about the rest of
     * the catalogue — its window may hold only rows already done, or everything it
     * found may have been throttled — so the cursor advances and the sweep goes on.
     * Requiring `out.embedded === 0` here was worse than wrong: once the last rows
     * were written, the run kept making empty passes until its time budget was gone,
     * which is also what starved the image stage that runs after this one.
     */
    if (r.wrapped && r.missingInWindow === 0) break;
    if (r.throttled || (providerStatus().hasKey && r.embedded>=PAGE)) break;
  }
  return out;
}

async function drainImage(deadline: number, signal?: AbortSignal): Promise<ModalityOutcome> {
  const cfg = imageProviderConfig();
  const out = emptyOutcome();
  // SHARED ACROSS SLICES — see the `press` option in backfillImageIndex.
  const press = { degraded: false, probed: false };
  for (;;) {
    if (signal?.aborted || Date.now() > deadline) break;
    const r = await backfillImageIndex(
      cfg.name,
      cfg.model,
      (bytes, mime, embedOpts) => embedImage(bytes, mime, { signal: embedOpts?.signal ?? signal }),
      { limit: PAGE, signal, press },
    );
    out.rounds += 1;
    out.embedded += r.embedded;
    out.skipped += r.skipped;
    out.failed += r.failed;
    out.remaining = r.remaining;
    out.throttled += r.throttled ?? 0;
    if (!out.writeError && r.writeError) out.writeError = r.writeError;
    out.degraded = out.degraded || r.degraded;
    out.fallbackModel = out.fallbackModel ?? r.fallbackModel;
    out.fallbackReason = out.fallbackReason ?? r.fallbackReason;
    if (r.embedded === 0 || r.remaining === 0) break;
  }
  return out;
}

/** Index everything that can be indexed. Safe to call repeatedly. */
export class IndexBusyError extends Error {}
type RunOptions={budgetMs?:number;textOnly?:boolean};
export async function backfillEverything(opts: RunOptions = {}): Promise<BackfillRun> {
  // Share one expiring lease with the admin button, cron and local fallback.
  // A crash expires by itself. Never hold a SQLite transaction over the network.
  const db=getDb();
  const until=Date.now()+Math.max(60000,(opts.budgetMs??TIME_BUDGET_MS)+30000);
  const claimed=db.transaction(()=>{
    if(Number(getJob('text-index',db).state.busyUntil)>Date.now())return 'busy';
    saveJob('text-index',{state:{busyUntil:until}},db);
    return getJob('text-index',db).state.busyUntil===until;
  }).immediate();
  if(claimed==='busy')throw new IndexBusyError('An indexing batch is already running.');
  if(!claimed)throw new Error('Could not save indexing job state.');
  try{return await runBatch(opts);}
  finally{
    db.transaction(()=>{
      if(getJob('text-index',db).state.busyUntil===until)saveJob('text-index',{state:{busyUntil:0}},db);
    }).immediate();
  }
}

async function runBatch(opts:RunOptions):Promise<BackfillRun>{
  const started = Date.now();
  const budgetMs = Math.max(1, opts.budgetMs ?? TIME_BUDGET_MS);
  const deadline = started + budgetMs;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('budget_deadline_exceeded')), budgetMs);
  const status = providerStatus();

  let text: ModalityOutcome;
  let image: ModalityOutcome;
  try {
    /**
     * IMAGE FIRST, THEN TEXT.
     *
     * The image stage is small (185 illustrated products, one cheap SQL skip per
     * row) and it is the one that serves photo search — the feature the owner
     * reports working or broken in one glance. The text sweep is the one that
     * can eat the whole 20-second budget on a quota-refused catalogue, which
     * meant the image stage often got no time at all: a press that looked
     * healthy ("400 products indexed") could still leave the local image index
     * untouched, and photo search stayed dead beside a coverage bar that read
     * 185 / 185 under the AI model. Giving the tiny stage first claim of the
     * budget means the photo index is at least as fresh as any press reports.
     */
    image = opts.textOnly ? emptyOutcome() : await drainImage(deadline, controller.signal);
    text = await drainText(deadline, controller.signal);
  } finally {
    clearTimeout(timer);
  }

  invalidateIndex();
  invalidateImageIndex();
  const coverage = indexCoverage();

  const textDone = coverage.text.percent >= 100;
  const imageDone = coverage.image.percent >= 100;
  const embeddedTotal = text.embedded + image.embedded;
  const productsWithoutImages = Math.max(0, coverage.published - coverage.image.indexable);

  const until = Number(getJob('text-index').state.resumeAfter);
  const resumeAfter = status.hasKey && until>Date.now() ? until : null;
  const message = resumeAfter
    ? 'AI description indexing is rate-limited. The scheduler will retry automatically. Photo indexing runs separately.'
    : embeddedTotal === 0 && textDone && imageDone
      ? 'Nothing to do — every indexable product is already indexed.'
      : textDone && imageDone
        ? `Done. Text ${coverage.text.indexed}/${coverage.text.indexable}, images ${coverage.image.indexed}/${coverage.image.indexable}.`
        : embeddedTotal === 0 && text.throttled + image.throttled > 0
          ? 'This batch was deferred. The scheduler will pick up unfinished work.'
          : embeddedTotal === 0 && (text.degraded || text.fallbackReason)
            /**
             * THE EMBEDDER IS DEGRADING. Say so in words the owner can act on.
             *
             * The provider falls back to the local word-match model when the AI
             * service refuses, so "indexed N" can be true and useless at the same
             * time: the vectors exist but they are word-match, not meaning. Naming
             * the cause is the difference between a run that quietly dilutes search
             * and a run that tells the owner the key is being rejected.
             */
            ? `Indexed nothing meaningful this pass: the AI embedder is refusing requests and every item fell back to the local word-match model (${text.fallbackReason ?? 'no reason given'}${
                text.fallbackModel ? `, ${text.fallbackModel}` : ''
              }). Search would only match words, not meaning. The catalogue is NOT finished — ${(
                coverage.text.indexable - coverage.text.indexed
              ).toLocaleString()} products still have no proper vector. Check the AI search key and its quota in hPanel.`
          : embeddedTotal === 0
            // NEVER CLAIM THE CATALOGUE IS FINISHED FROM A STOPPED RUN. The old
            // wording said "the sweep has reached the end of the catalogue" while
            // the panel showed 1,453 of 56,954 — a flat contradiction, and the owner
            // was right to be angry about it. A run stopping is not evidence about
            // the catalogue; only the coverage number is.
            ? `This pass examined ${text.scanned.toLocaleString()} catalogue rows and indexed nothing. The catalogue is NOT finished — ${(
                coverage.text.indexable - coverage.text.indexed
              ).toLocaleString()} products still have no vector. ${
                text.missingFound === 0
                  ? 'Every row it looked at was already indexed, so the run is simply ahead of the catalogue; the schedule will keep working through the rest.'
                  : `It found ${text.missingFound.toLocaleString()} rows needing vectors and stored none of them${
                      text.throttled > 0 ? ` — Google rate-limited them` : ''
                    }.`
              } Nothing was lost.`
          : text.writeError || image.writeError
            ? `Indexed ${embeddedTotal}, and ${Math.max(text.failed, image.failed)} vectors could NOT be stored: ${text.writeError || image.writeError}. Progress cannot show until that is fixed — the write is failing, not the embedder.`
            : text.throttled + image.throttled > 0 || image.degraded
              ? `Indexed ${embeddedTotal.toLocaleString()} so far${
                  image.degraded
                    ? ` — ${image.embedded.toLocaleString()} photographs stored as local shape-and-colour vectors (the AI embedder refused; the AI index is unchanged)`
                    : ''
                }. ${text.throttled + image.throttled} items were left for the next pass because the provider rate-limited them. Keep it running, or let the schedule continue.`
              : `Indexed ${embeddedTotal} so far. Press again or let the schedule finish it.`;

  /**
   * REMEMBER WHY, NOT JUST HOW MANY.
   *
   * The scheduled run reports a count and nothing else, so "indexed 0" looked
   * identical whether the catalogue was finished, Google was rate-limiting us, the
   * write was failing, or the key was simply absent. Nobody could tell from outside,
   * and the stored row count did not move while every run reported success. The
   * verdict is persisted here so it can be read afterwards without the secret.
   */
  try {
    saveJob('text-index', {
      status:resumeAfter||text.writeError||image.writeError?'stalled':textDone&&imageDone?'done':'idle',
      state: {
        lastRunAt: new Date(started).toISOString(),
        lastMessage: message,
        lastScanned: text.scanned,
        lastMissing: text.missingFound,
        lastThrottled: text.throttled + image.throttled,
        lastFailed: text.failed + image.failed,
        lastIndexed: embeddedTotal,
        lastKeyConfigured: status.hasKey ? 1 : 0,
      },
    });
  } catch {
    /* a bookkeeping write must never fail the run it describes */
  }

  return {
    resumeAfter,
    elapsedMs: Date.now() - started,
    keyConfigured: status.hasKey,
    text,
    image,
    coverage,
    complete: textDone && imageDone,
    ceiling: {
      imageIndexable: coverage.image.indexable,
      productsWithoutImages,
      note:
        productsWithoutImages > 0
          ? `${productsWithoutImages} products have no photograph, so there is nothing to embed for them. The image bar is measured against the ${coverage.image.indexable} that do have one.`
          : 'Every published product carries an image.',
    },
    retryAfterMs: Math.max(text.retryAfterMs ?? 0, image.retryAfterMs ?? 0) || null,
    message,
  };
}
