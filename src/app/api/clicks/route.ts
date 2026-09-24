import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { v4 as uuid } from 'uuid';
import { resolveVisitorStore } from '@/lib/geo';
import type { ClickBeaconPayload } from '@/lib/click-beacon';

/**
 * Fire-and-forget click beacon. The product anchor itself stays a DIRECT
 * amazon.in / amazon.com URL (OneLink compatibility — no internal redirector),
 * and this endpoint records the click server-side. Country comes from the same
 * geo chain the page used (CF-IPCountry → MaxMind → default).
 *
 * TASK 18 (owner ruling 2026-09-23) — TWO entry points, one allow-listed core:
 *   POST /api/clicks            — the normal in-page fetch path.
 *   GET  /api/clicks?<params>   — the image-ping fallback of the durable
 *                                 transport (src/lib/click-beacon.ts), used
 *                                 when sendBeacon is refused/absent at unload.
 * The GET writer answers 204 with NO body (it is loaded as an <img src> —
 * it must be a valid empty image response and must NEVER surface an error
 * page into the DOM). Both writers store ONLY the allow-listed fields:
 * product, destination, store, source page, device, UA (truncated),
 * geo country. NO Amazon price/rating/review data and NO visitor identifier
 * (the schema's ip_hash column exists but is never written — asserted by
 * task18-click-durability.guard.test.ts).
 */

const DEVICE_RE = /mobile/i;

/**
 * The single write path. Payload shape is allow-listed at the type boundary;
 * every value is length-capped / normalised before it touches SQLite. All
 * failures are swallowed ON PURPOSE: a click beacon is telemetry — it must
 * never produce a visible error for a visitor who is mid-navigation.
 */
function recordClick(payload: ClickBeaconPayload, ua: string, country: string): void {
  const db = getDb();
  const product_id = (payload.product_id || '').toString().slice(0, 64) || null;
  const destination_type = payload.destination_type === 'india' ? 'india' : 'global';
  const store = payload.store === 'us' ? 'us' : 'in';
  const source_page = (payload.source_page || '').toString().slice(0, 200);
  const device = DEVICE_RE.test(ua) ? 'mobile' : /tablet/i.test(ua) ? 'tablet' : 'desktop';

  // Legacy affiliate_clicks table (kept for the existing analytics dashboard).
  db.prepare(`INSERT INTO affiliate_clicks (id, link_id, product_id, destination_type, source_page, device, user_agent, clicked_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`)
    .run(uuid(), null, product_id, destination_type, source_page, device, ua.substring(0, 200));

  // Dual-store click log (amazon_clicks) — store + country breakdown.
  db.prepare(`INSERT INTO amazon_clicks (id, product_id, store, country, created_at)
    VALUES (?, ?, ?, ?, datetime('now'))`)
    .run(uuid(), product_id, store, country);

  if (product_id) {
    db.prepare('UPDATE products SET click_count = click_count + 1 WHERE id = ?').run(product_id);
    if (destination_type === 'india') {
      db.prepare('UPDATE products SET india_click_count = india_click_count + 1 WHERE id = ?').run(product_id);
    } else {
      db.prepare('UPDATE products SET global_click_count = global_click_count + 1 WHERE id = ?').run(product_id);
    }
  }
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  try {
    const body = await req.json();
    const payload: ClickBeaconPayload = {
      product_id: body?.product_id ?? null,
      destination_type: body?.destination_type === 'india' ? 'india' : 'global',
      store: body?.store === 'us' ? 'us' : 'in',
      source_page: body?.source_page ?? '',
    };
    const ua = req.headers.get('user-agent') || '';
    const geo = resolveVisitorStore(req.headers);
    recordClick(payload, ua, geo.country);
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Click tracking failed' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  ensureDbReady();
  try {
    const url = new URL(req.url);
    const payload: ClickBeaconPayload = {
      product_id: url.searchParams.get('product_id') || '',
      destination_type: url.searchParams.get('destination_type') === 'india' ? 'india' : 'global',
      store: url.searchParams.get('store') === 'us' ? 'us' : 'in',
      source_page: url.searchParams.get('source_page') || '',
    };
    const ua = req.headers.get('user-agent') || '';
    const geo = resolveVisitorStore(req.headers);
    recordClick(payload, ua, geo.country);
  } catch {
    // Swallowed deliberately: see the contract comment. The 204 below is the
    // contract even on failure — the image ping must never error visibly.
  }
  return new NextResponse(null, { status: 204 });
}
