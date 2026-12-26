/**
 * vCommission publisher API client — campaigns, not products.
 *
 * READ THIS BEFORE EXPECTING PRODUCTS.
 *
 * `GET /v2/publisher/campaigns` is the *campaign* endpoint: it answers "which
 * advertisers will pay me, and under what terms", one row per advertiser
 * (Flipkart, Myntra, Ajio …). It does NOT return a catalogue. vCommission runs
 * on TUNE/HasOffers, and in TUNE the offers live in `campaign.offers[]` while
 * the sellable items come from a per-advertiser **product feed** (CSV/XML),
 * which is a different artifact obtained from the dashboard.
 *
 * So the import is deliberately two steps:
 *
 *   1. `listCampaigns()`  — what this key can actually see. Real, useful, and
 *      the only thing the documented endpoint provides.
 *   2. product feed → CSV — the P6 importer (`scripts/admitad-to-alaya-csv.mjs`
 *      and src/lib/admitad-feed.ts). Same review gate, same refusals.
 *
 * Inventing a "products" endpoint that does not exist would fail silently or
 * produce thin, imageless pages — the defect the existing feed importer was
 * explicitly written to avoid.
 *
 * CREDENTIAL RULES (enforced by vcommission-import.guard.test.ts):
 *   - The key is read from the environment only. Never a literal, never a
 *     default, never logged, never placed in a URL that gets printed.
 *   - The key is sent in the `apiKey` query parameter because that is what the
 *     documented endpoint specifies; the REQUEST URL is therefore secret and is
 *     never echoed — errors report the status and the endpoint PATH only.
 *   - No retry that could hammer the network on a 4xx.
 */

const API_BASE = 'https://api.vcommission.com';

/** Endpoint paths we are allowed to call. Nothing free-form. */
export const VCOMMISSION_PATHS = {
  campaigns: '/v2/publisher/campaigns',
} as const;

export interface VCommissionCampaign {
  /** Advertiser/campaign id as the network reports it (string or number). */
  id: string;
  name: string;
  /** Advertiser name when the network exposes it separately from the campaign. */
  advertiser: string;
  status: string | null;
  /** Campaign-level tracking link, when present. */
  trackingUrl: string | null;
  /** Offer-level tracking links (TUNE `offers[]`), flattened. */
  offerUrls: string[];
  /** Regional/geo labels the network attaches, best-effort. */
  countries: string[];
  /** Raw row, so a human can inspect a field this shape does not model yet. */
  raw: Record<string, unknown>;
}

export interface CampaignsResult {
  ok: boolean;
  campaigns: VCommissionCampaign[];
  /** HTTP status, or 0 when the request never completed. */
  status: number;
  /** Path only — never the request URL, which carries the key. */
  endpoint: string;
  /** Safe, human-readable reason for a failure. Never contains the key. */
  error: string | null;
  /** True when the response was JSON we could not map; raw sample is kept. */
  unmapped?: boolean;
  rawSample?: unknown;
}

/** Key from the environment. There is no literal fallback, by design. */
export function vcommissionKey(env: NodeJS.ProcessEnv = process.env): string | null {
  const key = String(env.VCOMMISSION_API_KEY || '').trim();
  return key || null;
}

/** Strip anything secret from a message before it can reach a log or a UI. */
export function redactKey(text: string, key: string | null): string {
  if (!key) return text;
  return text.split(key).join('[redacted]');
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
}

