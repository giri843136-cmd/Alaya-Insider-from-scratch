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
import { promotableDrops } from '@/lib/marketplace-sync/writer';
import { AMAZON_SOURCE, reconcileAmazonAvailability } from '@/lib/marketplace-sync/amazon';
import { runSourceSync } from '@/lib/marketplace-sync/run';
import { feedSources, knownSourceSlugs } from '@/lib/marketplace-sync/sources';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
/**
 * 60 s. Was 300, which promised the platform five minutes it would never grant:
 * the gateway in front of this deployment gives up near sixty and returns 504, so
 * a slow feed sync appeared to fail outright. The sync is idempotent, so a run cut
 * short simply continues on the next schedule.
 */
export const maxDuration = 60;

/**
 * Every source with an adapter, read from the registry (`marketplace-sync/sources`)
 * — never a second hand-maintained list.
 *
 * `ajio` and `tatacliq` pull a vCommission feed and diff it. `amazon` reads the
 * cache the Creators API refresh loop (`/api/cron/amazon-prices`) already
 * maintains — no second network call, and one vocabulary for "out of stock"
 * across all of them.
 */
const KNOWN_SOURCES = knownSourceSlugs();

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
  const source = (url.searchParams.get('source') || '').toLowerCase();
  const dryRun = url.searchParams.get('dry') === '1' || url.searchParams.get('dryRun') === 'true';
  const force = url.searchParams.get('refresh') === '1';

  // NO `source` MEANS EVERY SOURCE. The old default was campaign 10364, which
  // silently treated "sync" as "sync Ajio" — the reason a second campaign could
  // be imported and never updated.
  const wanted = source ? [source] : KNOWN_SOURCES;
  const unknown = wanted.filter((s) => !KNOWN_SOURCES.includes(s));
  if (unknown.length) {
    return NextResponse.json(
      { error: `Unknown source "${unknown[0]}". Wired: ${KNOWN_SOURCES.join(', ')}.` },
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
   * ONE PASS PER SOURCE, through the SAME runner the tick and the admin button
   * use. Cadence lives inside the runner (a fresh snapshot is replayed rather
   * than re-downloaded); `?refresh=1` forces a live pull.
   */
  const results = [];
  for (const slug of wanted.filter((s) => s !== AMAZON_SOURCE)) {
    results.push(await runSourceSync({ source: slug, dryRun, refresh: force }));
  }

  if (!dryRun) revalidateCatalogue();
  const db = getDb();

  const first = results[0];
  return NextResponse.json(
    {
      ok: results.every((r) => r.ok) && results.length > 0,
      source: source || 'all',
      dryRun,
      // Every source that ran, including the ones that refused and why. A single
      // object here would have been the old bug wearing a new shape.
      sources: results.map((r) => ({
        source: r.source,
        ok: r.ok,
        ran: r.ran,
        reason: r.reason,
        changed: r.changed,
        tracked: r.tracked,
        error: r.error,
        report: r.report,
        feed: r.feed,
      })),
      // Kept for the existing consumers that read the single-source shape.
      changed: results.reduce((n, r) => n + r.changed, 0),
      report: first?.report,
      error: first?.error,
      feed: first?.feed,
      hint: 'A source with no feed address configured refuses WITHOUT a network call and names the environment variable to set.',
    },
    { status: results.length && results.every((r) => r.ok) ? 200 : 503 },
  );
}

export async function GET(req: NextRequest) {
  return runSync(req);
}

// Cron providers that only issue POSTs.
export async function POST(req: NextRequest) {
  return runSync(req);
}
