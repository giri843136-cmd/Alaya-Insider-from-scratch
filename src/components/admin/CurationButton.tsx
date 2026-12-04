'use client';
/**
 * "Sync rankings & draft" — the owner's evidence screen (2026-12-04).
 *
 * There are no ratings in this catalogue and no sales yet, so "which products
 * make money" has to come from the supplier's own ranked collections. This
 * button reads them, then hands back the draft as a CSV the owner can open and
 * read row by row — nothing is published or deleted from here.
 */
import { useCallback, useEffect, useState } from 'react';
import { useToast } from '@/components/admin/ToastProvider';
import { writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';

type Summary = {
  total: number;
  keep: number;
  drop: number;
  ranked: number;
  unranked: number;
  duplicates: number;
};

export default function CurationButton() {
  const toast = useToast();
  const [evidence, setEvidence] = useState<{ ranked: number; rails: string[]; syncedAt: string | null } | null>(null);
  const [running, setRunning] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [stopped, setStopped] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/admin/products/supplier-rank', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d && typeof d.ranked === 'number') setEvidence(d);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const run = useCallback(async () => {
    setRunning(true);
    setStopped(null);
    setSummary(null);
    try {
      const sync = (await writeAdmin('/api/admin/products/supplier-rank', {
        method: 'POST',
      })) as { matched: number; rails: Array<{ title: string; matched: number }> };
      const draft = (await fetch('/api/admin/products/curation', { headers: { Accept: 'application/json' } }).then((r) =>
        r.ok ? r.json() : Promise.reject(new Error('the draft could not be built')),
      )) as { summary: Summary; csv: string };

      setSummary(draft.summary);
      setEvidence({ ranked: sync.matched, rails: sync.rails.map((r) => r.title), syncedAt: new Date().toISOString() });

      // The draft is a file the owner reads, not a decision the app makes.
      const blob = new Blob([draft.csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `alaya-curation-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      toast.success(
        `Draft: keep ${draft.summary.keep}, drop ${draft.summary.drop} — ${sync.matched} products matched supplier rankings.`,
      );
    } catch (error: any) {
      const why = error instanceof AdminWriteError ? error.message : String(error?.message || 'the run failed');
      setStopped(why);
      toast.error(`Curation stopped: ${why}`);
    } finally {
      setRunning(false);
    }
  }, [toast]);

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={running}
        onClick={run}
        title="Read ChicMe's best-seller and trending rankings, then download the curation draft as CSV"
        className="px-4 py-2 border border-gray-200 text-gray-600 text-sm rounded-md hover:border-accent transition-colors disabled:opacity-50"
      >
        {running ? 'Reading rankings…' : 'Sync rankings & draft'}
      </button>
      <span className="text-[11px] text-gray-400 max-w-xs text-right">
        {evidence
          ? `${evidence.ranked} product(s) ranked by the supplier${evidence.rails.length ? ` · ${evidence.rails.length} list(s)` : ''}`
          : 'no supplier rankings read yet'}
        {summary ? ` · draft: keep ${summary.keep}, drop ${summary.drop}` : ''}
      </span>
      {stopped && <span className="text-[11px] text-red-600 max-w-xs text-right">{stopped}</span>}
    </div>
  );
}
