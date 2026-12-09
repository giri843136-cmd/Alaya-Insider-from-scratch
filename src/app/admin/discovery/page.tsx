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

export default function AdminDiscovery() {
  const [status, setStatus] = useState<Status | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string>('');
  const [result, setResult] = useState<Result>(null);
  const [error, setError] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [batch, setBatch] = useState(40);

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
  const load = useCallback(async (): Promise<void> => {
    try {
      const res = await adminFetch('/api/admin/discovery');
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || `Status request failed (${res.status}).`);
      } else {
        setStatus(data);
        setError('');
      }
    } catch (e) {
      setError((e as Error).message || 'Could not reach the discovery API.');
    } finally {
      // Always reached, success or failure: a failed fetch must replace the
      // spinner with an error, never leave the page looking like it is loading.
      setLoading(false);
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

  const engine = status?.engine;
  const cov = status?.coverage || {};
  const published = cov.published ?? 0;
  const textIndexed = cov.indexed ?? 0;
  const imageIndexed = cov.imagesIndexed ?? 0;
  // The image index is keyed by the IMAGE embedder's model, which differs from
  // the text one. When these disagree the photo search is comparing against an
  // index built by a different model, which is worth saying out loud.
  const imageModel = cov.imageIndexModel;
  const modelsDiffer = cov.imageIndexMatchesEngine === false && imageIndexed > 0;
  const keyPresent = status?.key?.configured === true;

  const pct = (n: number) => (published > 0 ? Math.min(100, Math.round((n / published) * 100)) : 0);

  /** "Run again" until remaining is 0 — stated as the normal workflow, not a failure. */
  const remaining: number | undefined =
    typeof result?.remaining === 'number' ? (result.remaining as number) : undefined;

  if (loading) return <p className="text-gray-400 text-sm">Loading discovery status…</p>;

  return (
    <div className="max-w-4xl">
      <h1 className="text-xl font-semibold text-gray-800 mb-1">Discovery</h1>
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
            {[
              { label: 'Text index (search by description)', value: textIndexed },
              { label: 'Image index (search by photo)', value: imageIndexed },
            ].map((row) => (
              <div key={row.label}>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-gray-700">{row.label}</span>
                  <span className="font-mono text-xs text-gray-600">
                    {row.value} / {published} ({pct(row.value)}%)
                  </span>
                </div>
                <div className="h-2 bg-gray-100 rounded overflow-hidden">
                  <div
                    className={`h-full ${row.value >= published ? 'bg-green-500' : 'bg-gray-400'}`}
                    style={{ width: `${pct(row.value)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {published > 0 && (textIndexed < published || imageIndexed < published) && (
          <p className="mt-4 text-xs text-gray-600">
            An incomplete index does not break the page — discovery simply has fewer products to
            match against. Backfill below until both bars read 100%.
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

      {/* ── Backfill ───────────────────────────────────────────────────── */}
      <section className="bg-white border border-gray-100 rounded-lg p-5 mb-5">
        <h2 className="text-sm font-semibold text-gray-800 mb-1">Build the index</h2>
        <p className="text-xs text-gray-500 mb-4">
          Runs in batches so no single request times out. Repeat until both bars above read 100%.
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

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!!busy}
            onClick={() => void act('backfill', { limit: batch }, 'Embedding text')}
            className="rounded bg-forest px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            Backfill text index
          </button>
          <button
            type="button"
            disabled={!!busy}
            onClick={() => void act('backfill-images', { limit: batch }, 'Embedding images')}
            className="rounded bg-forest px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            Backfill image index
          </button>
        </div>

        {busy && <p className="mt-3 text-sm text-gray-500">{busy}… this can take a few seconds.</p>}
      </section>

      {/* ── Last result ────────────────────────────────────────────────── */}
      {result && (
        <section className="bg-white border border-gray-100 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-gray-800 mb-2">Last result</h2>
          {result.message && <p className="text-sm text-gray-700 mb-3">{result.message}</p>}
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
