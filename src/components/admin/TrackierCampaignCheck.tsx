'use client';
import { useState } from 'react';
import { adminFetch } from '@/lib/admin-auth-context';

type Campaign = { id: string; title: string; status: string };
type Result = { ok: true; campaigns: Campaign[]; truncated: boolean } | { ok: false; message: string };

/** Campaign discovery is read-only; it never imports offers as products. */
export default function TrackierCampaignCheck() {
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  async function check() {
    setBusy(true); setResult(null);
    try {
      const response = await adminFetch('/api/admin/trackier/campaigns', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.ok) setResult({ ok: false, message: typeof data.message === 'string' ? data.message : 'Could not check Trackier access.' });
      else setResult(data);
    } catch { setResult({ ok: false, message: 'Could not check Trackier access.' }); }
    finally { setBusy(false); }
  }
  return <section className="rounded-lg border border-gray-200 bg-white p-4" aria-label="Trackier campaign connection">
    <h2 className="text-base font-semibold text-gray-800">Trackier campaign connection</h2>
    <p className="mt-1 text-sm text-gray-600">Check campaign access without importing offers as products. A separate product feed and approved product-level links are needed for an import.</p>
    <button type="button" onClick={check} disabled={busy} className="mt-3 rounded-md border border-gray-300 px-4 py-2 text-sm font-medium disabled:opacity-50">{busy ? 'Checking…' : 'Check connection'}</button>
    {result && <div className="mt-3 text-sm" role="status">{result.ok ? <>
      <p>Connection successful. {result.campaigns.length} campaign{result.campaigns.length === 1 ? '' : 's'} shown{result.truncated ? ' (limited to the first 100)' : ''}.</p>
      {result.campaigns.length > 0 && <ul className="mt-2 max-h-48 space-y-1 overflow-auto">{result.campaigns.map((c, i) => <li key={`${c.id}-${i}`}>{c.title} · {c.status}</li>)}</ul>}
      <p className="mt-2 text-gray-600">No products have been imported or published.</p>
    </> : <p className="text-red-700">{result.message}</p>}</div>}
  </section>;
}
