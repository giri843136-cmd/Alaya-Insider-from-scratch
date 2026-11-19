import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { resolveVisitorStore } from '@/lib/geo';
import { runSiteSearch } from '@/lib/site-search';

/**
 * JSON search for the command palette. The /search PAGE no longer goes through
 * this route — it calls runSiteSearch() in the RSC render, so its results are
 * in the served HTML. The behaviour of this endpoint is unchanged: same query,
 * same allow-listed payload, same geo enrichment.
 */
export async function GET(req: NextRequest) {
  ensureDbReady();
  const q = new URL(req.url).searchParams.get('q') || '';
  const geo = resolveVisitorStore(req.headers);
  const result = await runSiteSearch(q, geo.store);
  return NextResponse.json(result);
}
