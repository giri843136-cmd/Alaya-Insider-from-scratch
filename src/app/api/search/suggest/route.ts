import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { rateLimit, getClientIP } from '@/lib/rate-limit';
import { serviceUnavailable } from '@/lib/api-failure';
import { logEvent } from '@/lib/log';
import { buildSuggestions } from '@/lib/search-suggest';
import { getSearchCatalog } from '@/lib/search-index';

/**
 * GET /api/search/suggest?q=…&dept=…&limit=8
 *
 * The autocomplete endpoint. One request per settled keystroke (the client
 * debounces ~120ms and aborts the in-flight request), returning typed, ranked,
 * de-duplicated suggestions from the PUBLIC catalogue only.
 *
 * GET /api/search/suggest?index=1
 *
 * The same catalogue in compact form, fetched once per browser tab so the very
 * first character can produce suggestions locally, with no network wait. The
 * server response then refines them — the "local first, server refines"
 * behaviour the brief asks for.
 */

// A visitor typing produces one request per ~120ms of rest; 300/min leaves room
// for several people behind one office IP without opening the route to a loop.
const SUGGEST_RATE = 300;

export async function GET(req: NextRequest): Promise<Response> {
  try {
    return await respond(req);
  } catch (error) {
    logEvent('error', 'api.search.suggest.failed', { route: 'api.search.suggest', error });
    return serviceUnavailable({ suggestions: [], didYouMean: null, q: '' });
  }
}

async function respond(req: NextRequest): Promise<Response> {
  ensureDbReady();
  const rl = rateLimit(`suggest:${getClientIP(req)}`, SUGGEST_RATE, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { suggestions: [], didYouMean: null, q: '' },
      { status: 429, headers: { 'Retry-After': '30' } },
    );
  }

  const url = new URL(req.url);
  const catalog = getSearchCatalog(getDb() as never);

  // ── Priming payload ──────────────────────────────────────────────────────
  if (url.searchParams.get('index') === '1') {
    return NextResponse.json(
      { catalog },
      {
        // Private: this is a per-deploy snapshot, not a shared CDN object.
        headers: { 'Cache-Control': 'private, max-age=45, stale-while-revalidate=120' },
      },
    );
  }

  const q = url.searchParams.get('q') || '';
  const dept = url.searchParams.get('dept') || '';
  const limitParam = parseInt(url.searchParams.get('limit') || '8', 10);
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 8) : 8;

  const result = buildSuggestions(catalog, q, {
    limit,
    dept,
    // A single character is answered by prefix matching only: a typo pass over
    // one letter is meaningless and would cost CPU on the busiest path.
    fuzzy: q.trim().length >= 4,
  });

  return NextResponse.json(
    { q: result.query, suggestions: result.suggestions, didYouMean: result.didYouMean },
    {
      // Keystrokes are cheap and must reflect the catalogue; never let a shared
      // cache pin one visitor's list for another.
      headers: { 'Cache-Control': 'private, max-age=10' },
    },
  );
}
