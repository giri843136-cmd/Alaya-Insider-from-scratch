/**
 * MARKETPLACE SYNC — the vCommission (Ajio, campaign 10364) adapter.
 *
 * What the network actually gives us: a PROMOTIONAL FEED, not a product API.
 * vCommission's publisher endpoints enumerate advertisers and campaigns
 * (`/v2/publisher/campaigns` — see src/lib/vcommission.ts); the prices and stock
 * live in the campaign's product feed file, which the publisher downloads from
 * the network dashboard. So the adapter has two inputs:
 *
 *   1. a feed we already hold (the CSV/XLSX exported from the dashboard), or
 *   2. the feed URL in `VCOMMISSION_FEED_URL` (a single-use, keyed download
 *      link), fetched at run time.
 *
 * There is no third option where we invent a price. If neither is available the
 * run reports `no feed` and changes nothing — a site that keeps a stale price is
 * wrong; a site that guesses one is lying.
 *
 * The feed's own shape is not guaranteed. Observed and handled:
 *   - gzip-compressed CSV/TSV (the usual vCommission product export)
 *   - a JSON envelope `{ data: [...] }` or a bare array
 *   - header spellings `product_id` / `sku` / `id`, `sale_price` / `price`,
 *     `availability` / `stock` / `in_stock`
 * Column identity is decided by `readFact` in ./plan, not here, so every
 * marketplace shares one reading rule.
 */
import { gunzipSync } from 'node:zlib';
import { parseMoney, readAvailability } from './plan';

/** vCommission's own feed identifier, from the dashboard's feed list. */
export const VCOMMISSION_FEED_ID = '6a72d8e89dbc0b703c55df37';
export const VCOMMISSION_CAMPAIGN_ID = '10364';
export const VCOMMISSION_PUB_ID = '134252';
export const VCOMMISSION_SOURCE = 'ajio';

/**
 * THE FEED'S ADDRESS, and why it is a default rather than a secret.
 *
 * The dashboard's feed row (2026-12-10) links its **Download** control to:
 *
 *   https://network.vcommission.com/publisher/downloadProductFeed/
 *     6a72d8e89dbc0b703c55df37/10364?download=true
 *
 *   feed id   6a72d8e89dbc0b703c55df37
 *   campaign  10364
 *
 * That address carries NO credential — it is the feed id and the campaign id,
 * both of which are printed on the dashboard and already in this repository
 * (they identify a public advertiser's catalogue). So it does not belong in an
 * Environment secret, and requiring one would leave the sync permanently
 * unconfigured for no security gain.
 *
 * `VCOMMISSION_FEED_URL` still OVERRIDES it, for the day a network starts
 * issuing a signed link. Neither value is ever logged (see the run report: it
 * prints the origin LABEL, never the URL).
 */
export const VCOMMISSION_FEED_URL_DEFAULT =
  `https://network.vcommission.com/publisher/downloadProductFeed/${VCOMMISSION_FEED_ID}/${VCOMMISSION_CAMPAIGN_ID}?download=true`;

/** The feed address to use: the environment's, else the published default. */
export function vcommissionFeedUrl(env: NodeJS.ProcessEnv = process.env): string {
  const configured = String(env.VCOMMISSION_FEED_URL || '').trim();
  return configured || VCOMMISSION_FEED_URL_DEFAULT;
}

/**
 * WHAT THE DASHBOARD ACTUALLY GIVES YOU, and why the adapter expects a file.
 *
 * The feed list (2026-12-10) reports feed `6a72d8e8…` for campaign 10364 as
 * **active, 24 hr** — so vCommission regenerates a real product file once a day.
 * What it shows next to that row is the *tracking* link
 * (`track.vcommission.com/t/…?url=null`), NOT the download address of that file:
 * `url=null` is a placeholder, not our feed. Fetching it as a "feed" would return
 * an HTML redirector, which is why a non-feed response is refused by name below
 * rather than parsed into zero products.
 *
 * The file's address is the download control on that row. It carries a token, so
 * it belongs in `VCOMMISSION_FEED_URL` (Environment secret) and nowhere else.
 *
 * The 24-hour regeneration also sets the floor for our cadence: there is no point
 * pulling four times an hour, and there is real harm in pretending we did. See
 * SYNC_CADENCE below.
 */
