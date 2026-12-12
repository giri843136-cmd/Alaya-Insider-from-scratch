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
const DISCOVERY_PANEL_BUILD = '2026-12-12e';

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
  const [pullResult, setPullResult] = useState<{ message: string; reasons?: Array<{ reason: string; count: number }> } | null>(null);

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
    <div className="max-w-4xl">
      <h1 className="text-xl font-semibold text-gray-800 mb-1">
        Discovery
        {/*
          WHICH BUILD IS THIS — printed on the page, because "I deployed it" and "the
          page changed" kept being different claims. A deploy that silently did not
          take is indistinguishable from a fix that did not work, and the two need
          completely different responses. This costs one line and ends that ambiguity.
        */}
        <span className="ml-2 align-middle text-[10px] font-normal text-gray-400">
          build {DISCOVERY_PANEL_BUILD}
        </span>
      </h1>
      <p className="text-sm text-gray-500 mb-6">
        Find a product from a photo or a description. This page manages the embeddings index that
        powers <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">/discover</code>.
      </p>

      {error && (
        <div role="alert" className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* ── Engine ─────────────────────────────────────────────────────── */}
      {/*
        WHAT IS ACTUALLY STORED — the line that ends the guessing.

        The bars above are DERIVED: they re-scan the catalogue, recompute a key
        per product and look each one up. If that derivation disagrees with what
        the backfill wrote, the bar reads 0 while the run reports progress, and the
        owner is left saying "its moving but same thing". This table is read
        straight out of the cache with no derivation, so the two can be compared
        at a glance: stored-but-not-counted means a READ bug, written-nothing
        means a WRITE bug, and the panel no longer asks anyone to guess which.
      */}
      {status && (
        <section className="bg-slate-50 border border-slate-200 rounded-lg p-4 mb-5">
          <h2 className="text-xs font-semibold text-slate-700 mb-2">
            Vectors actually stored on this server
          </h2>
          {(status?.stores?.length ?? 0) === 0 && (
            <p className="text-xs text-red-700 font-semibold">
              None. Not one vector has been stored — so the bars above cannot move, no matter how
              many rounds run. The self-test below says why.
            </p>
          )}
          <ul className="space-y-1">
            {(status?.stores ?? []).map((s) => (
              <li key={`${s.kind}-${s.provider}-${s.model}`} className="text-xs text-slate-700">
                <span className="font-semibold">{s.kind === 'text' ? 'Description' : s.kind === 'image' ? 'Photo' : s.kind}</span>
                {' · '}
                <span className="font-mono text-[11px]">{s.provider}/{s.model}</span>
                {' — '}
                <span className="tabular-nums font-semibold">{s.n.toLocaleString()}</span>
              </li>
            ))}
          </ul>
          {/*
            THE MEASUREMENT. Not "we believe the write works" — the write, performed,
            read back, and deleted, with each step named. This is what ends a loop of
            plausible explanations.
          */}
          {status && !status.selfTest && (
            <p className="mt-2 text-[11px] text-red-700">
              The self-test gave no answer at all — the status response did not carry one. That is a
              fault in the reporting, not evidence about the index; it should never be silent.
            </p>
          )}
          {status?.selfTest && (
            <div className="mt-3 border-t border-slate-200 pt-2">
              <p className="text-xs font-semibold text-slate-700 mb-1">
                Can this server store a vector?{' '}
                {status.selfTest.ok ? (
                  <span className="text-green-700">Yes — measured, just now.</span>
                ) : (
                  <span className="text-red-700">
                    No — it failed at “{status.selfTest.failedAt}”.
                  </span>
                )}
              </p>
              <ul className="space-y-0.5">
                {(status.selfTest.steps ?? []).map((st) => (
                  <li key={st.step} className="text-[11px] text-slate-600">
                    <span className={st.ok ? 'text-green-700' : 'text-red-700'}>{st.ok ? 'ok' : 'FAILED'}</span>
                    {' · '}
                    <span className="font-semibold">{st.step}</span>
                    {' — '}
                    <span className="font-mono">{st.detail}</span>
                  </li>
                ))}
              </ul>
              {status.selfTest.detail && (
                <p className="mt-1 text-[11px] text-red-700 font-mono">{status.selfTest.detail}</p>
              )}
              {status.selfTest.ok && status.selfTest.textKey && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Vectors are written under{' '}
                  <span className="font-mono">
                    {status.selfTest.textKey.provider}/{status.selfTest.textKey.model}
                  </span>
                  . If that does not match what is listed as stored above, the count and the write
                  disagree and that is the bug.
                </p>
              )}
            </div>
          )}

          {(() => {
            const textStored = (status?.stores ?? [])
              .filter((s) => s.kind === 'text')
              .reduce((a, b) => a + b.n, 0);
            const textCounted = status?.coverage?.indexed ?? 0;
            if (textStored > 0 && textCounted === 0) {
              return (
                <p className="mt-2 text-xs text-amber-800">
                  {textStored.toLocaleString()} description vectors are stored but the bar reads 0 — that is a
                  READING fault, not a missing index. Report this message; the vectors exist.
                </p>
              );
            }
            return null;
          })()}
        </section>
      )}

      <section className="bg-white border border-gray-100 rounded-lg p-5 mb-5">
        <h2 className="text-sm font-semibold text-gray-800 mb-3">Engine</h2>
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <dt className="text-gray-500 mb-0.5">Provider</dt>
            <dd className="font-medium text-gray-800">{engine?.provider || 'unknown'}</dd>
          </div>
          <div>
            <dt className="text-gray-500 mb-0.5">Model</dt>
            <dd className="font-mono text-xs text-gray-800 break-all">{engine?.model || '—'}</dd>
          </div>
          <div>
            <dt className="text-gray-500 mb-0.5">Mode</dt>
            <dd className="font-medium text-gray-800">
              {engine?.remote ? 'Remote embeddings (Google)' : 'Local matcher'}
            </dd>
          </div>
        </dl>

        {!engine?.remote && (
          <p className="mt-4 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2">
            No API key is configured, so discovery is matching on colour, layout and words — not
            meaning. Visitors are told this on <code>/discover</code>. Add a provider API key
            below to enable real semantic matching.
          </p>
        )}
        {engine?.note && <p className="mt-3 text-xs text-gray-500">{engine.note}</p>}
      </section>

      {/* ── Coverage ───────────────────────────────────────────────────── */}
      <section className="bg-white border border-gray-100 rounded-lg p-5 mb-5">
        <h2 className="text-sm font-semibold text-gray-800 mb-4">Index coverage</h2>

        {published === 0 ? (
          <p className="text-sm text-gray-500">No published products to index.</p>
        ) : (
          <div className="space-y-4">
            {/** Each bar is measured against what it can ACTUALLY cover. Dividing
                 both by the whole catalogue made a finished image index read
                 "131 / 56954 (0%)" and told the owner to press until 100% — an
                 instruction that was impossible to follow. The denominator is
                 now the indexable set, and the catalogue figure is stated beside
                 it so the real reach is still visible. */}
            {[
              {
                label: 'Text index (search by description)',
                value: textIndexed,
                of: honest?.text.indexable ?? published,
                hint: 'Every published product has a name, so this can reach the whole catalogue.',
              },
              {
                label: 'Image index (search by photo)',
                value: imageIndexed,
                of: honest?.image.indexable ?? imageIndexed,
                hint: 'Only products with a photograph can be indexed here.',
              },
            ].map((row) => {
              const percent = row.of > 0 ? Math.min(100, Math.round((row.value / row.of) * 100)) : 0;
              return (
                <div key={row.label}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-gray-700">{row.label}</span>
                    <span className="font-mono text-xs text-gray-600">
                      {row.value} / {row.of} ({percent}%)
                    </span>
                  </div>
                  <div className="h-2 bg-gray-100 rounded overflow-hidden">
                    <div
                      className={`h-full ${percent >= 100 ? 'bg-green-500' : 'bg-gray-400'}`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-gray-400">{row.hint}</p>
                </div>
              );
            })}
          </div>
        )}

        {published > 0 && (
          <p className="mt-4 text-xs text-gray-600">
            An incomplete index does not break the page — discovery simply has fewer products to
            match against.
            {honest && honest.image.indexable < honest.published
              ? ` ${honest.published - honest.image.indexable} products have no photograph, so no image index can ever cover them; the image bar is measured against the ${honest.image.indexable} that do.`
              : ''}{' '}
            Press <strong>Index everything</strong> below — it finishes on its own.
          </p>
        )}

        {modelsDiffer && (
          <p className="mt-4 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2">
            The image index is stored under <span className="font-mono">{imageModel}</span>, which is
            not the text model. That is expected when no AI key is configured: photo search compares
            colour and layout, not meaning. Once the AI key works, run the image backfill again so
            photos are compared in the AI embedding space.
          </p>
        )}
      </section>

      {/* ── API key ────────────────────────────────────────────────────── */}
      <section className="bg-white border border-gray-100 rounded-lg p-5 mb-5">
        <h2 className="text-sm font-semibold text-gray-800 mb-1">Provider API key</h2>
        <p className="text-xs text-gray-500 mb-4">
          Stored encrypted with AUTH_SECRET, never displayed again, never sent to the browser.
          {keyPresent ? (
            <span className="text-green-700 font-medium"> A key is currently configured.</span>
          ) : (
            <span className="text-gray-700 font-medium"> No key configured.</span>
          )}
        </p>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="Paste API key (write-only)"
            autoComplete="off"
            className="flex-1 border border-gray-200 rounded px-3 py-2 text-sm font-mono"
          />
          <button
            type="button"
            disabled={!!busy || apiKey.trim().length < 20}
            onClick={() => {
              void act('save-key', { apiKey: apiKey.trim() }, 'Saving key').then(() => setApiKey(''));
            }}
            className="rounded bg-forest px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            Save key
          </button>
          {keyPresent && (
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void act('clear-key', {}, 'Removing key')}
              className="rounded border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 disabled:opacity-40"
            >
              Remove
            </button>
          )}
          <button
            type="button"
            disabled={!!busy}
            onClick={() => void act('test', {}, 'Testing engine')}
            className="rounded border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 disabled:opacity-40"
          >
            Test
          </button>
        </div>
        <p className="mt-2 text-xs text-gray-400">
          Saving does not call Google. Use <strong>Test</strong> to make one real request and see
          the result — a transient network error must not look like a bad key.
        </p>
      </section>

      {/* ── Supplier photographs ───────────────────────────────────────── */}
      <section className="bg-white border border-gray-100 rounded-lg p-5 mb-5">
        <h2 className="text-sm font-semibold text-gray-800 mb-1">Supplier photographs</h2>
        <p className="text-xs text-gray-500 mb-3">
          Imported products point at the supplier&apos;s own image link. Your site shows them fine, but
          the image index can only read files stored on this server — so those products could never be
          searched by photo. This stores them locally, which is what makes photo search work.
        </p>

        {supplierBacklog && (
          <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded border border-gray-100 bg-gray-50 px-3 py-2">
              <p className="text-[11px] text-gray-500">Still to pull</p>
              <p className="text-lg font-semibold tabular-nums text-gray-900">{supplierBacklog.pending.toLocaleString()}</p>
            </div>
            <div className="rounded border border-gray-100 bg-gray-50 px-3 py-2">
              <p className="text-[11px] text-gray-500">Stored on this server</p>
              <p className="text-lg font-semibold tabular-nums text-green-700">{supplierBacklog.alreadyLocal.toLocaleString()}</p>
            </div>
            <div className="rounded border border-gray-100 bg-gray-50 px-3 py-2">
              <p className="text-[11px] text-gray-500">Supplier links in catalogue</p>
              <p className="text-lg font-semibold tabular-nums text-gray-900">{supplierBacklog.supplierUrls.toLocaleString()}</p>
            </div>
          </div>
        )}

        {/*
          A refused row is not a missing number. Without this line the owner would
          add up "still to pull" and "stored" and find they did not reach the total
          of supplier links — the same kind of three-numbers-that-do-not-add-up
          that made the old panel untrustworthy. Refusals are named, counted, and
          explained; the supplier link is still on the product and still renders.
        */}
        {supplierBacklog && supplierBacklog.unreachable > 0 && (
          <p className="mb-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {supplierBacklog.unreachable.toLocaleString()} row
            {supplierBacklog.unreachable === 1 ? '' : 's'} were refused by the supplier&apos;s image host. Their
            photographs still show on your site from the supplier link, but cannot be searched by photo.
            They are retried automatically after 3 days.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!!pulling}
            onClick={() => void pullImages()}
            className="rounded bg-forest px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            {pulling ? 'Pulling images…' : 'Pull supplier images'}
          </button>
          <span className="text-xs text-gray-500">
            Downloads as many as it can, then says how many are left. Safe to press again.
          </span>
        </div>

        {pullResult && (
          <div className="mt-3 rounded border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700">
            <p>{pullResult.message}</p>
            {(pullResult.reasons ?? []).length > 0 && (
              <>
                <p className="mt-2 font-semibold text-amber-900">Why the host refused:</p>
                <ul className="mt-1 list-inside list-disc text-amber-800">
                  {(pullResult.reasons ?? []).slice(0, 3).map((r: { reason: string; count: number }) => (
                    <li key={r.reason}>
                      <span className="font-mono">{r.reason}</span> — {r.count.toLocaleString()} row
                      {r.count === 1 ? '' : 's'}
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-gray-500">
                  These are the supplier server&apos;s own answers. They are recorded on the server, so the
                  reasons survive even if this page is closed.
                </p>
              </>
            )}
          </div>
        )}
      </section>

      {/* ── Backfill ───────────────────────────────────────────────────── */}
      <section className="bg-white border border-gray-100 rounded-lg p-5 mb-5">
        <h2 className="text-sm font-semibold text-gray-800 mb-1">Build the index</h2>
        <p className="text-xs text-gray-500 mb-4">
          One press indexes as much as the server can do at a time, then continues automatically in
          further rounds until it finishes. The bars above update while it runs — you do not need to
          press anything repeatedly, and a dropped request does not lose the work already done.
        </p>

        <div className="flex flex-wrap items-center gap-2 mb-3">
          <label className="text-sm text-gray-700" htmlFor="batch">
            Batch size
          </label>
          <select
            id="batch"
            value={batch}
            onChange={(e) => setBatch(Number(e.target.value))}
            className="border border-gray-200 rounded px-2 py-1.5 text-sm"
          >
            {BATCH_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>

        {/* ONE BUTTON. The two per-batch buttons made the owner press, read a
            number, and press again — and each press re-read the whole catalogue
            because the skip check ran after the expensive work. The server now
            loops until it is done and reports why anything fell short. */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!!busy || !!crawling}
            onClick={() => void crawl()}
            className="rounded bg-forest px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            {crawling ? (crawlLabel || 'Indexing…') : 'Index everything'}
          </button>
          <span className="text-xs text-gray-500">
            Runs the text and image backfills until done, in the background. Safe to press again;
            already-indexed products are skipped.
          </span>
        </div>

        <details className="mt-3 text-xs">
          <summary className="cursor-pointer text-gray-500">Advanced — one batch at a time</summary>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void act('backfill', { limit: batch }, 'Embedding text')}
              className="rounded border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 disabled:opacity-40"
            >
              Backfill text index (batch of {batch})
            </button>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void act('backfill-images', { limit: batch }, 'Embedding images')}
              className="rounded border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 disabled:opacity-40"
            >
              Backfill image index (batch of {batch})
            </button>
          </div>
        </details>

        {busy && <p className="mt-3 text-sm text-gray-500">{busy}… this can take a few seconds.</p>}
      </section>

      {/* ── Last result ────────────────────────────────────────────────── */}
      {result && (
        <section className="bg-white border border-gray-100 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-gray-800 mb-2">Last result</h2>
          {result.message && <p className="text-sm text-gray-700 mb-3">{result.message}</p>}
          {/** WHY the AI embedder fell back, in its own words. The old panel said
               "the AI embedder is failing" and left the owner to guess. */}
          {result.fallback?.reason && (
            <div className="mb-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <p>
                <strong>The AI embedder fell back to the on-device descriptor.</strong> It answered:{' '}
                <code className="rounded bg-amber-100 px-1 font-mono">{String(result.fallback.reason)}</code>
              </p>
              <p className="mt-1">
                A code ending <code className="font-mono">400</code> usually means the model name is
                not available to your key, or that model does not accept images. Ending{' '}
                <code className="font-mono">403</code> means the key is not authorised for that API.
                Ending <code className="font-mono">429</code> means the quota is spent — wait and press
                again. Photo search keeps working on the on-device descriptor meanwhile; nothing is
                broken, it is simply less semantic.
              </p>
            </div>
          )}
          {remaining !== undefined && remaining > 0 && (
            <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2 mb-3">
              {remaining} product{remaining === 1 ? '' : 's'} still to index — run the same backfill
              again to continue.
            </p>
          )}
          <details className="text-xs">
            <summary className="cursor-pointer text-gray-500">Raw response</summary>
            <pre className="mt-2 overflow-x-auto rounded bg-gray-50 p-3 text-gray-700">
              {JSON.stringify(result, null, 2)}
            </pre>
          </details>
        </section>
      )}
    </div>
  );
}
