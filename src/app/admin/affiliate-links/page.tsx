'use client';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { useToast } from '@/components/admin/ToastProvider';
import { useState, useEffect } from 'react';

export default function AdminAffiliateLinks() {
  const [links, setLinks] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'broken'>('all');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({
    slug: '',
    destination_url: '',
    destination_type: 'global',
    marketplace: '',
    affiliate_network: '',
  });
  const { success: showSuccess, error: showToastError } = useToast();

  const loadLinks = () => {
    adminFetch('/api/admin/affiliate-links')
      .then(async (r) => {
        if (!r.ok) throw new Error('Unable to load affiliate links');
        return r.json();
      })
      .then((d) => {
        setLinks(d.links || []);
        setLoading(false);
      })
      .catch(() => {
        setLoadError('Could not load affiliate links.');
        setLoading(false);
      });
  };

  useEffect(() => {
    loadLinks();
  }, []);

  const isUrlValid = (url: string) => /^https?:\/\/[^/]+/i.test(String(url || '').trim());

  const handleToggleActive = async (link: any) => {
    const next = !link.is_active;
    try {
      await writeAdmin(`/api/admin/affiliate-links/${link.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: next }),
      });
      setLinks((prev) => prev.map((l) => (l.id === link.id ? { ...l, is_active: next ? 1 : 0 } : l)));
      showSuccess(next ? 'Link activated' : 'Link paused');
    } catch (e: any) {
      showToastError(e instanceof AdminWriteError ? e.error : (e?.message || 'Update failed'));
    }
  };

  const handleDelete = async (link: any) => {
    if (!confirm(`Delete /go/${link.slug}?`)) return;
    try {
      await writeAdmin(`/api/admin/affiliate-links/${link.id}`, { method: 'DELETE' });
      setLinks((prev) => prev.filter((l) => l.id !== link.id));
      showSuccess('Link deleted');
    } catch (e: any) {
      showToastError(e instanceof AdminWriteError ? e.error : (e?.message || 'Delete failed'));
    }
  };

  const handleCreate = async () => {
    try {
      await writeAdmin('/api/admin/affiliate-links', {
        method: 'POST',
        body: JSON.stringify({ ...draft, is_active: true }),
      });
      showSuccess('Affiliate link added');
      setAdding(false);
      setDraft({ slug: '', destination_url: '', destination_type: 'global', marketplace: '', affiliate_network: '' });
      loadLinks();
    } catch (e: any) {
      showToastError(e instanceof AdminWriteError ? e.error : (e?.message || 'Could not add link'));
    }
  };

  const filtered = links.filter((l) => {
    const valid = isUrlValid(l.destination_url);
    if (statusFilter === 'active' && !l.is_active) return false;
    if (statusFilter === 'inactive' && l.is_active) return false;
    if (statusFilter === 'broken' && valid) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      String(l.product_name || '').toLowerCase().includes(q) ||
      String(l.slug || '').toLowerCase().includes(q) ||
      String(l.destination_url || '').toLowerCase().includes(q) ||
      String(l.affiliate_network || '').toLowerCase().includes(q)
    );
  });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-semibold text-gray-800">Affiliate Links</h1>
          <p className="text-xs text-gray-500 mt-0.5">Manage tracked outbound destinations and verify retailer URLs.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            aria-label="Search affiliate links"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search product, slug, URL..."
            className="px-3 py-2 border border-gray-200 rounded-md text-sm bg-white"
          />
          <select
            aria-label="Filter link status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-3 py-2 border border-gray-200 rounded-md text-sm bg-white"
          >
            <option value="all">All ({links.length})</option>
            <option value="active">Active</option>
            <option value="inactive">Paused</option>
            <option value="broken">Invalid URL</option>
          </select>
          <button
            onClick={() => setAdding(true)}
            className="px-4 py-2 bg-accent text-white text-sm rounded-md hover:bg-accent-light transition-colors"
          >
            Add Link
          </button>
        </div>
      </div>

      {adding && (
        <div className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md space-y-3">
            <h2 className="text-base font-semibold text-gray-800">New Affiliate Link</h2>
            <div>
              <label htmlFor="aff-slug" className="block text-xs font-medium text-gray-600 mb-1">Short Slug (/go/slug)</label>
              <input id="aff-slug" type="text" value={draft.slug} onChange={(e) => setDraft((d) => ({ ...d, slug: e.target.value }))}
                placeholder="dyson-airwrap" className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
            </div>
            <div>
              <label htmlFor="aff-dest-url" className="block text-xs font-medium text-gray-600 mb-1">Retailer Destination URL</label>
              <input id="aff-dest-url" type="url" value={draft.destination_url} onChange={(e) => setDraft((d) => ({ ...d, destination_url: e.target.value }))}
                placeholder="https://www.amazon.in/dp/..." className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="aff-market" className="block text-xs font-medium text-gray-600 mb-1">Market</label>
                <select id="aff-market" value={draft.destination_type} onChange={(e) => setDraft((d) => ({ ...d, destination_type: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm bg-white">
                  <option value="global">Global</option>
                  <option value="india">India</option>
                  <option value="us">US</option>
                </select>
              </div>
              <div>
                <label htmlFor="aff-network" className="block text-xs font-medium text-gray-600 mb-1">Network / Programme</label>
                <input id="aff-network" type="text" value={draft.affiliate_network} onChange={(e) => setDraft((d) => ({ ...d, affiliate_network: e.target.value }))}
                  placeholder="Amazon Associates" className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <button onClick={() => setAdding(false)} className="px-4 py-2 text-sm text-gray-500">Cancel</button>
              <button onClick={handleCreate} className="px-4 py-2 bg-accent text-white text-sm rounded-md">Create</button>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white border border-gray-100 rounded-lg overflow-hidden min-h-[540px]">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="p-3 text-left text-xs font-medium text-gray-500">Product / Destination</th>
                <th className="p-3 text-left text-xs font-medium text-gray-500 hidden sm:table-cell">Short Link</th>
                <th className="p-3 text-left text-xs font-medium text-gray-500 hidden md:table-cell">Market</th>
                <th className="p-3 text-left text-xs font-medium text-gray-500 hidden md:table-cell">Program</th>
                <th className="p-3 text-left text-xs font-medium text-gray-500">Clicks</th>
                <th className="p-3 text-left text-xs font-medium text-gray-500">Validity</th>
                <th className="p-3 text-right text-xs font-medium text-gray-500">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i} className="border-b border-gray-50">
                    <td colSpan={7} className="p-3"><div className="skeleton h-10 w-full rounded" /></td>
                  </tr>
                ))
              ) : loadError ? <tr><td colSpan={7} className="p-8 text-center text-red-600">{loadError}</td></tr> :
              filtered.length === 0 ? <tr><td colSpan={7} className="p-8 text-center text-gray-500">No affiliate links match your filter.</td></tr> :
              filtered.map(l => {
                const valid = isUrlValid(l.destination_url);
                return (
                  <tr key={l.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="p-3">
                      <p className="font-medium text-gray-800">{l.product_name || l.slug}</p>
                      <p className="text-xs text-gray-400 truncate max-w-[260px]">{l.destination_url}</p>
                    </td>
                    <td className="p-3 text-gray-500 hidden sm:table-cell">/go/{l.slug}</td>
                    <td className="p-3 text-gray-500 hidden md:table-cell uppercase text-xs">{l.destination_type || 'global'}</td>
                    <td className="p-3 text-gray-500 hidden md:table-cell">{l.affiliate_network || l.marketplace || '—'}</td>
                    <td className="p-3 text-gray-700">{l.click_count}</td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(l)}
                        className={`text-xs px-2 py-0.5 rounded-full ${
                          !valid ? 'bg-red-50 text-red-700' : l.is_active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {!valid ? 'Invalid URL' : l.is_active ? 'Active' : 'Paused'}
                      </button>
                    </td>
                    <td className="p-3 text-right">
                      <button type="button" onClick={() => handleDelete(l)} className="text-xs text-red-500 hover:text-red-700">Delete</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
