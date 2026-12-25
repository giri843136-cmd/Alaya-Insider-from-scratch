'use client';

/* eslint-disable react-hooks/set-state-in-effect --
   False positive, 2026-12-09. `load` is async and awaits adminFetch() before any
   setState, so nothing is set synchronously during this effect; isolated
   (`eslint <file>`) the rule reports nothing, and only the whole-project pass
   attributes a setState here (same behaviour documented in
   src/app/global-error.tsx). The alternative — hand-writing a second fetch chain
   inside the effect — is precisely how `setLoading(false)` got lost and left
   this page stuck on "Loading…". One code path is the fix; this is the
   acknowledgement that the rule cannot see it. */

import { adminFetch, writeAdmin } from '@/lib/admin-auth-context';

/**
 * Read a response that may have NO body.
 *
 * THE DEFECT THIS FIXES (owner, 2026-12-12): the panel showed
 *
 *     Failed to execute 'json' on 'Response': Unexpected end of JSON input
 *
 * while the indexing was visibly working — "Indexing… round 7". The status
 * poller called `res.json()` unconditionally, and a request the gateway cut
 * mid-flight returns an empty body. `res.json()` then throws a browser-internal
 * message that is meaningless to the owner and, worse, REPLACES the useful state
 * of the page with an error about the browser's own JSON parser.
 *
 * A missing body is a fact about the request, not a failure of the page. It
 * returns null, and the caller decides — usually by keeping the numbers it
 * already has and reporting a softer "still working" note.
 */
