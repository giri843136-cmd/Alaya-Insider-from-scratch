'use client';

/**
 * /admin/marketplace-sync — the sync loop's dashboard.
 *
 * Answers, in order: is the loop running, what did it change last, what sold out,
 * and what is worth promoting today. Everything here is internal — the figures
 * shown never reach the storefront, because the site publishes no prices.
 *
 * "Run now" and "Preview only" call the same writer the hourly cron calls; the
 * preview is a genuine dry run (the report is real, the writes are not), so an
 * operator can see a feed's effect before trusting it.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { istDateTime } from '@/lib/ist-time';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';

interface SourceHealth {
  source: string;
  /** The shop's name, from the registry — the table shows "Tata CLiQ", not a slug. */
  label?: string;
  campaignId?: string | null;
  tracked: number;
  ok: number;
  failed: number;
  outOfStock: number;
  lastChecked: string | null;
  lastError: string | null;
}

interface Drop { slug: string; name: string; was: number; now: number; pct: number; daysAgo: number }
interface OutRow { slug: string; name: string; price_updated_at: string | null }

interface SnapshotInfo {
  fetchedAt: string;
  ageHours: number;
  rowCount: number;
  bytes: number;
  stale: boolean;
}

interface Overview {
  sources: SourceHealth[];
  snapshot: SnapshotInfo | null;
  snapshots?: Array<{source:string;label:string;snapshot:SnapshotInfo|null}>;
  scheduler?: {
    scheduled: boolean;
    lastTickAt: string | null;
    mode: string;
    trackedRows?: number;
    willDoWork?: boolean;
    idleReason?: string | null;
    /** Per source: tracked, whether the tick would sync it, and why not. */
    bySource?: Array<{ source: string; label: string; tracked: number; willSync: boolean; blockedReason: string | null }>;
  };
  promote: Drop[];
  outOfStock: OutRow[];
}

interface RunResult {
  ok: boolean;
  error?: string;
  /** Why the run did or did not happen — e.g. "no feed address is configured…". */
  reason?: string;
  tracked?: number;
  changed?: number;
  source?: string;
  dryRun?: boolean;
  feed?: { origin: string; summary: string; snapshotAgeHours?: number; fromSnapshot?: boolean; note?: string };
  report?: {
    read: number; matched: number; untouched: number;
    priceDown: number; priceUp: number; outOfStock: number; backInStock: number; unchanged: number;
    errors: string[];
  };
}

function money(n: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
}

