import { NextRequest, NextResponse } from 'next/server';
import { openServedMedia } from '@/lib/media-serve';

/**
 * The public serving boundary for imported/uploaded media. The decision — and
 * the byte-level validation — lives in `@/lib/media-serve`, so this route, the
 * health panel and the guard tests can never disagree about whether an image is
 * servable.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  const served = openServedMedia(filename);
  if (!served.ok) {
    // A traversal attempt is a bad REQUEST and says so. Everything else is the
    // same empty 404 the site has always answered: an image URL is not a place
    // to explain a deployment.
    if (served.status === 400) {
      return NextResponse.json({ error: 'Invalid filename' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    return new NextResponse(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }

  return new NextResponse(new Uint8Array(served.buffer), {
    headers: {
      'Content-Type': served.mime,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cross-Origin-Resource-Policy': 'same-site',
    },
  });
}
