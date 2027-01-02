/**
 * MARKETPLACE SYNC — ONE source, one pass, in ONE place.
 *
 * WHY A SHARED RUNNER. Before this file, "sync a source" existed three times:
 * the cron endpoint, the admin button, and the in-process tick each carried their
 * own copy of fetch → choose snapshot → parse → reconcile. That is the same
 * two-places-one-fact mistake that produced the health-page deadlock and the
 * feed-message bug: every copy is a chance to disagree, and a disagreement here
 * means a price the shopper sees is not the price the shop charges.
 *
 * So all three call `runSourceSync`. What varies per caller is only WHEN and
 * whether writes are allowed — never HOW.
 *
 * THE GUARDS, in the order they refuse:
 *
 *   1. a source the registry does not know → refused by name (never defaulted);
 *   2. a source with no feed address → refused WITHOUT a network call;
 *   3. zero tracked rows for THAT source → nothing to do, no network call;
 *   4. the feed was fetched but is unusable (HTML, truncated, zero rows) → the
 *      site keeps its values and the run says why;
 *   5. the newest stored snapshot is past its freshness limit → refuse to write
 *      from it. A stale price presented as current is the defect this whole
 *      feature exists to prevent.
 */
import getDb from '../db';
import { reconcileFeed } from './writer';
import {
  describeFeed, fetchVcommissionFeed, vcommissionFeedUrl,
} from './vcommission-adapter';
import { chooseSnapshot, latestSnapshot } from './snapshot';
import { MIRROR_ORIGIN, readFeedMirror } from './feed-mirror';
import { SYNC_CADENCE } from './vcommission-adapter';
import {
  findSource, sourceBlockedReason, vcommissionCampaign, type MarketplaceSource,
} from './sources';

export type SourceRunResult = {
  source: string;
  /** True when the run reached a decision; false when it refused before fetching. */
  ran: boolean;
  ok: boolean;
  reason: string;
  changed: number;
  outOfStock: number;
  /** Products carrying this source in `sync_source`. */
  tracked: number;
  snapshotAgeHours?: number;
  fromSnapshot?: boolean;
  error?: string;
  report?: ReturnType<typeof reconcileFeed>;
  feed?: {
    origin: string;
    summary: ReturnType<typeof describeFeed>;
    snapshotAgeHours: number;
    fromSnapshot: boolean;
    note: string;
  };
};

/** How many of our rows this source actually owns. Zero means no network call. */
export function trackedFor(source: string, db?: { prepare: (sql: string) => { get: (...a: any[]) => any } }): number {
  try {
    /**
     * STATIC import, not `require()` inside the body.
     *
     * The lazy require threw `You are trying to \`require\` a file after the Jest
     * environment has been torn down` when a scheduler timer fired in a test
     * process — the timer outlived the environment, and the require re-entered
     * the module registry from a dead context. A static import resolves the DB
     * once, at load, so a late tick can only ever read a handle that already
     * exists. (It also keeps this file honest about its dependencies.)
     */
    const handle = db ?? getDb();
    const row = handle
      .prepare("SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NULL AND COALESCE(sync_source,'') = ?")
      .get(source) as { n: number } | undefined;
    return Number(row?.n ?? 0);
  } catch {
    return 0;
  }
}

/**
 * The feed address for a source, or null when there is none.
 *
 * Precedence: the source's own environment override, then the published default
 * for a campaign whose ids are known. A source with neither returns null and is
 * refused by `sourceBlockedReason` — never silently pointed at another
 * campaign's file, which would reconcile one shop's prices onto another shop's
 * products.
 */
export function feedUrlFor(source: MarketplaceSource, env: NodeJS.ProcessEnv = process.env): string | null {
  if (source.network !== 'vcommission') return null;
  const configured = source.feedUrlEnvVar ? String(env[source.feedUrlEnvVar] || '').trim() : '';
  if (configured && sourceBlockedReason(source, env) === null) return configured;
  if (configured) return null; // invalid override: blocked, never fetched
  if (!vcommissionCampaign(source)) return null;
  // Only the sample source has a published default; for any other campaign the
  // default would be the WRONG campaign's file.
  return source.slug === 'ajio' ? vcommissionFeedUrl(env) : null;
}

