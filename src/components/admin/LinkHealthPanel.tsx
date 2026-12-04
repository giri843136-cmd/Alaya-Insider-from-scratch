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
  summary: { checked: number; ok: number; broken: number; untracked: number; notAffiliate: number };
  results: Array<{ slug: string; name: string; kind: string; tracked: boolean; problems: string[] }>;
};

export default function LinkHealthPanel() {
  const [link, setLink] = useState('');
  const [check, setCheck] = useState<Check | null>(null);
  const [sweep, setSweep] = useState<Sweep | null>(null);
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

  const checkCatalogue = async () => {
    const out = await run({ catalogue: 40 });
    if (out?.summary) setSweep(out as Sweep);
  };

  return (
    <section className="border border-gray-200 rounded-md p-4 bg-white">
      <h2 className="text-sm font-semibold text-gray-700">Affiliate link checker</h2>
      <p className="text-[11px] text-gray-500 mt-1">
        Paste an affiliate link — long, or shortened with bit.ly, tinyurl, vk.cc, is.gd, clck.ru and the like. Your own
        product pages are recognised and named, not checked: they pay nothing.
      </p>

      <div className="flex gap-2 mt-3">
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="https://rzekl.com/g/… or https://bit.ly/…"
          className="flex-1 border border-gray-200 rounded-md px-3 py-2 text-sm"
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
      </div>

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
            {check.tracked
              ? 'Clicks are attributable to this product in your reports.'
              : 'Clicks are not attributable to this product yet (no subid).'}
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
            <p className="text-green-700">No problems found.</p>
          )}
        </div>
      )}

      {sweep && (
        <div className="mt-3 text-[12px] border-t border-gray-100 pt-3">
          <p className="text-gray-700">
            Checked {sweep.summary.checked} stored links: <strong>{sweep.summary.ok}</strong> fine ·{' '}
            <strong>{sweep.summary.broken}</strong> broken · <strong>{sweep.summary.untracked}</strong> untracked ·{' '}
            <strong>{sweep.summary.notAffiliate}</strong> not affiliate links
          </p>
          {sweep.summary.untracked > 0 && (
            <p className="text-amber-600 mt-1">
              Untracked links still credit the account, but your reports cannot say which product earned the click. The
              site adds a subid at click time; this count is about the link as stored.
            </p>
          )}
          {sweep.summary.broken > 0 && (
            <ul className="list-disc pl-5 text-red-600 mt-1">
              {sweep.results
                .filter((r) => r.kind === 'invalid')
                .slice(0, 5)
                .map((r) => (
                  <li key={r.slug}>
                    {r.name} — {r.problems[0]}
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
