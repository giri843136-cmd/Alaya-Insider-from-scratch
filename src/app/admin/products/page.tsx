'use client';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { useToast } from '@/components/admin/ToastProvider';
import { formatPriceCell, confirmBulkArchiveMessage, bulkConfirmState, recycleDaysLeft, recycleCountdownLabel } from '@/lib/admin-products-display';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import GalleryIntakeButton from '@/components/admin/GalleryIntakeButton';
import CurationButton from '@/components/admin/CurationButton';
import LinkHealthPanel from '@/components/admin/LinkHealthPanel';
import PurgeDropsPanel from '@/components/admin/PurgeDropsPanel';
import PlacementAuditPanel from '@/components/admin/PlacementAuditPanel';
import DemoRetirePanel from '@/components/admin/DemoRetirePanel';

export default function AdminProducts() {
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // RULING 2 (2026-09-25): the exposed delete. Typed confirmation naming the
  // product; the 409 article-conflict flow; the 503 gate message as text.
  const [purgeConfirm, setPurgeConfirm] = useState<{ id: string; name: string; typed: string; acked: boolean } | null>(null);
  const [articleConflict, setArticleConflict] = useState<{ id: string; name: string; articles: Array<{ id: string; title: string; slug: string; choices: string[] }> } | null>(null);
  const [articleDecisions, setArticleDecisions] = useState<Record<string, 'unpublish' | 'strip'>>({});
  // INCIDENT guard: catalogue-health counts from the list API (server-side,
  // filter-independent). published === 0 renders a persistent alarm — an
  // empty public catalogue must never again be quiet in the admin.
  const [counts, setCounts] = useState<import('@/lib/admin-products-display').CatalogueCounts | null>(null);
  // "whatever I do in the panel is final." Snapshot = make what is in this
  // database the catalogue a host boots from, without a developer script.
  const [snapshotting, setSnapshotting] = useState(false);
  // Step 4: quiet auto-dismissing success; persistent-until-dismissed failure.
  const { success: showToast, error: showToastError } = useToast();

  /**
   * SNAPSHOT — the panel's own answer to "the catalogue that ships with the
   * build". Owner, 2026-11-26: "what ever i will do on admin that should be the
   * final everywhere same should run", and no code change every time products
   * are imported.
   *
   *   Download            → a file the owner can commit or keep.
   *   Save snapshot on    → writes data/seed/catalogue.json on THIS server,
   *   server                the file the boot loader reads first.
   */
  const downloadSnapshot = async () => {
    setSnapshotting(true);
    try {
      const res = await adminFetch('/api/admin/catalogue/snapshot');
      if (!res.ok) throw new Error(`Snapshot failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `catalogue-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Catalogue snapshot downloaded');
    } catch (e: any) {
      showToastError(e?.message || 'Could not download the snapshot');
    } finally {
      setSnapshotting(false);
    }
  };

  const saveSnapshotOnServer = async () => {
    setSnapshotting(true);
    try {
      const data = await writeAdmin('/api/admin/catalogue/snapshot', { method: 'POST' });
      if (data?.ok) {
        showToast(`Saved ${data.written} — ${data.summary}. This server now boots from this catalogue.`);
      } else {
        showToastError(data?.error || 'The snapshot was written but does not load — check the server log.');
      }
    } catch (e: any) {
      showToastError(e instanceof AdminWriteError ? e.error : 'Could not save the snapshot on this server');
    } finally {
      setSnapshotting(false);
    }
  };
  const exportProductsCsv = async () => {
    try {
      const qs = status ? `?status=${encodeURIComponent(status)}` : '';
      const res = await adminFetch(`/api/admin/products/export${qs}`);
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `products-export-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Products CSV exported');
    } catch (e: any) {
      showToastError(e?.message || 'Could not export CSV');
    }
  };

  // P0 (owner ruling 2026-09-22): the list's own Archive action SOFT-DELETES
  // (deleted_at set), so "Archived" in this list means deleted_at IS NOT NULL
  // — the ?deleted=1 mode. A soft-delete must never be the last thing the
  // user sees of their row: after archiving, the list LANDS on the Archived
  // view where the row is still present, with Restore one click away.
  const deletedMode = status === 'archived';

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: '20' });
    if (search) params.set('search', search);
    if (deletedMode) params.set('deleted', '1');
    else if (status) params.set('status', status);

    try {
      const res = await adminFetch(`/api/admin/products?${params}`);
      const text = await res.text();
      let data: any;
      try {
        data = JSON.parse(text);
      } catch {
        console.error('Products API returned non-JSON:', text.substring(0, 500));
        data = {};
      }
      setProducts(data.products || []);
      setPagination(data.pagination || { page: 1, totalPages: 1, total: 0 });
      setCounts(data.counts || null);
    } catch (err) {
      console.error('Failed to fetch products:', err);
      setProducts([]);
      setPagination({ page: 1, totalPages: 1, total: 0 });
      setCounts(null);
    }
    setLoading(false);
  }, [page, search, status, deletedMode]);

  useEffect(() => {
    const run = async () => { await fetchProducts(); };
    void run();
  }, [fetchProducts]);

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Archive "${name}"? It will move to the Archived filter and can be restored from there.`) || !id) return;
    // WAVE 0.5: writes live on the double-gated archive route — the public
    // /api/products DELETE answers 401 to everyone. writeAdmin throws on any
    // non-2xx, so success text below is only reachable after a real success.
    try {
      await writeAdmin(`/api/admin/products/${id}`, { method: 'DELETE' });
      // P0 never-disappears contract: name where the row went AND land the
      // user on the view where it still exists (Archived, with Restore).
      showToast(`"${name}" archived — visible under Archived, restorable from there`);
      setSelected(prev => { const n = new Set(prev); n.delete(id); return n; });
      setStatus('archived');
      setPage(1);
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'the server refused the request');
      showToastError(`"${name}" was not archived — ${msg}`);
    }
    fetchProducts();
  };

  const handleBulkDelete = async () => {
    // INCIDENT guard: the dialog must NAME the row count. The failed panel in
    // the incident read "0 archived, 20 NOT archived" — the count-naming
    // confirm is the second net so a bulk action's width is always stated
    // before it runs.
    const gate = bulkConfirmState(Array.from(selected), products.length);
    if (!gate.allowed) {
      showToastError(gate.reason || 'nothing selected');
      return;
    }
    if (!confirm(gate.message || confirmBulkArchiveMessage(selected.size))) return;
    // P2 finding fix: every row's result IS read — no unconditional success.
    // Partial failure is reported per row; success lands on the Archived view.
    const names = new Map(products.map(p => [p.id, p.name] as const));
    const archived: string[] = [];
    const failed: string[] = [];
    for (const id of Array.from(selected)) {
      try {
        await writeAdmin(`/api/admin/products/${id}`, { method: 'DELETE' });
        archived.push(names.get(id) || id);
      } catch (e: any) {
        failed.push(`${names.get(id) || id} — ${e?.error || e?.message || 'request failed'}`);
      }
    }
    setSelected(new Set());
    if (archived.length > 0) {
      setStatus('archived');
      setPage(1);
    }
    if (failed.length > 0) {
      showToastError(
        `${archived.length} archived, ${failed.length} NOT archived — failed rows:\n` +
        failed.map(f => `• ${f}`).join('\n'),
      );
    } else {
      showToast(`${archived.length} archived — visible under Archived, restorable from there`);
    }
    fetchProducts();
  };

  // RULING 2d: "Restore all" — one click for the next incident, naming the
  // row count and stating what comes back before it runs.
  const handleRestoreAll = async () => {
    const pile = counts?.archivedDeleted ?? 0;
    if (!confirm(
      `Restore all ${pile} recycle-bin row${pile === 1 ? '' : 's'}?\r
\r
Each row returns to its pre-archive status: a row that was published comes back PUBLISHED (live on the site); every other row returns as draft. This restores, it does not publish anything new.`,
    )) return;
    try {
      const d = await writeAdmin('/api/admin/products/bulk-restore', { method: 'POST' });
      showToast(`Restored ${d?.restored ?? 0} row${(d?.restored ?? 0) === 1 ? '' : 's'}${d?.statuses?.published ? ` (${d.statuses.published} back as published)` : ''}${d?.statuses?.draft ? ` (${d.statuses.draft} back as draft)` : ''}`);
      setStatus('');
      setPage(1);
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'the server refused the request');
      showToastError(`Restore all failed — ${msg}`);
    }
    fetchProducts();
  };

  // RULING 2a: "Delete permanently" — typed confirmation naming the product.
  // Every refusal (409 conflict, 503 gate) renders as readable text.
  const handlePurge = async () => {
    if (!purgeConfirm) return;
    const { id, name, typed } = purgeConfirm;
    if (typed.trim() !== name.trim()) {
      showToastError('The typed name does not match — nothing was deleted.');
      return;
    }
    try {
      const d = await writeAdmin('/api/admin/products/purge', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ids: [id], acknowledging_unrecoverable: purgeConfirm.acked === true }),
      });
      showToast(`"${name}" permanently deleted. Its URL now answers 410 Gone permanently.`);
      setPurgeConfirm(null);
    } catch (e: any) {
      if (e instanceof AdminWriteError && e.status === 409 && e.data?.articles) {
        // RULING 2b: surface the per-article choice — never strip silently.
        setArticleConflict({ id, name, articles: e.data.articles });
        setArticleDecisions({});
        setPurgeConfirm(null);
        return;
      }
      if (e instanceof AdminWriteError && e.status === 409 && e.data?.gate === 'ack-missing') {
        // PURGE-GATE 2026-09-26: the owner has not acknowledged the warning
        // — keep the dialog open with the warning, never a bare API error.
        showToastError(e.error);
        return;
      }
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'the server refused the request');
      showToastError(`"${name}" was not permanently deleted — ${msg}`);
    }
    fetchProducts();
  };

  // RULING 2b continuation: the owner chose per article; re-post with decisions.
  const handlePurgeWithArticleChoice = async () => {
    if (!articleConflict) return;
    const { id, name, articles } = articleConflict;
    const missing = articles.filter((a) => articleDecisions[a.slug] !== 'unpublish' && articleDecisions[a.slug] !== 'strip');
    if (missing.length > 0) {
      showToastError(`Choose unpublish or strip for each article (${missing.map((m) => m.title).join(', ')}) — nothing was deleted.`);
      return;
    }
    try {
      await writeAdmin('/api/admin/products/purge', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ids: [id], articleChoice: articleDecisions }),
      });
      showToast(`"${name}" permanently deleted; ${articles.length} article reference${articles.length === 1 ? '' : 's'} handled per your choice.`);
      setArticleConflict(null);
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'the server refused the request');
      showToastError(`"${name}" was not permanently deleted — ${msg}`);
    }
    fetchProducts();
  };

  const handleRestore = async (id: string, name: string) => {
    // P0: restore is reachable from the list. On success, land the user back
    // on the live view where the restored row now sits.
    try {
      const d = await writeAdmin(`/api/admin/products/${id}/restore`, { method: 'POST' });
      showToast(`"${name}" restored${d?.status ? ` as ${d.status}` : ''}`);
      setStatus('');
      setPage(1);
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'the server refused the request');
      showToastError(`"${name}" was not restored — ${msg}`);
    }
    fetchProducts();
  };

  const toggleAll = () => {
    if (selected.size === products.length) setSelected(new Set());
    else setSelected(new Set(products.map(p => p.id)));
  };

  const toggleOne = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  };

  return (
    <div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-4">
        <div>
          <h1 className="text-xl font-semibold text-gray-800">Products</h1>
          <p className="text-sm text-gray-400">{pagination.total} total</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={snapshotting}
            onClick={downloadSnapshot}
            className="px-4 py-2 border border-gray-200 text-gray-600 text-sm rounded-md hover:border-accent transition-colors disabled:opacity-50"
            title="Download the catalogue as the seed file the site boots from"
          >
            Download snapshot
          </button>
          <button
            type="button"
            disabled={snapshotting}
            onClick={saveSnapshotOnServer}
            className="px-4 py-2 border border-gray-200 text-gray-600 text-sm rounded-md hover:border-accent transition-colors disabled:opacity-50"
            title="Write data/seed/catalogue.json on this server, so it boots with this catalogue"
          >
            {snapshotting ? 'Saving…' : 'Save snapshot on server'}
          </button>
          <Link href="/admin/products/new"
            className="px-4 py-2 bg-accent text-white text-sm rounded-md hover:bg-accent-light transition-colors">
            Add Product
          </Link>
          <Link href="/admin/import"
            className="px-4 py-2 border border-gray-200 text-gray-600 text-sm rounded-md hover:border-accent transition-colors">
            Import
          </Link>
          <button
            type="button"
            onClick={exportProductsCsv}
            className="px-4 py-2 border border-gray-200 text-gray-600 text-sm rounded-md hover:border-accent transition-colors"
            title="Stream products catalogue as CSV"
          >
            Export CSV
          </button>
        </div>
      </div>

      {/* INCIDENT guard: zero-published alarm — persistent, not dismissible. */}
      {counts && counts.published === 0 && (
        <div role="alert" data-testid="catalogue-empty-warning" className="mb-4 border border-red-300 bg-red-50 text-red-800 rounded-md px-4 py-3 text-sm">
          <strong>Catalogue is empty:</strong> {counts.published} products are published. The public site is showing no products right now
          {' '}(alive rows: {counts.total}; recycle bin: {counts.archivedDeleted}).
          {counts.archivedDeleted > 0 && ' Recycle-bin rows are restorable from the Recycle bin filter below.'}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <input type="text" aria-label="Search products" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search products..."
          className="px-3 py-2 border border-gray-200 rounded-md text-sm flex-1 max-w-xs" />
        <select aria-label="Filter by product status" value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}
          className="px-3 py-2 border border-gray-200 rounded-md text-sm bg-white">
          <option value="">All Status</option>
          <option value="draft">Draft</option>
          <option value="in_review">In Review</option>
          <option value="ready">Ready</option>
          <option value="published">Published</option>
          <option value="archived">Recycle bin</option>
        </select>
        {selected.size > 0 && (
          <button onClick={handleBulkDelete}
            className="px-3 py-2 border border-red-200 text-red-600 text-sm rounded-md hover:bg-red-50">
            Archive ({selected.size})
          </button>
        )}
        {deletedMode && (counts?.archivedDeleted ?? 0) > 0 && (
          <button onClick={handleRestoreAll}
            className="px-3 py-2 border border-green-200 text-green-700 text-sm rounded-md hover:bg-green-50">
            Restore all ({counts!.archivedDeleted})
          </button>
        )}
      </div>

      {/* Table */}
      <div className="bg-white border border-gray-100 rounded-lg overflow-hidden min-h-[540px]">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="p-3 text-left w-10">
                  <input type="checkbox" aria-label="Select all products on page" checked={selected.size === products.length && products.length > 0}
                    onChange={toggleAll} className="rounded" />
                </th>
                <th className="p-3 text-left text-xs font-medium text-gray-500 uppercase">Product</th>
                <th className="p-3 text-left text-xs font-medium text-gray-500 uppercase hidden sm:table-cell">Brand</th>
                <th className="p-3 text-left text-xs font-medium text-gray-500 uppercase hidden md:table-cell">Department / Category</th>
                <th className="p-3 text-left text-xs font-medium text-gray-500 uppercase">Price</th>
                <th className="p-3 text-left text-xs font-medium text-gray-500 uppercase hidden lg:table-cell">Status</th>
                <th className="p-3 text-left text-xs font-medium text-gray-500 uppercase hidden lg:table-cell">Clicks</th>
                <th className="p-3 text-right text-xs font-medium text-gray-500 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i} className="border-b border-gray-50">
                    <td className="p-3" colSpan={8}><div className="skeleton h-10 w-full rounded" /></td>
                  </tr>
                ))
              ) : products.length === 0 ? (
                <tr><td colSpan={8} className="p-8 text-center text-gray-400">No products found</td></tr>
              ) : (
                products.map(p => (
                  <tr key={p.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="p-3">
                      <input type="checkbox" aria-label={`Select ${p.name}`} checked={selected.has(p.id)} onChange={() => toggleOne(p.id)} className="rounded" />
                    </td>
                    <td className="p-3">
                      {/*
                        PRODUCT IMAGE (owner, 2026-11-30): "under products section
                        add small banner for product image in left side ... only
                        admin panel", at "the same size as in admin pannel
                        department size" — the categories list runs its
                        department tile at w-12 h-10 (48 × 40, rounded), so the
                        row uses exactly that: same weight, same rhythm, and the
                        name sits beside it. No image = the same box, dashed,
                        so names stay aligned down the column. Admin only: the
                        storefront's product cards are untouched.
                      */}
                      <div className="flex items-center gap-3">
                        {p.primary_image ? (
                          <img
                            src={p.primary_image}
                            alt=""
                            width={48}
                            height={40}
                            loading="lazy"
                            className="w-12 h-10 flex-shrink-0 rounded object-cover bg-gray-50"
                            data-testid="admin-product-row-image"
                          />
                        ) : (
                          <span
                            className="w-12 h-10 flex-shrink-0 rounded border border-dashed border-gray-200 bg-gray-50 flex items-center justify-center"
                            data-testid="admin-product-row-no-image"
                            title="No product image yet"
                            aria-hidden="true"
                          >
                            <svg width="15" height="13" viewBox="0 0 24 20" fill="none" stroke="#c7cbd1" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                              <rect x="2" y="3" width="20" height="15" rx="2.5" />
                              <path d="M3.5 15.5 9 10l4 3.6 2.7-2.6 4.8 4.5" />
                            </svg>
                          </span>
                        )}
                        <div className="min-w-0">
                          <Link href={`/admin/products/${p.id}`} className="font-medium text-gray-800 hover:text-accent">
                            {p.name}
                          </Link>
                          {/* UNIT J: imageless provenance flagged at a glance; the row is never hidden. */}
                          {!p.image_source && p.primary_image && (
                            <span className="ml-2 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 align-middle">IMG UNVERIFIED</span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="p-3 text-gray-500 hidden sm:table-cell">{p.brand_name || '—'}</td>
                    {/* Owner, 2026-12-01: the same three levels as the editor and the
                        sheet. Department on top, the category (and its subcategory)
                        under it — this column used to say "Category" over a
                        department name. */}
                    <td className="p-3 hidden md:table-cell" data-testid="admin-product-row-placement">
                      {p.taxonomy?.department || p.taxonomy?.category ? (
                        <>
                          <span className="block text-[12.5px] text-gray-700">{p.taxonomy.department || '—'}</span>
                          <span className="block text-[11.5px] text-gray-500">
                            {p.taxonomy.category || '—'}
                            {p.taxonomy.subcategory ? ` › ${p.taxonomy.subcategory}` : ''}
                          </span>
                        </>
                      ) : (
                        <span className="text-[12.5px] text-gray-400">Not placed</span>
                      )}
                    </td>
                    <td className="p-3 text-gray-700">{formatPriceCell(p.current_price, p.currency ?? '')}</td>
                    <td className="p-3 hidden lg:table-cell">
                      <span className={`text-xs px-2 py-0.5 rounded-full ${
                        p.status === 'published' ? 'bg-green-50 text-green-700' :
                        p.status === 'in_review' ? 'bg-blue-50 text-blue-700' :
                        p.status === 'ready' ? 'bg-purple-50 text-purple-700' :
                        p.status === 'draft' ? 'bg-yellow-50 text-yellow-700' :
                        'bg-gray-100 text-gray-500'
                      }`}>{p.status}</span>
                      {/* RULING 1: the visible expiry — never a silent timer. */}
                      {deletedMode && typeof p.days_until_purge === 'number' && (
                        <div className="text-[11px] text-gray-400 mt-1">{recycleCountdownLabel(p.days_until_purge)}</div>
                      )}
                    </td>
                    <td className="p-3 text-gray-500 hidden lg:table-cell">{p.click_count}</td>
                    <td className="p-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {deletedMode ? (
                          <>
                            <button onClick={() => handleRestore(p.id, p.name)} className="text-xs text-gray-400 hover:text-green-600">Restore</button>
                            {/* RULING 2a: the exposed delete — typed confirmation names the product. */}
                            <button
                              onClick={() => setPurgeConfirm({ id: p.id, name: p.name, typed: '', acked: false })}
                              className="text-xs text-red-400 hover:text-red-600"
                            >
                              Delete permanently
                            </button>
                          </>
                        ) : (
                          <>
                            {p.status === 'published' ? (
                              <Link href={`/product/${p.slug}`} prefetch={false} target="_blank" className="text-xs text-gray-400 hover:text-accent">View</Link>
                            ) : (
                              <span className="text-xs text-gray-300" title="Publish product to view public page">Draft</span>
                            )}
                            <Link href={`/admin/products/${p.id}`} prefetch={false} className="text-xs text-gray-400 hover:text-accent">Edit</Link>
                            <button onClick={() => handleDelete(p.id, p.name)} className="text-xs text-gray-400 hover:text-red-500">Archive</button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between mt-4">
          <p className="text-xs text-gray-400">Page {page} of {pagination.totalPages}</p>
          <div className="flex gap-2">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
              className="px-3 py-1.5 border border-gray-200 rounded text-sm disabled:opacity-30">Previous</button>
            <button onClick={() => setPage(p => Math.min(pagination.totalPages, p + 1))} disabled={page >= pagination.totalPages}
              className="px-3 py-1.5 border border-gray-200 rounded text-sm disabled:opacity-30">Next</button>
          </div>
        </div>
      )}

      {/* Catalogue diagnostic & batch tools collapsed by default so primary products view stays layout-stable */}
      <details className="mt-6 rounded-lg border border-gray-200 bg-white px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium text-gray-700 select-none">
          Catalogue Diagnostics &amp; Maintenance
        </summary>
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap gap-2">
            <CurationButton />
            <GalleryIntakeButton />
          </div>
          <LinkHealthPanel />
          <PurgeDropsPanel />
          <PlacementAuditPanel />
          <DemoRetirePanel />
        </div>
      </details>

      {/* RULING 2a: typed confirmation naming the product, exact row, id-based. */}
      {purgeConfirm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg border border-red-200 max-w-md w-full p-5">
            <h2 className="text-base font-semibold text-red-700">Delete permanently</h2>
            <p className="text-sm text-gray-600 mt-2">
              This is a PERMANENT delete of <strong>&quot;{purgeConfirm.name}&quot;</strong> — the row, its click
              history (aggregated into a minimal tombstone), and its exclusively-owned image files.
              Its URL will answer <strong>410 Gone permanently</strong> and the slug can never be reused.
            </p>
            <p className="text-sm text-red-700 font-medium mt-2">
              This deletion is UNRECOVERABLE. No backup is taken and none is required — once confirmed,
              the data cannot be restored by any means.
            </p>
            <label className="flex items-start gap-2 text-sm text-gray-700 mt-3">
              <input
                type="checkbox"
                checked={purgeConfirm.acked}
                onChange={e => setPurgeConfirm({ ...purgeConfirm, acked: e.target.checked })}
              />
              <span>I have read this warning and understand this delete is unrecoverable.</span>
            </label>
            <p className="text-sm text-gray-600 mt-3">Type the product name exactly to confirm:</p>
            <input
              type="text"
              value={purgeConfirm.typed}
              onChange={e => setPurgeConfirm({ ...purgeConfirm, typed: e.target.value })}
              className="mt-2 w-full px-3 py-2 border border-gray-200 rounded-md text-sm"
              placeholder={purgeConfirm.name}
              autoFocus
            />
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => setPurgeConfirm(null)}
                className="px-3 py-2 border border-gray-200 text-gray-600 text-sm rounded-md">Cancel</button>
              <button onClick={handlePurge} disabled={purgeConfirm.typed.trim() !== purgeConfirm.name.trim() || !purgeConfirm.acked}
                className="px-3 py-2 bg-red-600 text-white text-sm rounded-md disabled:opacity-40 hover:bg-red-700">
                Delete permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RULING 2b: the 409 flow — titles + per-article choice, never silent. */}
      {articleConflict && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg border border-amber-300 max-w-lg w-full p-5">
            <h2 className="text-base font-semibold text-amber-700">Published articles reference this product</h2>
            <p className="text-sm text-gray-600 mt-2">
              <strong>&quot;{articleConflict.name}&quot;</strong> is referenced by published journal articles.
              Choose per article before the permanent delete can proceed — nothing has been deleted.
            </p>
            <ul className="mt-3 space-y-3">
              {articleConflict.articles.map(a => (
                <li key={a.slug} className="border border-gray-100 rounded-md p-3">
                  <p className="text-sm font-medium text-gray-800">{a.title}</p>
                  <p className="text-xs text-gray-400">/journal/{a.slug}</p>
                  <div className="flex gap-4 mt-2 text-sm">
                    <label className="flex items-center gap-1">
                      <input type="radio" name={`art-${a.slug}`} checked={articleDecisions[a.slug] === 'unpublish'}
                        onChange={() => setArticleDecisions(d => ({ ...d, [a.slug]: 'unpublish' }))} />
                      Unpublish the article
                    </label>
                    <label className="flex items-center gap-1">
                      <input type="radio" name={`art-${a.slug}`} checked={articleDecisions[a.slug] === 'strip'}
                        onChange={() => setArticleDecisions(d => ({ ...d, [a.slug]: 'strip' }))} />
                      Strip the reference, keep the article live
                    </label>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => setArticleConflict(null)}
                className="px-3 py-2 border border-gray-200 text-gray-600 text-sm rounded-md">Cancel</button>
              <button onClick={handlePurgeWithArticleChoice}
                className="px-3 py-2 bg-red-600 text-white text-sm rounded-md hover:bg-red-700">
                Delete permanently with these choices
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