export type RunOptions = {
  source: string;
  dryRun?: boolean;
  /** Force a live pull instead of replaying a fresh snapshot. */
  refresh?: boolean;
  /** Bytes the operator uploaded in a browser (an alternative to the network). */
  uploadedBody?: Buffer | null;
  /** Replay whatever is stored, with no network call at all. */
  useSnapshot?: boolean;
  limit?: number;
};

export async function runSourceSync(options: RunOptions): Promise<SourceRunResult> {
  const source = findSource(options.source);
  if (!source) {
    return {
      source: String(options.source), ran: false, ok: false, changed: 0, outOfStock: 0, tracked: 0,
      reason: `unknown source "${options.source}"`,
      error: `Unknown source "${options.source}".`,
    };
  }

  const tracked = trackedFor(source.slug);

  /**
   * ORDER MATTERS, and the test caught it.
   *
   * "Nothing is tracked" is checked BEFORE "the source is misconfigured". Both
   * are refusals, but only the first is the truth when a source owns no rows: an
   * operator told to set an environment variable for a campaign they have not
   * imported yet would fix a thing that was never broken, and the real next step
   * (import the CSV) would go unmentioned.
   */
  if (tracked === 0) {
    return {
      source: source.slug, ran: false, ok: false, changed: 0, outOfStock: 0, tracked,
      reason: `no product carries sync_source="${source.slug}" — nothing to sync`,
    };
  }

  const stored = latestSnapshot(source.slug);
  const blocked = sourceBlockedReason(source);
  // URL configuration is only required to download, not to use a file that
  // has already been provided. A fresh stored upload can also serve cron.
  const canReplay = stored !== null && stored.ageHours <= SYNC_CADENCE.maxSnapshotAgeHours;
  // No address the server can download from: use the file the owner downloaded,
  // when there is one newer than what is stored.
  const mirror = blocked && source.mirrorBase && !options.uploadedBody?.length && !options.useSnapshot
    ? await readFeedMirror(source, { storedAt: stored?.fetchedAt }) : null;
  if (blocked && !mirror?.ok && !options.uploadedBody?.length && !options.useSnapshot && !canReplay) {
    const reason = mirror ? `${blocked}; ${mirror.reason}` : blocked;
    return {
      source: source.slug, ran: false, ok: false, changed: 0, outOfStock: 0, tracked,
      reason,
      error: reason,
    };
  }

  // ── FETCH (or replay) ──────────────────────────────────────────────────
  let feed: Awaited<ReturnType<typeof fetchVcommissionFeed>> | null = null;
  if (options.uploadedBody && options.uploadedBody.length) {
    feed = await fetchVcommissionFeed({ body: options.uploadedBody });
  } else if (mirror?.ok) {
    feed = await fetchVcommissionFeed({ body: mirror.body });
  } else if (!options.useSnapshot && !blocked) {
    const due = !stored || stored.ageHours >= SYNC_CADENCE.pullEveryHours;
    if (options.refresh || due) {
      const url = feedUrlFor(source);
      if (!url) {
        // Should be unreachable: sourceBlockedReason already refused this case.
        const msg = `no feed address is configured for ${source.label}`;
        return { source: source.slug, ran: false, ok: false, changed: 0, outOfStock: 0, tracked, reason: msg, error: msg };
      }
      feed = await fetchVcommissionFeed({ url });
    }
  }

  // If the operator supplied a file, do not silently apply an older snapshot
  // when that explicit file is invalid. Never cross campaigns when the supplied
  // data identifies its campaign.
  const wrongCampaign = (rows: Array<Record<string, string>>) => Boolean(source.campaignId) && rows.some(row => {
    const id = String(row.campaign_id || row.campaignid || '').trim();
    return id !== '' && id !== source.campaignId;
  });
  if (feed && ((feed.ok && wrongCampaign(feed.rows)) || (options.uploadedBody?.length && (!feed.ok || !feed.complete)))) {
    const error = feed.ok ? (feed.complete ? 'Feed campaign does not match the selected marketplace.' : 'Uploaded feed was incomplete.') : feed.error;
    return { source: source.slug, ran: true, ok: false, changed: 0, outOfStock: 0, tracked, reason: error, error };
  }

  const decision = chooseSnapshot(
    source.slug,
    feed && feed.ok
      ? {
          body: feed.body, rowCount: feed.rows.length, complete: feed.complete,
          origin: mirror?.ok ? mirror.origin : feed.origin,
          generatedAt: mirror?.ok ? mirror.generatedAt : undefined,
        }
      : null,
    { dryRun: options.dryRun === true },
  );

  if (!decision.usable) {
    return {
      source: source.slug, ran: true, ok: false, changed: 0, outOfStock: 0, tracked,
      reason: 'the feed could not be used',
      error: feed && !feed.ok ? feed.error : decision.reason,
    };
  }

  const snapshot = decision.snapshot;
  // Snapshot bytes are the original download (often gzip). Reuse the same
  // decoder for both ordinary and compressed files instead of parsing binary
  // gzip bytes as UTF-8 CSV.
  const decoded = feed?.ok && feed.complete && !decision.stale ? feed : await fetchVcommissionFeed({body: snapshot.body});
  if (!decoded.ok || !decoded.complete || wrongCampaign(decoded.rows)) {
    return {
      source: source.slug, ran: true, ok: false, changed: 0, outOfStock: 0, tracked,
      reason: 'the snapshot is not a valid feed for this marketplace',
      error: 'The snapshot is not a valid feed for this marketplace — nothing written.',
    };
  }

  const rows = decoded.rows;
  const report = reconcileFeed(rows, {
    source: source.slug,
    idColumn: source.idColumn,
    dryRun: options.dryRun === true,
    priceAsOf: snapshot.fetchedAt,
    // Never silently process the same first 2,000 rows of a larger source.
    // The selected source and matching supplier IDs bound the writes; callers
    // may still request a smaller explicit limit for a diagnostic.
    limit: options.limit ?? tracked,
  });

  // This file lists everything the shop has in the campaign. A product it no
  // longer lists has no confirmed price, so its old one stops being shown. Only
  // the date is cleared (the ledger keeps it); the product page stays.
  if (snapshot.origin === MIRROR_ORIGIN && options.dryRun !== true && report.matched > 0 && report.errors.length === 0) {
    getDb().prepare(`UPDATE products SET price_updated_at = NULL
      WHERE deleted_at IS NULL AND sync_source = ? AND price_updated_at < ?
        AND INSTR(LOWER(COALESCE(india_affiliate_url, '') || ' ' || COALESCE(global_affiliate_url, '')), ?) > 0`)
      .run(source.slug, snapshot.fetchedAt, `${source.slug}.com`);
  }

  if (report.matched === 0 && tracked > 0) report.errors.push('No tracked product IDs matched this feed; nothing updated.');
  return {
    source: source.slug,
    ran: true,
    ok: report.errors.length === 0,
    reason: decision.stale
      ? `replayed the snapshot stored ${snapshot.ageHours}h ago`
      : 'synced from a fresh download',
    changed: report.priceDown + report.priceUp + report.outOfStock + report.backInStock,
    outOfStock: report.outOfStock,
    tracked,
    snapshotAgeHours: snapshot.ageHours,
    fromSnapshot: decision.stale,
    error: report.errors[0],
    report,
    feed: {
      origin: snapshot.origin,
      summary: describeFeed(rows),
      snapshotAgeHours: snapshot.ageHours,
      fromSnapshot: decision.stale,
      note: decision.note,
    },
  };
}
