'use client';
/**
 * "Add gallery images" — the owner's 2-3 photos per product, in one click.
 *
 * The button loops the bounded admin route (12 products per request, each
 * fetching the supplier's product JSON and up to three photos) until nothing is
 * left, showing progress as it goes. A batch failure stops the loop and prints
 * the reason, so a supplier that starts refusing is visible immediately rather
 * than looking like a button that does nothing.
 */
import { useCallback, useEffect, useState } from 'react';
import { useToast } from '@/components/admin/ToastProvider';
import { writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';

type Report = {
  scanned: number;
  filled: number;
  images: number;
  remaining: number;
  failures: Array<{ id: string; slug: string; reason: string }>;
  partial?: boolean;
};
type PhotoProbe = { ok: boolean; status?: number; ms?: number; type?: string; reason?: string };
type Unsupported = { total: number; bySupplier: Array<{ supplier: string; count: number }> } | null;
type Probe = {
  ok: boolean;
  url?: string;
  status?: number;
  reason?: string;
  tried?: number;
  photo?: PhotoProbe;
} | null;

export default function GalleryIntakeButton() {
  const toast = useToast();
  const [remaining, setRemaining] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ filled: 0, images: 0 });
  const [stopped, setStopped] = useState<string | null>(null);
  // Products this run already failed on. They are passed back as `skip` so the
  // queue keeps moving; they are NOT marked anywhere, so the next run retries them.
  const [skipped, setSkipped] = useState(0);
  const [probe, setProbe] = useState<Probe>(null);
  const [unsupported, setUnsupported] = useState<Unsupported>(null);

  useEffect(() => {
    let alive = true;
    // ?probe=1 also answers "can the server reach ChicMe at all?" with the
    // supplier's own status code, so a blocked fetch is visible BEFORE the run.
    fetch('/api/admin/products/gallery-intake?probe=1', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d) return;
        if (typeof d.remaining === 'number') setRemaining(d.remaining);
        if (d.probe) setProbe(d.probe as Probe);
        if (d.unsupported) setUnsupported(d.unsupported as Unsupported);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const run = useCallback(async () => {
    setRunning(true);
    setStopped(null);
    setProgress({ filled: 0, images: 0 });
    setSkipped(0);
    let filled = 0;
    let images = 0;
    const skip = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      let payload: Report | null = null;
      try {
        // Every admin write goes through the writeAdmin choke point (the
        // guard in admin-write-chokepoint.guard.test.ts enforces it), so a
        // session that expired mid-run surfaces as a named error, never as a
        // button that silently stops.
        payload = (await writeAdmin('/api/admin/products/gallery-intake', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ limit: 12, skip: [...skip] }),
        })) as Report;
      } catch (error: any) {
        const why = error instanceof AdminWriteError ? error.message : String(error?.message || 'the request failed');
        setStopped(why);
        toast.error(`Gallery images stopped: ${why}`);
        break;
      }
      const report = payload;
      if (!report) break;
      filled += report.filled;
      images += report.images;
      setProgress({ filled, images });
      setRemaining(report.remaining);
      if (report.remaining === 0) break;
      // Nothing moved: step over the products that just failed and carry on, so
      // one delisted listing cannot stop the catalogue. Only stop when there is
      // nothing new to step over — then the reasons are the real answer.
      if (report.filled === 0) {
        const fresh = report.failures.filter((f) => f.id && !skip.has(f.id));
        if (fresh.length) {
          for (const failure of fresh) skip.add(failure.id);
          setSkipped(skip.size);
          continue;
        }
        const first = report.failures[0];
        const why = first
          ? `${report.failures.length} product(s) could not be filled — first: ${first.slug} (${first.reason})`
          : report.partial
            ? 'the batch ran out of time before filling anything — try again'
            : 'no products were filled in the last batch';
        setStopped(why);
        toast.error(`Gallery images stopped: ${why}`);
        break;
      }
    }
    setRunning(false);
    if (filled > 0) {
      // Success may be quiet; failure may not.
      toast.success(`Added ${images} photos to ${filled} products.`);
    }
  }, [toast]);

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={running || remaining === 0}
        onClick={run}
        title="Fetch the supplier's own gallery photos for products that have only a primary image"
        className="px-4 py-2 border border-gray-200 text-gray-600 text-sm rounded-md hover:border-accent transition-colors disabled:opacity-50"
      >
        {running ? `Adding photos… ${progress.images}` : 'Add gallery images'}
      </button>
      <span className="text-[11px] text-gray-400 text-right">
        {remaining === null
          ? 'checking…'
          : remaining === 0
            // "every product has a gallery" was a lie: it was only ever counting
            // the supplier this button can read. Say the real number instead.
            ? unsupported && unsupported.total > 0
              ? `${unsupported.total.toLocaleString()} product(s) still have one photo — not this source`
              : 'every product has a gallery'
            : `${remaining} product(s) have one photo`}
        {running ? ` · ${progress.filled} done` : ''}
        {skipped > 0 ? ` · ${skipped} skipped` : ''}
      </span>
      {unsupported && unsupported.total > 0 && !running && (
        <span className="text-[11px] text-gray-400 text-right max-w-xs">
          {unsupported.bySupplier
            .map((s) => `${s.supplier} ${s.count.toLocaleString()}`)
            .join(' · ')}
          {' '}— this button fills ChicMe only; other sources arrive with their images
        </span>
      )}
      {probe && !running && (
        <span className={`text-[11px] max-w-xs text-right ${probe.ok ? 'text-gray-400' : 'text-red-600'}`}>
          {probe.ok
            ? 'supplier page reachable'
            : `supplier page: ${probe.reason || 'unreachable'}${probe.tried && probe.tried > 1 ? ` (${probe.tried} checked)` : ''}`}
        </span>
      )}
      {probe?.photo && !running && (
        <span className={`text-[11px] max-w-xs text-right ${probe.photo.ok ? 'text-gray-400' : 'text-red-600'}`}>
          {probe.photo.ok
            ? `photos: OK (${((probe.photo.ms ?? 0) / 1000).toFixed(1)} s)`
            : `photos: ${probe.photo.reason || `HTTP ${probe.photo.status}`}`}
        </span>
      )}
      {stopped && <span className="text-[11px] text-amber-600 max-w-xs text-right">{stopped}</span>}
    </div>
  );
}
