'use client';
/**
 * PRODUCTS FILED IN THE WRONG DEPARTMENT (owner, 2026-12-11).
 *
 * "some products are placed in wrong department". The supplier feed files adult
 * garments under Girls' & Boys' Clothing and children's garments under Women's /
 * Men's Wardrobe, in bulk, and nothing in the panel ever showed which rows those
 * were.
 *
 * The shape of this screen is deliberate, because a bulk rewrite of 57k rows is
 * exactly the kind of fix that does damage when it is wrong:
 *
 *   1. NOTHING HAPPENS UNTIL HE ASKS. The panel opens read-only and says so.
 *   2. IT SHOWS ITS WORK per row: the word from the product's own name that
 *      decided the move, the branch it is in now, and the branch it would move
 *      to. He can read the evidence, not just a count.
 *   3. THE MOVE IS TYPED. He types MOVED (the exact number is shown first) and
 *      the button stays disabled until it matches.
 *   4. IT MOVES IN BOUNDED BATCHES and reports what is left, so a failure never
 *      leaves him guessing which half went.
 *   5. IT NEVER INVENTS ANYTHING. Rows with no proof (a unisex speaker, a
 *      "Junior Towel", a missing branch) are not in this list at all.
 */
import { useCallback, useEffect, useState } from 'react';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';

type Move = { move: string; count: number };
type Finding = {
  id: string;
  slug: string;
  name: string;
  evidence: string;
  from: string;
  to: string;
};

type Audit = {
  scanned: number;
  misplaced: number;
  moves: Move[];
  sample: Finding[];
  sampleTruncated: boolean;
  note: string;
};

const CONFIRM_WORD = 'MOVED';

