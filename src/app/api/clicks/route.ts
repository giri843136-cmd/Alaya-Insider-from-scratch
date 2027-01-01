import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { v4 as uuid } from 'uuid';
import {detectedCountry,usOnlyVisible} from '@/lib/global-market-scope';
import { resolveVisitorStore } from '@/lib/geo';
import type { ClickBeaconPayload } from '@/lib/click-beacon';
import { isAllowedSourcePage, rateLimited, clientKey, maybePurgeExpiredClickData } from '@/lib/click-integrity';
import { maybeRunSnapshot } from '@/lib/snapshot-opp';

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
 * page into the DOM).
 *
 * TASK 18 unit 3 (owner ruling 2026-09-24) — DATA INTEGRITY. The endpoint
 * takes no credentials, so the defence against a writable panel is:
 *   1. SHAPE — only events this site actually produces are recorded: a KNOWN
 *      product (published row) or outbound-link id (affiliate_links row), on
 *      a source page this site can actually serve. Everything else is
 *      REFUSED SILENTLY BUT COUNTED in click_rejections — a beacon must
 *      never 500 and must never block navigation, so bad input gets a
 *      dropped event, not an error.
 *   2. BOUND — fixed-window per-client rate limit (salted IP+UA hash; the
 *      hash is never stored in the event tables) and a 180-day retention
 *      window (purgeExpiredClickData in click-integrity.ts).
 *   3. NO PII — no IP, cookie, fingerprint or visitor id is stored; the
 *      schema's ip_hash column stays empty (guard-pinned in tests).
 * HONEST CEILING: no bot filtering — counts are a directional signal, not a
 * bill (recorded in the TASK-QUEUE ledger line).
 */

interface NormalizedEvent {
  product_id: string | null;
  link_id: string | null;
  destination_type: 'global' | 'india';
  store: 'us' | 'in';
  source_page: string;
}

const DEVICE_RE = /mobile/i;

function reject(reason: string, client_hash: string): void {
  try {
    getDb().prepare(`INSERT INTO click_rejections (id, reason, client_hash) VALUES (?, ?, ?)`)
      .run(uuid(), reason, client_hash);
  } catch {
    /* even the rejection ledger must never break the 204 contract */
  }
}

/** Shape + existence validation. Returns null when the event must be dropped. */
function validateEvent(e: NormalizedEvent, client_hash: string,knownCountry:string|null): NormalizedEvent | null {
  const db = getDb();

  // The click target must be something this site actually links out from.
  if (!e.product_id && !e.link_id) {
    reject('missing-target', client_hash);
    return null;
  }
  if (e.product_id) {
    const known = db.prepare(
      `SELECT global_market_scope FROM products WHERE id = ? AND status = 'published' AND deleted_at IS NULL`,
    ).get(e.product_id) as {global_market_scope:string}|undefined;
    if (!known) {
      // Distinguish a fabricated id from a real-but-unpublished row (both dropped).
      const exists = db.prepare(`SELECT 1 FROM products WHERE id = ?`).get(e.product_id);
      reject(exists ? 'unpublished-product' : 'unknown-product', client_hash);
      return null;
    }
    if(known.global_market_scope==='us_only'&&(e.store!=='us'||e.destination_type!=='global'||!usOnlyVisible(known.global_market_scope,knownCountry))){reject('ineligible-market',client_hash);return null;}
  }
  if (e.link_id) {
    const known = db.prepare(`SELECT l.id,p.global_market_scope FROM affiliate_links l LEFT JOIN products p ON p.id=l.product_id WHERE l.id = ? AND l.is_active = 1`).get(e.link_id) as {global_market_scope?:string}|undefined;
    if (!known) {
      reject('unknown-link', client_hash);
      return null;
    }
    if(known.global_market_scope==='us_only'){reject('ineligible-market',client_hash);return null;}
  }

  // The page the click allegedly came from must be a servable page.
  if (!isAllowedSourcePage(e.source_page, db)) {
    reject('unknown-source-page', client_hash);
    return null;
  }

  return e;
}

