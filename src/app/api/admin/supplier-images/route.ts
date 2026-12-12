import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';
import { invalidateContent } from '@/lib/revalidate';
import { verifyCronSecret } from '@/lib/cron-auth';
import { pullSupplierImages, supplierImageBacklog, supplierImageFailures } from '@/lib/supplier-image-bulk';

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
export const maxDuration = 300;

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
    failures: supplierImageFailures(),
    /**
     * The note must separate "waiting" from "refused". A catalogue where the host
     * answers 403 has NOT been dealt with, and the old wording said it had — the
     * exact kind of reassuring sentence that leaves an owner staring at an empty
     * grid wondering who is lying to them.
     */
    note:
      backlog.pending > 0
        ? `${backlog.pending} products hold a supplier photo that is not yet stored on this server. Press "Pull supplier images".`
        : backlog.unreachable > 0
          ? `Every photo that could be fetched is stored. ${backlog.unreachable} rows were refused by the supplier's host and will be retried in 3 days — their supplier links still render on the site.`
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
