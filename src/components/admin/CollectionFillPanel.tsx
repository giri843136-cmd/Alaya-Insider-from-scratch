'use client';
/**
 * WHY IS A COLLECTION EMPTY? (owner, 2026-12-11)
 *
 * The owner's three collections read "0 products" on the live site while the
 * panel said nothing was wrong. The cause: they were stocked from the 21 DEMO
 * products, which are being retired, and nothing told the difference between
 * "this collection has never been stocked", "its rule matches nothing" and "it
 * is stocked by hand".
 *
 * So this panel refuses to show a bare number. Every collection reports a STATE:
 *   stocked  — has live members
 *   empty    — rule-driven, currently selects nothing (the act-on-me case)
 *   by-hand  — no rule; its members are the owner's own choice
 *   inactive — hidden from the site
 *
 * One button stocks them from the real catalogue. It shows what each rule WOULD
 * pick before anything is written, and a rule that matches nothing leaves the
 * existing members alone rather than blanking a live rail.
 */
import { useCallback, useEffect, useState } from 'react';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';

type Row = {
  slug: string;
  name: string;
  active: boolean;
  members: number;
  rule: { minPrice?: number; maxPrice?: number; categoryNamesAnyOf?: string[] } | null;
  ruleDriven: boolean;
  wouldSelect: number;
  lastFilledAt: string | null;
  state: 'stocked' | 'empty' | 'by-hand' | 'inactive';
};

type Payload = { scanned: number; collections: Row[]; emptyCollections: string[]; note: string };

const STATE_COPY: Record<Row['state'], { label: string; className: string }> = {
  stocked: { label: 'Stocked', className: 'bg-green-50 text-green-800 border-green-200' },
  empty: { label: 'Empty — needs stocking', className: 'bg-amber-50 text-amber-900 border-amber-200' },
  'by-hand': { label: 'Stocked by hand', className: 'bg-gray-50 text-gray-600 border-gray-200' },
  inactive: { label: 'Hidden', className: 'bg-gray-100 text-gray-500 border-gray-200' },
};

export default function CollectionFillPanel() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (): Promise<{ data: Payload } | { error: string }> => {
    try {
      const res = await adminFetch('/api/admin/collections/fill');
      const body = await res.json();
      if (!res.ok) return { error: body?.error || `Could not read collections (${res.status})` };
      return { data: body };
    } catch (e: any) {
      return { error: e?.message || 'Could not read collections' };
    }
  }, []);

  const refresh = useCallback(async () => {
    const result = await load();
    if ('error' in result) {
      setError(result.error);
      setData(null);
    } else {
      setData(result.data);
    }
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    void load().then((result) => {
      if (cancelled) return;
      if ('error' in result) {
        setError(result.error);
        setData(null);
      } else {
        setData(result.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const fillAll = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await writeAdmin('/api/admin/collections/fill', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      const filled = (result?.reports ?? []).filter((r: any) => r.outcome === 'filled');
      const untouched = (result?.reports ?? []).filter((r: any) => r.outcome === 'empty-selection');
      setNotice(
        `Stocked ${filled.length} collection${filled.length === 1 ? '' : 's'} from the catalogue` +
          (result?.totalSelected ? ` — ${result.totalSelected} products placed.` : '.') +
          (untouched.length
            ? ` ${untouched.length} rule matched nothing; those were left exactly as they were.`
            : ''),
      );
      await refresh();
    } catch (e: any) {
      setError(e instanceof AdminWriteError ? e.error : 'Stocking failed');
    } finally {
      setBusy(false);
    }
  };

  const empty = data?.emptyCollections ?? [];
  const loading = data === null && error === null;

  return (
    <section className="mb-4 border border-gray-200 rounded-lg bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-gray-800">Collection contents</h2>
          <p className="mt-1 text-xs text-gray-500">
            A collection shows its products on the live site. These are stocked from your real catalogue
            by an editorial rule — department, price band, what the product is — never from the demo rows.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fillAll()}
          disabled={busy || loading}
          className="rounded bg-forest px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
        >
          {busy ? 'Stocking…' : empty.length ? `Stock ${empty.length} empty` : 'Re-stock all'}
        </button>
      </div>

      {loading && <p className="mt-3 text-xs text-gray-500">Reading collections…</p>}

      {error && (
        <p role="alert" className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}

      {notice && (
        <p role="status" className="mt-3 rounded border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">
          {notice}
        </p>
      )}

      {data && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-gray-500">
                <th className="py-1 pr-3 font-medium">Collection</th>
                <th className="py-1 pr-3 font-medium">On the site</th>
                <th className="py-1 pr-3 font-medium">Rule would pick</th>
                <th className="py-1 pr-3 font-medium">State</th>
                <th className="py-1 font-medium">Last stocked</th>
              </tr>
            </thead>
            <tbody>
              {data.collections.map((c) => {
                const state = STATE_COPY[c.state];
                return (
                  <tr key={c.slug} className="border-t border-gray-100">
                    <td className="py-1.5 pr-3 text-gray-800">
                      /collections/{c.slug}
                      <span className="block text-[11px] text-gray-400">{c.name}</span>
                    </td>
                    <td className="py-1.5 pr-3 tabular-nums text-gray-800">{c.members}</td>
                    <td className="py-1.5 pr-3 tabular-nums text-gray-600">
                      {c.ruleDriven ? c.wouldSelect : '—'}
                    </td>
                    <td className="py-1.5 pr-3">
                      <span className={`inline-block rounded border px-1.5 py-0.5 ${state.className}`}>{state.label}</span>
                    </td>
                    <td className="py-1.5 text-gray-500">
                      {c.lastFilledAt ? new Date(c.lastFilledAt + 'Z').toLocaleString() : 'never'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-gray-400">
            Read against {data.scanned.toLocaleString()} live products. A rule can only pick products that already
            exist; it never invents one, and an empty selection leaves the collection as it is.
          </p>
        </div>
      )}
    </section>
  );
}
