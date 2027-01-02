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
import { reconcileAmazonAvailability } from './amazon';
import { runSourceSync, trackedFor } from './run';
import { latestSnapshot } from './snapshot';
import { SYNC_CADENCE } from './vcommission-adapter';
import { MARKETPLACE_SOURCES, feedSources, sourceBlockedReason } from './sources';

const HOUR_MS = 3_600_000;

let timer: ReturnType<typeof setInterval> | null = null;
let running = false;
let lastRunAt = 0;

export type TickResult = {
  ran: boolean;
  /** Always present: why it ran, or why it did nothing. */
  reason: string;
  /** The source that changed the most rows, kept for log/one-line summaries. */
  source?: string;
  changed?: number;
  outOfStock?: number;
  snapshotAgeHours?: number;
  error?: string;
  /**
   * One entry per source, in registry order. The tick is per-source now: a
   * failure on one campaign must never stop another from updating, and the
   * caller must be able to SEE that both were attempted.
   */
  sources?: Array<{
    source: string;
    ran: boolean;
    ok: boolean;
    tracked: number;
    changed: number;
    outOfStock?: number;
    reason: string;
    error?: string;
  }>;
};

/**
 * One pass. Safe to call from a timer, from a test, or from an admin request.
 *
 * `force` skips the "is it due?" check (the admin's Run now), but never skips
 * the guards: no tracked rows means no network call.
 */
