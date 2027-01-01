import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getClientIP, rateLimit } from '@/lib/rate-limit';
import { serviceUnavailable } from '@/lib/api-failure';
import { logEvent } from '@/lib/log';
import {detectedCountry,usOnlyVisible} from '@/lib/global-market-scope';
import {resolveVisitorStore} from '@/lib/geo';
import { discoverSimilar } from '@/lib/discovery/search';

/**
 * GET /api/discover/similar?slug=… — the products genuinely nearest this one.
 *
 * Powers "alternatives" and "more like this" on the PDP. Excludes the product
 * itself, returns published rows only, and carries no similarity number.
 */
export async function GET(req: NextRequest): Promise<Response> {
  try {
    ensureDbReady();
    const rl = rateLimit(`similar:${getClientIP(req)}`, 60, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please try again shortly.', products: [], engine: null },
        { status: 429, headers: { 'Retry-After': '60' } },
      );
    }
    const url = new URL(req.url);
    const slug = (url.searchParams.get('slug') || '').trim();
    if (!slug) {
      return NextResponse.json({ error: 'A `slug` query parameter is required.', products: [], engine: null }, { status: 400 });
    }
    const rawLimit = Number(url.searchParams.get('limit'));
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 24) : 8;
    const out = await discoverSimilar(slug, { limit });
    const country=detectedCountry(resolveVisitorStore(req.headers));
    return NextResponse.json({...out,products:out.products.filter(p=>usOnlyVisible(p.global_market_scope,country))}, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    logEvent('error', 'api.discover.similar.failed', { route: 'api/discover/similar', error });
    return serviceUnavailable({ products: [], engine: null });
  }
}
