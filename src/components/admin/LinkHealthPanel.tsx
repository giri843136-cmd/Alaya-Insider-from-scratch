'use client';
/**
 * LINK CHECKER (owner, 2026-12-04).
 *
 * The owner used Admitad's checker, pasted a product page from his own site, and
 * got "Error in URL" — the tool only accepts affiliate-network links. This is the
 * same check, in his panel, at a place where the answer can be acted on:
 *
 *   - paste any link (long, or bit.ly / tinyurl / vk.cc …) and see what it is,
 *     whether its clicks are attributable, and whether it still answers;
 *   - sweep the catalogue and see how many stored links are broken, untracked,
 *     or not affiliate links at all.
 */
import { useCallback, useState } from 'react';
import { writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';

type Check = {
  url: string;
  kind: 'affiliate' | 'shortener' | 'own-site' | 'other' | 'invalid';
  network: string;
  programId: string;
  destination: string;
  tracked: boolean;
  reachable: boolean;
  status?: number;
  finalUrl?: string;
  ms: number;
  hops: number;
  issues: string[];
};

type Sweep = {
  summary: { checked: number; ok: number; review: number; untracked: number; products: number; withoutDestination: number };
  results: Array<{ slug: string; name: string; state: string; field: string; kind: string; tracked: boolean; problems: string[] }>;
};

export default function LinkHealthPanel() {
  const [link, setLink] = useState('');
  const [check, setCheck] = useState<Check | null>(null);
  const [sweep, setSweep] = useState<Sweep | null>(null);
  const [progress, setProgress] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (body: Record<string, unknown>) => {
      setBusy(true);
      setError(null);
      try {
        return await writeAdmin('/api/admin/products/link-health', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      } catch (e: any) {
        setError(e instanceof AdminWriteError ? e.message : String(e?.message || 'the check failed'));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const checkOne = async () => {
    const out = await run({ url: link });
    if (out?.check) setCheck(out.check as Check);
  };

  const checkPublished = async () => {
    setBusy(true);
    setError(null);
    setSweep(null);
    setProgress('Scanning published products…');
    const total: Sweep = {summary:{products:0, checked:0, ok:0, review:0, untracked:0, withoutDestination:0}, results:[]};
    let after = '';
    try {
      for (;;) {
        const page = await writeAdmin('/api/admin/products/link-health', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({published:true, after}),
        }) as Sweep & {next?:string|null};
        if (!('next' in page) || page.next === after) throw new Error('Scan incomplete. Refresh and retry.');
        for (const key of Object.keys(total.summary) as Array<keyof Sweep['summary']>) {
          total.summary[key] += page.summary[key] || 0;
        }
        total.results.push(...page.results.slice(0, 500 - total.results.length));
        setProgress(`Scanned ${total.summary.products} products…`);
        if (!page.next) break;
        after = page.next;
      }
      setSweep(total);
      setProgress('Published scan complete. Counts include every batch. Showing up to 500 issues.');
    } catch (e) {
      setProgress('');
      setError(e instanceof Error ? e.message : 'Scan incomplete. Retry.');
    } finally { setBusy(false); }
  };

  const checkCatalogue = async () => {
    setProgress('');
    const out = await run({ catalogue: 40 });
    if (out?.summary) setSweep(out as Sweep);
  };

  return (
    <section className="border border-gray-200 rounded-md p-4 bg-white">
      <h2 className="text-sm font-semibold text-gray-700">Affiliate link checker</h2>
      <p className="text-[11px] text-gray-500 mt-1">
        Paste a product tracking link. Never paste an API key. Check link requests supported merchants directly,
        without visiting affiliate redirects. Amazon and unsupported merchants are format-only. Check catalogue inspects stored URLs for up to 40 top products,
        including disabled links. Scan published checks all enabled stored primary, alternate, legacy and additional URLs without visiting retailers.
        These checks cannot confirm stock, campaign approval or earnings.
      </p>

      <div className="flex flex-wrap gap-2 mt-3">
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="https://rzekl.com/g/… or https://bit.ly/…"
          className="min-w-0 flex-1 border border-gray-200 rounded-md px-3 py-2 text-sm"
          aria-label="Affiliate link to check"
        />
        <button
          type="button"
          onClick={checkOne}
          disabled={busy || !link.trim()}
          className="px-4 py-2 bg-accent text-white text-sm rounded-md disabled:opacity-50"
        >
          Check link
        </button>
        <button
          type="button"
          onClick={checkCatalogue}
          disabled={busy}
          className="px-4 py-2 border border-gray-200 text-gray-600 text-sm rounded-md disabled:opacity-50"
        >
          Check catalogue
        </button>
        <button type="button" onClick={checkPublished} disabled={busy}
          className="px-4 py-2 border border-gray-200 rounded-md text-sm disabled:opacity-50">
          Scan published
        </button>
      </div>

      <p role="status" className="text-xs mt-2">{progress}</p>
      {error && <p className="text-[11px] text-red-600 mt-2">{error}</p>}

      {check && (
        <div className="mt-3 text-[12px] border-t border-gray-100 pt-3 space-y-1">
          <p>
            <strong>{check.kind === 'affiliate' ? `${check.network} affiliate link` : check.kind.replace('-', ' ')}</strong>
            {check.programId ? ` · program ${check.programId}` : ''}
            {check.hops ? ` · ${check.hops} hop(s)` : ''}
            {typeof check.status === 'number' ? ` · HTTP ${check.status}` : ''}
            {` · ${check.ms} ms`}
          </p>
          <p className={check.tracked ? 'text-gray-500' : 'text-amber-600'}>
            {check.tracked ? 'Tracking fields detected.' : 'Tracking fields missing or unrecognised.'}
            {check.network === 'amazon' && ' Format only. No Amazon request was made.'}
            {check.network !== 'amazon' && typeof check.status === 'number' && check.reachable && ' HTTP status refers to the merchant check only.'}
            {[403, 429].includes(check.status ?? 0) && ' Automated check blocked or rate limited. Verify manually.'}
          </p>
          {check.destination && <p className="text-gray-500 break-all">→ {check.destination}</p>}
          {check.finalUrl && check.finalUrl !== check.url && (
            <p className="text-gray-400 break-all">resolved: {check.finalUrl}</p>
          )}
          {check.issues.length > 0 ? (
            <ul className="list-disc pl-5 text-amber-700">
              {check.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          ) : (
            <p className="text-green-700">No issues detected in the checks performed. Campaign approval, attribution and final product identity still require verification.</p>
          )}
        </div>
      )}

      {sweep && (
        <div className="mt-3 text-[12px] border-t border-gray-100 pt-3">
          <p className="text-gray-700">
            {sweep.summary.checked} distinct stored links across {sweep.summary.products} products ·{' '}
            <strong>{sweep.summary.ok}</strong> pass format checks ·{' '}
            <strong>{sweep.summary.review}</strong> need review ·{' '}
            <strong>{sweep.summary.untracked}</strong> missing tracking
            {sweep.summary.withoutDestination > 0 && <> · <strong>{sweep.summary.withoutDestination}</strong> products without an enabled stored URL</>}
          </p>
          <ul className="list-disc pl-5 text-amber-800 mt-1 max-h-64 overflow-auto">
            {sweep.results.filter(r => r.state !== 'ok').map(r => (
              <li key={r.slug + ':' + r.field}>
                {r.name} ({r.field}) · {r.problems.join(' ')}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
