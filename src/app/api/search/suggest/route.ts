import {detectedCountry} from '@/lib/global-market-scope';
import {resolveVisitorStore} from '@/lib/geo';
import { parseBudget } from '@/lib/search-budget';
import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { rateLimit, getClientIP } from '@/lib/rate-limit';
import { serviceUnavailable } from '@/lib/api-failure';
import { logEvent } from '@/lib/log';
import { buildSuggestions } from '@/lib/search-suggest';
import { normalizeSearchInput } from '@/lib/search-input';
import { expandSearchAliases } from '@/lib/search-aliases';
import {
  getSearchCatalog,
  searchSuggestionCandidates,
  mergeProducts,
} from '@/lib/search-index';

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
  const db = getDb() as never;
  const country=detectedCountry(resolveVisitorStore(req.headers))??'IN'; // Unknown suggestion tiles lack market labels; conservatively omit US-only.
  const catalog = getSearchCatalog(db,Date.now(),country);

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

  // Normalize before the SQL enrichment, not only inside buildSuggestions.
  // Otherwise the final payload is capped but an arbitrarily long raw URL
  // parameter still reaches the database prefix lookup.
  const normalized = normalizeSearchInput(url.searchParams.get('q'));
  // Same alias expansion as /api/search — the two surfaces must never disagree
  // about what a query means.
  const q = expandSearchAliases(normalized.query);
  const dept = (url.searchParams.get('dept') || '').trim().slice(0, 100);
  const limitParam = parseInt(url.searchParams.get('limit') || '8', 10);
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 8) : 8;

  // ── the whole catalogue, not just the priming snapshot ──────────────────
  // The snapshot a browser downloads is capped (it has to be — it is shipped to
  // every tab), so on its own it could only ever suggest the first few hundred
  // products. The server completes the answer from SQL for the query at hand:
  // published rows whose name starts with it, or contains it at a word start.
  // Bounded, parameter-bound, one pass per settled keystroke.
  let scoped = catalog;
  const needle = q;
  if (needle && !parseBudget(needle)) {
    try {
      // Word-start matching ("… Leaf Body Cleanser" for "body") is a scan and
      // nothing indexes it, so it is offered only while the catalogue is small
      // enough for that scan to stay a few milliseconds. Above the snapshot cap
      // the prefix answer (index range, ~0.01 ms at 2 lakh) stands alone — the
      // alternative is a full scan on every settled keystroke, which the brief
      // forbids and 200k-row measurements confirm is ~70 ms.
      const extra = searchSuggestionCandidates(db, catalog, needle, dept,country);
      if (extra.length) scoped = { ...catalog, products: mergeProducts(extra, catalog.products) };
    } catch (error) {
      // A failure here must never cost the visitor their suggestions: the
      // snapshot answer below is still complete for everything it holds.
      logEvent('warn', 'api.search.suggest.product-search-failed', { route: 'api.search.suggest', error });
    }
  }

  const result = buildSuggestions(scoped, normalized.query, {
    limit,
    dept,
    // A single character is answered by prefix matching only: a typo pass over
    // one letter is meaningless and would cost CPU on the busiest path.
    fuzzy: q.length >= 4,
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