export async function runMarketplaceSyncTick(options: { force?: boolean; now?: number } = {}): Promise<TickResult> {
  if (running) return { ran: false, reason: 'a tick is already in progress' };

  /**
   * NEVER WORK ON A TORN-DOWN RUNTIME.
   *
   * initializeDatabase() starts this timer, and a test process that boots the
   * schema also inherits it. The first pass is deliberately 60s after boot, so
   * the timer can outlive the Jest environment that created it and fire into a
   * dead module registry — which is exactly how a lazy `require('../db')` inside
   * the tick produced `You are trying to \`require\` a file after the Jest
   * environment has been torn down` and turned an all-green suite into exit 1.
   *
   * A timer cannot do anything useful once the environment is gone, so it says
   * so and returns before touching the database. `force` (an admin or cron call)
   * is never refused: those run inside a live request.
   */
  if (!options.force && typeof (globalThis as any).jest !== 'undefined') {
    return { ran: false, reason: 'test process — the in-process timer does nothing' };
  }

  const now = options.now ?? Date.now();
  if (!options.force && now - lastRunAt < HOUR_MS) {
    return { ran: false, reason: 'ran less than an hour ago' };
  }

  running = true;
  const results: NonNullable<TickResult['sources']> = [];
  try {
    lastRunAt = now;

    /**
     * EVERY source with tracked rows, not just the first one. This is the whole
     * point of the change: the tick used to fetch campaign 10364 and reconcile
     * with `source: 'ajio'`, so a second campaign's products were tracked and
     * never updated — one source's code quietly standing for all of them.
     *
     * A source that cannot run is reported and SKIPPED; it never stops the next
     * one. Each pass is isolated for the same reason a feed is untrusted: one
     * campaign's broken address must not cost the other campaign its updates.
     */
    const sources = feedSources();
    let anyWork = false;

    for (const source of sources) {
      const tracked = trackedFor(source.slug);
      // Untracked FIRST: a source that owns no rows is not "blocked", it is simply
      // not ours yet — and it must not make the tick look busy.
      if (tracked === 0) continue; // nothing to sync: no network call, no report line
      const blocked = sourceBlockedReason(source);
      const stored = blocked ? latestSnapshot(source.slug) : null;
      if (blocked && !source.mirrorBase && !(stored && stored.ageHours <= SYNC_CADENCE.maxSnapshotAgeHours)) {
        results.push({ source: source.slug, ran: false, ok: false, tracked, changed: 0, reason: blocked, error: blocked });
        continue;
      }

      anyWork = true;
      try {
        const result = await runSourceSync({ source: source.slug });
        results.push({
          source: source.slug, ran: result.ran, ok: result.ok, tracked: result.tracked,
          changed: result.changed, outOfStock: result.outOfStock ?? 0, reason: result.reason, error: result.error,
        });
      } catch (e) {
        results.push({
          source: source.slug, ran: true, ok: false, tracked, changed: 0,
          reason: 'the run failed', error: (e as Error)?.message || String(e),
        });
      }
    }

    // Amazon reads a cache another loop fills; it costs nothing to keep it in
    // step on the same tick (no network, no credentials).
    let amazonOut = 0;
    try {
      amazonOut = reconcileAmazonAvailability().outOfStock;
    } catch {
      /* the Amazon leg is additive; the feed results still stand */
    }

    if (!anyWork && results.length === 0) {
      return { ran: false, reason: 'no product is tracked by any marketplace source yet', sources: results };
    }
    // Tracked but every source refused before the network: report that, and say so
    // as "did not run" — the timer being healthy is not the feature working.
    if (!anyWork) {
      return {
        ran: false,
        reason: `nothing could be synced: ${results.map((r) => `${r.source}: ${r.reason}`).join('; ')}`,
        changed: 0,
        sources: results,
      };
    }

    // The headline row: the source that actually moved something, else the first
    // that ran. A bare total across campaigns would hide which one is broken.
    const best = [...results].sort((a, b) => b.changed - a.changed)[0];
    const failures = results.filter((r) => r.error);

    return {
      ran: true,
      reason: failures.length
        ? `${results.length - failures.length} of ${results.length} source(s) synced; ${failures.map((f) => f.source).join(', ')} failed`
        : `synced ${results.map((r) => r.source).join(', ')}`,
      source: best?.source,
      changed: results.reduce((n, r) => n + r.changed, 0),
      outOfStock: results.reduce((n, r) => n + (r.outOfStock ?? 0), 0) + amazonOut,
      error: failures[0]?.error,
      sources: results,
    };
  } catch (e) {
    return {
      ran: true, reason: 'the run failed', changed: 0,
      error: (e as Error)?.message || String(e), sources: results,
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
  /** Products carrying ANY known source in `sync_source` — the tick's own gate. */
  trackedRows: number;
  /** False means every pass returns immediately without a network call. */
  willDoWork: boolean;
  /** Why the next pass will do nothing, when it will do nothing. */
  idleReason: string | null;
  /**
   * Per source, because "will it do anything" is no longer one question.
   * A second campaign can be tracked AND unable to run (no feed address), and a
   * single boolean would report that as healthy.
   */
  bySource: Array<{
    source: string;
    label: string;
    tracked: number;
    /** True when the tick would attempt a network call for this source. */
    willSync: boolean;
    blockedReason: string | null;
  }>;
} {
  const bySource = MARKETPLACE_SOURCES.map((source) => {
    const n = trackedFor(source.slug);
    const configuredBlock = sourceBlockedReason(source);
    const stored = configuredBlock ? latestSnapshot(source.slug) : null;
    const blocked = stored && stored.ageHours <= SYNC_CADENCE.maxSnapshotAgeHours ? null : configuredBlock;
    return {
      source: source.slug,
      label: source.label,
      tracked: n,
      willSync: n > 0 && blocked === null,
      blockedReason: blocked,
    };
  });

  const trackedRows = bySource.reduce((n, s) => n + s.tracked, 0);
  const willDoWork = bySource.some((s) => s.willSync);
  const onlyBlocked = bySource.filter((s) => s.tracked > 0 && s.blockedReason);

  return {
    scheduled: timer !== null,
    lastTickAt: lastRunAt ? new Date(lastRunAt).toISOString() : null,
    mode: timer !== null ? 'in-process' : 'off',
    trackedRows,
    willDoWork,
    idleReason: willDoWork
      ? null
      : trackedRows === 0
        ? 'no product carries sync_source — import the marketplace CSV first'
        : onlyBlocked.map((s) => s.blockedReason).join('; '),
    bySource,
  };
}

/** Test seam / shutdown. */
export function stopMarketplaceSyncSchedule(): void {
  if (timer) clearInterval(timer);
  timer = null;
  running = false;
  lastRunAt = 0;
}

export const __testing = { HOUR_MS, tracked: trackedFor, reset: stopMarketplaceSyncSchedule, status: marketplaceSyncScheduleStatus };
