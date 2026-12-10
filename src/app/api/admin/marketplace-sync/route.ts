/**
 * /api/admin/marketplace-sync — the operator's view of the sync loop.
 *
 * The cron route does the writing; this one answers the two questions an owner
 * actually asks: "is it working?" and "what should I promote today?".
 *
 *   GET  → the promotion queue (real price drops, still in stock, still
 *          published) + the health of each source (last check, last error,
 *          how many rows are out of stock).
 *   POST → run a sync now for one source ({ source, dryRun }).
 *
 * Admin session required. No secrets are returned, ever — the feed URL and the
 * cron secret never leave the server.
 */
import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { revalidateCatalogue } from '@/lib/revalidate';
import { promotableDrops, reconcileFeed } from '@/lib/marketplace-sync/writer';
import { AMAZON_SOURCE, reconcileAmazonAvailability } from '@/lib/marketplace-sync/amazon';
import {
  describeFeed, fetchVcommissionFeed, parseFeedText, VCOMMISSION_SOURCE, vcommissionFeedUrl,
} from '@/lib/marketplace-sync/vcommission-adapter';
import { chooseSnapshot, latestSnapshot, saveSnapshot } from '@/lib/marketplace-sync/snapshot';
import { marketplaceSyncScheduleStatus } from '@/lib/marketplace-sync/scheduler';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type SourceHealth = {
  source: string;
  tracked: number;
  ok: number;
  failed: number;
  outOfStock: number;
  lastChecked: string | null;
  lastError: string | null;
};

function health(source: string): SourceHealth {
  const db = getDb();
  /**
   * `tracked` means "products this source can act on", NOT "rows already in the
   * ledger".
   *
   * BUG THIS FIXES (owner, 2026-12-10): the page said "0 products are linked to
   * a marketplace source" over a catalogue whose Ajio rows were imported,
   * published and live. `tracked` was counting rows in `product_market_sync`,
   * which only gains a row when a SYNC RUN matches a product — and the run
   * refuses to start while tracked is 0. A circular gate: the table could only
   * fill after the first sync, and the first sync could only run after the table
   * filled. It could never start, no matter how many times the CSV was imported.
   *
   * Membership is `products.sync_source`, which the IMPORT writes. That is the
   * same predicate the scheduler's own `tracked()` uses, so the page and the
   * tick can no longer disagree about whether there is work to do.
   */
  const counts = db.prepare(`
    SELECT COUNT(*) AS tracked,
           SUM(CASE WHEN m.last_result = 'ok' THEN 1 ELSE 0 END) AS ok,
           SUM(CASE WHEN m.last_result = 'failed' THEN 1 ELSE 0 END) AS failed,
           MAX(m.checked_at) AS last_checked
      FROM products p
      LEFT JOIN product_market_sync m ON m.product_id = p.id AND m.source = ?
     WHERE p.deleted_at IS NULL
       AND COALESCE(p.sync_source, '') = ?
  `).get(source, source) as Record<string, unknown> | undefined;

  const outOfStock = db.prepare(
    "SELECT COUNT(*) AS n FROM products WHERE COALESCE(availability,'') = 'out_of_stock' AND deleted_at IS NULL AND status = 'published'",
  ).get() as { n: number } | undefined;

  const lastError = db.prepare(
    "SELECT last_error FROM product_market_sync WHERE source = ? AND last_result = 'failed' AND COALESCE(last_error,'') <> '' ORDER BY checked_at DESC LIMIT 1",
  ).get(source) as { last_error: string } | undefined;

  return {
    source,
    tracked: Number(counts?.tracked ?? 0),
    ok: Number(counts?.ok ?? 0),
    failed: Number(counts?.failed ?? 0),
    outOfStock: Number(outOfStock?.n ?? 0),
    lastChecked: counts?.last_checked ? String(counts.last_checked) : null,
    lastError: lastError?.last_error ?? null,
  };
}

