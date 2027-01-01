import {detectedCountry,regionalCatalogueSql,marketPriceCurrency} from '@/lib/global-market-scope';
import {resolveVisitorStore} from '@/lib/geo';
import {recentDrops} from '@/lib/recent-drops';
import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';

/**
 * WHICH OF THESE SLUGS ARE STILL BUYABLE?
 *
 * The saved list lives in localStorage, so it outlives the catalogue: a product
 * archived (or purged) after the visitor saved it leaves a card that links to a
 * 404. This endpoint is the cheapest honest fix — one indexed lookup, public,
 * read-only, no product data returned, only the slugs that are still live.
 *
 * Contract: GET /api/products/available?slugs=a,b,c  → { slugs: [...live] }
 * Bounded (200 slugs, 220 chars each) so it can never be used as a bulk dump.
 * Only published, non-deleted rows count; a draft is not "available".
 */
const MAX_SLUGS = 200;
const MAX_SLUG_LENGTH = 220;

export async function GET(req: NextRequest) {
  ensureDbReady();
  const geo=resolveVisitorStore(req.headers),country=detectedCountry(geo);
  const raw = new URL(req.url).searchParams.get('slugs') || '';
  const slugs = Array.from(
    new Set(
      raw
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && s.length <= MAX_SLUG_LENGTH)
    )
  ).slice(0, MAX_SLUGS);

  if (!slugs.length) return NextResponse.json({ slugs: [] });

  const db = getDb();
  const placeholders = slugs.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT slug,global_market_scope FROM products
        WHERE slug IN (${placeholders})
          AND status = 'published' AND deleted_at IS NULL${regionalCatalogueSql(country,'')}`
    )
    .all(...slugs) as Array<{ slug: string;global_market_scope?:string }>;

  return NextResponse.json(
    { slugs: rows.map((r) => r.slug),
      ...(rows.some(r=>r.global_market_scope==='us_only')?{usOnlySlugs:rows.filter(r=>r.global_market_scope==='us_only').map(r=>r.slug)}:{}),
      ...(new URL(req.url).searchParams.get('watch')==='1' ? {drops:marketPriceCurrency(country)?recentDrops(db,slugs,geo.store,Date.now(),country):[]} : {}) },
    { headers: { 'Cache-Control': 'private, max-age=30' } }
  );
}
