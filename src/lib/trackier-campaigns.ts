/** Read-only Trackier campaign discovery. Campaigns are not product records. */
const ENDPOINT = 'https://api.trackier.com/v2/publisher/campaigns';
const MAX_BYTES = 1024 * 1024;
const MAX_CAMPAIGNS = 100;

type Campaign = { id: string; title: string; status: string };
type CheckResult = { ok: true; campaigns: Campaign[]; truncated: boolean } | { ok: false; code: string; message: string };

function shortText(value: unknown, key: string, max = 160): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  const text = String(value).trim().replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);
  // Never reflect the key, a URL, or markup from an upstream response.
  if ((key && text.includes(key)) || /https?:\/\/|[<>]/i.test(text)) return '';
  return text;
}

export async function readTrackierCampaigns(key: string | undefined, fetcher: typeof fetch = fetch): Promise<CheckResult> {
  const apiKey = key?.trim() || '';
  if (!apiKey) return { ok: false, code: 'not_configured', message: 'Trackier is not configured on this server.' };
  if (apiKey.length > 512 || /[\r\n]/.test(apiKey)) return { ok: false, code: 'invalid_config', message: 'Trackier configuration is invalid.' };
  try {
    const response = await fetcher(ENDPOINT, {
      method: 'GET', headers: { 'X-Api-Key': apiKey, Accept: 'application/json' },
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      const detail = response.status === 401 || response.status === 403
        ? 'Trackier rejected access. Check the credential, account permissions and any IP restrictions.'
        : `Trackier returned HTTP ${response.status}.`;
      return { ok: false, code: 'upstream_rejected', message: detail };
    }
    if (!response.body) return { ok: false, code: 'invalid_response', message: 'Trackier returned an empty response.' };
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = []; let size = 0;
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); return { ok: false, code: 'response_too_large', message: 'Trackier response exceeded the safe size limit.' }; }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let at = 0;
    for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.length; }
    let json: any;
    try { json = JSON.parse(new TextDecoder().decode(bytes)); }
    catch { return { ok: false, code: 'invalid_response', message: 'Trackier returned an unreadable response.' }; }
    // Supported envelopes are intentionally conservative; do not infer products.
    const rows = Array.isArray(json?.data?.campaigns) ? json.data.campaigns
      : Array.isArray(json?.data?.data?.campaigns) ? json.data.data.campaigns
      : Array.isArray(json?.campaigns) ? json.campaigns
      : Array.isArray(json?.data) ? json.data : null;
    if (!rows) return { ok: false, code: 'unknown_response', message: 'Trackier responded, but its campaign format could not be verified.' };
    const campaigns = rows.slice(0, MAX_CAMPAIGNS).flatMap((row: any) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return [];
      const id = shortText(row._id ?? row.id, apiKey, 100);
      const title = shortText(row.title ?? row.name, apiKey);
      if (!id || !title) return [];
      return [{id, title, status: shortText(row.status, apiKey, 60) || 'Not specified'}];
    });
    if (rows.length && !campaigns.length) return { ok: false, code: 'unknown_response', message: 'Trackier responded, but its campaign format could not be verified.' };
    return { ok: true, campaigns, truncated: rows.length > MAX_CAMPAIGNS };
  } catch {
    // Do not forward exception text: fetch errors can contain sensitive data.
    return { ok: false, code: 'connection_failed', message: 'Could not reach Trackier. Check server network access and any IP restrictions.' };
  }
}
