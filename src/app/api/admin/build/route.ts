import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { readBuildMarker, devFallbackMarker } from '@/lib/build-marker';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/build — deploy fingerprint endpoint (owner-mandated, 2026-09-19).
 *
 * Returns the marker baked into .next/build-marker.json by next.config.mjs
 * at BUILD time. The running process can only read the marker of the build
 * output it was started from, so this value cannot be forged by the hcdn
 * edge, by stale cache headers, or by any proxy in front of the app.
 *
 * 200 { marker, source, process } on a valid admin session.
 * 401 for anyone without one — every /api/admin/* route is double-gated
 * (middleware + this handler check, matching snapshots/route.ts).
 *
 * This is the FIRST read of every verification from now on: poll this
 * endpoint until `marker.sha` matches the sha just pushed, and only then
 * run any production behaviour check.
 */
export async function GET(req: NextRequest) {
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const marker = readBuildMarker() ?? devFallbackMarker();

  return NextResponse.json(
    {
      marker,
      source: marker ? (marker.markerVersion === 0 ? 'dev' : 'build') : 'none',
      process: {
        node: process.version,
        startedAtIfKnown: null,
        pid: process.pid,
      },
      checkedAt: new Date().toISOString(),
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}
