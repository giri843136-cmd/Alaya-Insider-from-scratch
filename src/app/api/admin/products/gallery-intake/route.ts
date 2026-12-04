import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';
import {
  fillGalleryBatch,
  countProductsNeedingGallery,
  productsNeedingGallery,
  probeSupplierPage,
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
  let probe: Awaited<ReturnType<typeof probeSupplierPage>> | null = null;
  if (req.nextUrl.searchParams.get('probe') === '1' && remaining > 0) {
    const [first] = productsNeedingGallery(1);
    if (first) probe = await probeSupplierPage(first);
  }

  return NextResponse.json(
    { remaining, perProduct: GALLERY_PER_PRODUCT, probe },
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
  const report = await fillGalleryBatch({
    limit: Number.isFinite(limit) ? limit : 12,
    uploadedBy: user!.id,
  });

  // A product page that gained photos is stale the moment the files land.
  if (report.filled > 0) invalidateContent('product');

  return NextResponse.json(report, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
