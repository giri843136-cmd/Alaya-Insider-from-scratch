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
import { promotableDrops } from '@/lib/marketplace-sync/writer';
import { AMAZON_SOURCE, reconcileAmazonAvailability } from '@/lib/marketplace-sync/amazon';
import { runSourceSync } from '@/lib/marketplace-sync/run';
import { MARKETPLACE_SOURCES, feedSources, findSource, knownSourceSlugs } from '@/lib/marketplace-sync/sources';
import { latestSnapshot } from '@/lib/marketplace-sync/snapshot';
import { SYNC_CADENCE } from '@/lib/marketplace-sync/vcommission-adapter';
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
    "SELECT COUNT(*) AS n FROM products WHERE COALESCE(availability,'') = 'out_of_stock' AND COALESCE(sync_source, '') = ? AND deleted_at IS NULL AND status = 'published'",
  ).get(source) as { n: number } | undefined;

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
  if (!user || !(user.permissions.all || user.permissions.products)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getDb();
  // EVERY registered source, not a hand-written pair: a campaign that is imported
  // must appear on this page whether or not someone remembered to add it here.
  const sources = MARKETPLACE_SOURCES.map((source) => ({ ...health(source.slug), label: source.label, campaignId: source.campaignId }));

  // When the feed file we are working from was downloaded, and how old it is —
  // PER SOURCE, because two campaigns regenerate on their own schedules and one
  // shared age would describe neither. The dashboard regenerates daily, so
  // "age 6h" is normal and "age 40h" is a broken pull.
  const snapshots = feedSources().map((source) => {
    const stored = latestSnapshot(source.slug);
    return {
      source: source.slug,
      label: source.label,
      snapshot: stored
        ? {
            fetchedAt: stored.fetchedAt, ageHours: stored.ageHours, rowCount: stored.rowCount,
            bytes: stored.bytes, stale: stored.ageHours > SYNC_CADENCE.maxSnapshotAgeHours,
          }
        : null,
    };
  });
  // Kept for callers that read the single-source shape (the Ajio campaign, which
  // is the one with a published feed address today).
  const snapshot = snapshots.find((s) => s.source === 'ajio')?.snapshot ?? null;

  return NextResponse.json({
    sources,
    snapshot,
    snapshots,
    // The sync runs inside the site process, so it needs no GitHub secret. This
    // says whether that timer is alive, which is the difference between "the
    // feature is deployed" and "the feature is working".
    scheduler: marketplaceSyncScheduleStatus(),
    // Drops from every source, merged: a shopper does not care which campaign a
    // discount came from, and neither should the promotion queue.
    promote: feedSources().flatMap((source) => promotableDrops(db, source.slug)),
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
  let uploadedFile: Buffer | null = null;
  // Binary uploads preserve gzip bytes; never decode a compressed feed as text.
  // The older JSON CSV path stays supported for existing authenticated clients.
  const maxUpload = 128 * 1024 * 1024;
  const declaredLength = Number(req.headers?.get('content-length') || 0);
  if (declaredLength > maxUpload + 64 * 1024) {
    return NextResponse.json({ error: 'Feed upload exceeds 128 MiB.' }, { status: 413 });
  }
  if (req.headers?.get('content-type')?.startsWith('multipart/form-data')) {
    try {
      const form = await req.formData();
      const file = form.get('feed');
      const source = form.get('source');
      if (!(file instanceof File) || !file.size || typeof source !== 'string' || !source.trim()) {
        return NextResponse.json({ error: 'Choose a nonempty feed file and its marketplace source.' }, { status: 400 });
      }
      if (file.size > maxUpload) return NextResponse.json({ error: 'Feed upload exceeds 128 MiB.' }, { status: 413 });
      body = { source, dryRun: form.get('dryRun') === 'true', feedName: file.name };
      uploadedFile = Buffer.from(await file.arrayBuffer());
    } catch {
      return NextResponse.json({ error: 'Could not read the uploaded feed file.' }, { status: 400 });
    }
  } else {
    try { body = await req.json(); } catch { /* body optional */ }
  }

  /**
   * ONE RUNNER, EVERY SOURCE.
   *
   * The three ways in are unchanged in spirit — a live pull, an uploaded feed
   * file, or a replay of what is stored — but they are now the RUNNER's three
   * ways, shared with the cron endpoint and the in-process tick. `source` may be
   * any registered source, and a refusal names which one and why.
   *
   * The upload path exists because the network's download control has answered a
   * server-side fetch with an HTML page (dashboard or sign-in wall). Without it
   * the whole feature is dead the moment that happens: the owner can see the file
   * in a browser and still be unable to use it. An upload is stored as a REAL
   * snapshot, so every later run and every cron tick can work from it.
   */
  const source = String(body.source || 'ajio').toLowerCase();

  if (source === AMAZON_SOURCE) {
    if (uploadedFile || body.feedCsv) return NextResponse.json({ error: 'Amazon does not accept vCommission product feed uploads.' }, { status: 400 });
    const report = reconcileAmazonAvailability({ dryRun: body.dryRun === true });
    if (body.dryRun !== true) revalidateCatalogue();
    return NextResponse.json({ ok: report.errors.length === 0, source, dryRun: body.dryRun === true, report });
  }

  if (!findSource(source)) {
    return NextResponse.json(
      { error: `Unknown source "${source}". Wired: ${knownSourceSlugs().join(', ')}.` },
      { status: 400 },
    );
  }

  const uploadedCsv = typeof body.feedCsv === 'string' && body.feedCsv.trim() !== '' ? body.feedCsv : null;
  if (uploadedCsv && Buffer.byteLength(uploadedCsv) > maxUpload) {
    return NextResponse.json({ error: 'Feed upload exceeds 128 MiB.' }, { status: 413 });
  }
  const uploadedBody = uploadedFile ?? (uploadedCsv ? Buffer.from(uploadedCsv, 'utf8') : null);
  const result = await runSourceSync({
    source,
    dryRun: body.dryRun === true,
    refresh: !uploadedBody && !body.useSnapshot,
    uploadedBody,
    useSnapshot: body.useSnapshot === true,
  });

  // The pages that changed are already-rendered ones; purge them the same way
  // every other catalogue write does (one shared helper, never a bespoke
  // revalidatePath). A dry run changed nothing, so it purges nothing.
  if (result.ran && body.dryRun !== true) revalidateCatalogue();

  return NextResponse.json(
    {
      ok: result.ok,
      source: result.source,
      dryRun: body.dryRun === true,
      reason: result.reason,
      tracked: result.tracked,
      changed: result.changed,
      feed: result.feed,
      report: result.report,
      error: result.error,
    },
    { status: result.ok || body.dryRun === true ? 200 : 503 },
  );
}
