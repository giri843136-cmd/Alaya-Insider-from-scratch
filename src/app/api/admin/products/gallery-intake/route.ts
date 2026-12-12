import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';
import {
  fillGalleryBatch,
  countProductsNeedingGallery,
  countUnsupportedGallery,
  productsNeedingGallery,
  probeSupplierPages,
  GALLERY_PER_PRODUCT,
} from '@/lib/gallery-intake';
import { invalidateContent } from '@/lib/revalidate';

/**
 * GALLERY INTAKE — "at least 2-3 images apart from primary image".
 *
 * The feed ships one picture per product; the supplier's product page publishes
 * the rest. POST runs one bounded batch (the admin button loops it), GET says
 * how many products are still waiting.
 *
 * Double-gated like every /api/admin/* route: middleware, then getAuthUser
 * here. Writes only `gallery_images` on rows whose gallery is empty, so an
 * operator's own gallery can never be replaced by a background click.
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorized(user: Awaited<ReturnType<typeof getAuthUser>>) {
  return Boolean(user && (user.permissions.all || user.permissions.products));
}

export async function GET(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!authorized(user)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const remaining = countProductsNeedingGallery();
  // ?probe=1 answers "can this server reach the supplier at all?" with the
  // supplier's own status code, before a single image is requested. The panel
  // shows it while the button is still idle.
  let probe: Awaited<ReturnType<typeof probeSupplierPages>> | null = null;
  if (req.nextUrl.searchParams.get('probe') === '1' && remaining > 0) {
    // Three samples, not one: a dead listing must not be read as a blocked supplier.
    const samples = productsNeedingGallery(3);
    if (samples.length) probe = await probeSupplierPages(samples, { samples: 3 });
  }

  // Say what this button canNOT do, not just what is queued. Without this the
  // panel reads "0 waiting" for a Tata CLiQ catalogue and looks finished.
  const unsupported = countUnsupportedGallery();

  return NextResponse.json(
    { remaining, perProduct: GALLERY_PER_PRODUCT, probe, unsupported },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!authorized(user)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const limit = Number(body?.limit);
  // `skip` is the button's memory of what already failed in THIS run, so one
  // unreachable listing cannot hold up the queue. Strings only, bounded.
  const skip = Array.isArray(body?.skip) ? body.skip.filter((id: unknown) => typeof id === 'string' && id) : [];
  let report: Awaited<ReturnType<typeof fillGalleryBatch>>;
  try {
    report = await fillGalleryBatch({
      limit: Number.isFinite(limit) ? limit : 12,
      uploadedBy: user!.id,
      skip,
    });
  } catch (error: any) {
    // An exception here used to reach the panel as a bare "HTTP 500", which is
    // the one thing the owner cannot act on. Say what broke instead.
    console.error('[gallery-intake] batch failed', error);
    return NextResponse.json(
      { error: `the gallery run failed: ${String(error?.message ?? error).slice(0, 200)}` },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  // A product page that gained photos is stale the moment the files land.
  if (report.filled > 0) invalidateContent('product');

  return NextResponse.json(report, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