export const SYNC_CADENCE = {
  /** vCommission regenerates this feed every 24 hours. */
  feedRegeneratesEveryHours: 24,
  /** How often we download it — twice a day, so a failed pull is retried inside the window. */
  pullEveryHours: 6,
  /** Freshness of the stored snapshot before the sync refuses to write from it. */
  maxSnapshotAgeHours: 18,
  /** Extra pulls kept for the journal, not for the site. */
  keepSnapshots: 5,
} as const;

export type FeedResult =
  | {
    ok: true; rows: Array<Record<string, string>>; origin: string; bytes: number;
    /** The exact bytes that were parsed, for the snapshot store. */
    body: Buffer;
    /** False when the transport ended early — a truncated feed is not a catalogue. */
    complete: boolean;
    /** Why it was judged incomplete, when it was. */
    incompleteness?: string;
  }
  | { ok: false; error: string; rows: []; origin: string; body?: Buffer; incomplete?: boolean };

/** Split one CSV/TSV line, honouring quotes and doubled quotes. */
export function splitDelimited(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') { field += '"'; i += 1; } else { quoted = false; }
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) { out.push(field); field = ''; }
    else field += ch;
  }
  out.push(field);
  return out.map((f) => f.trim());
}

/** Pick the delimiter by counting headers, so a TSV export is not read as one column. */
export function sniffDelimiter(headerLine: string): string {
  const counts = [',', '\t', ';', '|'].map((d) => ({ d, n: headerLine.split(d).length }));
  counts.sort((a, b) => b.n - a.n);
  return counts[0].n > 1 ? counts[0].d : ',';
}

/**
 * Parse a feed body into rows keyed by lower-cased header name.
 *
 * Imperfect rows are kept and left for `readFact` to reject — dropping them here
 * would hide a whole malformed column behind an empty run.
 */
export function parseFeedText(text: string): Array<Record<string, string>> {
  const body = text.replace(/^\uFEFF/, '').trim();
  if (!body) return [];

  if (body.startsWith('{') || body.startsWith('[')) {
    try {
      const parsed = JSON.parse(body) as unknown;
      const arr = Array.isArray(parsed)
        ? parsed
        : (parsed && typeof parsed === 'object'
          ? Object.values(parsed as Record<string, unknown>).find(Array.isArray) as unknown[] | undefined
          : undefined);
      if (!Array.isArray(arr)) return [];
      return arr
        .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
        .map((r) => {
          const row: Record<string, string> = {};
          for (const [k, v] of Object.entries(r)) {
            row[k.toLowerCase()] = v === null || v === undefined ? '' : String(v);
          }
          return row;
        });
    } catch {
      return [];
    }
  }

  const lines = body.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length < 2) return [];
  const delimiter = sniffDelimiter(lines[0]);
  const header = splitDelimited(lines[0], delimiter).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
  const rows: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cells = splitDelimited(lines[i], delimiter);
    const row: Record<string, string> = {};
    header.forEach((h, idx) => { row[h] = cells[idx] ?? ''; });
    rows.push(row);
  }
  return rows;
}

/**
 * Fetch and parse the campaign feed.
 *
 * Never throws: a network or shape failure is a `FeedResult`. The URL may carry
 * a token, so it is never echoed — failures report `origin` as the fixed string
 * 'VCOMMISSION_FEED_URL' and an HTTP status, never the request URL.
 */
