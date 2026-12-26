import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';
import { invalidateContent } from '@/lib/revalidate';
import { verifyCronSecret } from '@/lib/cron-auth';
// The work itself lives in the provider layer, behind the prompt fence. A route
// never imports the embedder directly — importing-security.test.ts enforces
// that every outbound model call sits in src/lib/discovery/provider.ts.
import { backfillEverything, IndexBusyError } from '@/lib/discovery/backfill-runner';

/**
 * ONE CLICK: INDEX EVERYTHING THAT CAN BE INDEXED.
 *
 * Owner (2026-12-11): "majority work should be automatically performed by one
 * click". The Discovery panel used to make him press a button, read a batch
 * number, press it again, and again — and each press re-read the whole catalogue
 * because the skip check ran AFTER the expensive work. That is a panel that
 * reports progress instead of making it.
 *
 * WHAT THIS DOES, in one request:
 *   - loops the text backfill until nothing is left (bounded by a time budget);
 *   - loops the image backfill over every illustrated product;
 *   - reports WHY the AI embedder fell back, if it did, in the embedder's own
 *     words instead of "the AI embedder is failing";
 *   - stops cleanly on the time budget and says how much is left, so it can be
 *     called again — or by cron — to finish. A request never hangs.
 *
 * IT IS SAFE TO CALL REPEATEDLY. Every step is idempotent: vectors already
 * written are skipped, and a re-run does no work. That is what makes it suitable
 * for a scheduled job as well as a button.
 *
 * AUTH: an admin session, OR the cron secret. The same code path serves the
 * button and the schedule, so the automatic run cannot drift from the manual one.
 */
export const runtime = 'nodejs';
/** The gateway gives up near 60 s; the runner slices to 20 s so this can answer. */
export const maxDuration = 60;

async function authorize(req: NextRequest): Promise<boolean> {
  if (verifyCronSecret(req.headers)) return true;
  const user = await getAuthUser();
  return Boolean(user && (user.permissions.all || user.permissions.settings || user.permissions.products));
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  if (!(await authorize(req))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const result = await backfillEverything();
    try {
      invalidateContent('product');
    } catch {
      /* a cache nudge must not fail the run */
    }
    return NextResponse.json(result);
  } catch (error: any) {
    if (error instanceof IndexBusyError) return NextResponse.json({busy:true, complete:false, message:error.message}, {status:202});
    return NextResponse.json(
      { error: `the run stopped: ${String(error?.message ?? error).slice(0, 300)}`, ok: false },
      { status: 500 },
    );
  }
}

/** Cron callers normally GET; the same work, so a schedule needs no body. */
export async function GET(req: NextRequest) {
  return POST(req);
}
