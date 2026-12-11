import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';
import getDb from '@/lib/db';
import { invalidateContent } from '@/lib/revalidate';
import { purgeProducts } from '@/lib/product-purge';
import { previewDemoRetirement } from '@/lib/demo-products';
import { fillAllCollections } from '@/lib/collection-fill';

/**
 * RETIRE THE DEMO PRODUCTS (owner 2026-12-11: "delete that 20 products").
 *
 *   GET  → exactly what would be removed, and what it would cost:
 *          whether the catalogue keeps any illustrated product, and which
 *          collections lose every member.
 *   POST → retires them through the EXISTING gated purge (explicit ids, explicit
 *          acknowledgement, tombstone so the URL answers 410), then immediately
 *          re-stocks the collections from the real catalogue so a collection is
 *          never left pointing at a product that no longer exists.
 *
 * WHY THE FILL RUNS AFTER THE PURGE: the demo rows are the ONLY members the
 * curated collections have. Removing them without re-stocking would turn "0
 * products" into "0 products" — the same bug with a different cause. Doing both
 * in one action is the only way the operation leaves the site better than it
 * found it.
 *
 * The retirement is NOT a wildcard: `previewDemoRetirement` only returns rows on
 * a fixed named list that also carry no supplier provenance. A real product that
 * reuses a demo slug is kept and reported.
 */
export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const preview = previewDemoRetirement(getDb());
    return NextResponse.json({
      ...preview,
      count: preview.removable.length,
      note: preview.leavesNoImages
        ? 'These are the only illustrated products in the catalogue. Retiring them leaves the store with no product photographs until the supplier images are imported.'
        : 'Retiring these and re-stocking the collections are done in one action. Read-only.',
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: `the preview could not read the catalogue: ${String(error?.message ?? error).slice(0, 200)}` },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !user.permissions.all) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    /* the acknowledgement check below refuses an empty body */
  }

  // Same informed-unrecoverable rule the purge itself enforces, checked here so
  // the refusal is readable rather than a thrown message.
  if (body?.acknowledge_unrecoverable !== true) {
    return NextResponse.json(
      {
        error:
          'Refused: retiring the demo products is a permanent delete. Send { "acknowledge_unrecoverable": true } after reading the preview — nothing was deleted.',
        gate: 'ack-missing',
      },
      { status: 409 },
    );
  }

  const db = getDb();
  const preview = previewDemoRetirement(db);
  if (preview.removable.length === 0) {
    return NextResponse.json({
      ok: true,
      purged: 0,
      note: 'There is no demo stock left to retire.',
      keptBecauseSourced: preview.keptBecauseSourced.map((r) => r.slug),
      collections: fillAllCollections(),
    });
  }

  let report;
  try {
    report = await purgeProducts({
      ids: preview.removable.map((r) => r.id),
      acknowledge_unrecoverable: true,
      env: process.env,
      appRoot: process.cwd(),
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        error: String(error?.message ?? error).slice(0, 400),
        batch: preview.removable.map((r) => r.slug),
        note: 'Nothing was deleted.',
      },
      { status: 409 },
    );
  }

  // Re-stock in the same action: a collection must never be left pointing at a
  // product that was just destroyed.
  let collections: unknown = null;
  try {
    collections = fillAllCollections();
  } catch {
    /* reported as null; the purge itself succeeded and is not undone by this */
  }

  try {
    invalidateContent('product');
    invalidateContent('collection');
  } catch {
    /* cache nudge only */
  }

  return NextResponse.json({
    ok: true,
    purged: report.purged,
    tombstones: report.tombstones,
    mediaRemoved: report.mediaRemoved,
    keptBecauseSourced: preview.keptBecauseSourced.map((r) => r.slug),
    collections,
  });
}
