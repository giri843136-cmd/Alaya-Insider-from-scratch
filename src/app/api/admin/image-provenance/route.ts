import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';
import { buildProvenanceCsv } from '@/lib/image-provenance-csv';

/**
 * TASK 9 — the provenance + alt spreadsheet, as a download.
 *
 * ADMIN ONLY: getAuthUser is checked before a single row is read. The URL ends in
 * .csv through ?download=1 so the browser saves rather than renders it.
 *
 * The headers carry the headline counts (X-Unverified etc.) so a script or a
 * human can see the state without opening the file.
 */
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  await ensureDbReady();
  const user = await getAuthUser();
  if (!user || !user.permissions.all) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const result = buildProvenanceCsv();
  if (result.error) {
    return NextResponse.json({ error: `Could not build the export: ${result.error}` }, { status: 500 });
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const download = request.nextUrl.searchParams.get('download') === '1';

  return new NextResponse(result.csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="alaya-image-provenance-${stamp}.csv"`,
      'Cache-Control': 'no-store',
      'X-Rows': String(result.rows),
      'X-Unverified': String(result.unverified),
      'X-Alt-Fallbacks': String(result.altFallbacks),
      'X-Missing-Files': String(result.missingFiles),
    },
  });
}
