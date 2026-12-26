import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';
import { invalidateContent } from '@/lib/revalidate';
import { verifyCronSecret } from '@/lib/cron-auth';
import { pullSupplierImages, supplierImageBacklog } from '@/lib/supplier-image-bulk';
import { getJob, jobFailures } from '@/lib/bulk-jobs';

/**
 * PULL SUPPLIER PHOTOGRAPHS — one click, or one scheduled call.
 *
 * Owner (2026-12-11): "please pull images from the supplier". 56,769 imported
 * products hold a working supplier URL that the SITE renders fine but that
 * `readProductImage()` refuses to read, because it may only open local files. That
 * refusal is correct security, and it is why the image index could never pass the
 * handful of photographs downloaded at import time.
 *
 *   GET  → how much is left, and what refused us last time. Read-only.
 *   POST → download as much as the time budget allows, then report.
 *
 * Auth: an admin session OR the cron secret, so a schedule can do this with nobody
 * watching. Deliberately NOT part of the indexing run: fetching belongs to the
 * supplier's CDN, and a refusal there must never stop the index from building.
 */
export const runtime = 'nodejs';
/**
 * 60 SECONDS, NOT 300.
 *
 * This was 300 and every call with real work to do answered `HTTP 504`: the
 * gateway in front of this deployment gives up at about sixty seconds, so a
 * route permitted to run for five minutes was guaranteed to be killed before it
 * could send anything. The work itself is now sliced to 20 s (see
 * supplier-image-bulk.ts), which leaves room to serialise a real answer.
 */
export const maxDuration = 60;

async function authorize(req: NextRequest): Promise<boolean> {
  if (verifyCronSecret(req.headers)) return true;
  const user = await getAuthUser();
  return Boolean(user && (user.permissions.all || user.permissions.products || user.permissions.settings));
}

export async function GET(req: NextRequest) {
  ensureDbReady();
  if (!(await authorize(req))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const backlog = supplierImageBacklog();
  return NextResponse.json({
    ...backlog,
    // WHY the rows were refused, not just how many. The count came from the
    // database and the reason came from a variable that died with the request,
    // so the panel could say "413 rows were refused" and never say by whom.
    failures: jobFailures('supplier-images'),
    job: getJob('supplier-images'),
    /**
     * The note must separate "waiting" from "refused". A catalogue where the host
     * answers 403 has NOT been dealt with, and the old wording said it had — the
     * exact kind of reassuring sentence that leaves an owner staring at an empty
     * grid wondering who is lying to them.
     */
    note:
      backlog.identityConflicts > 0
        ? `${backlog.identityConflicts} listings have mismatched marketplace photo IDs and will not be downloaded. Review the photo repair queue in Admin Analytics. ${backlog.pending} other links are waiting.`
        : backlog.pending > 0
        ? `${backlog.pending} products hold a supplier photo that is not yet stored on this server. Press "Pull supplier images".`
        : backlog.unreachable > 0
          ? `Every photo that could be fetched is stored. ${backlog.unreachable} rows were refused by the supplier's host and will be retried in 3 days — the original supplier links are retained.`
          : 'Every supplier photograph is stored on this server.',
  });
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  if (!(await authorize(req))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const report = await pullSupplierImages();
    try {
      invalidateContent('product');
    } catch {
      /* a cache nudge must not fail the run */
    }
    return NextResponse.json({ ok: true, ...report, backlog: supplierImageBacklog() });
  } catch (error: any) {
    return NextResponse.json(
      { error: `the image pull stopped: ${String(error?.message ?? error).slice(0, 300)}`, ok: false },
      { status: 500 },
    );
  }
}
