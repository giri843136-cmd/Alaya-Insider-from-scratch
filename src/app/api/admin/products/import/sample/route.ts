import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { ensureDbReady } from '@/lib/init';
import { SAMPLE_CSV } from '@/lib/product-import';

/**
 * UNIT 1: Download sample CSV — generated from the REAL import contract
 * (SAMPLE_CSV lives beside the parser in product-import.ts), so the sample
 * cannot drift from what the importer accepts. The sample row is visibly
 * fake and the importer REFUSES sample rows rather than trusting a name.
 */
export async function GET(req: NextRequest) {
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  await ensureDbReady();

  return new NextResponse('\ufeff' + SAMPLE_CSV, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="sample-products.csv"',
      'Cache-Control': 'no-store',
    },
  });
}