export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = getDb();
  const sources = [VCOMMISSION_SOURCE, AMAZON_SOURCE].map(health);
  // When the feed file we are working from was downloaded, and how old it is.
  // The dashboard regenerates it daily, so "age 6h" is normal and "age 40h" is a
  // broken pull — the difference must be visible without reading a log.
  const stored = latestSnapshot(VCOMMISSION_SOURCE);
  const snapshot = stored
    ? { fetchedAt: stored.fetchedAt, ageHours: stored.ageHours, rowCount: stored.rowCount, bytes: stored.bytes, stale: stored.ageHours > 30 }
    : null;
  return NextResponse.json({
    sources,
    snapshot,
    // The sync runs inside the site process, so it needs no GitHub secret. This
    // says whether that timer is alive, which is the difference between "the
    // feature is deployed" and "the feature is working".
    scheduler: marketplaceSyncScheduleStatus(),
    promote: promotableDrops(db, VCOMMISSION_SOURCE),
    // A drop list is only half the story: what sold out is the other half, and
    // it is what a shopper would otherwise hit cold.
    outOfStock: db.prepare(`
      SELECT p.slug, p.name, p.price_updated_at
        FROM products p
       WHERE COALESCE(p.availability,'') = 'out_of_stock'
         AND p.status = 'published' AND p.deleted_at IS NULL
       ORDER BY p.price_updated_at DESC LIMIT 50
    `).all(),
  });
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { source?: string; dryRun?: boolean; useSnapshot?: boolean; feedCsv?: string; feedName?: string } = {};
  try { body = await req.json(); } catch { /* body optional */ }

  const source = String(body.source || VCOMMISSION_SOURCE).toLowerCase();
  if (source === AMAZON_SOURCE) {
    const report = reconcileAmazonAvailability({ dryRun: body.dryRun === true });
    if (body.dryRun !== true) revalidateCatalogue();
    return NextResponse.json({ ok: report.errors.length === 0, source, dryRun: body.dryRun === true, report });
  }
  if (source !== VCOMMISSION_SOURCE) {
    return NextResponse.json({ error: `Unknown source "${source}".` }, { status: 400 });
  }

  /**
   * TWO WAYS IN, and the second one is not a convenience.
   *
   * 1. A live pull — what "Run now" means by default.
   * 2. `body.feedCsv`: a feed file the operator downloaded in a browser and
   *    pasted/uploaded. This exists because the network's download control has
   *    been answering with an HTML page (dashboard or sign-in wall) to a
   *    server-side fetch, and without an upload path the whole feature is dead
   *    the moment that happens — the owner can see the file in a browser and
   *    still be unable to use it. An upload is stored as a REAL snapshot, so
   *    every later run and every cron tick can work from it.
   */
  const uploadedCsv = typeof body.feedCsv === 'string' && body.feedCsv.trim() !== '' ? body.feedCsv : null;
  let feed: Awaited<ReturnType<typeof fetchVcommissionFeed>> | null = null;
  if (uploadedCsv) {
    feed = await fetchVcommissionFeed({ body: Buffer.from(uploadedCsv, 'utf8') });
  } else if (!body.useSnapshot) {
    feed = await fetchVcommissionFeed({ url: vcommissionFeedUrl() });
  }

  const decision = chooseSnapshot(
    source,
    feed && feed.ok
      ? { body: feed.body, rowCount: feed.rows.length, complete: feed.complete, origin: feed.origin }
      : null,
  );

  if (!decision.usable) {
    return NextResponse.json(
      { ok: false, source, error: feed && !feed.ok ? feed.error : decision.reason },
      { status: 503 },
    );
  }

  const snapshot = decision.snapshot;
  const rows = parseFeedText(snapshot.body.toString('utf8'));
  const report = reconcileFeed(rows, {
    source, idColumn: 'sku', dryRun: body.dryRun === true, limit: 2000,
  });

  // The pages that changed are already-rendered ones; purge them the same way
  // every other catalogue write does (one shared helper, never a bespoke
  // revalidatePath). A dry run changed nothing, so it purges nothing.
  if (body.dryRun !== true) revalidateCatalogue();

  return NextResponse.json({
    ok: report.errors.length === 0,
    source,
    dryRun: body.dryRun === true,
    feed: {
      origin: snapshot.origin,
      summary: describeFeed(rows),
      snapshotAgeHours: snapshot.ageHours,
      fromSnapshot: decision.stale,
      note: decision.note,
    },
    report,
  });
}
