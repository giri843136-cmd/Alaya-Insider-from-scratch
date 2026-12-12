import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { verifyCronSecret } from '@/lib/cron-auth';

/**
 * CRON: keep the discovery index finished, without anyone pressing anything.
 *
 * Owner (2026-12-11): "majority work should be automatically performed by one
 * click". A one-click button still needs the click, and a large catalogue needs
 * several runs. This route is the same code path the button calls, triggered on a
 * schedule, so the index converges on its own and the panel only ever shows a
 * finished state.
 *
 * Delegates to /api/admin/discovery/run-all rather than reimplementing it: one
 * implementation means the scheduled run and the manual run cannot drift, and a
 * fix to one is a fix to both. The secret is presented in a header (never a query
 * string) and the delegated call is what enforces the work.
 *
 * Schedule on hPanel (hourly is plenty): the run is idempotent and cheap once
 * everything is indexed — it reads the catalogue and does no embedding.
 */
export const runtime = 'nodejs';
/**
 * 60 s. The gateway gives up near sixty; the runner slices its work to 20 s so
 * this answers well inside that (see backfill-runner.ts).
 */
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  if (!verifyCronSecret(req.headers)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  ensureDbReady();

  // Imported lazily so an unauthorised caller never even loads the module.
  const { POST } = await import('../../admin/discovery/run-all/route');
  return POST(req);
}

export async function POST(req: NextRequest) {
  return GET(req);
}
