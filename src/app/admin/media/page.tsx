'use client';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { useToast } from '@/components/admin/ToastProvider';
import { useState, useEffect } from 'react';

export default function AdminMedia() {
  const [media, setMedia] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const fetchMedia = async () => {
    const res = await adminFetch('/api/admin/media');
    const data = await res.json();
    setMedia(data.media || []);
    setLoading(false);
  };

  useEffect(() => {
    const run = async () => { await fetchMedia(); };
    void run();
  }, []);

  // Step 4: quiet auto-dismissing success; persistent-until-dismissed failure.
  const { success: showSuccess, error: showToastError } = useToast();

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const fd = new FormData();
    fd.append('file', file);
    try {
      await writeAdmin('/api/admin/upload', { method: 'POST', body: fd });
      showSuccess('File uploaded');
      fetchMedia();
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Upload failed');
      showToastError(msg);
    }
    setUploading(false);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this file?')) return;
    try {
      await writeAdmin('/api/admin/media', { method: 'DELETE', body: JSON.stringify({ id }) });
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

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-gray-800">Media Library</h1>
        <label className="px-4 py-2 bg-accent text-white text-sm rounded-md cursor-pointer hover:bg-accent-light">
          {uploading ? 'Uploading...' : 'Upload'}
          <input type="file" accept="image/*" onChange={handleUpload} className="hidden" />
        </label>
      </div>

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
          {media.map(m => (
            <div key={m.id} className="group relative border border-gray-100 rounded-lg overflow-hidden">
              <div className="aspect-square bg-gray-50">
                <img src={m.url} alt={m.alt_text || m.original_name} className="w-full h-full object-cover" />
              </div>
              <div className="p-2">
                <p className="text-xs text-gray-600 truncate">{m.original_name}</p>
                <p className="text-[10px] text-gray-400">{(m.file_size / 1024).toFixed(0)} KB</p>
              </div>
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                <button onClick={() => copyUrl(m.url)} className="px-2 py-1 bg-white text-xs rounded">Copy URL</button>
                <button onClick={() => handleDelete(m.id)} className="px-2 py-1 bg-red-500 text-white text-xs rounded">Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
