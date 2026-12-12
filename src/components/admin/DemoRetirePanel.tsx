'use client';
/**
 * RETIRE THE DEMO PRODUCTS (owner, 2026-12-11: "delete that 20 products").
 *
 * The honest version of this screen says two things the owner needs before he
 * presses it:
 *
 *   1. THESE ARE THE DEMO ROWS. Bang & Olufsen, Muji, Aesop, Le Creuset, Away —
 *      seed data with USD prices, not sourced stock.
 *   2. THEY ARE ALSO THE ONLY ILLUSTRATED PRODUCTS IN THE CATALOGUE. Retiring
 *      them leaves the store with no product photographs until supplier images
 *      are imported. That is a consequence, not a reason to refuse: it is stated
 *      plainly, once, before the button.
 *
 * The button retires them AND re-stocks the collections in the same action, so
 * the site never ends up with dead collection links. Confirmation is a typed
 * word, and the refusal path reports that nothing was deleted.
 */
import { useCallback, useEffect, useState } from 'react';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';

type Preview = {
  removable: Array<{ id: string; slug: string; name: string }>;
  keptBecauseSourced: Array<{ slug: string; name: string }>;
  collectionImpact: Array<{ slug: string }>;
  leavesNoImages: boolean;
  count: number;
  note: string;
};

const CONFIRM_WORD = 'DELETE';

export default function DemoRetirePanel() {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async (): Promise<{ p: Preview } | { error: string }> => {
    try {
      const res = await adminFetch('/api/admin/products/demo-retire');
      const body = await res.json();
      if (!res.ok) return { error: body?.error || `Could not read the preview (${res.status})` };
      return { p: body };
    } catch (e: any) {
      return { error: e?.message || 'Could not read the preview' };
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void load().then((r) => {
      if (cancelled) return;
      if ('error' in r) {
        setError(r.error);
        setPreview(null);
      } else {
        setPreview(r.p);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const retire = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await writeAdmin('/api/admin/products/demo-retire', {
        method: 'POST',
        body: JSON.stringify({ acknowledge_unrecoverable: true }),
      });
      setDone(
        `Retired ${result?.purged ?? 0} demo product${result?.purged === 1 ? '' : 's'}` +
          (result?.mediaRemoved ? `, removed ${result.mediaRemoved} image file(s)` : '') +
          '. Collections were re-stocked from the live catalogue.',
      );
      setConfirm('');
      const refreshed = await load();
      if ('p' in refreshed) setPreview(refreshed.p);
    } catch (e: any) {
      setError(e instanceof AdminWriteError ? e.error : 'Retiring failed — nothing was deleted.');
    } finally {
      setBusy(false);
    }
  };

  if (error && !preview) {
    return (
      <section className="mb-4 border border-gray-200 rounded-lg bg-white p-4">
        <h2 className="text-sm font-semibold text-gray-800">Demo products</h2>
        <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>
      </section>
    );
  }

  if (!preview) {
    return (
      <section className="mb-4 border border-gray-200 rounded-lg bg-white p-4">
        <h2 className="text-sm font-semibold text-gray-800">Demo products</h2>
        <p className="mt-2 text-xs text-gray-500">Checking for demo stock…</p>
      </section>
    );
  }

  const count = preview.count;

  return (
    <section className="mb-4 border border-gray-200 rounded-lg bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-gray-800">Demo products</h2>
          <p className="mt-1 text-xs text-gray-500">
            Seed data shipped with the site — priced in USD, not sourced. Retiring them also re-stocks
            your collections from the live catalogue in the same step.
          </p>
        </div>
        {count > 0 && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="rounded border border-gray-200 px-3 py-1.5 text-xs text-gray-700"
          >
            {open ? 'Hide' : `Review ${count}`}
          </button>
        )}
      </div>

      {done && (
        <p role="status" className="mt-3 rounded border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">
          {done}
        </p>
      )}

      {count === 0 ? (
        <p className="mt-3 rounded border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">
          No demo stock left in the catalogue.
        </p>
      ) : (
        <>
          {preview.leavesNoImages && (
            <p role="alert" className="mt-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <strong>These are the only illustrated products in the catalogue.</strong> After retiring them the
              store will have no product photographs until supplier images are imported. The collections will
              still be stocked with real products, just without pictures.
            </p>
          )}

          {preview.collectionImpact.length > 0 && (
            <p className="mt-2 text-xs text-gray-600">
              {preview.collectionImpact.map((c) => c.slug).join(', ')} currently depend on these rows and will be
              re-stocked immediately after.
            </p>
          )}

          {open && (
            <div className="mt-3 max-h-56 overflow-y-auto rounded border border-gray-100">
              <table className="w-full text-xs">
                <tbody>
                  {preview.removable.map((r) => (
                    <tr key={r.id} className="border-b border-gray-100 last:border-0">
                      <td className="px-2 py-1 text-gray-800">{r.name}</td>
                      <td className="px-2 py-1 text-gray-400">/{r.slug}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {preview.keptBecauseSourced.length > 0 && (
            <p className="mt-2 text-[11px] text-gray-500">
              Kept because they now carry real supplier provenance:{' '}
              {preview.keptBecauseSourced.map((r) => r.slug).join(', ')}.
            </p>
          )}

          <div className="mt-3 rounded border border-red-200 bg-red-50 p-3">
            <p className="text-xs text-red-900">
              This permanently deletes <strong>{count}</strong> product{count === 1 ? '' : 's'} and their
              exclusively-owned images. The URLs will answer 410 forever. Type{' '}
              <code className="rounded bg-red-100 px-1 font-mono">{CONFIRM_WORD}</code> to enable the button.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder={CONFIRM_WORD}
                aria-label="Type DELETE to confirm"
                className="w-28 rounded border border-red-300 px-2 py-1 text-xs"
              />
              <button
                type="button"
                onClick={() => void retire()}
                disabled={busy || confirm.trim().toUpperCase() !== CONFIRM_WORD}
                className="rounded bg-red-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
              >
                {busy ? 'Retiring…' : `Retire ${count} and re-stock collections`}
              </button>
            </div>
          </div>
        </>
      )}

      {error && preview && (
        <p role="alert" className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