export default function PlacementAuditPanel() {
  const [audit, setAudit] = useState<Audit | null>(null);
  // `checking` is only ever set from a handler, never from the effect that runs
  // on mount: a synchronous setState inside an effect cascades a second render
  // for nothing (eslint react-hooks/set-state-in-effect). The first check is
  // derived below instead — it is running while there is no audit and no error.
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ moved: number; remaining: number } | null>(null);
  const [showRows, setShowRows] = useState(false);

  /** The read itself. Touches no state, so it is safe to call from an effect. */
  const fetchAudit = useCallback(async (): Promise<{ audit: Audit } | { error: string }> => {
    try {
      const res = await adminFetch('/api/admin/products/placement-audit');
      const body = await res.json();
      if (!res.ok) return { error: body?.error || `The audit failed (${res.status})` };
      return { audit: body };
    } catch (e: any) {
      return { error: e?.message || 'Could not run the audit' };
    }
  }, []);

  /** The button's version: it owns the busy state, because a click is an event. */
  const runAudit = useCallback(async () => {
    setChecking(true);
    setError(null);
    setDone(null);
    setConfirm('');
    const result = await fetchAudit();
    if ('error' in result) {
      setError(result.error);
      setAudit(null);
    } else {
      setAudit(result.audit);
    }
    setChecking(false);
  }, [fetchAudit]);

  // First look, automatically — but every setState happens after the await, so
  // the effect cannot cascade a synchronous re-render.
  useEffect(() => {
    let cancelled = false;
    void fetchAudit().then((result) => {
      if (cancelled) return;
      if ('error' in result) {
        setError(result.error);
        setAudit(null);
      } else {
        setAudit(result.audit);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fetchAudit]);

  const applyMove = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await writeAdmin('/api/admin/products/placement-audit', {
        method: 'POST',
        body: JSON.stringify({ confirm: 'move' }),
      });
      setDone({ moved: data?.moved ?? 0, remaining: data?.remaining ?? 0 });
      await runAudit();
    } catch (e: any) {
      setError(e instanceof AdminWriteError ? e.error : 'The move failed');
    } finally {
      setBusy(false);
    }
  };

  // Derived, not stored: the first check is in flight exactly while we have no
  // result and no error.
  const loading = checking || (audit === null && error === null);
  const total = audit?.misplaced ?? 0;
  const canMove = !busy && total > 0 && confirm.trim().toUpperCase() === CONFIRM_WORD;

  return (
    <section className="mb-4 border border-gray-200 rounded-lg bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-gray-800">Department placement</h2>
          <p className="mt-1 text-xs text-gray-500">
            Products filed in a department their own name contradicts — an adult garment in
            <em> Girls&apos; &amp; Boys&apos; Clothing</em>, a child&apos;s garment in <em>Women&apos;s Wardrobe</em>.
            Checked against each product&apos;s name. Nothing changes until you move it.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void runAudit()}
          disabled={loading}
          className="rounded border border-gray-200 px-3 py-1.5 text-xs text-gray-700 disabled:opacity-40"
        >
          {loading ? 'Checking…' : 'Re-check'}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}

      {audit && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Products scanned" value={audit.scanned} />
            <Stat label="Misplaced" value={audit.misplaced} tone={audit.misplaced > 0 ? 'warn' : 'ok'} />
            <Stat label="Distinct moves" value={audit.moves.length} />
            <Stat label="Shown below" value={audit.sample.length} />
          </div>

          {audit.misplaced === 0 && (
            <p className="mt-3 rounded border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">
              Every product sits in the branch its own name states. Nothing to move.
            </p>
          )}

          {audit.moves.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-gray-500">
                    <th className="py-1 pr-3 font-medium">Count</th>
                    <th className="py-1 font-medium">Move</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.moves.map((m) => (
                    <tr key={m.move} className="border-t border-gray-100">
                      <td className="py-1 pr-3 tabular-nums text-gray-800">{m.count}</td>
                      <td className="py-1 text-gray-700">{m.move}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {audit.sample.length > 0 && (
            <div className="mt-3">
              <button
                type="button"
                onClick={() => setShowRows((v) => !v)}
                className="text-xs text-gray-600 underline"
              >
                {showRows ? 'Hide' : 'Show'} the products and the word that decided it
              </button>
              {showRows && (
                <div className="mt-2 max-h-64 overflow-y-auto rounded border border-gray-100">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-gray-50">
                      <tr className="text-left text-gray-500">
                        <th className="px-2 py-1 font-medium">Product</th>
                        <th className="px-2 py-1 font-medium">Name says</th>
                        <th className="px-2 py-1 font-medium">Now</th>
                        <th className="px-2 py-1 font-medium">Would move to</th>
                      </tr>
                    </thead>
                    <tbody>
                      {audit.sample.map((f) => (
                        <tr key={f.id} className="border-t border-gray-100">
                          <td className="px-2 py-1 text-gray-800">{f.name}</td>
                          <td className="px-2 py-1 text-gray-600">&ldquo;{f.evidence}&rdquo;</td>
                          <td className="px-2 py-1 text-gray-600">{f.from}</td>
                          <td className="px-2 py-1 text-gray-800">{f.to}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {audit.sampleTruncated && (
                <p className="mt-1 text-[11px] text-gray-400">
                  Showing the first {audit.sample.length} of {audit.misplaced}.
                </p>
              )}
            </div>
          )}

          {done && (
            <p className="mt-3 rounded border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">
              Moved {done.moved}.
              {done.remaining > 0
                ? ` ${done.remaining} remain — run it again to continue.`
                : ' Nothing misplaced remains.'}
            </p>
          )}

          {total > 0 && (
            <div className="mt-4 rounded border border-amber-200 bg-amber-50 p-3">
              <p className="text-xs text-amber-900">
                This rewrites <strong>{total}</strong> product{total === 1 ? '' : 's'}&apos; category. It only moves
                rows whose own name proves the branch, and it never creates a category.
                Type <code className="rounded bg-amber-100 px-1 font-mono">{CONFIRM_WORD}</code> to enable the button.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder={CONFIRM_WORD}
                  aria-label="Type MOVED to confirm"
                  className="w-28 rounded border border-amber-300 px-2 py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() => void applyMove()}
                  disabled={!canMove}
                  className="rounded bg-forest px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                >
                  {busy ? 'Moving…' : `Move ${Math.min(total, 500)} now`}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Stat({ label, value, tone = 'plain' }: { label: string; value: number; tone?: 'plain' | 'ok' | 'warn' }) {
  const color = tone === 'warn' ? 'text-amber-700' : tone === 'ok' ? 'text-green-700' : 'text-gray-900';
  return (
    <div className="rounded border border-gray-100 bg-gray-50 px-3 py-2">
      <p className="text-[11px] text-gray-500">{label}</p>
      <p className={`text-lg font-semibold tabular-nums ${color}`}>{value.toLocaleString()}</p>
    </div>
  );
}
