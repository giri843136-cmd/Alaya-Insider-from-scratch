/**
 * MARKETPLACE SYNC — the in-process tick.
 *
 * WHY THIS EXISTS, when an hourly GitHub workflow already calls the endpoint.
 *
 * The workflow needs a repository secret. Asking an owner to copy one value
 * between two dashboards is a step that gets postponed — and while it is
 * postponed the site is not updating, which is the entire requirement
 * ("whatever changes happens in any marketplaces it should automatically
 * updated in my website"). A scheduler that depends on a secret existing is a
 * scheduler that can be silently off.
 *
 * The host runs this app as a long-lived Node process (Hostinger hPanel, see
 * DEPLOYMENT.md), and this codebase already ticks work from inside it on a
 * timer — the offsite backup does exactly this (src/lib/offsite-backup.ts).
 * So the sync can simply be part of the running site: no secret, no second
 * dashboard, no chance of a green build hiding an idle feature.
 *
 * DESIGN RULES, same class as the backup scheduler:
 *
 *   1. Never prevents boot. Every failure is swallowed and logged; a sync is
 *      not worth a 500 on the homepage.
 *   2. Never runs twice at once. A process-level flag, plus the ledger's own
 *      timestamps, so two workers can both tick without double-writing prices.
 *   3. Uses the SAME writer as the cron endpoint and the admin button — one
 *      code path decides, one writes. This file only chooses WHEN.
 *   4. Does nothing when it has nothing to do: if no row is tracked by a source,
 *      it returns immediately without touching the network.
 *   5. `.unref()` so the timer never holds the process open by itself.
 */
import getDb from '../db';
import { reconcileFeed } from './writer';
import { reconcileAmazonAvailability } from './amazon';
import { chooseSnapshot } from './snapshot';
import {
  fetchVcommissionFeed, parseFeedText, vcommissionFeedUrl, SYNC_CADENCE, VCOMMISSION_SOURCE,
} from './vcommission-adapter';

const HOUR_MS = 3_600_000;

let timer: ReturnType<typeof setInterval> | null = null;
let running = false;
let lastRunAt = 0;

export type TickResult = {
  ran: boolean;
  /** Always present: why it ran, or why it did nothing. */
  reason: string;
  source?: string;
  changed?: number;
  outOfStock?: number;
  snapshotAgeHours?: number;
  error?: string;
};

/** How many of our rows does this source actually own? Zero = nothing to do. */
function tracked(source: string): number {
  try {
    const row = getDb()
      .prepare("SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NULL AND COALESCE(sync_source,'') = ?")
      .get(source) as { n: number } | undefined;
    return Number(row?.n ?? 0);
  } catch {
    return 0;
  }
}

/**
 * One pass. Safe to call from a timer, from a test, or from an admin request.
 *
 * `force` skips the "is it due?" check (the admin's Run now), but never skips
 * the guards: no tracked rows means no network call.
 */
export async function runMarketplaceSyncTick(options: { force?: boolean; now?: number } = {}): Promise<TickResult> {
  if (running) return { ran: false, reason: 'a tick is already in progress' };

  const now = options.now ?? Date.now();
  if (!options.force && now - lastRunAt < HOUR_MS) {
    return { ran: false, reason: 'ran less than an hour ago' };
  }

  const rows = tracked(VCOMMISSION_SOURCE);
  if (rows === 0) {
    // Nothing to sync yet. Return BEFORE any network call: an install with no
    // Ajio rows must not hammer the marketplace once an hour for nothing.
    return { ran: false, reason: 'no product is tracked by a marketplace source yet' };
  }

  running = true;
  try {
    lastRunAt = now;

    const feed = await fetchVcommissionFeed({ url: vcommissionFeedUrl() });
    const decision = chooseSnapshot(
      VCOMMISSION_SOURCE,
      feed.ok ? { body: feed.body, rowCount: feed.rows.length, complete: feed.complete, origin: feed.origin } : null,
    );

    if (!decision.usable) {
      return {
        ran: true, reason: 'the feed could not be used',
        source: VCOMMISSION_SOURCE, changed: 0,
        error: feed.ok ? decision.reason : feed.error,
      };
    }

    const snapshot = decision.snapshot;
    const parsed = parseFeedText(snapshot.body.toString('utf8'));
    if (parsed.length === 0) {
      return {
        ran: true, reason: 'the snapshot parsed to zero rows',
        source: VCOMMISSION_SOURCE, changed: 0, error: 'the snapshot parsed to zero rows',
      };
    }

    const report = reconcileFeed(parsed, { source: VCOMMISSION_SOURCE, idColumn: 'sku', limit: 2000 });

    // Amazon reads a cache another loop fills; it costs nothing to keep it in
    // step on the same tick (no network, no credentials).
    let amazonOut = 0;
    try {
      amazonOut = reconcileAmazonAvailability().outOfStock;
    } catch {
      /* the Amazon leg is additive; the Ajio result still stands */
    }

    return {
      ran: true,
      reason: decision.stale ? `replayed the snapshot stored ${snapshot.ageHours}h ago` : 'synced from a fresh download',
      source: VCOMMISSION_SOURCE,
      changed: report.priceDown + report.priceUp + report.outOfStock + report.backInStock,
      outOfStock: report.outOfStock + amazonOut,
      snapshotAgeHours: snapshot.ageHours,
      error: report.errors[0],
    };
  } catch (e) {
    return {
      ran: true, reason: 'the run failed',
      source: VCOMMISSION_SOURCE, changed: 0, error: (e as Error)?.message || String(e),
    };
  } finally {
    running = false;
  }
}