export async function fetchVcommissionFeed(
  opts: {
    url?: string | null;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    /** Pre-downloaded body (the admin upload path); skips the network. */
    body?: Buffer | string;
  } = {},
): Promise<FeedResult> {
  const origin = opts.body !== undefined
    ? 'uploaded-feed'
    : (opts.url && opts.url !== VCOMMISSION_FEED_URL_DEFAULT ? 'VCOMMISSION_FEED_URL' : 'vcommission-default-feed-url');

  if (opts.body !== undefined) {
    return decodeBody(opts.body, origin);
  }

  const url = String(opts.url ?? '').trim() || VCOMMISSION_FEED_URL_DEFAULT;

  const fetchImpl = opts.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 45_000);
  try {
    const res = await fetchImpl(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: { accept: 'text/csv,application/json,*/*' },
    });
    if (!res.ok) {
      return { ok: false, rows: [], origin, error: `Feed download returned HTTP ${res.status}.` };
    }
    const buf = Buffer.from(await res.arrayBuffer());

    /**
     * TRUNCATION. A cut-off download still parses: you get a smaller file with no
     * error anywhere. The transport tells us why it might be short — a
     * `content-length` we did not receive in full, or a body that ends
     * mid-record — and either is fatal rather than a quiet delisting.
     */
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > 0 && buf.length < declared) {
      return {
        ok: false, rows: [], origin, body: buf, incomplete: true,
        error: `Feed download was cut short (${buf.length} of ${declared} bytes).`,
      };
    }

    // The HTML rule lives in decodeBody so it covers every input, not just this
    // one. The response is passed through so the message can name the redirect
    // destination (host and path only — never the query string).
    return decodeBody(buf, origin, { url: res.url });
  } catch (e) {
    const aborted = controller.signal.aborted;
    const message = String((e as Error)?.message || e).slice(0, 160);
    return {
      ok: false, rows: [], origin,
      error: aborted ? 'Feed download timed out.' : `Feed download failed: ${message}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * WHY THE ADDRESS RETURNED A PAGE — read from the response itself.
 *
 * The first version of this error said one thing: "that is the dashboard or a
 * tracking link". The owner then hit it on the address we SHIP as the default,
 * and that message could not tell him which of several very different causes it
 * was — an un-escaped tracking link (`url=null`), a login wall on a tokenless
 * URL, or a plain 302 to a sign-in page. All three look like "<html>" at the
 * byte level and need completely different fixes.
 *
 * So look: where the request was redirected, whether the page wants a login, and
 * whether the target was the placeholder `url=null`. Never echo the query string
 * (it may carry a token) — only the host and path, which are already public.
 */
export function explainHtmlResponse(
  body: Buffer,
  res: { status?: number; url?: string },
): { what: string; advice: string } {
  const text = body.subarray(0, 8000).toString('utf8');
  const title = (/<title[^>]*>([^<]{0,120})<\/title>/i.exec(text)?.[1] || '').trim();
  const finalUrl = String(res?.url || '');
  let host = '';
  let path = '';
  try {
    if (finalUrl) {
      const u = new URL(finalUrl);
      host = u.hostname.toLowerCase();
      path = u.pathname;
    }
  } catch { /* keep the generic answer */ }

  // 1. The placeholder tracking link. `url=null` is a bug on THEIR side; fetching
  //    it as a feed can never work and no token will fix it.
  if (/[?&]url=null(?:&|$)/i.test(finalUrl)) {
    return {
      what: 'a tracking redirect whose target is literally `null`',
      advice: 'That is the dashboard\'s tracking column, not the feed download control — the `url=null` in it is '
        + 'a placeholder from vCommission. Use the Download action on the feed row instead.',
    };
  }

  // 2. A login/password wall: the download needs a publisher session cookie, so
  //    a tokenless server-side fetch can never succeed however it is spelled.
  const wantsLogin = /type=["']?password|name=["']?password|sign\s*in|log\s*in|login/i.test(text);
  if (wantsLogin || /\/(login|signin|auth|account)(\/|$)/i.test(path)) {
    return {
      what: `a sign-in page${host ? ` at ${host}` : ''}, not a feed file`,
      advice: 'This download needs a logged-in publisher session, which a server-side fetch cannot have. '
        + 'Download the file from the vCommission dashboard in a browser and upload it here instead '
        + '(Admin → Marketplace Sync → upload), or ask the network for a tokenised feed URL.',
    };
  }

  // 3. A redirect somewhere that is not a file.
  if (finalUrl) {
    return {
      what: `a web page${host ? ` at ${host}` : ''}${title ? ` (“${title}”)` : ''}`,
      advice: 'The address redirects to a page rather than a file. Open the feed row in the vCommission dashboard, '
        + 'use its Download action, and paste the address that download actually uses.',
    };
  }

  return {
    what: 'a web page',
    advice: 'That is the dashboard or a tracking link, not the feed download address. Copy the download link '
      + 'from the feed row for campaign 10364.',
  };
}

function decodeBody(body: Buffer | string, origin: string, page?: { url?: string }): FeedResult {
  let buf: Buffer = typeof body === 'string' ? Buffer.from(body, 'utf8') : body;
  const raw = buf;
  // gzip magic bytes; the dashboard export is usually compressed with no
  // filename to tell us.
  if (buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
    try {
      buf = gunzipSync(buf, { maxOutputLength: 256 * 1024 * 1024 });
    } catch (e) {
      return { ok: false, rows: [], origin, error: `Feed looked gzip-compressed but would not decompress: ${(e as Error).message}` };
    }
  }
  /**
   * A WEB PAGE IS NOT A CATALOGUE — checked HERE, in the one decoder, so it
   * applies to every input: a live pull, an uploaded file, a replayed snapshot.
   *
   * It used to be checked only on the network path, and a test that uploaded an
   * HTML file caught the gap: the upload parsed to zero rows and reported
   * "Feed parsed to zero rows", which reads like an empty catalogue rather than
   * a wrong file. Same wrong conclusion the network path was guarded against.
   */
  const sniff = buf.subarray(0, 512).toString('utf8').trimStart().toLowerCase();
  if (sniff.startsWith('<!doctype') || sniff.startsWith('<html')) {
    const seen = explainHtmlResponse(buf, page ?? {});
    return { ok: false, rows: [], origin, error: `The file is ${seen.what}, not a feed. ${seen.advice}` };
  }

  const text = buf.toString('utf8');
  const rows = parseFeedText(text);

  /**
   * A FEED THAT ENDS MID-RECORD. Delimited text ends with a newline; a file that
   * stops in the middle of a quoted field does not, and that last half-row must
   * not become a product with a truncated price. It is dropped (named) and the
   * snapshot is marked incomplete, so the run can fall back rather than write
   * from a partial catalogue.
   */
  let complete = true;
  let incompleteness: string | undefined;
  if (!/\n$/.test(text)) {
    // Count quotes: an odd number means a quoted field never closed.
    const quotes = (text.match(/"/g) || []).length;
    if (quotes % 2 === 1) {
      complete = false;
      incompleteness = 'the file ends inside a quoted field — the download was truncated';
    }
  }

  if (!rows.length) {
    return { ok: false, rows: [], origin, error: `Feed parsed to zero rows (${buf.length} bytes, ${text.slice(0, 40).replace(/[^\x20-\x7e]/g, '?')}…).` };
  }
  return { ok: true, rows, origin, bytes: raw.length, body: raw, complete, incompleteness };
}

/**
 * A one-line sanity summary for the run log: how many rows actually carry a
 * usable price and stock flag. A feed where 0 of 400 rows carry a price is a
 * broken export, and that is worth seeing before it is written.
 */
export function describeFeed(rows: Array<Record<string, string>>): string {
  let priced = 0;
  let stocked = 0;
  for (const row of rows) {
    const price = parseMoney(row.sale_price ?? row.price ?? row.search_price ?? '');
    if (price !== null) priced += 1;
    if (readAvailability(row.availability ?? row.stock ?? row.in_stock ?? '') !== null) stocked += 1;
  }
  return `${rows.length} row(s), ${priced} with a price, ${stocked} with an availability flag.`;
}
