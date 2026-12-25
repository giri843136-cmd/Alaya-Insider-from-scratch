import { NextRequest, NextResponse } from 'next/server';
import { rateLimit, getClientIP } from '@/lib/rate-limit';
import { processCutout, originalImage } from '@/lib/image-cutout';

/**
 * Background-removed copies of product photos, cut out server-side from the
 * site's own public directory so the illustrated model can paste the garment
 * or accessory onto the mannequin without a white box around it.
 *
 * Only local images are processed. An external URL (a supplier CDN) is never
 * fetched here. If the cutout cannot be produced, the ORIGINAL file bytes are
 * served instead — a slightly less polished rendering beats a missing image.
 *
 * Rate limited and served with a long-lived cache so the outfit builder never
 * re-fetches a processed photo.
 */
export const dynamic = 'force-dynamic';

const SHARED_HEADERS = {
  'Cache-Control': 'public, max-age=86400, s-maxage=86400',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-site',
} as const;

export async function GET(req: NextRequest) {
  const image = req.nextUrl.searchParams.get('image');
  if (!image || image.length > 600) return new NextResponse(null, { status: 404 });
  if (!rateLimit('looks-cutout:' + getClientIP(req), 120, 60000).allowed) {
    return new NextResponse(null, { status: 429 });
  }
  const cutout = await processCutout(image);
  if (cutout) {
    return new NextResponse(new Uint8Array(cutout.buffer), {
      headers: { ...SHARED_HEADERS, 'Content-Type': cutout.mime },
    });
  }
  const original = originalImage(image);
  if (original) {
    return new NextResponse(new Uint8Array(original.buffer), {
      headers: { ...SHARED_HEADERS, 'Content-Type': original.mime },
    });
  }
  return new NextResponse(null, { status: 404 });
}