export default function MarketplaceSyncPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState<'live' | 'dry' | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  /**
   * WHICH SOURCE the buttons act on.
   *
   * Both buttons used to hardcode `source: 'ajio'`. With two campaigns imported,
   * that meant the page could only ever sync one of them — the UI half of the same
   * blind spot the API had. Defaults to the first FEED source (not Amazon, which
   * reads a cache and has its own leg).
   */
  const [active, setActive] = useState<string>('ajio');
  const feedSourceList = (data?.sources || []).filter((s) => s.source !== 'amazon');
  const selectedSource = feedSourceList.find((s) => s.source === active);
  const selectedLabel = selectedSource?.label || active;
  const selectedSnapshot = data?.snapshots?.find(s=>s.source===active)?.snapshot
    ?? (active==='ajio' ? data?.snapshot : null);
  const selectedBlocked = data?.scheduler?.bySource?.find(s=>s.source===active)?.blockedReason;
  const [selectedFile, setSelectedFile] = useState<File|null>(null);
  const [previewed, setPreviewed] = useState(false);

  /**
   * ONE SOURCE OF TRUTH FOR "IS ANYTHING TRACKED".
   *
   * The banner used to key off `scheduler.willDoWork`. The scheduler object is
   * built per request and a screenshot of the live page showed the amber banner
   * ABSENT while the Sources table beside it read 0/0 — two numbers that cannot
   * both be right if they come from the same request. Whatever the cause (a
   * cached payload, a mixed deploy, a rebuilt object), a page whose own table
   * says "Tracked: 0" must never read as if work is queued.
   *
   * So the table decides. `tracked` is the same column the operator can see, and
   * `willDoWork` is only consulted when there are no source rows at all.
   */
  const trackedRows = data?.sources?.reduce((n, s) => n + (Number(s.tracked) || 0), 0) ?? 0;
  const idle = data ? (data.sources?.length ? trackedRows === 0 : data.scheduler?.willDoWork === false) : false;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch('/api/admin/marketplace-sync');
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
      setData(body);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const run = async () => { await load(); };
    void run();
  }, [load]);

  /**
   * UPLOAD A FEED FILE.
   *
   * When the network's download control answers a server-side fetch with an
   * HTML page (a dashboard or a sign-in wall), no amount of retrying makes the
   * URL work. The operator can still download the file in a browser, so this is
   * the way in: the file is stored as a real snapshot and every later run — and
   * the hourly pass — works from it.
   */
  const uploadFeed = async (file: File, dryRun: boolean) => {
    setRunning(dryRun ? 'dry' : 'live');
    setPreviewed(false);
    setResult(null);
    setError(null);
    try {
      const form = new FormData();
      form.append('source', active);
      form.append('dryRun', String(dryRun));
      form.append('feed', file);
      const body = await writeAdmin('/api/admin/marketplace-sync', {
        method: 'POST',
        body: form,
      });
      setResult(body);
      if (dryRun) {
        setPreviewed(Boolean(body?.ok && body?.source===active && body?.report?.matched>0 && !body?.report?.errors?.length));
      } else {
        setSelectedFile(null);
        await load();
      }
    } catch (e) {
      if (e instanceof AdminWriteError) setResult({ ok: false, error: e.error });
      else setError((e as Error).message);
    } finally {
      setRunning(null);
    }
  };

  const run = async (dryRun: boolean) => {
    setPreviewed(false);
    setRunning(dryRun ? 'dry' : 'live');
    setResult(null);
    setError(null);
    try {
      // ONE write choke point (P2): writeAdmin throws on any non-2xx and returns
      // the parsed body on success, so "it said it synced" always means the
      // server returned 2xx.
      const body = await writeAdmin('/api/admin/marketplace-sync', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ source: active, dryRun }),
      });
      setResult(body);
      if (!dryRun) await load();
    } catch (e) {
      // 503 is the one non-2xx with a body worth showing verbatim: it is "no
      // feed configured", which is a configuration answer, not a failure.
      if (e instanceof AdminWriteError) {
        setResult({ ok: false, error: e.error, dryRun });
      } else {
        setError((e as Error).message);
      }
    } finally {
      setRunning(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Marketplace sync</h1>
          {data?.scheduler && (
            <p className="mt-1 text-xs text-ink-muted">
              {data.scheduler.scheduled
                ? <>Automatic: running inside the site process, hourly. Last pass {data.scheduler.lastTickAt ? istDateTime(data.scheduler.lastTickAt) : 'not yet — first pass is a minute after boot'}.</>
                : <>Automatic is <strong>off</strong> in this process. Use Run now, or restart the app to start the timer.</>}
            </p>
          )}
          <p className="mt-1 max-w-2xl text-sm text-ink-muted">
            Keeps prices and stock on the site in step with the marketplace, hourly. It never publishes a
            product — publication stays your decision.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {feedSourceList.length > 1 && (
            <label className="text-xs text-ink-muted">
              <span className="mb-1 block font-medium">Source</span>
              <select
                value={active}
                onChange={(e) => { setActive(e.target.value); setResult(null); setSelectedFile(null); setPreviewed(false); }}
                disabled={running !== null}
                className="rounded-lg border border-line-strong bg-paper px-2 py-2 text-sm text-ink"
              >
                {feedSourceList.map((s) => (
                  <option key={s.source} value={s.source}>
                    {s.label || s.source} — {s.tracked} tracked
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            onClick={() => void run(true)}
            disabled={running !== null}
            className="rounded-lg border border-line-strong px-3 py-2 text-sm font-medium disabled:opacity-50"
          >
            {running === 'dry' ? 'Previewing…' : 'Preview only'}
          </button>
          <button
            type="button"
            onClick={() => void run(false)}
            disabled={running !== null}
            className="rounded-lg bg-ink px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {running === 'live' ? 'Syncing…' : 'Run now'}
          </button>
        </div>
      </header>

      {/*
        THE BANNER THAT WAS MISSING.

        A timer that is running and a timer that will DO NOTHING look identical
        in a status line, and this page used to show only the former — "running
        inside the site process, hourly" — above an empty catalogue where every
        pass returns at the tracked()===0 guard before it ever reaches the
        network. The owner's question is not "is a timer alive", it is "is my
        site updating", so when the answer is no the page says which step is
        missing and where to do it.
      */}
      {idle && (
        <section className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">Nothing to sync yet — the hourly pass has no products to check.</p>
          <p className="mt-1">
            <strong>{trackedRows}</strong> products are linked to a marketplace source. Until at least one
            is, the <strong>hourly automatic pass</strong> returns immediately without contacting the
            marketplace: no price history, no stock changes, and no feed file stored. Nothing the site shows
            will ever move on its own.
          </p>
          <p className="mt-2">
            <strong>Fix:</strong> import the marketplace CSV first — it carries the supplier <code>sku</code>{' '}
            and <code>sync_source</code> on every row, and that pair is what the sync matches a feed against.{' '}
            <Link href="/admin/products/new" className="font-medium underline">Import products</Link>
          </p>
        </section>
      )}

      {error && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{error}</p>
      )}

      {/*
        A SOURCE THAT IS TRACKED AND CANNOT SYNC.

        This is the state that has no error anywhere: rows carry `sync_source`,
        the timer is healthy, and the source has no feed address — so it is
        counted as ours and never updated. It must be visible on the page, and it
        must say exactly which environment variable turns it on.
      */}
      {(data?.scheduler?.bySource || [])
        .filter((s) => s.tracked > 0 && s.blockedReason)
        .map((s) => (
          <section key={s.source} className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p className="font-semibold">
              {s.label || s.source}: {s.tracked} product(s) tracked, but this source cannot sync yet.
            </p>
            <p className="mt-1">{s.blockedReason}</p>
            <p className="mt-1 text-xs">
              Until then those products keep the price and stock they were imported with — the run refuses
              rather than applying another campaign&apos;s feed to them.
            </p>
          </section>
        ))}

      {/*
        THE WAY IN WHEN THE URL CANNOT WORK.

        The network's feed download has answered a server-side fetch with an
        HTML page (dashboard or sign-in wall). Retrying the same address cannot
        fix that, and the owner can see the file perfectly well in a browser —
        so the page has to offer the file as an input, not just a URL.
      */}
      <section className="mt-4 rounded-xl border border-line bg-paper px-4 py-3">
        <label className="text-sm font-semibold" htmlFor="feed-upload">
          Or upload the feed file
        </label>
        <p className="mt-1 text-xs text-ink-muted">
          In the vCommission dashboard, open the feed row for <strong>{selectedLabel}</strong>
          {selectedSource?.campaignId ? ` (campaign ${selectedSource.campaignId})` : ''} and use its{' '}
          <strong>Download</strong> action. Select the downloaded <code>.csv</code> / <code>.gz</code> here,
          preview the exact matches, then apply the verified changes. An applied file is stored as a snapshot;
          upload a fresh one when the supplier regenerates it if automated downloads are unavailable.
        </p>
        <input
          id="feed-upload"
          type="file"
          accept=".csv,.tsv,.txt,.gz,text/csv"
          disabled={running !== null}
          onChange={(e) => {
            const file = e.target.files?.[0];
            setSelectedFile(file||null);
            setPreviewed(false);
            setResult(null);
            e.target.value = '';
          }}
          className="mt-2 block w-full text-sm"
        />
        {selectedFile && <div className="mt-3 space-y-2 text-sm">
          <p className="break-all">{selectedFile.name} · {(selectedFile.size / 1024 / 1024).toFixed(1)} MB · {selectedLabel}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void uploadFeed(selectedFile, true)}
              disabled={running!==null} className="rounded-lg border border-line-strong px-3 py-2 font-medium disabled:opacity-50">
              Preview uploaded feed
            </button>
            <button type="button" onClick={() => void uploadFeed(selectedFile, false)}
              disabled={running!==null || !previewed} className="rounded-lg bg-ink px-3 py-2 font-medium text-white disabled:opacity-50">
              Apply previewed feed
            </button>
          </div>
          <p className="text-xs text-ink-muted">Preview writes nothing. Apply updates only matched supplier prices and availability; it does not publish or delete products.</p>
        </div>}
      </section>

      {result && (
        <section className="mt-6 rounded-xl border border-line bg-paper p-5">
          <h2 className="text-sm font-semibold">
            {result.dryRun ? 'Preview (nothing written)' : 'Run result'}
          </h2>
          {result.reason && (
            <p className="mt-2 text-sm text-ink-muted">
              {result.source ? <><strong>{result.source}</strong>: </> : null}
              {result.reason}
            </p>
          )}
          {result.error && result.error !== result.reason && (
            <p className="mt-2 text-sm text-amber-700">{result.error}</p>
          )}
          {result.feed && (
            <p className="mt-1 text-xs text-ink-muted">
              Feed: {result.feed.summary}
              {typeof result.feed.snapshotAgeHours === 'number' && ` · file age ${result.feed.snapshotAgeHours}h`}
              {result.feed.note ? ` · ${result.feed.note}` : ''}
            </p>
          )}
          {result.report && (
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              {([
                ['Price down', result.report.priceDown],
                ['Price up', result.report.priceUp],
                ['Out of stock', result.report.outOfStock],
                ['Back in stock', result.report.backInStock],
                ['Unchanged', result.report.unchanged],
                ['Not in feed', result.report.untouched],
                ['Matched', result.report.matched],
                ['Feed rows', result.report.read],
              ] as Array<[string, number]>).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[11px] uppercase tracking-wide text-ink-muted">{label}</dt>
                  <dd className="text-lg font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {!!result.report?.errors?.length && (
            <ul className="mt-3 list-disc pl-5 text-xs text-amber-700">
              {result.report.errors.map((e, i) => <li key={i}>{e}</li>)}
            </ul>
          )}
        </section>
      )}

      {loading && !data && <p className="mt-8 text-sm text-ink-muted">Loading…</p>}

      {data && (
        <>
          {/*
            THE HONEST QUESTION. "Is it updated?" is really "how old is the file
            we are working from?". vCommission regenerates this feed daily, so
            ~0–12h is normal, and anything past a day means the pull is failing
            and the site is running on yesterday's shop.
          */}
          <section className={`mt-6 rounded-xl border px-4 py-3 text-sm ${selectedSnapshot?.stale ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-line bg-paper text-ink-muted'}`}>
            {selectedSnapshot ? (
              <p>
                <strong className="font-semibold">{selectedLabel} feed file:</strong>{' '}
                imported {istDateTime(selectedSnapshot.fetchedAt)} ({selectedSnapshot.ageHours}h ago) ·{' '}
                {selectedSnapshot.rowCount} rows · {(selectedSnapshot.bytes / 1024 / 1024).toFixed(1)} MB.
                {selectedSnapshot.stale
                  ? ' This snapshot is too old to use for a fresh check. Download or upload the latest matching feed.'
                  : ' The marketplace regenerates its feed every 24 hours. Recorded availability is as of the feed, not live stock.'}
              </p>
            ) : selectedBlocked ? (
              <p><strong>{selectedLabel}: no usable feed snapshot.</strong> {selectedBlocked}. Use the matching campaign file above, not another retailer&apos;s feed.</p>
            ) : (selectedSource?.tracked ?? 0)===0 ? (
              <p>
                <strong className="font-semibold">{selectedLabel}: no tracked products.</strong>{' '}
                The hourly pass stays idle until products are linked to this source by their <code>sku</code> and <code>sync_source</code>.
              </p>
            ) : (
              <p>
                <strong className="font-semibold">{selectedLabel}: no feed file yet.</strong>{' '}
                Use <strong>Preview only</strong> to check whether the configured feed is accessible, or preview the downloaded file above.
              </p>
            )}
          </section>

          <section className="mt-8">
            <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-warm">Sources</h2>
            <div className="mt-3 overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-left text-sm">
                <thead className="bg-paper text-[11px] uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="px-4 py-2">Source</th>
                    <th className="px-4 py-2">Tracked</th>
                    <th className="px-4 py-2">Healthy</th>
                    <th className="px-4 py-2">Sold out</th>
                    <th className="px-4 py-2">Last check</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sources.map((s) => (
                    <tr key={s.source} className="border-t border-line">
                      <td className="px-4 py-2 font-medium">{s.label || s.source}</td>
                      <td className="px-4 py-2">{s.tracked}</td>
                      <td className="px-4 py-2">{s.ok}{s.failed > 0 ? ` · ${s.failed} failed` : ''}</td>
                      <td className="px-4 py-2">{s.outOfStock}</td>
                      <td className="px-4 py-2 text-ink-muted">
                        {s.lastChecked ? istDateTime(s.lastChecked) : 'Never'}
                        {s.lastError && <span className="block text-[11px] text-amber-700">{s.lastError}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.sources.every((s) => s.tracked === 0) && (
              <p className="mt-2 text-xs text-ink-muted">
                Nothing tracked yet. A row is tracked because its <strong>import</strong> carried{' '}
                <code>sync_source</code> and the supplier <code>sku</code> — a feed match can only update a row
                that is already linked, never adopt a new one. Importing without those two columns produces a
                catalogue this page can never see.
              </p>
            )}
          </section>

          <section className="mt-8">
            <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-warm">
              Worth promoting ({data.promote.length})
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Recorded drops of 15% or more, still in stock, in the last 14 days. The site shows a
              &ldquo;Reduced&rdquo; note on these pages; it never prints the number.
            </p>
            <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
              {data.promote.length === 0 && <li className="px-4 py-3 text-sm text-ink-muted">No drops recorded yet.</li>}
              {data.promote.map((d) => (
                <li key={d.slug} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                  <a href={`/product/${d.slug}`} className="font-medium hover:underline" target="_blank" rel="noreferrer">
                    {d.name}
                  </a>
                  <span className="text-right text-ink-muted">
                    {money(d.was)} → {money(d.now)} · <strong className="text-sage">{d.pct}%</strong> · {d.daysAgo}d ago
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="mt-8">
            <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-warm">
              Out of stock ({data.outOfStock.length})
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              These pages stay live and say so, so a reader is never sent to a dead listing without warning.
            </p>
            <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
              {data.outOfStock.length === 0 && <li className="px-4 py-3 text-sm text-ink-muted">No sold-out listings recorded. Unchecked products are not confirmed in stock.</li>}
              {data.outOfStock.map((p) => (
                <li key={p.slug} className="flex items-center justify-between px-4 py-2 text-sm">
                  <a href={`/product/${p.slug}`} className="hover:underline" target="_blank" rel="noreferrer">{p.name}</a>
                  <span className="text-xs text-ink-muted">{p.price_updated_at ? istDateTime(p.price_updated_at) : ''}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
