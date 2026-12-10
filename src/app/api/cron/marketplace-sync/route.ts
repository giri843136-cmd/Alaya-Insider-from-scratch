/**
 * /api/cron/marketplace-sync — keep the catalogue in step with every marketplace.
 *
 * Owner (2026-12-10): "if any item out of stock it should show out of stock, if
 * any price is dropped it should try to promote … whatever changes happens in
 * any marketplaces it should automatically updated in my website."
 *
 * Runs per source. Ajio/vCommission is wired here because it is the source with
 * a live catalogue today; adding a marketplace means adding an adapter, not
 * another endpoint — the writer and the ledger are shared, so Amazon, Ajio and
 * anything later all mean the same thing by "out of stock".
 *
 *   GET|POST /api/cron/marketplace-sync?source=ajio&dry=1
 *
 * Auth is the same check as every other cron (src/lib/cron-auth.ts): the
 * x-cron-secret header, or a signed-in admin with product permission. Secrets
 * are never read from a query string.
 *
 * Cadence: hourly (.github/workflows/marketplace-sync.yml). Marketplace prices
 * move at most daily; hourly is the floor that keeps a page from drifting for a
 * week when one run fails.
 */
import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { verifyCronSecret } from '@/lib/cron-auth';
import { revalidateCatalogue } from '@/lib/revalidate';
import { promotableDrops, reconcileFeed } from '@/lib/marketplace-sync/writer';
import { AMAZON_SOURCE, reconcileAmazonAvailability } from '@/lib/marketplace-sync/amazon';
import {
  describeFeed, fetchVcommissionFeed, parseFeedText, SYNC_CADENCE, VCOMMISSION_SOURCE, vcommissionFeedUrl,
} from '@/lib/marketplace-sync/vcommission-adapter';
import { chooseSnapshot, latestSnapshot } from '@/lib/marketplace-sync/snapshot';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const maxDuration = 300;

/**
 * Sources with a wired adapter.
 *
 * `ajio` pulls a feed and diffs it. `amazon` reads the cache the Creators API
 * refresh loop (`/api/cron/amazon-prices`) already maintains — no second network
 * call, and one vocabulary for "out of stock" across both.
 */
const KNOWN_SOURCES = [VCOMMISSION_SOURCE, AMAZON_SOURCE] as const;

async function isAuthorized(req: NextRequest): Promise<boolean> {
  if (verifyCronSecret(req.headers)) return true;
  const user = await getAuthUser();
  return !!user && (user.permissions.all || user.permissions.products);
}

async function runSync(req: NextRequest) {
  ensureDbReady();
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(req.url);
  const source = (url.searchParams.get('source') || VCOMMISSION_SOURCE).toLowerCase();
  const dryRun = url.searchParams.get('dry') === '1' || url.searchParams.get('dryRun') === 'true';

  if (!KNOWN_SOURCES.includes(source as (typeof KNOWN_SOURCES)[number])) {
    return NextResponse.json(
      { error: `Unknown source "${source}". Wired: ${KNOWN_SOURCES.join(', ')}.` },
      { status: 400 },
    );
  }

  if (source === AMAZON_SOURCE) {
    const report = reconcileAmazonAvailability({ dryRun });
    // A live run changes what a visitor sees, so the already-rendered pages and
    // every open browser's router cache are purged through the shared helper —
    // the same one every admin save uses.
    if (!dryRun) revalidateCatalogue();
    return NextResponse.json({
      ok: report.errors.length === 0,
      source,
      dryRun,
      report,
      promote: dryRun ? [] : promotableDrops(getDb(), source).slice(0, 12),
    });
  }

  /**
   * CADENCE. vCommission regenerates campaign 10364's feed every 24 hours
   * (dashboard, 2026-12-10), so downloading it on every hour of the cron would
   * be 24 identical fetches and a false impression of freshness. The feed is
   * pulled once per `pullEveryHours`; the runs in between replay the stored
   * snapshot, which costs nothing and is exactly as current as the file it came
   * from — the report always states the snapshot's age.
   *
   * `?refresh=1` forces a pull (the operator's "Run now" uses this).
   */
  const force = url.searchParams.get('refresh') === '1';
  let feed: Awaited<ReturnType<typeof fetchVcommissionFeed>> | null = null;

  if (force) {
    feed = await fetchVcommissionFeed({ url: vcommissionFeedUrl() });
  } else {
    // Cheap check: is the stored snapshot still inside the pull window?
    const stored = latestSnapshot(source);
    const due = !stored || stored.ageHours >= SYNC_CADENCE.pullEveryHours;
    if (due) feed = await fetchVcommissionFeed({ url: vcommissionFeedUrl() });
  }

  const decision = chooseSnapshot(
    source,
    feed && feed.ok
      ? { body: feed.body, rowCount: feed.rows.length, complete: feed.complete, origin: feed.origin }
      : null,
  );

  if (!decision.usable) {
    // NOTHING is a reported outcome, never a wipe and never a stale price shown
    // as current. The site keeps the values it had and the run says why.
    return NextResponse.json(
      {
        ok: false, source, changed: 0, dryRun,
        error: feed && !feed.ok ? feed.error : decision.reason,
        snapshot: decision.reason,
        hint: 'The feed address defaults to the campaign 10364 download URL; if that fails, set VCOMMISSION_FEED_URL (Environment) to the current link and run with ?refresh=1.',
      },
      { status: 503 },
    );
  }

  const snapshot = decision.snapshot;
  // Parse the SNAPSHOT's bytes, not a second live copy: what is replayed and
  // what is audited are the same file.
  const rows = parseFeedText(snapshot.body.toString('utf8'));
  if (!rows.length) {
    return NextResponse.json(
      { ok: false, source, changed: 0, dryRun, error: 'The snapshot parsed to zero rows — nothing written.' },
      { status: 503 },
    );
  }

  const report = reconcileFeed(rows, { source, idColumn: 'sku', dryRun, limit: 2000 });
  if (!dryRun) revalidateCatalogue();
  const db = getDb();

  return NextResponse.json({
    ok: report.errors.length === 0,
    source,
    dryRun,
    feed: {
      origin: snapshot.origin,
      bytes: snapshot.bytes,
      summary: describeFeed(rows),
      // The age is the honest part of the report: "we checked" means "we looked
      // at a file this old".
      snapshotAgeHours: snapshot.ageHours,
      fromSnapshot: decision.stale,
      note: decision.note,
    },
    report,
    promote: dryRun ? [] : promotableDrops(db, source).slice(0, 12),
  });
}

export async function GET(req: NextRequest) {
  return runSync(req);
}

// Cron providers that only issue POSTs.
export async function POST(req: NextRequest) {
  return runSync(req);
}