function arrayOf(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

/**
 * Map one campaign row. Field names vary between TUNE deployments, so the
 * mapper reads the documented TUNE shape and falls back to the common
 * alternatives instead of assuming one spelling.
 */
export function mapCampaign(row: Record<string, unknown>): VCommissionCampaign {
  const offers = arrayOf(row.offers) as Record<string, unknown>[];
  const offerUrls = offers
    .flatMap((o) => [o.tracking_url, o.trackingUrl, o.url])
    .map(str)
    .filter(Boolean);
  const countries = [
    ...arrayOf(row.countries).map((c) => (typeof c === 'string' ? c : str((c as Record<string, unknown>)?.code))),
    ...arrayOf(row.geo_targeting).map(str),
  ].filter(Boolean);

  return {
    id: str(row.id ?? row.campaign_id ?? row.campaignId),
    name: str(row.title ?? row.name ?? row.campaign_name ?? row.campaignName),
    advertiser: str(
      (row.advertiser as Record<string, unknown>)?.name ?? row.advertiser_name ?? row.advertiserName,
    ),
    status: str(row.status ?? row.campaign_status) || null,
    trackingUrl: str(row.tracking_link ?? row.tracking_url ?? row.trackingUrl) || null,
    offerUrls,
    countries,
    raw: row,
  };
}

/** The campaigns array out of whatever envelope the response uses. */
export function extractCampaigns(body: unknown): Record<string, unknown>[] | null {
  if (Array.isArray(body)) return body as Record<string, unknown>[];
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  for (const k of ['data', 'campaigns', 'response', 'result']) {
    const v = b[k];
    if (Array.isArray(v)) return v as Record<string, unknown>[];
    // { data: { campaigns: [...] } }
    if (v && typeof v === 'object') {
      const inner = extractCampaigns(v);
      if (inner) return inner;
    }
  }
  return null;
}

/**
 * Fetch the publisher's campaigns.
 *
 * Never throws: a network failure is a result, not an exception, so a caller
 * (the owner-only workflow) can report it without a stack trace that might
 * contain the request URL.
 */
export async function listCampaigns(
  key: string | null,
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<CampaignsResult> {
  const endpoint = VCOMMISSION_PATHS.campaigns;
  if (!key) {
    return {
      ok: false, campaigns: [], status: 0, endpoint,
      error: 'VCOMMISSION_API_KEY is not set in this environment.',
    };
  }

  const fetchImpl = opts.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 20_000);

  // The key rides in the query string per the documented endpoint, so the URL
  // stays local to this function and is never returned or logged.
  const url = `${API_BASE}${endpoint}?apiKey=${encodeURIComponent(key)}`;

  try {
    const res = await fetchImpl(url, { signal: controller.signal, redirect: 'error', headers: { accept: 'application/json' } });
    if (!res.ok) {
      return {
        ok: false, campaigns: [], status: res.status, endpoint,
        error: `vCommission returned HTTP ${res.status}.`,
      };
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      return { ok: false, campaigns: [], status: res.status, endpoint, error: 'Response was not JSON.' };
    }
    const rows = extractCampaigns(body);
    if (!rows) {
      // Shape we do not recognise: report it rather than pretend zero campaigns.
      return {
        ok: true, campaigns: [], status: res.status, endpoint,
        error: 'Response shape not recognised; no campaign array found.',
        unmapped: true, rawSample: body,
      };
    }
    return {
      ok: true,
      campaigns: rows.map(mapCampaign),
      status: res.status,
      endpoint,
      error: null,
    };
  } catch (e) {
    const aborted = controller.signal.aborted;
    const message = redactKey(String((e as Error)?.message || e), key).slice(0, 200);
    return {
      ok: false, campaigns: [], status: 0, endpoint,
      error: aborted ? 'Request timed out.' : `Request failed: ${message}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** A short human summary for the workflow's step summary. */
export function describeCampaigns(result: CampaignsResult): string {
  if (!result.ok) return `Failed (${result.status || 'no response'}): ${result.error}`;
  if (result.unmapped) return `Unrecognised response shape from ${result.endpoint}.`;
  const active = result.campaigns.filter((c) => /^(active|running)$/i.test(c.status || '')).length;
  const unknown = result.campaigns.filter(c => !c.status).length;
  return `${result.campaigns.length} campaign(s) visible, ${active} explicitly active, ${unknown} without status.`;
}
