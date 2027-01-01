import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getClientIP, rateLimit } from '@/lib/rate-limit';
import { serviceUnavailable } from '@/lib/api-failure';
import { logEvent } from '@/lib/log';
import {detectedCountry,usOnlyVisible} from '@/lib/global-market-scope';
import {resolveVisitorStore} from '@/lib/geo';
import { discoverByImage, discoverByText } from '@/lib/discovery/search';

/**
 * POST /api/discover — find products from an image or a description.
 *
 * This is the endpoint behind the brief's success condition: "a customer can
 * upload a product image [and] discover relevant products from the real
 * catalogue".
 *
 * Two request shapes are accepted deliberately, so the browser can send the
 * simple one and the API stays curl-testable:
 *   - multipart/form-data with `image`  (preferred; the file never round-trips
 *     through base64 in an HTML form)
 *   - application/json  { "image": "data:image/jpeg;base64,…" }  or { "text": "…" }
 *
 * No result is ever invented: the catalogue is the only source, and an empty
 * catalogue returns an honest empty list with `coldStart`/`engine` intact.
 */

/** 6 MB — above a phone photo, far below anything that threatens memory. */
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export async function POST(req: NextRequest): Promise<Response> {
  try {
    return await handle(req);
  } catch (error) {
    logEvent('error', 'api.discover.failed', { route: 'api.discover', error });
    return serviceUnavailable({ products: [], engine: null });
  }
}

async function handle(req: NextRequest) {
  ensureDbReady();

  // Vision calls are the most expensive thing on the site. 12/min per IP is
  // generous for a human browsing several items and useless for a scraper.
  const rl = rateLimit(`discover:${getClientIP(req)}`, 12, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many searches. Please try again in a minute.', products: [], engine: null },
      { status: 429, headers: { 'Retry-After': '60' } },
    );
  }

  const url = new URL(req.url);
  const limit = clampLimit(url.searchParams.get('limit'));
  const country=detectedCountry(resolveVisitorStore(req.headers));
  const regional=(result:Awaited<ReturnType<typeof discoverByText>>)=>({...result,products:result.products.filter(p=>usOnlyVisible(p.global_market_scope,country))});
  const contentType = (req.headers.get('content-type') || '').toLowerCase();

  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData();
    const file = form.get('image');
    if (file instanceof File) {
      const checked = validateImage(file.type, file.size);
      if (checked) return checked;
      const bytes = new Uint8Array(await file.arrayBuffer());
      const out = await discoverByImage(bytes, normaliseMime(file.type), { limit });
      return NextResponse.json(regional(out), { headers: noStore() });
    }
    const text = String(form.get('text') || '');
    if (text.trim()) {
      return NextResponse.json(regional(await discoverByText(text, { limit })), { headers: noStore() });
    }
    return bad('Send an image file or some text describing what you want.');
  }

  if (contentType.includes('application/json')) {
    const body = (await req.json().catch(() => ({}))) as {
      image?: string; text?: string; limit?: number | string;
    };
    if (typeof body.image === 'string' && body.image.length > 0) {
      const m = /^data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(body.image);
      if (!m) return bad('Image must be a base64 data URL, e.g. data:image/jpeg;base64,…');
      const mime = normaliseMime(m[1]);
      const bytes = Buffer.from(m[2], 'base64');
      const checked = validateImage(mime, bytes.length);
      if (checked) return checked;
      return NextResponse.json(regional(await discoverByImage(bytes, mime, { limit })), { headers: noStore() });
    }
    if (typeof body.text === 'string' && body.text.trim()) {
      // A body-level limit is a convenience for API callers; the query string
      // remains authoritative so a link can always be narrowed.
      const bodyLimit = clampLimit(String(body.limit ?? ''));
      const useLimit = url.searchParams.get('limit') ? limit : bodyLimit;
      return NextResponse.json(regional(await discoverByText(body.text, { limit: useLimit })), { headers: noStore() });
    }
    return bad('Send { "image": "<data URL>" } or { "text": "…" }.');
  }

  return bad('Use multipart/form-data with an `image` field, or POST JSON.');
}

function clampLimit(raw: string | null): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 24;
  return Math.max(1, Math.min(Math.floor(n), 48));
}

function normaliseMime(mime: string): string {
  const m = (mime || '').toLowerCase().split(';')[0].trim();
  return m === 'image/jpg' ? 'image/jpeg' : m;
}

function validateImage(mime: string, size: number): Response | null {
  if (!ALLOWED_MIME.has(mime)) {
    return bad(`Unsupported image type. Use JPEG, PNG, WebP or GIF.`, 415);
  }
  if (size === 0) return bad('That image file is empty.', 400);
  if (size > MAX_IMAGE_BYTES) {
    return bad(`Image is too large. Maximum is ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)} MB.`, 413);
  }
  return null;
}

function bad(message: string, status = 400) {
  return NextResponse.json({ error: message, products: [], engine: null }, { status });
}

function noStore() {
  // A visitor's similarity result is theirs; never cache it at the edge.
  return { 'Cache-Control': 'no-store' };
}
