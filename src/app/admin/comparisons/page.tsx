'use client';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { useToast } from '@/components/admin/ToastProvider';
import { useState, useEffect } from 'react';
import Link from 'next/link';

export default function AdminComparisons() {
  const [comparisons, setComparisons] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState({ title: '', description: '', status: 'draft' });
  const { success: showSuccess, error: showToastError } = useToast();

  const loadComparisons = () => {
    adminFetch('/api/admin/comparisons')
      .then(async (r) => {
        if (!r.ok) throw new Error('Unable to load comparisons');
        return r.json();
      })
      .then((d) => {
        setComparisons(d.comparisons || []);
        setLoading(false);
      })
      .catch(() => {
        setLoadError('Could not load comparisons.');
        setLoading(false);
      });
  };

  useEffect(() => {
    loadComparisons();
  }, []);

  const handleCreate = async () => {
    if (!draft.title.trim()) {
      showToastError('Comparison title is required.');
      return;
    }
    try {
      await writeAdmin('/api/admin/comparisons', {
        method: 'POST',
        body: JSON.stringify(draft),
      });
      showSuccess('Comparison created');
      setCreating(false);
      setDraft({ title: '', description: '', status: 'draft' });
      loadComparisons();
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Create failed');
      showToastError(msg);
    }
  };

  const handleToggleStatus = async (c: any) => {
    const nextStatus = c.status === 'published' ? 'draft' : 'published';
    try {
      await writeAdmin(`/api/admin/comparisons/${c.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: c.title,
          slug: c.slug,
          description: c.description || '',
          product_ids: Array.isArray(c.product_ids) ? c.product_ids : [],
          comparison_fields: Array.isArray(c.comparison_fields) ? c.comparison_fields : [],
          status: nextStatus,
          seo_title: c.seo_title || '',
          seo_description: c.seo_description || '',
        }),
      });
      setComparisons((prev) => prev.map((row) => (row.id === c.id ? { ...row, status: nextStatus } : row)));
      showSuccess(nextStatus === 'published' ? 'Comparison published' : 'Comparison moved to draft');
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Update failed');
      showToastError(msg);
    }
  };

  const handleDelete = async (c: any) => {
    if (!confirm(`Delete comparison "${c.title}"?`)) return;
    try {
      await writeAdmin(`/api/admin/comparisons/${c.id}`, { method: 'DELETE' });
      setComparisons((prev) => prev.filter((row) => row.id !== c.id));
      showSuccess('Comparison deleted');
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Delete failed');
      showToastError(msg);
    }
  };

  const filtered = comparisons.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return String(c.title || '').toLowerCase().includes(q) || String(c.slug || '').toLowerCase().includes(q);
  });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-xl font-semibold text-gray-800">Comparisons</h1>
        <div className="flex items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter comparisons..."
            className="px-3 py-2 border border-gray-200 rounded-md text-sm bg-white"
          />
          <button
            onClick={() => setCreating(true)}
            className="px-4 py-2 bg-accent text-white text-sm rounded-md hover:bg-accent-light transition-colors"
          >
            New Comparison
          </button>
        </div>
      </div>

      {creating && (
        <div className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md space-y-4">
            <h2 className="text-base font-semibold text-gray-800">New Comparison</h2>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Title</label>
              <input
                type="text"
                value={draft.title}
                onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                placeholder="e.g. Dyson Supersonic vs Airwrap"
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Summary</label>
              <textarea
                rows={2}
                value={draft.description}
                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Status</label>
              <select
                value={draft.status}
                onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm bg-white"
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setCreating(false)} className="px-4 py-2 text-sm text-gray-500">Cancel</button>
              <button onClick={handleCreate} className="px-4 py-2 bg-accent text-white text-sm rounded-md">Create</button>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white border border-gray-100 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              <th className="p-3 text-left text-xs font-medium text-gray-500">Title</th>
              <th className="p-3 text-left text-xs font-medium text-gray-500 hidden sm:table-cell">Products</th>
              <th className="p-3 text-left text-xs font-medium text-gray-500 hidden md:table-cell">Status</th>
              <th className="p-3 text-right text-xs font-medium text-gray-500">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? <tr><td colSpan={4} className="p-8 text-center text-gray-500">Loading...</td></tr> :
            loadError ? <tr><td colSpan={4} className="p-8 text-center text-red-600">{loadError}</td></tr> :
            filtered.length === 0 ? <tr><td colSpan={4} className="p-8 text-center text-gray-500">No comparisons found.</td></tr> :
            filtered.map(c => (
              <tr key={c.id} className="border-b border-gray-50 hover:bg-gray-50">
                <td className="p-3 font-medium text-gray-800">{c.title}</td>
                <td className="p-3 text-gray-500 hidden sm:table-cell">{Array.isArray(c.product_ids) ? c.product_ids.length : 0}</td>
                <td className="p-3 hidden md:table-cell">
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(c)}
                    className={`text-xs px-2 py-0.5 rounded-full ${c.status === 'published' ? 'bg-green-50 text-green-700' : 'bg-yellow-50 text-yellow-700'}`}
                  >
                    {c.status}
                  </button>
                </td>
                <td className="p-3 text-right space-x-3">
                  {c.status === 'published' && (
                    <Link href={`/compare/${c.slug}`} target="_blank" className="text-xs text-gray-500 hover:text-accent">View</Link>
                  )}
                  <button type="button" onClick={() => handleDelete(c)} className="text-xs text-red-500 hover:text-red-700">Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
