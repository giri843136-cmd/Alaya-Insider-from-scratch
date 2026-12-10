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
  describeFeed, fetchVcommissionFeed, VCOMMISSION_SOURCE,
} from '@/lib/marketplace-sync/vcommission-adapter';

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

  const feed = await fetchVcommissionFeed({ url: process.env.VCOMMISSION_FEED_URL });
  if (!feed.ok) {
    // "No feed" is a reported outcome, never a wipe. The site keeps the prices
    // it had and the run says, in one line, why it changed nothing.
    return NextResponse.json(
      {
        ok: false, source, changed: 0, dryRun, error: feed.error,
        hint: 'Set VCOMMISSION_FEED_URL to the campaign product-feed link (Environment secret), or run the import with a downloaded feed.',
      },
      { status: 503 },
    );
  }

  const report = reconcileFeed(feed.rows, { source, idColumn: 'sku', dryRun, limit: 2000 });
  if (!dryRun) revalidateCatalogue();
  const db = getDb();

  return NextResponse.json({
    ok: report.errors.length === 0,
    source,
    dryRun,
    feed: { origin: feed.origin, bytes: feed.bytes, summary: describeFeed(feed.rows) },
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