/** The single write path. All failures are swallowed ON PURPOSE: telemetry must never produce a visible error mid-navigation. */
function recordClick(e: NormalizedEvent, ua: string, country: string): void {
  const db = getDb();
  const device = DEVICE_RE.test(ua) ? 'mobile' : /tablet/i.test(ua) ? 'tablet' : 'desktop';

  // Legacy affiliate_clicks table (kept for the existing analytics dashboard).
  db.prepare(`INSERT INTO affiliate_clicks (id, link_id, product_id, destination_type, source_page, device, user_agent, clicked_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`)
    .run(uuid(), e.link_id, e.product_id, e.destination_type, e.source_page, device, ua.substring(0, 200));

  // Dual-store click log (amazon_clicks) — store + country breakdown.
  db.prepare(`INSERT INTO amazon_clicks (id, product_id, store, country, created_at)
    VALUES (?, ?, ?, ?, datetime('now'))`)
    .run(uuid(), e.product_id, e.store, country);

  if (e.product_id) {
    db.prepare('UPDATE products SET click_count = click_count + 1 WHERE id = ?').run(e.product_id);
    if (e.destination_type === 'india') {
      db.prepare('UPDATE products SET india_click_count = india_click_count + 1 WHERE id = ?').run(e.product_id);
    } else {
      db.prepare('UPDATE products SET global_click_count = global_click_count + 1 WHERE id = ?').run(e.product_id);
    }
  }
  if (e.link_id) {
    db.prepare('UPDATE affiliate_links SET click_count = click_count + 1 WHERE id = ?').run(e.link_id);
  }
}

function handleEvent(e: NormalizedEvent, ua: string, country: string, client_hash: string,knownCountry:string|null): void {
  const db = getDb();
  const normalized: NormalizedEvent = {
    ...e,
    source_page: (e.source_page || '').toString().slice(0, 200),
  };
  // 1. Shape gate first: only events this site actually produces may consume
  //    a rate-limit slot. Garbage costs a rejection row, nothing else.
  const valid = validateEvent(normalized, client_hash,knownCountry);
  if (!valid) return; // silently dropped, counted in click_rejections
  // 2. Bound: fixed-window per-client limit on shape-valid events.
  if (rateLimited(getDb(), client_hash)) {
    reject('rate-limited', client_hash);
    return;
  }
  // 3. Land it.
  const scopedUnknown=!knownCountry&&valid.product_id&&db.prepare("SELECT id FROM products WHERE id=? AND global_market_scope='us_only'").get(valid.product_id);
  recordClick(valid, ua, scopedUnknown?'Unknown':country);
  // 4. Opportunistic maintenance after valid, rate-checked events.
  maybePurgeExpiredClickData(db);
  void maybeRunSnapshot({
    env: { SNAPSHOT_DIR: process.env.SNAPSHOT_DIR, SNAPSHOT_KEEP: process.env.SNAPSHOT_KEEP, DATABASE_PATH: process.env.DATABASE_PATH },
    appRoot: process.cwd(),
    db,
  });
}

function payloadFrom(body: any): NormalizedEvent {
  return {
    product_id: (body?.product_id || '').toString().slice(0, 64) || null,
    link_id: (body?.link_id || '').toString().slice(0, 64) || null,
    destination_type: body?.destination_type === 'india' ? 'india' : 'global',
    store: body?.store === 'us' ? 'us' : 'in',
    source_page: body?.source_page ?? '',
  };
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  try {
    const body = await req.json();
    const ua = req.headers.get('user-agent') || '';
    const geo=resolveVisitorStore(req.headers),country=geo.country;
    handleEvent(payloadFrom(body), ua, country, clientKey(req),detectedCountry(geo));
    return NextResponse.json({ success: true });
  } catch {
    return new NextResponse(null, { status: 204 });
  }
}

export async function GET(req: NextRequest) {
  ensureDbReady();
  try {
    const url = new URL(req.url);
    const payload: NormalizedEvent = {
      product_id: url.searchParams.get('product_id')?.slice(0, 64) || null,
      link_id: url.searchParams.get('link_id')?.slice(0, 64) || null,
      destination_type: url.searchParams.get('destination_type') === 'india' ? 'india' : 'global',
      store: url.searchParams.get('store') === 'us' ? 'us' : 'in',
      source_page: url.searchParams.get('source_page') || '',
    };
    const ua = req.headers.get('user-agent') || '';
    const geo=resolveVisitorStore(req.headers),country=geo.country;
    handleEvent(payload, ua, country, clientKey(req),detectedCountry(geo));
  } catch {
    // Swallowed deliberately: see the contract comment. The 204 below is the
    // contract even on failure — the image ping must never error visibly.
  }
  return new NextResponse(null, { status: 204 });
}
