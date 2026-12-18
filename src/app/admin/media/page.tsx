'use client';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { useToast } from '@/components/admin/ToastProvider';
import { useState, useEffect, useRef } from 'react';
import { MAX_MEDIA_UPLOAD_BATCH, uploadMediaFiles, type MediaUploadFailure, type MediaUploadProgress } from '@/lib/admin-media-upload';

export default function AdminMedia() {
  const [media, setMedia] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const uploadInProgress = useRef(false);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<MediaUploadProgress | null>(null);
  const [uploadFailures, setUploadFailures] = useState<MediaUploadFailure[]>([]);
  const [batchError, setBatchError] = useState('');
  // 2026-11-22 — "which of these files is still used?" The API answers it;
  // this page shows it and offers a PREVIEW-then-delete sweep. Deleting the
  // whole unused set without showing what goes is not a thing this panel does.
  const [onlyUnused, setOnlyUnused] = useState(false);
  const [showSweep, setShowSweep] = useState(false);
  const [sweeping, setSweeping] = useState(false);

  const fetchMedia = async (checkStatus = false) => {
    const res = await adminFetch('/api/admin/media');
    if (checkStatus && !res.ok) throw new Error('Could not load the media library');
    const data = await res.json();
    setMedia(data.media || []);
    setLoading(false);
  };

  useEffect(() => {
    const run = async () => {
      try { await fetchMedia(); } catch { setLoading(false); }
    };
    void run();
  }, []);

  // Step 4: quiet auto-dismissing success; persistent-until-dismissed failure.
  const { success: showSuccess, error: showToastError } = useToast();

  const uploadFiles = async (files: File[]) => {
    if (!files.length || uploadInProgress.current) return;
    if (files.length > MAX_MEDIA_UPLOAD_BATCH) {
      setBatchError(`Select at most ${MAX_MEDIA_UPLOAD_BATCH} images per batch. You selected ${files.length}; none were uploaded.`);
      return;
    }
    setBatchError('');
    uploadInProgress.current = true;
    setUploading(true);
    setUploadFailures([]);
    try {
      const result = await uploadMediaFiles(files, setUploadProgress);
      setUploadFailures(result.failures);
      if (result.failures.length) {
        showToastError(`${result.uploaded} uploaded; ${result.failures.length} failed. See details below.`);
      } else {
        showSuccess(`${result.uploaded} file${result.uploaded === 1 ? '' : 's'} uploaded`);
      }
      try {
        // Also refresh after uncertain network failures: a file may have been saved.
        await fetchMedia(true);
      } catch {
        showToastError('The media library could not refresh. Reload the page to check the upload results.');
      }
    } finally {
      uploadInProgress.current = false;
      setUploading(false);
      setUploadProgress(null);
    }
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.currentTarget.files || []);
    // Allow selecting the same file again after a failure.
    e.currentTarget.value = '';
    void uploadFiles(files);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (!uploadInProgress.current) void uploadFiles(Array.from(e.dataTransfer.files));
  };

  const handleDelete = async (m: any) => {
    const promptMsg = m.in_use
      ? `This image is currently used ${m.used_count} time(s) on the site. Deleting it may break images. Delete anyway?`
      : 'Delete this file?';
    if (!confirm(promptMsg)) return;
    try {
      await writeAdmin('/api/admin/media', { method: 'DELETE', body: JSON.stringify({ id: m.id, force: Boolean(m.in_use) }) });
      showSuccess('File deleted');
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Delete failed');
      showToastError(`${msg} — the file was not removed`);
    }
    fetchMedia();
  };

  const copyUrl = (url: string) => {
    navigator.clipboard.writeText(url);
    showSuccess('URL copied');
  };

  const unused = media.filter((m) => !m.in_use);

  const sweepUnused = async () => {
    setSweeping(true);
    let removed = 0;
    let failed = 0;
    for (const m of unused) {
      try {
        await writeAdmin('/api/admin/media', { method: 'DELETE', body: JSON.stringify({ id: m.id }) });
        removed += 1;
      } catch {
        failed += 1;
      }
    }
    setSweeping(false);
    setShowSweep(false);
    if (failed) showToastError(`${removed} file(s) deleted, ${failed} could not be removed`);
    else showSuccess(`${removed} unused file(s) deleted`);
    fetchMedia();
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-semibold text-gray-800">Media Library</h1>
          <p className="text-sm text-gray-400">
            {media.length} file{media.length === 1 ? '' : 's'}
            {media.length > 0 ? ` · ${unused.length} not used anywhere` : ''}
          </p>
          {/* TASK 9: the whole-catalogue provenance view. A spreadsheet sorts by
              UNVERIFIED; this page only ever shows the media library. */}
          <a
            href="/api/admin/image-provenance?download=1"
            download="image-provenance.csv"
            className="mt-2 inline-flex text-xs font-medium text-accent underline decoration-line underline-offset-4 hover:decoration-accent"
          >
            Download image provenance + alt text (CSV)
          </a>
        </div>
        <div className="flex items-center gap-3">
          {media.length > 0 && (
            <label className="flex items-center gap-2 text-sm text-gray-600">
              <input type="checkbox" checked={onlyUnused} onChange={(e) => setOnlyUnused(e.target.checked)} />
              Unused only
            </label>
          )}
          {unused.length > 0 && (
            <button
              type="button"
              onClick={() => setShowSweep((v) => !v)}
              className="px-3 py-2 border border-red-200 text-red-600 text-sm rounded-md hover:border-red-400"
            >
              Review unused ({unused.length})
            </button>
          )}
          <label className={`px-4 py-2 bg-accent text-white text-sm rounded-md focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 ${uploading ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-accent-light'}`}>
            {uploading ? 'Uploading…' : 'Choose images'}
            <input type="file" accept="image/*" multiple disabled={uploading} onChange={handleUpload} aria-describedby="media-upload-instructions" className="sr-only" />
          </label>
        </div>
      </div>

      <div
        onDragEnter={(e) => {
          e.preventDefault();
          if (!Array.from(e.dataTransfer.types).includes('Files')) return;
          dragDepth.current += 1;
          if (!uploadInProgress.current) setDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = uploadInProgress.current ? 'none' : 'copy';
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setDragging(false);
        }}
        onDrop={handleDrop}
        className={`mb-6 rounded-lg border-2 border-dashed p-5 text-center transition-colors ${dragging ? 'border-accent bg-accent/10' : 'border-gray-300 bg-gray-50'}`}
      >
        <p className="text-sm font-medium text-gray-700">Drag and drop images here</p>
        <p id="media-upload-instructions" className="mt-1 text-xs text-gray-500">Or use Choose images to select up to {MAX_MEDIA_UPLOAD_BATCH} files per batch. Large batches may pause for the upload limit; keep this page open until finished.</p>
        {uploadProgress && (
          <p role="status" aria-live="polite" className="mt-3 text-sm text-gray-700">
            {uploadProgress.waiting
              ? `Upload limit reached. Waiting before continuing (${uploadProgress.completed} of ${uploadProgress.total} processed).`
              : `${uploadProgress.completed} of ${uploadProgress.total} processed${uploadProgress.completed < uploadProgress.total ? ` · Uploading: ${uploadProgress.current}` : ''}`}
          </p>
        )}
      </div>

      {batchError && <p role="alert" className="mb-6 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{batchError}</p>}

      {uploadFailures.length > 0 && (
        <div role="alert" className="mb-6 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <p className="font-medium">These files could not be uploaded:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {uploadFailures.map((failure, index) => <li key={`${failure.name}-${index}`}>{failure.name}: {failure.message}</li>)}
          </ul>
          <p className="mt-2">Check the library before retrying any file with an uncertain result; select only files you still need.</p>
        </div>
      )}

      {showSweep && unused.length > 0 && (
        <div className="mb-6 rounded-lg border border-red-200 bg-red-50 p-3">
          <p className="text-sm text-red-800">
            These {unused.length} file{unused.length === 1 ? '' : 's'} are not referenced by any category,
            product, collection, article, brand or hero slide. They are shown below in red — check them
            before you delete, because a URL pasted somewhere this panel does not track would break.
          </p>
          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              onClick={sweepUnused}
              disabled={sweeping}
              className="px-3 py-1.5 bg-red-600 text-white text-sm rounded-md disabled:opacity-50"
            >
              {sweeping ? 'Deleting…' : `Delete all ${unused.length} unused files`}
            </button>
            <button type="button" onClick={() => setShowSweep(false)} className="text-sm text-gray-600 hover:underline">
              Not now
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => <div key={i} className="aspect-square skeleton rounded-lg" />)}
        </div>
      ) : media.length === 0 ? (
        <div className="text-center py-20 text-gray-400">
          <p>No media files yet</p>
          <p className="text-sm mt-1">Upload images to use in products and articles</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
          {(onlyUnused ? unused : media).map(m => (
            <div
              key={m.id}
              className={`group relative border rounded-lg overflow-hidden ${m.in_use ? 'border-gray-100' : 'border-red-200'}`}
            >
              <div className="aspect-square bg-gray-50">
                <img src={m.url} alt={m.alt_text || m.original_name} className="w-full h-full object-cover" />
              </div>
              <div className="p-2">
                <p className="text-xs text-gray-600 truncate">{m.original_name}</p>
                <p className="text-[10px] text-gray-500">
                  {m.width && m.height ? `${m.width}×${m.height} · ` : ''}{(m.file_size / 1024).toFixed(0)} KB ·{' '}
                  <span className={m.in_use ? 'text-green-700' : 'text-red-600'}>
                    {m.in_use ? `used ×${m.used_count}` : 'unused'}
                  </span>
                </p>
              </div>
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                <button onClick={() => copyUrl(m.url)} className="px-2 py-1 bg-white text-xs rounded">Copy URL</button>
                <button onClick={() => handleDelete(m)} className="px-2 py-1 bg-red-500 text-white text-xs rounded">Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
