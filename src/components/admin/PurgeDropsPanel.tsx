'use client';
/**
 * DELETE THE DROPPED PRODUCTS — permanently, images included (owner, 2026-12-04).
 *
 * The owner reviews the curation CSV and says "delete products permanently which
 * are in drop decision including images". A permanent delete is the one action
 * in this panel that cannot be undone, so the shape of this screen is deliberate:
 *
 *   1. the list comes from HIS file — the `drop` rows of the CSV he generated,
 *      not from a rule re-run behind his back;
 *   2. the counts are shown before the button — products, how many are still
 *      published, how many image files, how much disk, how many photos are
 *      shared with a surviving product and therefore KEPT;
 *   3. the confirmation is a typed phrase with the exact number in it, and the
 *      button stays disabled until it matches;
 *   4. it deletes in chunks and reports after each one, so a failure never
 *      leaves the owner guessing which half went.
 */
import { useCallback, useMemo, useState } from 'react';
import { writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { dropSlugsFromCsv } from '@/lib/drop-list';

type Preview = {
  ids: string[];
  slugs: string[];
  found: number;
  missing: string[];
  published: number;
  mediaFiles: number;
  mediaBytes: number;
  sharedFiles: number;
};

const CHUNK = 150;

export default function PurgeDropsPanel() {
  const [drop, setDrop] = useState<string[]>([]);
  const [fileNote, setFileNote] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ products: number; images: number } | null>(null);

  const onFile = async (file: File | null) => {
    if (!file) return;
    setDone(null);
    setPreview(null);
    setConfirm('');
    const parsed = dropSlugsFromCsv(await file.text());
    setDrop(parsed.drop);
    if (parsed.drop.length === 0) {
      setError(parsed.error || 'This file has no rows marked drop, so there is nothing to delete.');
    } else {
      setError(null);
    }
    setFileNote(
      `${file.name}: ${parsed.rows} rows read · ${parsed.drop.length} to delete · ${parsed.keep} kept`,
    );
  };

  const loadPreview = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const data = (await writeAdmin('/api/admin/products/purge/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slugs: drop }),
      })) as Preview;
      setPreview(data);
    } catch (e: any) {
      setError(e instanceof AdminWriteError ? e.message : String(e?.message || 'the preview failed'));
    } finally {
      setBusy(false);
    }
  }, [drop]);

  const phrase = preview ? `DELETE ${preview.found}` : '';
  const armed = Boolean(preview && preview.found > 0 && confirm.trim() === phrase);

  const remove = async () => {
    if (!preview || !armed) return;
    setBusy(true);
    setError(null);
    let products = 0;
    let images = 0;
    try {
      for (let i = 0; i < preview.ids.length; i += CHUNK) {
        const ids = preview.ids.slice(i, i + CHUNK);
        const report = (await writeAdmin('/api/admin/products/purge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids, acknowledging_unrecoverable: true }),
        })) as { purged: string[]; mediaRemoved: string[] };
        products += report.purged.length;
        images += report.mediaRemoved.length;
      }
      setDone({ products, images });
      toastDone(products, images);
    } catch (e: any) {
      // Say what DID happen: a chunk failure is not a silent half-delete.
      setDone({ products, images });
      setError(
        `${e instanceof AdminWriteError ? e.message : String(e?.message || 'the delete failed')} — ${products} product(s) and ${images} image(s) were deleted before this point.`,
      );
    } finally {
      setBusy(false);
    }
  };

  const toastDone = (products: number, images: number) => {
    setFileNote(`Deleted ${products} product(s) and ${images} image file(s).`);
  };

  const mb = useMemo(() => (preview ? (preview.mediaBytes / 1048576).toFixed(1) : '0'), [preview]);

  return (
    <section className="border border-red-200 rounded-md p-4 bg-white">
      <h2 className="text-sm font-semibold text-gray-700">Delete the dropped products</h2>
      <p className="text-[11px] text-gray-500 mt-1">
        Reads the <code>drop</code> rows of a curation CSV and deletes them permanently — the product, its clicks and
        its photos. Photos shared with a kept product are kept. This cannot be undone; the offsite backup is the only
        way back, and only to its own date.
      </p>

      <div className="flex flex-wrap items-center gap-2 mt-3">
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => onFile(e.target.files?.[0] ?? null)}
          className="text-[12px]"
          aria-label="Curation CSV"
        />
        <button
          type="button"
          onClick={loadPreview}
          disabled={busy || !drop.length}
          className="px-4 py-2 border border-gray-200 text-gray-700 text-sm rounded-md disabled:opacity-50"
        >
          Preview delete
        </button>
      </div>

      {fileNote && <p className="text-[12px] text-gray-600 mt-2">{fileNote}</p>}

      {preview && (
        <div className="mt-3 text-[12px] space-y-1 border-t border-gray-100 pt-3">
          <p className="text-gray-800">
            <strong>{preview.found}</strong> product(s) will be deleted permanently
            {preview.published > 0 ? ` — ${preview.published} of them is still PUBLISHED and will vanish from the shop` : ''}.
          </p>
          <p className="text-gray-600">
            <strong>{preview.mediaFiles}</strong> image file(s), {mb} MB, removed with them.
            {preview.sharedFiles > 0 ? ` ${preview.sharedFiles} photo(s) are shared with a kept product and stay.` : ''}
          </p>
          {preview.missing.length > 0 && (
            <p className="text-amber-600">
              {preview.missing.length} slug(s) in the file no longer exist and are skipped.
            </p>
          )}
          <label className="block mt-2 text-gray-700">
            Type <strong>{phrase}</strong> to arm the button
            <input
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="mt-1 w-48 border border-gray-200 rounded-md px-3 py-2 text-sm block"
              aria-label="Type the confirmation phrase"
            />
          </label>
          <button
            type="button"
            onClick={remove}
            disabled={!armed || busy}
            className="mt-2 px-4 py-2 bg-red-600 text-white text-sm rounded-md disabled:opacity-40"
          >
            {busy ? 'Deleting…' : 'Delete permanently'}
          </button>
        </div>
      )}

      {done && (
        <p className="text-[12px] text-gray-700 mt-2">
          Deleted <strong>{done.products}</strong> product(s) and <strong>{done.images}</strong> image file(s).
        </p>
      )}
      {error && <p className="text-[12px] text-red-600 mt-2">{error}</p>}
    </section>
  );
}
