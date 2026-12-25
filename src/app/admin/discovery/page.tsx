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
const DISCOVERY_PANEL_BUILD = '2026-12-24q';

/**
 * The one sentence that describes a whole press — not the last round's output.
 *
 * The summary is built only from numbers the press itself collected (how many
 * were embedded across rounds, how many were refused by the provider, how many
 * are still waiting per the last honest coverage read), so it can never contradict
 * the bars beside it. It must never claim the index is finished when the coverage
 * read does not prove that.
 */
function buildSummary(opts: {
  stopped: 'complete' | 'unreachable' | 'nothing-left' | 'cap' | 'provider-refused' | 'runtime-error';
  embeddedAcrossRounds: number;
  throttledAcrossPress: number;
  remaining: number | null;
}): string {
  const { stopped, embeddedAcrossRounds, throttledAcrossPress, remaining } = opts;
  const state =
    remaining === null
      ? 'the coverage could not be read'
      : `${remaining.toLocaleString()} products are still waiting`;
  if (stopped === 'complete') {
    return `Done. Indexed ${embeddedAcrossRounds.toLocaleString()} products in this press — every indexable product is now covered.`;
  }
  if (stopped === 'provider-refused') {
    // THE PROVIDER REFUSED EVERY SLICE IN THIS PRESS. The honest press is one
    // that stops and says so — a press that keeps waiting for a quota window
    // that never refills burns minutes without changing anything. The schedule
    // finishes this; a press is idempotent and safe to repeat.
    const refusals =
      throttledAcrossPress > 0
        ? ` The provider refused ${throttledAcrossPress.toLocaleString()} items across the press.`
        : '';
    return embeddedAcrossRounds > 0
      ? `Indexed ${embeddedAcrossRounds.toLocaleString()} products before the provider stopped answering.${refusals} ${state[0].toUpperCase()}${state.slice(1)} — the schedule will keep working through the remainder.`
      : `This press stopped before it could index anything.${refusals} ${state[0].toUpperCase()}${state.slice(1)} — the schedule will keep working through the remainder.`;
  }
  if (stopped === 'nothing-left' || stopped === 'cap') {
    // The press ran out of rounds (or found no workable slice), but coverage says N
    // products are waiting — say exactly that, and do not claim the catalogue is
    // finished. If the quota refused items across the press, the honest reason the
    // press stopped is "the quota was still exhausted", not "there was no work".
    const refusals =
      throttledAcrossPress > 0
        ? ` The provider refused ${throttledAcrossPress.toLocaleString()} items across the press — quota refills every minute, and the press waits it out between rounds.`
        : '';
    return embeddedAcrossRounds > 0
      ? `Indexed ${embeddedAcrossRounds.toLocaleString()} products in this press. The press is done — ${state}.${refusals} Press Index now to keep going, or let the schedule finish it.`
      : `This press stopped before it could index anything.${refusals} ${state[0].toUpperCase()}${state.slice(1)}.`;
  }
  if (stopped === 'runtime-error') {
    return embeddedAcrossRounds > 0
      ? `Indexed ${embeddedAcrossRounds.toLocaleString()} products in this press before the run stopped. ${state[0].toUpperCase()}${state.slice(1)}.`
      : `The run stopped before it could index anything. ${state[0].toUpperCase()}${state.slice(1)}.`;
  }
  // Unreachable/legacy — same shape as the cap case.
  return embeddedAcrossRounds > 0
    ? `Indexed ${embeddedAcrossRounds.toLocaleString()} products in this press. The press is done — ${state}. Press Index now to keep going, or let the schedule finish it.`
    : `This press stopped before it could index anything. ${state[0].toUpperCase()}${state.slice(1)}.`;
}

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
   * The previous version stopped at the first round that indexed nothing, which
   * made the button look broken the moment Google rate-limited a slice: the run
   * was working fine, it just could not use its quota, and the owner was handed a
   * number and a "press again" instruction. This loop drives until the run is
   * genuinely finished — or until something makes finishing impossible this
   * press: the catalogue is fully indexed, the provider refuses every slice in a
   * row (quota spent — the schedule will continue), the server keeps restarting,
   * or the slice genuinely finds nothing left. Each round reports its own total
   * ("N indexed so far in this press") so the bar never freezes.
   */
  const crawl = useCallback(async () => {
    setCrawling(true);
    setError('');
    setResult(null);
    // THE PRESS MUST CROSS QUOTA WINDOWS — THAT IS THE WHOLE JOB.
    //
    // One round is 100 products, and the free tier spends 100 texts per minute, so
    // a press that gives up after a few refused rounds looks frozen while the
    // index is in fact advancing one minute at a time. The press waits out the
    // provider's own delay between rounds and is bounded only by the round cap —
    // and by a hard stop when every slice it makes has been refused, because that
    // is a stalled press, not a patient one.
    const MAX_ROUNDS = 30;
    const MAX_CONSECUTIVE_EMPTY = 3;
    // A REFUSED SLICE IS NOT PROGRESS. A press whose provider keeps refusing is
    // not working — it is spinning on a wait it cannot escape. Cap it honestly
    // rather than burning a full round-by-round pass at zero progress.
    const MAX_CONSECUTIVE_REFUSED = 5;
    let last: any = null;
    let embeddedAcrossRounds = 0;
    let throttledAcrossPress = 0;
    let cutOff = 0;
    let emptyStreak = 0;
    let refusedStreak = 0;
    let unreachableMessage = '';
    let stopped: 'complete' | 'unreachable' | 'nothing-left' | 'cap' | 'provider-refused' | 'runtime-error' = 'cap';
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
           * A 503/502/504 means the SERVER, not this request. Retrying at once
           * cannot help and actively prevents recovery, so the wait grows: 5 s,
           * then 15 s, then stop and say so plainly.
           */
          cutOff += 1;
          const waitMs = cutOff === 1 ? 5000 : 15000;
          setCrawlLabel(`Server busy — waiting ${Math.round(waitMs / 1000)}s before trying again`);
          unreachableMessage = `The server was restarted while indexing (this is a server-side restart, not a fault in your request). ${
            embeddedAcrossRounds > 0
              ? `${embeddedAcrossRounds.toLocaleString()} products were indexed and saved before that. `
              : ''
          }Waiting ${Math.round(waitMs / 1000)} seconds before the next round…`;
          setResult({ message: unreachableMessage });
          if (cutOff >= 3) {
            stopped = 'unreachable';
            unreachableMessage = `The server has restarted three times in a row. Nothing was lost — everything indexed so far is saved. Wait a few minutes, then press again. If this repeats, the server is running out of memory; tell me the latest time it happened.`;
            setResult({ message: unreachableMessage });
            break;
          }
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        cutOff = 0;
        last = data;
        const moved = (data?.text?.embedded ?? 0) + (data?.image?.embedded ?? 0);
        const throttled = (data?.text?.throttled ?? 0) + (data?.image?.throttled ?? 0);
        embeddedAcrossRounds += moved;
        throttledAcrossPress += throttled;
        /**
         * SHOW THE RUNNING TOTAL, not just the round number: the round counter
         * proves the button is alive but says nothing about whether the index is
         * moving, and during a long press the status endpoint is often too busy to
         * answer, so the bars legitimately lag.
         */
        setCrawlLabel(
          `Indexing… round ${round} · ${embeddedAcrossRounds.toLocaleString()} indexed so far`,
        );
        if (data?.complete) {
          stopped = 'complete';
          break;
        }
        if (moved > 0) {
          emptyStreak = 0;
          refusedStreak = 0;
          // Keep the bars moving while the press is still running. `quiet` so a
          // status read that is itself cut off cannot paint an error over a run
          // that is making progress.
          void load({ quiet: true });
          continue;
        }
        if (throttled > 0) {
          /**
           * THE PROVIDER REFUSED THE SLICE — USUALLY NOT A REASON TO STOP THE PRESS.
           *
           * The quota refills every minute; its own delay ("Google asks for 47s")
           * is the only honest way to wait for it. The old code waited a flat 4 s
           * and gave up after 10 refused rounds, which is how a press looked
           * frozen after one successful 100-row batch. Wait the named delay (floor
           * one minute, because the window is one minute) and keep going.
           *
           * BUT ONLY UNTIL THE PRESS IS GENUINELY STALLED. A press in which every
           * slice has been refused for 5 rounds is not advancing — it is spinning.
           * Stop it there with an honest sentence rather than running to the round
           * cap and reporting the same "nothing indexed" verdict after 30 minutes.
           */
          emptyStreak = 0;
          refusedStreak += 1;
          if (refusedStreak >= MAX_CONSECUTIVE_REFUSED) {
            // The final summary in `finally` reports the honest verdict.
            stopped = 'provider-refused';
            break;
          }
          const retryAfterMs =
            typeof data?.retryAfterMs === 'number' && Number.isFinite(data.retryAfterMs) && data.retryAfterMs > 0
              ? data.retryAfterMs
              : 60_000;
          const waitMs = Math.min(Math.max(retryAfterMs + 1_500, 60_000), 180_000);
          const secs = Math.round(waitMs / 1000);
          setCrawlLabel(
            `Indexing… round ${round} · quota exhausted — retrying in ${secs}s (${embeddedAcrossRounds.toLocaleString()} indexed this press)`,
          );
          setResult({
            ...(data ?? {}),
            message: `The provider's quota is exhausted for this minute — waiting ${secs}s — then indexing continues. ${
              embeddedAcrossRounds > 0
                ? `${embeddedAcrossRounds.toLocaleString()} products indexed so far in this press.`
                : 'Nothing indexed yet in this press.'
            }`,
          });
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        // A slice found nothing to do AND nothing was refused: it examined a
        // window with no missing rows. Give it a couple of chances — the cursor
        // advances past the window — then stop honestly rather than spin.
        emptyStreak += 1;
        if (emptyStreak >= MAX_CONSECUTIVE_EMPTY) {
          stopped = 'nothing-left';
          break;
        }
        await new Promise((r) => setTimeout(r, 1000));
        void load({ quiet: true });
      }
    } catch (e) {
      stopped = 'runtime-error';
      setError((e as Error)?.message || 'The indexing run failed.');
    } finally {
      setCrawling(false);
      setCrawlLabel('');
      // THE MESSAGE IS ABOUT THE PRESS, not about the last round.
      //
      // The previous version displayed the last round's own sentence, which is how
      // "100 products indexed in this press" ended up beside "Nothing indexed this
      // pass: the AI provider refused 100 items on quota" — two statements about
      // different rounds presented as one result. The summary is built from what
      // the press itself did.
      if (stopped === 'unreachable' && unreachableMessage) {
        setResult({ ...(last ?? {}), message: unreachableMessage });
      } else {
        const remaining =
          typeof last?.coverage?.text?.indexable === 'number' && typeof last?.coverage?.text?.indexed === 'number'
            ? Math.max(0, last.coverage.text.indexable - last.coverage.text.indexed)
            : null;
        const summary = buildSummary({
          stopped,
          embeddedAcrossRounds,
          throttledAcrossPress,
          remaining,
        });
        setResult({ ...(last ?? {}), message: summary });
      }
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

  if (loading) return <p className="text-gray-400 text-sm">Loading discovery status…</p>;

  return (
    <div className="max-w-3xl">
      <h1 className="text-xl font-semibold text-gray-800 mb-1">Discovery</h1>
      <p className="text-sm text-gray-500 mb-6">
        Powers the photo and description search on{' '}
        <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">/discover</code>. One click indexes
        everything that can be indexed — the schedule finishes any remainder on its own.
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
            {/* The stale-model line: rows carrying image vectors under a model
                the current query cannot read (a previous AI run, or the local
                shape-and-colour fallback written while the provider was
                refusing). Counting them as indexed is the "185 of 185" bug
                that made this panel claim a finished photo index beside a
                photo search that returned nothing. */}
            {(cov.imageVectorsStale ?? 0) > 0 && (
              <p className="mt-1 text-[11px] text-amber-800">
                {(cov.imageVectorsStale as number).toLocaleString()} product{(cov.imageVectorsStale as number) === 1 ? '' : 's'} carry image vectors under a different model than this server reads — they cannot be served by the AI query and are shown here instead of as indexed.
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 border-t pt-4 text-sm">
          <button type="button" className="underline" disabled={checking} onClick={()=>void auditFashion()}>
            {checking?'Checking fashion catalogue…':'Check fashion and 3D coverage'}
          </button>
          <p role="status" className="mt-2">{report}</p>
          <p className="text-xs text-gray-500">Style studies use templates. Fitted file counts require a body and an item file. Each complete look needs all its pieces.</p>
        </div>
        {/* One button. One press drives the index until it is complete — or
            until the provider refuses the work, which it reports honestly. */}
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
            One press drives the index until it is done. The schedule also finishes
            any remainder on its own.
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