/**
 * Start the tick. Called from initializeDatabase() beside the backup scheduler.
 *
 * The interval is hourly; the pull itself is throttled to the feed's own 24-hour
 * regeneration by SYNC_CADENCE inside the snapshot store, so an hourly tick
 * mostly means "re-apply what we already hold", which is cheap and idempotent.
 */
export function startMarketplaceSyncSchedule(): void {
  if (timer) return;
  // Nothing to schedule on a fresh install with no tracked rows; the check runs
  // again on each tick, so rows imported later are picked up without a restart.
  const run = () => {
    void runMarketplaceSyncTick().catch(() => {
      /* a sync must never crash the site */
    });
  };
  timer = setInterval(run, HOUR_MS);
  if (typeof (timer as any)?.unref === 'function') (timer as any).unref();
  // First pass shortly after boot, not immediately: let the request that woke
  // the process finish first.
  setTimeout(run, 60_000).unref?.();
}

/**
 * What the admin dashboard shows: is the tick running, when did it last run —
 * and, just as important, WILL IT DO ANYTHING.
 *
 * The last question is the one that was missing, and its absence produced a
 * dashboard that told the truth and still misled. It read
 *
 *   "Automatic: running inside the site process, hourly."
 *   "No feed file yet. The first pull has not run yet. Press Run now."
 *
 * on a catalogue where zero rows carried `sync_source`. Every pass returned at
 * the `tracked() === 0` guard BEFORE any network call, so there was never going
 * to be a first pull, no matter how many times Run now was pressed — the timer
 * was healthy and permanently idle, and the page reported only the health.
 *
 * `willDoWork` is computed from the same `tracked()` the tick itself uses, so
 * this cannot drift from the behaviour it describes: if it says true, the next
 * pass will reach the network.
 */
export function marketplaceSyncScheduleStatus(): {
  scheduled: boolean;
  lastTickAt: string | null;
  mode: 'in-process' | 'off';
  /** Products carrying this source in `sync_source` — the tick's own gate. */
  trackedRows: number;
  /** False means every pass returns immediately without a network call. */
  willDoWork: boolean;
  /** Why the next pass will do nothing, when it will do nothing. */
  idleReason: string | null;
} {
  const trackedRows = tracked(VCOMMISSION_SOURCE);
  return {
    scheduled: timer !== null,
    lastTickAt: lastRunAt ? new Date(lastRunAt).toISOString() : null,
    mode: timer !== null ? 'in-process' : 'off',
    trackedRows,
    willDoWork: trackedRows > 0,
    idleReason: trackedRows > 0
      ? null
      : 'no product carries sync_source — import the marketplace CSV first',
  };
}

/** Test seam / shutdown. */
export function stopMarketplaceSyncSchedule(): void {
  if (timer) clearInterval(timer);
  timer = null;
  running = false;
  lastRunAt = 0;
}

export const __testing = { HOUR_MS, tracked, reset: stopMarketplaceSyncSchedule, status: marketplaceSyncScheduleStatus };