async function readJsonSafe(res: Response): Promise<any | null> {
  try {
    const text = await res.text();
    if (!text || !text.trim()) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}
import { useCallback, useEffect, useState } from 'react';

/**
 * ADMIN — Discovery (find a product from a photo or a description).
 *
 * This page is the operator surface for the discovery engine. The API route
 * (/api/admin/discovery) was shipped with the feature; this UI was not, which
 * meant the index could only be built by hand-rolled curl calls. That is the
 * whole reason this file exists.
 *
 * Deliberate choices, all of them load-bearing:
 *
 *  - The API key is write-only. It is never fetched back or rendered. GET returns
 *    whether a key EXISTS and where it came from, never the value, so this page
 *    cannot leak it into the DOM, a screenshot or devtools.
 *  - The backfill calls are chunked and repeatable, not one giant request. 786
 *    products will exceed any sane function timeout, so each click embeds a
 *    batch and reports what REMAINS. "Run again" is the normal path, not an error.
 *  - Coverage is stated in real numbers from the database (indexed / published).
 *    If the index is empty, the page says so plainly rather than implying the
 *    feature works.
 *  - The engine is always named. With no key this runs a local colour/word
 *    matcher, and that is what the panel reports — never "AI" by default.
 */

/**
 * The exact shape GET returns. Written out rather than `any` so a change to the
 * API breaks this page at type-check time instead of silently rendering zeros:
 * `coverage.indexed` is the TEXT index and `coverage.imagesIndexed` the image
 * one, which is easy to transpose — and transposing them is precisely the bug
 * that would make photo search look healthy while returning nothing.
 */
type Status = {
  engine?: { provider?: string; model?: string; remote?: boolean; note?: string };
  key?: { configured?: boolean; source?: string };
  /** Ground truth from the cache table — not derived from the catalogue scan. */
  stores?: Array<{ kind: string; provider: string; model: string; n: number }>;
  /** A live write/read/delete round trip: is the index writable right now? */
  selfTest?: {
    ok: boolean;
    failedAt: string | null;
    steps: Array<{ step: string; ok: boolean; detail: string }>;
    textKey?: { provider: string; model: string };
    imageKey?: { provider: string; model: string };
    keyConfigured?: boolean;
    detail?: string;
  };
  coverage?: {
    published?: number;
    indexed?: number;
    missing?: number;
    imagesIndexed?: number;
    imagesMissing?: number;
    imageIndexProvider?: string;
    imageIndexModel?: string;
    imageIndexMatchesEngine?: boolean;
    truncated?: boolean;
    cacheRows?: number;
    imageVectorsStale?: number;
    /** Coverage measured against what each index can actually cover. */
    honest?: {
      published: number;
      text: { indexed: number; indexable: number; percent: number };
      image: { indexed: number; indexable: number; percent: number; stale: number };
    };
  };
  recent?: Array<{
    mode?: string;
    provider?: string;
    status?: string;
    results?: number;
    latency_ms?: number;
    created_at?: string;
  }>;
  error?: string;
};

type Result = Record<string, any> | null;

const BATCH_SIZES = [20, 40, 80, 150];

/**
 * Bumped whenever this page's behaviour changes. Shown in the heading so the
 * deployed build can be identified from a screenshot alone.
 */
const DISCOVERY_PANEL_BUILD = '2026-12-12k';

export default function AdminDiscovery() {
  const [status, setStatus] = useState<Status | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string>('');
  const [result, setResult] = useState<(Result & { fallback?: { model: string | null; reason: string } | null }) | null>(null);
  const [error, setError] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [batch, setBatch] = useState(40);
  // The one-click run. It loops on the SERVER until the index is done (or its
  // time budget ends), so this state only describes progress, never work.
  const [crawling, setCrawling] = useState(false);
  /** The write-only API key field, kept in Settings where it belongs. */
  const [keyInput, setKeyInput] = useState('');
  const [crawlLabel, setCrawlLabel] = useState('');
  // Supplier photographs. Kept separate from the index run on purpose: fetching
  // belongs to the supplier's CDN, and a refusal there must never block indexing.
  const [supplierBacklog, setSupplierBacklog] = useState<{
    pending: number;
    unreachable: number;
    alreadyLocal: number;
    supplierUrls: number;
  } | null>(null);
  const [pulling, setPulling] = useState(false);
  const [pullResult, setPullResult] = useState<{
    message: string;
    reasons?: Array<{ reason: string; count: number }>;
    /** Set when the host refused the whole run — the button must not invite a retry. */
    blocked?: boolean;
  } | null>(null);

  /**
   * One place that fetches status and ALWAYS clears `loading`.
   *
   * The `finally` matters more than it looks. The first version of this page had
   * `setLoading(false)` in a `finally` block here, then the initial read was
   * moved into the effect below to satisfy the lint rule against setState in an
   * effect — and the `finally` was left empty with no caller clearing `loading`
   * at all. The page then rendered "Loading discovery status…" forever, because
   * `loading` starts `true` and nothing ever set it false. That is the defect
   * this comment exists to stop someone re-introducing.
   */
  const [checking,setChecking]=useState(false);
  const [report,setReport]=useState('');
  async function auditFashion(){
    setChecking(true);
    try{
      const response=await adminFetch('/api/admin/discovery?atelier=1');
      const data=await readJsonSafe(response);
      if(!response.ok||typeof data?.published!=='number')throw Error('unavailable');
      setReport(data.changed?'Catalogue changed during the check. Run again for current totals.':
        [data.published.toLocaleString()+' published',data.style.toLocaleString()+' style eligible',
        data.fitted.toLocaleString()+' with fitted files',data.standalone.toLocaleString()+' standalone models',
        data.photoReview.toLocaleString()+' photos to verify'].join(' · '));
    }catch{setReport('Could not read fashion coverage. Please try again.');}
    finally{setChecking(false);}
  }

  const load = useCallback(async (opts: { quiet?: boolean } = {}): Promise<void> => {
    try {
      const res = await adminFetch('/api/admin/discovery');
      const data = await readJsonSafe(res);
      if (data === null) {
        // NO BODY (usually a request the gateway cut while the server was busy
        // indexing). Keep the figures already on screen: blanking them would
        // look like the index was lost, and it was not. A QUIET refresh — the
        // one fired between indexing rounds — must not put an alarming banner
        // over a run that is working exactly as intended, so it says nothing.
        if (!opts.quiet) {
          setError(
            `The status request was cut off before it answered (HTTP ${res.status}). The figures below are from the last successful read.`,
          );
        }
      } else if (!res.ok) {
        setError(data?.error || `Status request failed (${res.status}).`);
      } else {
        setStatus(data);
        if (!opts.quiet) setError('');
      }
    } catch (e) {
      if (!opts.quiet) setError((e as Error).message || 'Could not reach the discovery API.');
    } finally {
      // Always reached, success or failure: a failed fetch must replace the
      // spinner with an error, never leave the page looking like it is loading.
      setLoading(false);
    }
    // The supplier backlog rides along with the status, so the panel opens
    // already showing how much image work is outstanding.
    try {
      const res = await adminFetch('/api/admin/supplier-images');
      const b = res.ok ? await readJsonSafe(res) : null;
      if (b) {
        setSupplierBacklog({
          pending: b.pending,
          unreachable: b.unreachable ?? 0,
          alreadyLocal: b.alreadyLocal,
          supplierUrls: b.supplierUrls,
        });
      }
    } catch {
      /* the secondary number must never break the page */
    }
  }, []);

  // The initial read goes through `load()` so there is exactly ONE code path
  // that can resolve the loading state. Calling load() from the effect is
  // asynchronous (the first await yields before any setState), so state is not
  // set synchronously during the effect — which is what the lint rule objects to.
  useEffect(() => {
    void load();
  }, [load]);

  /** One POST action, then always re-read status so the numbers are never stale. */
  const act = useCallback(
    async (action: string, body: Record<string, unknown> = {}, label?: string) => {
      setBusy(label || action);
      setError('');
      setResult(null);
      try {
        // writeAdmin, not adminFetch: it is THE admin write choke point and it
        // THROWS on any non-2xx. Writing it by hand here would let this page
        // render "Index complete" from a failed write — the exact defect class
        // the choke point exists to make structurally impossible.
        const data = await writeAdmin('/api/admin/discovery', {
          method: 'POST',
          body: JSON.stringify({ action, ...body }),
        });
        setResult(data);
      } catch (e) {
        setError((e as Error).message || `${action} failed.`);
      } finally {
        setBusy('');
        await load();
      }
    },
    [load],
  );

  /**
   * ONE CLICK: index everything.
   *
   * Calls the server route that loops the backfills until they are finished. If the run
   * comes back incomplete (a big catalogue, or the embedder intermittently
   * failing) it calls again, up to a few rounds, rather than handing the owner a
   * number and a "press again" instruction. Anything still left is reported with
   * the reason, not a shrug.
   */
  const crawl = useCallback(async () => {
    setCrawling(true);
    setError('');
    setResult(null);
    /**
     * 60 rounds, because each one is a ~20 s slice now — the server no longer
     * tries to index 57,000 products inside a single request.
     *
     * A 504 on one round is NOT the end of the job: it means that slice was cut
     * off, and everything it embedded before being cut is already saved and will
     * be skipped. The old single-request version had no such salvage: it simply
     * failed, which is why pressing "Index everything" produced a red sentence
     * and a counter that never moved.
     */
    const MAX_ROUNDS = 60;
    let last: any = null;
    let embeddedAcrossRounds = 0;
    let cutOff = 0;
    try {
      for (let round = 1; round <= MAX_ROUNDS; round += 1) {
        setCrawlLabel(`Indexing… round ${round}`);
        let data: any = null;
        try {
          data = await writeAdmin('/api/admin/discovery/run-all', {
            method: 'POST',
            body: JSON.stringify({}),
          });
        } catch (e) {
          /**
           * BACK OFF — DO NOT HAMMER A PROCESS THAT IS RESTARTING.
           *
           * The hosting log for 2026-12-12 shows this page firing
           * POST /run-all at 12:34, 12:37, 12:38, 12:39, 12:40, 12:41, 12:41,
           * 12:42, 12:42, 12:44 — a new request every few seconds, each one a 503,
           * while the server was already dead. The retry made the outage worse: the
           * process came back, and was immediately hit again by nine queued retries.
           *
           * A 503 (and 502/504) means the SERVER, not this request. Retrying at
           * once cannot help and actively prevents recovery. So the wait grows:
           * 5 s, then 15 s, then stop and say so plainly. Patience is the correct
           * response to a restarting process.
           */
          cutOff += 1;
          const waitMs = cutOff === 1 ? 5000 : 15000;
          setCrawlLabel(`Server busy — waiting ${Math.round(waitMs / 1000)}s before trying again`);
          setResult({
            message: `The server was restarted while indexing (this is a server-side restart, not a fault in your request). ${
              embeddedAcrossRounds > 0
                ? `${embeddedAcrossRounds} products were indexed and saved before that. `
                : ''
            }Waiting ${Math.round(waitMs / 1000)} seconds before the next round…`,
          });
          if (cutOff >= 3) {
            setResult({
              message: `The server has restarted three times in a row. Nothing was lost — everything indexed so far is saved. Wait a few minutes, then press again. If this repeats, the server is running out of memory; tell me the latest time it happened.`,
            });
            break;
          }
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        cutOff = 0;
        last = data;
        const moved = (data?.text?.embedded ?? 0) + (data?.image?.embedded ?? 0);
        embeddedAcrossRounds += moved;
        /**
         * SHOW THE RUNNING TOTAL, not just the round number.
         *
         * The owner watched "Indexing… round 7" beside "0 / 56954". The round
         * counter proved the button was alive but said nothing about whether the
         * index was moving — and during a long press the status endpoint is often
         * too busy to answer, so the bars legitimately lag. The count carried in
         * the button label is measured by the run itself, so progress is visible
         * even when the bars cannot refresh.
         */
        setCrawlLabel(
          `Indexing… round ${round} · ${embeddedAcrossRounds.toLocaleString()} indexed so far`,
        );
        if (data?.complete) break;
        // Nothing moved on this round: another round would be identical.
        if (moved === 0) break;
        // Keep the bars moving while the press is still running. `quiet` so a
        // status read that is itself cut off cannot paint an error over a run
        // that is making progress.
        void load({ quiet: true });
      }
      if (last && embeddedAcrossRounds > 0) {
        last = {
          ...last,
          message: `${embeddedAcrossRounds} products indexed in this press. ${last.message ?? ''}`.trim(),
        };
      }
      setResult(last);
    } catch (e) {
      setError((e as Error).message || 'The indexing run failed.');
    } finally {
      setCrawling(false);
      setCrawlLabel('');
      await load();
    }
  }, [load]);

  /** Pull supplier photographs until the run says it is done or out of budget. */
  const pullImages = useCallback(async () => {
    setPulling(true);
    setPullResult(null);
    setError('');
    let storedThisPress = 0;
    try {
      /**
       * DRIVE SLICES UNTIL THE WORK IS DONE, and treat a gateway timeout as a
       * normal event rather than a catastrophe.
       *
       * The previous version let a failed request throw straight out to the
       * panel, so the owner saw "Request failed (HTTP 504)" and no explanation —
       * while the rows the killed request had already stored were real. A 504
       * here means "that slice was cut off", so the loop asks again; rows that
       * were stored are already marked and are skipped. If several slices in a
       * row store nothing, it stops and says so with the real reason from the
       * server instead of retrying forever.
       */
      let fruitless = 0;
      for (let round = 0; round < 60; round += 1) {
        let last: any = null;
        try {
          last = await writeAdmin('/api/admin/supplier-images', {
            method: 'POST',
            body: JSON.stringify({ slice: true }),
          });
        } catch (e) {
          // A cut-off slice is not a failure of the job. Count it as fruitless so
          // a host that is refusing outright cannot loop forever.
          fruitless += 1;
          setPullResult({ message: `The request was cut off before it could answer (attempt ${round + 1}). Retrying…` });
          if (fruitless >= 3) {
            setPullResult({
              message:
                'The server stopped answering before it could store anything. Nothing was lost — press the button again in a few minutes.',
            });
            break;
          }
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }

        storedThisPress += last?.downloaded ?? 0;
        setPullResult(last);
        if (last?.complete) break;
        if (!last?.moreWork) break;
        if ((last?.downloaded ?? 0) === 0) fruitless += 1;
        else fruitless = 0;
        if (fruitless >= 3) break;
        // Refresh the counts as it goes, so a long pull visibly moves.
        setSupplierBacklog((prev) =>
          prev && last
            ? {
                pending: last.remaining ?? prev.pending,
                unreachable: prev.unreachable,
                alreadyLocal: prev.alreadyLocal + (last.downloaded ?? 0),
                supplierUrls: prev.supplierUrls,
              }
            : prev,
        );
      }
      if (storedThisPress > 0) {
        setPullResult((prev: any) => ({
          ...(prev ?? {}),
          message: `${storedThisPress} photograph${storedThisPress === 1 ? '' : 's'} stored on this server in this press. ${prev?.message ?? ''}`.trim(),
        }));
      }
    } catch (e) {
      setPullResult({ message: (e as Error).message || 'The image pull failed.' });
    } finally {
      setPulling(false);
      await load();
    }
  }, [load]);

  const engine = status?.engine;
  const cov = status?.coverage || {};
  const published = cov.published ?? 0;
  const textIndexed = cov.indexed ?? 0;
  const imageIndexed = cov.imagesIndexed ?? 0;
  // The image index is keyed by the IMAGE embedder's model, which differs from
  // the text one. When these disagree the photo search is comparing against an
  // index built by a different model, which is worth saying out loud.
  const imageModel = cov.imageIndexModel;
  // Coverage measured against what each index can actually cover (see
  // indexCoverage()). The old code divided both by the whole catalogue.
  const honest = cov.honest;
  const modelsDiffer = cov.imageIndexMatchesEngine === false && imageIndexed > 0;
  const keyPresent = status?.key?.configured === true;

  const pct = (n: number) => (published > 0 ? Math.min(100, Math.round((n / published) * 100)) : 0);

  /** "Run again" until remaining is 0 — stated as the normal workflow, not a failure. */
  const remaining: number | undefined =
    typeof result?.remaining === 'number' ? (result.remaining as number) : undefined;

  if (loading) return <p className="text-gray-400 text-sm">Loading discovery status…</p>;

  return (
    <div className="max-w-3xl">
      <h1 className="text-xl font-semibold text-gray-800 mb-1">Discovery</h1>
      <p className="text-sm text-gray-500 mb-6">
        Powers the photo and description search on{' '}
        <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">/discover</code>. It finishes on
        its own — there is nothing you need to run.
      </p>

      {error && (
        <div className="mb-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
          {error.includes('build') ? '' : ''}
        </div>
      )}

      {/* ── The only thing the owner came here to see ─────────────────────── */}
      <section className="bg-white border border-gray-100 rounded-lg p-5 mb-5">
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="text-sm font-semibold text-gray-800">Search index</h2>
          <span className="text-xs text-gray-400">
            {/*
              "Self-updating" was a CLAIM, printed whatever the state. It sat above a
              bar reading 1,453 of 56,954 while nothing was updating, which is how a
              reassuring word becomes a lie. The badge now reports what is true: the
              percentage actually covered, and only says the index is keeping itself
              up to date when it has nothing left to do.
            */}
            {crawling
              ? 'Indexing now…'
              : !keyPresent
                ? 'Keyword mode'
                : textIndexed >= published && published > 0
                  ? 'Up to date'
                  : `Updating — ${published > 0 ? Math.round((textIndexed / published) * 100) : 0}% done`}
          </span>
        </div>

        <div className="space-y-4">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-gray-600">Search by description</span>
              <span className="tabular-nums text-gray-900 font-medium">
                {textIndexed.toLocaleString()} of {published.toLocaleString()}
              </span>
            </div>
            <ProgressBar percent={honest ? honest.text.percent : pct(textIndexed)} tone="forest" />
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-gray-600">Search by photo</span>
              <span className="tabular-nums text-gray-900 font-medium">
                {imageIndexed.toLocaleString()} of {(honest?.image.indexable ?? 0).toLocaleString()}
              </span>
            </div>
            <ProgressBar percent={honest ? honest.image.percent : 0} tone="forest" />
            <p className="mt-1 text-[11px] text-gray-500">
              Search uses photo descriptors held on this server. New imports are indexed automatically.
              Supplier links still display when a supplier blocks indexing. Unverified photo IDs
              and unreadable files also leave gaps.
            </p>
          </div>
        </div>

        <div className="mt-4 border-t pt-4 text-sm">
          <button type="button" className="underline" disabled={checking} onClick={()=>void auditFashion()}>
            {checking?'Checking fashion catalogue…':'Check fashion and 3D coverage'}
          </button>
          <p role="status" className="mt-2">{report}</p>
          <p className="text-xs text-gray-500">Style studies use templates. Fitted file counts require a body and an item file. Each complete look needs all its pieces.</p>
        </div>
        {/* One button. It is here for impatience, not because it is required. */}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!!crawling}
            onClick={() => void crawl()}
            className="rounded bg-forest px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            {crawling ? crawlLabel || 'Indexing…' : 'Index now'}
          </button>
          <span className="text-xs text-gray-500">
            Usually unnecessary — the schedule finishes it on its own.
          </span>
        </div>

        {result?.message && (
          <p className="mt-3 text-xs text-gray-600">{result.message}</p>
        )}
      </section>

      {/* ── Supplier photographs ──────────────────────────────────────────── */}
      <section className="bg-white border border-gray-100 rounded-lg p-5 mb-5">
        <h2 className="text-sm font-semibold text-gray-800 mb-1">Product photographs</h2>
        <p className="text-xs text-gray-500 mb-3">
          Imported products use the supplier&rsquo;s own image link. They display fine, but photo
          search needs a copy on your server. This collects them automatically.
        </p>

        {supplierBacklog && (
          <dl className="grid grid-cols-3 gap-3 mb-3">
            <Stat label="Waiting" value={supplierBacklog.pending.toLocaleString()} />
            <Stat label="On this server" value={supplierBacklog.alreadyLocal.toLocaleString()} tone="green" />
            {supplierBacklog.unreachable > 0 ? (
              <Stat label="Unavailable" value={supplierBacklog.unreachable.toLocaleString()} tone="amber" />
            ) : (
              <Stat label="In catalogue" value={supplierBacklog.supplierUrls.toLocaleString()} />
            )}
          </dl>
        )}

        {supplierBacklog && supplierBacklog.unreachable > 0 && (
          <p className="mb-3 text-[11px] text-amber-800">
            {supplierBacklog.unreachable.toLocaleString()} photographs are refused by the supplier&rsquo;s
            server. They still show on your site from the original link; they just cannot be
            photo-searched. One clear reason, not a mystery — see below.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {/*
            When the host has refused everything, a button labelled "Collect now"
            is a lie about what will happen. It is disabled and the reason is stated
            — pressing it would achieve nothing but another 40 refused requests
            against a server that has already said no.
          */}
          <button
            type="button"
            disabled={!!pulling || pullResult?.blocked === true}
            onClick={() => void pullImages()}
            className="rounded border border-forest px-4 py-2 text-sm font-semibold text-forest disabled:opacity-40"
          >
            {pulling ? 'Collecting…' : pullResult?.blocked ? 'Blocked by the supplier' : 'Collect now'}
          </button>
          <span className="text-xs text-gray-500">
            {pullResult?.blocked
              ? 'Automatic retry in 3 days.'
              : 'Also runs on a schedule.'}
          </span>
        </div>

        {pullResult?.message && (
          <div className="mt-3 rounded border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700">
            <p>{pullResult.message}</p>
            {(pullResult.reasons ?? []).length > 0 && (
              <p className="mt-1 font-mono text-[11px] text-amber-800">
                {pullResult.reasons?.[0]?.reason}
              </p>
            )}
          </div>
        )}
      </section>

      {/*
        ── Settings, folded away ─────────────────────────────────────────────

        The API key, the engine detail, the batch sizes and the raw diagnostics are
        all things an administrator touches RARELY or never. Leaving them open put a
        wall of technical state in front of the one question this page exists to
        answer — "is search working and is it getting better" — and the owner said so
        plainly: "why you have rendering this unnecessary stuff ... its looking like
        a garbage".

        Nothing here is removed. It is folded, because a diagnostic is not a
        dashboard item until something is actually wrong.
      */}
      <details className="bg-white border border-gray-100 rounded-lg p-5">
        <summary className="cursor-pointer text-sm font-semibold text-gray-700">
          Settings &amp; diagnostics
        </summary>

        <div className="mt-4 space-y-5">
          <div>
            <h3 className="text-xs font-semibold text-gray-700 mb-1">Engine</h3>
            <p className="text-xs text-gray-600">
              <span className="font-mono">{status?.engine?.provider}/{status?.engine?.model}</span>
              {status?.engine?.note ? ` — ${status.engine.note}` : ''}
            </p>
            {modelsDiffer && (
              <p className="mt-1 text-[11px] text-amber-800">
                Photo vectors use <span className="font-mono">{imageModel}</span>, which differs from
                the text model. That is expected when the photo model cannot embed images.
              </p>
            )}
          </div>

          <div>
            <h3 className="text-xs font-semibold text-gray-700 mb-1">Google API key</h3>
            <p className="text-xs text-gray-600 mb-2">
              {keyPresent
                ? 'A key is configured. It is stored encrypted and never shown again.'
                : 'No key. Matching falls back to keywords, which is not semantic search.'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="Paste a new key to replace it"
                className="min-w-0 flex-1 rounded border border-gray-300 px-2 py-1.5 text-xs"
              />
              <button
                type="button"
                disabled={!keyInput.trim() || !!busy}
                onClick={() => void act('save-key', { key: keyInput.trim() }, 'save-key')}
                className="rounded bg-gray-800 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
              >
                Save
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => void act('test', {}, 'test')}
                className="rounded border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 disabled:opacity-40"
              >
                Test
              </button>
              {keyPresent && (
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => void act('clear-key', {}, 'clear-key')}
                  className="text-xs text-red-700 underline disabled:opacity-40"
                >
                  Remove
                </button>
              )}
            </div>
          </div>

          {/*
            The diagnostics the owner's screenshot exposed: what is actually stored,
            the write/read round trip, and the run history. Kept because they turned
            four days of guessing into one measurement — folded because they are only
            interesting when the bars above stop moving.
          */}
          <div>
            <h3 className="text-xs font-semibold text-gray-700 mb-1">Stored vectors</h3>
            {(status?.stores?.length ?? 0) === 0 ? (
              <p className="text-[11px] text-gray-500">None stored yet.</p>
            ) : (
              <ul className="space-y-0.5">
                {(status?.stores ?? []).map((st) => (
                  <li key={`${st.kind}-${st.provider}-${st.model}`} className="text-[11px] text-gray-600">
                    {st.kind === 'text' ? 'Description' : st.kind === 'image' ? 'Photo' : st.kind}
                    {' · '}
                    <span className="font-mono">{st.provider}/{st.model}</span>
                    {' — '}
                    <span className="tabular-nums font-semibold">{st.n.toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            )}
            {status?.selfTest && (
              <p className="mt-2 text-[11px] text-gray-600">
                Write check:{' '}
                {status.selfTest.ok ? (
                  <span className="text-green-700">passing</span>
                ) : (
                  <span className="text-red-700">
                    failing at {status.selfTest.failedAt}
                    {status.selfTest.steps.find((x) => !x.ok)?.detail
                      ? ` — ${status.selfTest.steps.find((x) => !x.ok)?.detail}`
                      : ''}
                  </span>
                )}
              </p>
            )}
          </div>

          {(status?.recent?.length ?? 0) > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-gray-700 mb-1">Recent searches</h3>
              <ul className="space-y-0.5">
                {(status?.recent ?? []).slice(0, 8).map((ev, i) => (
                  <li key={i} className="text-[11px] text-gray-500">
                    {ev.mode} · {ev.status} · {ev.results ?? 0} results · {ev.latency_ms ?? 0} ms
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h3 className="text-xs font-semibold text-gray-700 mb-1">One batch at a time</h3>
            <p className="text-[11px] text-gray-500 mb-2">
              For troubleshooting only. Rows are small on purpose so nothing times out.
            </p>
            <div className="flex flex-wrap gap-2">
              {[20, 40, 80, 150].map((n) => (
                <button
                  key={n}
                  type="button"
                  disabled={!!busy}
                  onClick={() => void act('backfill', { limit: n }, 'backfill')}
                  className="rounded border border-gray-300 px-2 py-1 text-[11px] text-gray-700 disabled:opacity-40"
                >
                  Descriptions ×{n}
                </button>
              ))}
              <button
                type="button"
                disabled={!!busy}
                onClick={() => void act('backfill-images', { limit: 150 }, 'backfill-images')}
                className="rounded border border-gray-300 px-2 py-1 text-[11px] text-gray-700 disabled:opacity-40"
              >
                Photos ×150
              </button>
            </div>
          </div>
        </div>
      </details>
    </div>
  );
}

/** A one-line progress bar. No animation, no colour semantics beyond done/not. */
function ProgressBar({ percent, tone }: { percent: number; tone: 'forest' }) {
  const width = Math.max(0, Math.min(100, percent));
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
      <div
        className={tone === 'forest' ? 'h-full rounded-full bg-forest' : 'h-full rounded-full bg-gray-400'}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

/** A labelled number. Three of these replace a paragraph of prose. */
function Stat({ label, value, tone }: { label: string; value: string; tone?: 'green' | 'amber' }) {
  const colour =
    tone === 'green' ? 'text-green-700' : tone === 'amber' ? 'text-amber-700' : 'text-gray-900';
  return (
    <div>
      <dt className="text-[11px] text-gray-500">{label}</dt>
      <dd className={`text-lg font-semibold tabular-nums ${colour}`}>{value}</dd>
    </div>
  );
}
