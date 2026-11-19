'use client';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { useToast } from '@/components/admin/ToastProvider';
import { ProvenanceBanner, IMAGE_SOURCES, IMAGE_SOURCE_LABELS } from '@/lib/image-provenance';
import { useState, useEffect, useCallback } from 'react';
import slugify from 'slugify';

interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  image_source: string;
  parent_id: string | null;
  parent_name: string | null;
  sort_order: number;
  is_featured: number;
  product_count: number;
  own_product_count?: number;
  children?: Category[];
}

export default function AdminCategories() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<any>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<Category | null>(null);
  const [viewMode, setViewMode] = useState<'tree' | 'flat'>('tree');
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const fetchCategories = useCallback(async () => {
    const res = await adminFetch('/api/admin/categories?flat=true&admin=true');
    const data = await res.json();
    setCategories(data.categories || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    const run = async () => { await fetchCategories(); };
    void run();
  }, [fetchCategories]);

  // Step 4: quiet auto-dismissing success; persistent-until-dismissed failure.
  const { success: showSuccess, error: showToastError } = useToast();

  // Build the full public path from parent links so the panel shows exactly
  // where each node lives, at any depth.
  const deptPath = (cat: Category, all: Category[]): string => {
    const parts: string[] = [];
    let cur: Category | undefined = cat;
    let guard = 0;
    while (cur && guard++ < 10) {
      parts.unshift(cur.slug);
      cur = cur.parent_id ? all.find(c => c.id === cur!.parent_id) : undefined;
    }
    return parts.join('/');
  };

  const handleSave = async () => {
    if (!editing?.name?.trim()) { showToastError('Name is required'); return; }
    const slug = editing.slug || slugify(editing.name, { lower: true, strict: true });
    const method = editing.id ? 'PUT' : 'POST';
    const url = editing.id ? `/api/admin/categories/${editing.id}` : '/api/admin/categories';
    try {
      await writeAdmin(url, {
        method,
        body: JSON.stringify({ ...editing, slug, sort_order: editing.sort_order ?? 0 }),
      });
      showSuccess(editing.id ? 'Category updated' : 'Category created');
      setEditing(null);
      fetchCategories();
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Save failed');
      showToastError(`${msg} — nothing was written`);
    }
  };

  const handleDeleteCheck = (cat: Category) => {
    setDeleteConfirm(cat);
  };

  const handleDeleteConfirmed = async () => {
    if (!deleteConfirm) return;
    try {
      await writeAdmin(`/api/admin/categories/${deleteConfirm.id}`, { method: 'DELETE' });
      showSuccess('Category deleted');
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Delete failed');
      showToastError(`${msg} — the category was not removed`);
    }
    setDeleteConfirm(null);
    fetchCategories();
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const d = await writeAdmin('/api/admin/upload', { method: 'POST', body: fd });
      setEditing((ed: any) => ({ ...ed, image: d.url }));
      showSuccess('Image uploaded');
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Upload failed');
      showToastError(msg);
    }
  };

  const handleMoveOrder = async (cat: Category, direction: 'up' | 'down') => {
    const siblings = categories.filter(c => c.parent_id === cat.parent_id);
    const idx = siblings.findIndex(c => c.id === cat.id);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= siblings.length) return;

    const swapCat = siblings[swapIdx];
    // Swap sort_order values — writeAdmin throws if either side fails, so a
    // half-swapped pair cannot present as success.
    try {
      await Promise.all([
        writeAdmin(`/api/admin/categories/${cat.id}`, {
          method: 'PUT',
          body: JSON.stringify({ ...cat, sort_order: swapCat.sort_order }),
        }),
        writeAdmin(`/api/admin/categories/${swapCat.id}`, {
          method: 'PUT',
          body: JSON.stringify({ ...swapCat, sort_order: cat.sort_order }),
        }),
      ]);
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Reorder failed');
      showToastError(`${msg} — reload to see the actual order`);
    }
    fetchCategories();
  };

  // The parked legacy anchor is storage, not a department: keep it out of the
  // department index and show it as its own collapsed group below the tree.
  const PARKED_SLUG = '__parked-legacy__';
  const parents = categories.filter(c => !c.parent_id);
  const getChildren = (parentId: string) => categories
    .filter(c => c.parent_id === parentId)
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  const childCount = (parentId: string) => categories.filter(c => c.parent_id === parentId).length;

  // Search: a branch stays visible when it matches or contains a match, so the
  // tree keeps its shape while narrowing. Searching force-opens every branch.
  const q = query.trim().toLowerCase();
  const nodeMatches = (c: Category) =>
    !q || c.name.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q) ||
    deptPath(c, categories).toLowerCase().includes(q);
  const subtreeMatches = (c: Category): boolean =>
    nodeMatches(c) || getChildren(c.id).some(subtreeMatches);
  const toggleCollapsed = (id: string) => setCollapsed(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const collapseAll = () => setCollapsed(new Set(categories.filter(c => childCount(c.id) > 0).map(c => c.id)));
  const expandAll = () => setCollapsed(new Set());

  // Departments in plan order, then the parked legacy group.
  const departments = parents
    .filter(p => p.slug !== PARKED_SLUG)
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  const parkedRoot = parents.find(p => p.slug === PARKED_SLUG);

  // Counts for the header: departments / categories / subcategories.
  const countDescendants = (id: string): { categories: number; subcategories: number } => {
    const kids = getChildren(id);
    return kids.reduce(
      (acc, kid) => {
        const deeper = countDescendants(kid.id);
        return {
          categories: acc.categories + 1,
          subcategories: acc.subcategories + deeper.categories + deeper.subcategories,
        };
      },
      { categories: 0, subcategories: 0 },
    );
  };
  const totals = departments.reduce(
    (acc, dept) => {
      const d = countDescendants(dept.id);
      return {
        categories: acc.categories + d.categories,
        subcategories: acc.subcategories + d.subcategories,
      };
    },
    { categories: 0, subcategories: 0 },
  );

  // Products belong to their deepest assigned node (L3 when set, else L2), so a
  // subtree sum counts every published product exactly once.
  const subtreeProducts = (id: string): number => {
    const node = categories.find(c => c.id === id);
    return (node?.own_product_count || 0) + getChildren(id).reduce((sum, kid) => sum + subtreeProducts(kid.id), 0);
  };
  const totalProducts = departments.reduce((sum, dept) => sum + subtreeProducts(dept.id), 0);

  // Flat view follows the same hierarchy order (department → category →
  // subcategory) instead of a global sort_order sort that interleaves levels.
  const flatOrdered: (Category & { level: number })[] = [];
  const pushTree = (list: Category[], level: number) => {
    for (const node of list) {
      flatOrdered.push({ ...node, level });
      pushTree(getChildren(node.id), level + 1);
    }
  };
  pushTree(departments, 1);
  if (parkedRoot) pushTree([parkedRoot], 1);
  const flatVisible = q ? flatOrdered.filter(c => nodeMatches(c)) : flatOrdered;
  const visibleDepartments = q ? departments.filter(subtreeMatches) : departments;

  const rowIndent = (depth: number) => (depth === 0 ? 'pl-4' : depth === 1 ? 'pl-10' : 'pl-16');
  const imageSize = (depth: number) => (depth === 0 ? 'w-12 h-10' : depth === 1 ? 'w-9 h-7' : 'w-7 h-6');

  const renderTreeRows = (parentId: string, depth: number): React.ReactNode =>
    getChildren(parentId).filter(child => !q || subtreeMatches(child)).map(child => {
      const kids = childCount(child.id);
      const open = q ? true : !collapsed.has(child.id);
      return (
        <div key={child.id}>
          <div className={`flex items-center gap-3 ${rowIndent(depth)} pr-4 py-3 border-b border-gray-50 last:border-b-0 hover:bg-gray-50/50`}>
            {kids > 0 ? (
              <button
                onClick={() => toggleCollapsed(child.id)}
                title={open ? 'Collapse subcategories' : 'Expand subcategories'}
                aria-expanded={open}
                className="w-4 flex-shrink-0 text-gray-500 hover:text-accent text-[11px]"
              >{open ? '▼' : '▶'}</button>
            ) : (
              <span className="w-4 flex-shrink-0" aria-hidden="true" />
            )}
            <div className={`${imageSize(depth)} flex-shrink-0 rounded overflow-hidden bg-gray-50`}>
              {child.image ? (
                <img src={child.image} alt={child.name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-gray-300 text-[9px]">—</div>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-sm text-gray-700">{child.name}</p>
                {child.is_featured ? (
                  <span className="text-[10px] px-1.5 py-0.5 bg-accent/5 text-accent rounded">Featured</span>
                ) : null}
              </div>
              {child.description && <p className="text-[11px] text-gray-400 mt-0.5 line-clamp-1">{child.description}</p>}
              <p className="text-[10px] text-gray-300 mt-0.5">
                {kids > 0 ? `${kids} subcategor${kids === 1 ? 'y' : 'ies'} · ` : ''}
                /category/{deptPath(child, categories)}
              </p>
            </div>
            <span className="text-[10px] text-gray-400 whitespace-nowrap">{subtreeProducts(child.id)} products</span>
            <span className="text-[10px] text-gray-300">#{child.sort_order}</span>
            <div className="flex items-center gap-1">
              <button onClick={() => handleMoveOrder(child, 'up')} title="Move up" className="p-1 text-gray-300 hover:text-gray-500 text-xs">↑</button>
              <button onClick={() => handleMoveOrder(child, 'down')} title="Move down" className="p-1 text-gray-300 hover:text-gray-500 text-xs">↓</button>
              <button onClick={() => setEditing(child)} className="text-xs text-gray-400 hover:text-accent px-2 py-0.5">Edit</button>
              {depth < 2 && (
                <button
                  onClick={() => setEditing({ name: '', slug: '', description: '', image: '', parent_id: child.id, is_featured: false, sort_order: kids })}
                  className="text-xs text-accent bg-accent/5 rounded px-2 py-0.5 hover:bg-accent/10"
                >+ Sub</button>
              )}
              <button onClick={() => handleDeleteCheck(child)} className="text-xs text-gray-300 hover:text-red-500 px-2 py-0.5">Delete</button>
            </div>
          </div>
          {open ? renderTreeRows(child.id, depth + 1) : null}
        </div>
      );
    });

  return (
    <div>

      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-gray-800">Categories</h1>
          <p className="text-xs text-gray-400 mt-1">{departments.length} departments · {totals.categories} categories · {totals.subcategories} subcategories · {totalProducts} products</p>
        </div>
        <div className="flex items-center gap-2">
          {viewMode === 'tree' && (
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <button onClick={expandAll} className="hover:text-accent">Expand all</button>
              <span className="text-gray-200">|</span>
              <button onClick={collapseAll} className="hover:text-accent">Collapse all</button>
            </div>
          )}
          <div className="flex border border-gray-200 rounded-md overflow-hidden text-xs">
            <button onClick={() => setViewMode('tree')}
              className={`px-3 py-1.5 ${viewMode === 'tree' ? 'bg-accent text-white' : 'bg-white text-gray-500 hover:bg-gray-50'}`}>
              Tree
            </button>
            <button onClick={() => setViewMode('flat')}
              className={`px-3 py-1.5 ${viewMode === 'flat' ? 'bg-accent text-white' : 'bg-white text-gray-500 hover:bg-gray-50'}`}>
              Flat
            </button>
          </div>
          <button
            onClick={() => setEditing({ name: '', slug: '', description: '', image: '', parent_id: '', is_featured: false, sort_order: 0 })}
            className="px-4 py-2 bg-accent text-white text-sm rounded-md hover:bg-accent-light transition-colors"
          >
            Add Category
          </button>
        </div>
      </div>

      {/* Delete confirmation */}
      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-sm">
            <h3 className="text-base font-semibold text-gray-800 mb-3">Delete &ldquo;{deleteConfirm.name}&rdquo;?</h3>
            {childCount(deleteConfirm.id) > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-md p-3 mb-3">
                <p className="text-xs text-amber-700 font-medium">⚠ This category has {childCount(deleteConfirm.id)} subcategor{childCount(deleteConfirm.id) === 1 ? 'y' : 'ies'}.</p>
                <p className="text-xs text-amber-600 mt-1">Subcategories will be moved to top level.</p>
              </div>
            )}
            {(deleteConfirm.product_count || 0) > 0 && (
              <div className="bg-red-50 border border-red-200 rounded-md p-3 mb-3">
                <p className="text-xs text-red-700 font-medium">⚠ This category has {deleteConfirm.product_count} product{deleteConfirm.product_count === 1 ? '' : 's'}.</p>
                <p className="text-xs text-red-600 mt-1">Products will become uncategorized.</p>
              </div>
            )}
            <p className="text-sm text-gray-500 mb-4">This action cannot be undone.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleteConfirm(null)} className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700">Cancel</button>
              <button onClick={handleDeleteConfirmed} className="px-4 py-2 bg-red-500 text-white text-sm rounded-md hover:bg-red-600">Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* Edit / Create Modal */}
      {editing && (
        <div className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-lg p-6 w-full max-w-lg my-8">
            <h2 className="text-lg font-semibold mb-4">{editing.id ? 'Edit' : 'New'} Category</h2>
            {/* UNIT AG: provenance is visible at the top of the editor — the
                same standing contract as the product editor (Unit J). */}
            <ProvenanceBanner imageSource={editing.image_source || ''} hasImage={!!editing.image} />
            <div className="space-y-4">
              {/* Name */}
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">Name *</label>
                <input
                  type="text"
                  value={editing.name}
                  onChange={e => setEditing({ ...editing, name: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm focus:outline-none focus:border-accent"
                  placeholder="e.g. Dresses"
                />
              </div>

              {/* Slug */}
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">Slug</label>
                <input
                  type="text"
                  value={editing.slug || slugify(editing.name || '', { lower: true, strict: true })}
                  onChange={e => setEditing({ ...editing, slug: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm text-gray-500 focus:outline-none focus:border-accent"
                />
              </div>

              {/* Description */}
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">Description</label>
                <textarea
                  rows={2}
                  value={editing.description || ''}
                  onChange={e => setEditing({ ...editing, description: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm focus:outline-none focus:border-accent"
                  placeholder="Short editorial description (e.g. 'Everyday styles worth discovering.')"
                />
              </div>

              {/* Image */}
              <div>
                <label className="text-sm font-medium text-gray-700 mb-2 block">Image</label>
                {editing.image ? (
                  <div className="mb-3">
                    <div className="relative inline-block">
                      <img src={editing.image} alt={editing.name || 'Category'} className="w-full max-w-xs h-40 object-cover rounded-lg border border-gray-200" />
                      <button onClick={() => setEditing({ ...editing, image: '' })}
                        className="absolute top-2 right-2 w-6 h-6 bg-white/90 rounded-full flex items-center justify-center text-gray-500 hover:text-red-500 text-xs shadow">✕</button>
                    </div>
                  </div>
                ) : (
                  <div className="bg-gray-50 border border-dashed border-gray-200 rounded-lg p-6 text-center mb-3">
                    <p className="text-xs text-gray-400 mb-2">No image configured</p>
                  </div>
                )}
                <div className="flex gap-2">
                  <label className="px-3 py-1.5 border border-gray-200 rounded-md text-xs text-gray-600 cursor-pointer hover:border-accent transition-colors">
                    Upload Image
                    <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                  </label>
                  <input type="text" value={editing.image || ''} onChange={e => setEditing({ ...editing, image: e.target.value })}
                    placeholder="Or paste image URL" className="flex-1 px-3 py-1.5 border border-gray-200 rounded-md text-xs focus:outline-none focus:border-accent" />
                </div>
              </div>

              {/* Image provenance — UNIT AG. The ONE lawful-value list is the
                  exported constant (no hand-typed options); '' = UNVERIFIED. */}
              <div>
                <label className="text-sm font-medium text-gray-700 mb-2 block">Image provenance</label>
                <select
                  value={editing.image_source || ''}
                  onChange={e => setEditing({ ...editing, image_source: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:border-accent"
                >
                  <option value="">Unverified (no recorded source)</option>
                  {IMAGE_SOURCES.map(s => (
                    <option key={s} value={s}>{IMAGE_SOURCE_LABELS[s]}</option>
                  ))}
                </select>
                <p className="text-xs text-gray-400 mt-1">Where the image came from. An image taken from a listing is Program Content and must not be stored.</p>
              </div>

              {/* Parent */}
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">Parent Category</label>
                <select
                  value={editing.parent_id || ''}
                  onChange={e => setEditing({ ...editing, parent_id: e.target.value || null })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm bg-white focus:outline-none focus:border-accent"
                >
                  <option value="">None (main category)</option>
                  {parents.filter(p => p.id !== editing.id).map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              {/* Sort Order */}
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">Sort Order</label>
                <input
                  type="number"
                  value={editing.sort_order ?? 0}
                  onChange={e => setEditing({ ...editing, sort_order: parseInt(e.target.value) || 0 })}
                  className="w-24 px-3 py-2 border border-gray-200 rounded-md text-sm focus:outline-none focus:border-accent"
                />
              </div>

              {/* Featured */}
              <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                <input type="checkbox" checked={editing.is_featured || false}
                  onChange={e => setEditing({ ...editing, is_featured: e.target.checked })} />
                Featured on homepage
              </label>

              {/* SEO */}
              <details className="border border-gray-100 rounded-md">
                <summary className="px-3 py-2 text-sm font-medium text-gray-500 cursor-pointer hover:text-gray-700">SEO Settings</summary>
                <div className="p-3 space-y-3 border-t border-gray-100">
                  <div>
                    <label className="text-xs font-medium text-gray-500 mb-1 block">SEO Title</label>
                    <input type="text" value={editing.seo_title || ''} onChange={e => setEditing({ ...editing, seo_title: e.target.value })}
                      className="w-full px-3 py-1.5 border border-gray-200 rounded-md text-xs focus:outline-none focus:border-accent" placeholder="Custom page title" />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-gray-500 mb-1 block">SEO Description</label>
                    <textarea rows={2} value={editing.seo_description || ''} onChange={e => setEditing({ ...editing, seo_description: e.target.value })}
                      className="w-full px-3 py-1.5 border border-gray-200 rounded-md text-xs focus:outline-none focus:border-accent" placeholder="Custom meta description" />
                  </div>
                </div>
              </details>
            </div>

            <div className="flex justify-end gap-2 mt-6">
              <button onClick={() => setEditing(null)} className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700">Cancel</button>
              <button onClick={handleSave} className="px-4 py-2 bg-accent text-white text-sm rounded-md hover:bg-accent-light transition-colors">Save</button>
            </div>
          </div>
        </div>
      )}

      {/* Search — filters both views; matching branches auto-expand. */}
      <div className="flex items-center gap-3 mb-4">
        <input
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search departments, categories, subcategories…"
          className="w-full max-w-sm px-3 py-2 border border-gray-200 rounded-md text-sm focus:outline-none focus:border-accent"
        />
        {q && (
          <span className="text-xs text-gray-400">
            {viewMode === 'tree'
              ? `${visibleDepartments.length} matching department${visibleDepartments.length === 1 ? '' : 's'}`
              : `${flatVisible.length} matching node${flatVisible.length === 1 ? '' : 's'}`}
            <button onClick={() => setQuery('')} className="ml-2 text-accent hover:underline">Clear</button>
          </span>
        )}
      </div>

      {/* Category list */}
      {viewMode === 'tree' ? (
        /* Tree view */
        <div className="space-y-4">
          {loading ? (
            <div className="text-center py-12 text-gray-400 text-sm">Loading...</div>
          ) : departments.length === 0 ? (
            <div className="text-center py-12 text-gray-400 text-sm">No categories yet</div>
          ) : visibleDepartments.length === 0 ? (
            <div className="text-center py-12 text-gray-400 text-sm">No matches for “{query.trim()}”</div>
          ) : (
            visibleDepartments.map(parent => {
              const deptCounts = countDescendants(parent.id);
              const open = q ? true : !collapsed.has(parent.id);
              return (
                <div key={parent.id} className="bg-white border border-gray-100 rounded-lg overflow-hidden">
                  {/* Department row */}
                  <div className="flex items-center gap-3 p-4 border-b border-gray-50">
                    {childCount(parent.id) > 0 ? (
                      <button
                        onClick={() => toggleCollapsed(parent.id)}
                        title={open ? 'Collapse this department' : 'Expand this department'}
                        aria-expanded={open}
                        className="w-4 flex-shrink-0 text-gray-500 hover:text-accent text-[11px]"
                      >{open ? '▼' : '▶'}</button>
                    ) : (
                      <span className="w-4 flex-shrink-0" aria-hidden="true" />
                    )}
                    <div className="w-12 h-10 flex-shrink-0 rounded-md overflow-hidden bg-gray-50">
                      {parent.image ? (
                        <img src={parent.image} alt={parent.name} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-gray-300 text-[10px]">—</div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-gray-800">{parent.name}</h3>
                        <span className="text-[10px] px-1.5 py-0.5 bg-gray-50 text-gray-400 rounded">Department</span>
                        {parent.is_featured ? (
                          <span className="text-[10px] px-1.5 py-0.5 bg-accent/5 text-accent rounded">Featured</span>
                        ) : null}
                      </div>
                      {parent.description && (
                        <p className="text-xs text-gray-400 mt-0.5 line-clamp-1">{parent.description}</p>
                      )}
                      <p className="text-[10px] text-gray-300 mt-0.5">
                        {deptCounts.categories} categories · {deptCounts.subcategories} subcategories · {subtreeProducts(parent.id)} products · /category/{parent.slug}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button onClick={() => handleMoveOrder(parent, 'up')} title="Move up" className="p-1.5 text-gray-300 hover:text-gray-500 text-xs">↑</button>
                      <button onClick={() => handleMoveOrder(parent, 'down')} title="Move down" className="p-1.5 text-gray-300 hover:text-gray-500 text-xs">↓</button>
                      <button onClick={() => setEditing(parent)} className="px-2.5 py-1 text-xs text-gray-400 hover:text-accent border border-gray-100 rounded hover:border-accent/30 transition-colors">Edit</button>
                      <button onClick={() => setEditing({ name: '', slug: '', description: '', image: '', parent_id: parent.id, is_featured: false, sort_order: childCount(parent.id) })}
                        className="px-2.5 py-1 text-xs text-accent bg-accent/5 rounded hover:bg-accent/10 transition-colors">+ Category</button>
                      <button onClick={() => handleDeleteCheck(parent)} className="px-2.5 py-1 text-xs text-gray-300 hover:text-red-500 transition-colors">Delete</button>
                    </div>
                  </div>

                  {/* Category + subcategory tree */}
                  {!open ? null : childCount(parent.id) > 0 ? (
                    <div>{renderTreeRows(parent.id, 1)}</div>
                  ) : (
                    <div className="px-4 py-3 pl-10 text-xs text-gray-300">No categories yet</div>
                  )}
                </div>
              );
            })
          )}

          {/* Parked legacy storage — behind a disclosure so it cannot be mistaken
              for a department. Nothing is deleted; the rows keep their chains. */}
          {!loading && parkedRoot && childCount(parkedRoot.id) > 0 && (!q || subtreeMatches(parkedRoot)) && (
            <details open={q ? true : undefined} className="bg-white border border-dashed border-gray-200 rounded-lg overflow-hidden">
              <summary className="px-4 py-3 text-xs text-gray-500 cursor-pointer hover:text-gray-700">
                Legacy storage (parked) — {childCount(parkedRoot.id)} retired branches, {subtreeProducts(parkedRoot.id)} products, never routed
              </summary>
              <div className="border-t border-gray-50">{renderTreeRows(parkedRoot.id, 1)}</div>
            </details>
          )}
        </div>
      ) : (
        /* Flat table view */
        <div className="bg-white border border-gray-100 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="p-3 text-left text-xs font-medium text-gray-500">Image</th>
                <th className="p-3 text-left text-xs font-medium text-gray-500">Name</th>
                <th className="p-3 text-left text-xs font-medium text-gray-500 hidden sm:table-cell">Level</th>
                <th className="p-3 text-left text-xs font-medium text-gray-500 hidden sm:table-cell">Parent</th>
                <th className="p-3 text-left text-xs font-medium text-gray-500 hidden md:table-cell">Products</th>
                <th className="p-3 text-left text-xs font-medium text-gray-500 hidden md:table-cell">Order</th>
                <th className="p-3 text-left text-xs font-medium text-gray-500 hidden md:table-cell">Featured</th>
                <th className="p-3 text-right text-xs font-medium text-gray-500">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} className="p-8 text-center text-gray-400">Loading...</td></tr>
              ) : flatVisible.length === 0 ? (
                <tr><td colSpan={8} className="p-8 text-center text-gray-400">{q ? `No matches for “${query.trim()}”` : 'No categories'}</td></tr>
              ) : (
                flatVisible.map(c => (
                  <tr key={c.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="p-2 w-14">
                      {c.image ? (
                        <img src={c.image} alt={c.name} className="w-10 h-8 object-cover rounded" />
                      ) : (
                        <div className="w-10 h-8 bg-gray-100 rounded flex items-center justify-center text-gray-300 text-[10px]">—</div>
                      )}
                    </td>
                    <td className="p-3 font-medium text-gray-800">
                      <div className={c.level === 2 ? 'pl-4' : c.level >= 3 ? 'pl-8' : ''}>
                        {c.level > 1 && <span className="text-gray-300 mr-2">└</span>}
                        {c.name}
                        {c.description && <p className="text-[11px] text-gray-400 font-normal mt-0.5 line-clamp-1">{c.description}</p>}
                      </div>
                    </td>
                    <td className="p-3 text-gray-500 hidden sm:table-cell text-xs">
                      {c.slug === PARKED_SLUG ? 'Parked' : c.level === 1 ? 'Department' : c.level === 2 ? 'Category' : 'Subcategory'}
                    </td>
                    <td className="p-3 text-gray-500 hidden sm:table-cell text-xs">{c.parent_name || '—'}</td>
                    <td className="p-3 text-gray-400 hidden md:table-cell text-xs whitespace-nowrap">{subtreeProducts(c.id)} products</td>
                    <td className="p-3 text-gray-400 hidden md:table-cell text-xs">{c.sort_order}</td>
                    <td className="p-3 hidden md:table-cell">{c.is_featured ? <span className="text-xs text-accent">✓</span> : ''}</td>
                    <td className="p-3 text-right">
                      <button onClick={() => setEditing(c)} className="text-xs text-gray-400 hover:text-accent mr-3">Edit</button>
                      <button onClick={() => handleDeleteCheck(c)} className="text-xs text-gray-400 hover:text-red-500">Delete</button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
