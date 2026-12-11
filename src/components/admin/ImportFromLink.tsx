'use client';

/**
 * IMPORT FROM A LINK — one box, one button.
 *
 * Exists because the owner's feed is 188 MB and the upload box below it takes
 * 2 MB, so the only way to load the catalogue was a terminal command. Paste the
 * link he already has (a Google Drive share link works), preview it, then press
 * import. The server downloads the file itself and runs the same import loop
 * the CLI uses.
 *
 * Why a loop of calls rather than one long request: 56,769 rows with a photo
 * each is far longer than one HTTP request should be held open. Each press
 * imports a bounded slice and reports the row it reached; pressing again
 * continues from there. The resume point lives in the database, so a closed
 * laptop or a dropped connection loses nothing.
 */
import { useState } from 'react';
import { writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';

type Preview = {
  mode: 'preview';
  rows: number;
  bytes: number;
  sampleChecked: number;
  sampleNeedsImage: number;
  permittedLinks?: number;
  resumeFrom: number;
  note: string;
};

type ImportResult = {
  mode: 'import';
  rows: number;
  processed: number;
  remaining?: number;
  done?: boolean;
  created?: number;
  updated?: number;
  refused?: number;
  imagesStored?: number;
  publish?: {
    requested: number;
    ready: number;
    blocked: number;
    reasons: Array<{ reason: string; count: number }>;
  };
  refusals?: Array<{ name: string; error: string }>;
  note: string;
};

const ENDPOINT = '/api/admin/products/import-link';

function isDrive(url: string): boolean {
  return /drive\.google\.com|docs\.google\.com/i.test(url);
}

export function ImportFromLink() {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState<null | 'preview' | 'import'>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  /**
   * How to treat a permitted supplier CDN link. 'link' is the default for this
   * panel because the files it is used for are the ones whose CDN refuses this
   * server — and a link needs no download at all.
   */
  const [images, setImages] = useState<'link' | 'download'>('link');
  /**
   * A press that finishes the job, not one slice of it.
   *
   * `post('import')` imports one slice and reports the row it reached. The
   * server keeps that resume point in the database, so calling again continues
   * — which is why an interrupted press loses nothing. But asking the owner to
   * press fifteen times for a 56,769-row file is exactly the "Exercise" he
   * refused, so the button LOOPS until the server says done, a call fails, or
   * the safety stop is reached. Every iteration is still a normal bounded
   * request; this is the caller doing the repeating.
   *
   * The different-link case is deliberate: if the URL changes mid-run the loop
   * stops rather than importing a file the owner is no longer looking at.
   */
  const MAX_RUNS = 40;

  const runImport = async () => {
    const target = url.trim();
    setBusy('import');
    setError(null);
    let last: ImportResult | null = null;
    try {
      for (let run = 0; run < MAX_RUNS; run++) {
        if (url.trim() !== target) break;
        const data: ImportResult = await writeAdmin(ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: target, mode: 'import', images }),
        });
        last = data;
        setResult(data);
        if (data.done) break;
        // Nothing imported and rows remain: another press would repeat it
        // forever. Stop and let the server's own note explain why.
        if (!data.processed) break;
      }
      if (last && !last.done) {
        setError(
          `Stopped at ${last.processed.toLocaleString()} of ${last.rows.toLocaleString()} rows. ` +
            'Press "Continue import" to carry on — nothing already imported is repeated.',
        );
      }
    } catch (e) {
      setError(e instanceof AdminWriteError ? e.error : (e as Error)?.message || 'That did not work.');
    } finally {
      setBusy(null);
    }
  };

  const post = async (mode: 'preview' | 'import') => {
    if (!url.trim()) { setError('Paste the CSV link first.'); return; }
    if (!/^https?:\/\//i.test(url.trim())) {
      setError(
        'That is a file path, not a link. This box needs an https:// address (Share → Copy link in Drive). ' +
          'To upload the file itself, use the "CSV or Excel workbook" box further down — but it only takes 2 MB.',
      );
      return;
    }
    if (mode === 'import') { await runImport(); return; }
    setBusy(mode);
    setError(null);
    try {
      const data = await writeAdmin(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), mode, images }),
      });
      setPreview(data);
      setResult(null);
    } catch (e) {
      setError(e instanceof AdminWriteError ? e.error : (e as Error)?.message || 'That did not work.');
    } finally {
      setBusy(null);
    }
  };

  const pct = result && result.rows ? Math.min(100, (result.processed / result.rows) * 100) : 0;

  return (
    <section className="border border-gray-200 rounded-lg p-4 space-y-3 bg-white">
      <div>
        <h2 className="text-sm font-semibold text-gray-800">Import a whole feed from a link</h2>
        <p className="text-xs text-gray-500 mt-1 leading-relaxed">
          For a file too big to upload. Paste the <strong>CSV&apos;s</strong> link — a Google Drive link works if the
          file is shared as <strong>“Anyone with the link”</strong> — and the server downloads and imports it itself.
          The 2 MB upload box below is not involved.
        </p>
        <p className="text-xs text-gray-500 mt-1 leading-relaxed">
          A <strong>.zip</strong> holding the CSV is accepted too, and is the right thing to share when the CSV is
          over 100 MB: it is read out of the archive and the file it used is reported. Any other zip is named with
          what it actually held, so the next step is never a guess.
        </p>
      </div>

      <fieldset className="rounded-md border border-gray-200 p-3">
        <legend className="px-1 text-xs font-medium text-gray-700">Product pictures</legend>
        <div className="mt-1 space-y-2">
          <label className="flex items-start gap-2 text-xs text-gray-700">
            <input
              type="radio"
              name="import-link-images"
              checked={images === 'link'}
              onChange={() => setImages('link')}
              className="mt-0.5"
            />
            <span>
              <strong>Show the supplier&apos;s own pictures</strong> — nothing is downloaded. Each product
              points at the supplier&apos;s CDN and the visitor&apos;s browser fetches it, which is the one
              client a hotlink-protected CDN answers. Use this when the image host refuses this server
              (HTTP 403). The row must carry <code>image_source=supplier-permissioned</code>.
            </span>
          </label>
          <label className="flex items-start gap-2 text-xs text-gray-700">
            <input
              type="radio"
              name="import-link-images"
              checked={images === 'download'}
              onChange={() => setImages('download')}
              className="mt-0.5"
            />
            <span>
              <strong>Download copies into this site</strong> — each picture is fetched and stored, so the
              site holds the file. Slower, and fails on a CDN that refuses this server.
            </span>
          </label>
        </div>
      </fieldset>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="url"
          value={url}
          onChange={(e) => { setUrl(e.target.value); setPreview(null); setResult(null); setError(null); }}
          placeholder="https://drive.google.com/file/d/…/view?usp=sharing"
          className="flex-1 border border-gray-300 rounded-md px-3 py-2 text-sm"
          aria-label="CSV link"
        />
        <button
          onClick={() => post('preview')}
          disabled={busy !== null}
          className="px-4 py-2 border border-gray-300 rounded-md text-sm disabled:opacity-50"
        >
          {busy === 'preview' ? 'Downloading…' : 'Check the link'}
        </button>
        <button
          onClick={() => post('import')}
          disabled={busy !== null || !preview}
          className="px-4 py-2 bg-gray-900 text-white rounded-md text-sm disabled:opacity-50"
          title={preview ? 'Start or continue the import' : 'Check the link first'}
        >
          {busy === 'import' ? 'Importing…' : result && !result.done ? 'Continue import' : 'Import'}
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-md p-3">
          <p className="text-xs text-red-700 leading-relaxed">{error}</p>
        </div>
      )}

      {preview && !result && (
        <div className="bg-gray-50 border border-gray-200 rounded-md p-3 space-y-1">
          <p className="text-xs text-gray-700">
            <strong>{preview.rows.toLocaleString()}</strong> rows ·{' '}
            <strong>{(preview.bytes / 1024 / 1024).toFixed(1)} MB</strong>
            {preview.resumeFrom > 0 && <> · already imported up to row <strong>{preview.resumeFrom.toLocaleString()}</strong></>}
          </p>
          {preview.permittedLinks ? (
            <p className="text-[11px] text-gray-700 leading-relaxed">
              <strong>{preview.permittedLinks.toLocaleString()}</strong> permitted supplier image link(s) in this
              file. {images === 'link'
                ? 'They will be shown from the supplier, with no downloads.'
                : 'They will be downloaded and stored — that is the slow part.'}
            </p>
          ) : (
            <p className="text-[11px] text-gray-500 leading-relaxed">
              Of the first {preview.sampleChecked} rows, {preview.sampleNeedsImage} need their image downloaded during
              the import. That is the slow part — expect a few minutes per slice.
            </p>
          )}
          <p className="text-[11px] text-gray-500 leading-relaxed">{preview.note}</p>
          {isDrive(url) && (
            <p className="text-[11px] text-gray-500">
              Drive link detected — the download URL is built from the file id yourself.
            </p>
          )}
        </div>
      )}

      {result && (
        <div className="border border-gray-200 rounded-md p-3 space-y-2">
          <div className="flex items-center justify-between text-xs text-gray-700">
            <span>
              <strong>{result.processed.toLocaleString()}</strong> of <strong>{result.rows.toLocaleString()}</strong> rows
              {result.done ? ' — finished' : ` — ${(result.remaining ?? 0).toLocaleString()} to go`}
            </span>
            <span className="text-gray-400">{pct.toFixed(0)}%</span>
          </div>
          <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
            <div className="h-full bg-gray-900 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-600">
            <span>created {result.created ?? 0}</span>
            <span>updated {result.updated ?? 0}</span>
            <span className={result.refused ? 'text-red-600' : ''}>refused {result.refused ?? 0}</span>
            <span>images {result.imagesStored ?? 0}</span>
          </div>
          <p className="text-[11px] text-gray-500 leading-relaxed">{result.note}</p>

          {/* Imported is not the same as live. Say which one this is. */}
          {result.publish && (
            <div className="pt-2 border-t border-gray-100">
              {result.publish.requested === 0 ? (
                <p className="text-[11px] text-amber-700 leading-relaxed">
                  These rows are <strong>drafts</strong> — imported, but not visible on the site. Set the
                  status column to <code>published</code> and import again to put them live.
                </p>
              ) : (
                <p className="text-[11px] text-gray-600 leading-relaxed">
                  <strong>{result.publish.ready}</strong> of {result.publish.requested} rows marked
                  “published” pass the publish gate
                  {result.publish.blocked > 0 && (
                    <> — <span className="text-red-600">{result.publish.blocked} would be refused</span>:</>
                  )}
                </p>
              )}
              {!!result.publish.reasons.length && (
                <ul className="mt-1 space-y-0.5">
                  {result.publish.reasons.slice(0, 4).map((r, i) => (
                    <li key={i} className="text-[11px] text-red-600">
                      {r.count}× {r.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {!!result.refusals?.length && (
            <div className="pt-2 border-t border-gray-100">
              <p className="text-[11px] font-medium text-gray-700 mb-1">First refusals</p>
              <ul className="space-y-0.5">
                {result.refusals.slice(0, 5).map((r, i) => (
                  <li key={i} className="text-[11px] text-red-600 truncate">
                    {r.name}: {r.error}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
