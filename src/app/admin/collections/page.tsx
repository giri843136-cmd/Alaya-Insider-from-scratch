'use client';
/**
 * COLLECTIONS — the panel screen that could not add anything.
 *
 * Owner, 2026-11-30: "i cant able to add collections, in admin pannel."
 * He was right: this page only ever rendered a table. The create/update/delete
 * endpoints existed (canonical /api/collections), but the screen had no form, no
 * buttons and no admin-namespaced [id] route to reach them, so a collection
 * could only be made in a database client.
 *
 * Now it is a working editor:
 *   • New collection — name, slug (auto), description, cover, order, live switch
 *   • Products — searched and picked explicitly from the catalogue, reordered by
 *     the order you add them, removed one at a time
 *   • Edit / View / Delete per row, and the row list shows switched-off
 *     collections too (the admin read does not hide what the panel hid)
 *
 * Everything writes through /api/admin/collections*; the booth never talks to a
 * non-admin endpoint.
 */
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import CollectionFillPanel from '@/components/admin/CollectionFillPanel';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';

type Member = { product_id: string; name: string; slug: string; primary_image?: string };
type Collection = {
  id: string;
  name: string;
  slug: string;
  description: string;
  cover_image: string;
  sort_order: number;
  is_active: number;
  seo_title?: string;
  seo_description?: string;
  product_count: number;
  products?: Member[];
};

const emptyDraft = () => ({
  id: '' as string,
  name: '',
  slug: '',
  description: '',
  cover_image: '',
  sort_order: 0,
  is_active: true,
  seo_title: '',
  seo_description: '',
});

export default function AdminCollections() {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(emptyDraft());
  const [members, setMembers] = useState<Member[]>([]);
  const [slugTouched, setSlugTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [q, setQ] = useState('');
  const [hits, setHits] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);

  // No setState before the first await: the effect below calls this, and a
  // synchronous setState inside an effect is the cascading-render lint error.
  // `loading` starts true and is only ever cleared when the read resolves.
  const load = async () => {
    try {
      const res = await adminFetch('/api/admin/collections');
      const data = await res.json();
      setCollections(data.collections || []);
    } catch {
      setError('Could not load collections.');
    } finally {
      setLoading(false);
    }
  };

  // First read inline (async all the way through) so the effect never sets state
  // synchronously; `load` stays for refreshes triggered by a save or a delete.
  useEffect(() => {
    let alive = true;
    adminFetch('/api/admin/collections')
      .then((res) => res.json())
      .then((data) => {
        if (!alive) return;
        setCollections(data.collections || []);
        setLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setError('Could not load collections.');
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const openNew = () => {
    setDraft(emptyDraft());
    setMembers([]);
    setSlugTouched(false);
    setError('');
    setNotice('');
    setEditing(true);
  };

  const openEdit = (c: Collection) => {
    setDraft({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description || '',
      cover_image: c.cover_image || '',
      sort_order: Number(c.sort_order) || 0,
      is_active: c.is_active !== 0,
      seo_title: c.seo_title || '',
      seo_description: c.seo_description || '',
    });
    setMembers(c.products || []);
    setSlugTouched(true);
    setError('');
    setNotice('');
    setEditing(true);
  };

  const slugify = (value: string) =>
    value
      .toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

  const onName = (value: string) => {
    setDraft((d) => ({ ...d, name: value, slug: slugTouched ? d.slug : slugify(value) }));
  };

  const searchProducts = async () => {
    const text = q.trim();
    if (text.length < 2) return;
    setSearching(true);
    try {
      const res = await adminFetch(`/api/admin/products?search=${encodeURIComponent(text)}&limit=8`);
      const data = await res.json();
      setHits(data.products || []);
    } catch {
      setHits([]);
    } finally {
      setSearching(false);
    }
  };

  const addMember = (p: any) => {
    if (members.some((m) => m.product_id === p.id)) return;
    setMembers((m) => [
      ...m,
      { product_id: p.id, name: p.name, slug: p.slug, primary_image: p.primary_image },
    ]);
  };

  const removeMember = (id: string) =>
    setMembers((m) => m.filter((x) => x.product_id !== id));

  const move = (index: number, direction: -1 | 1) => {
    setMembers((list) => {
      const next = [...list];
      const target = index + direction;
      if (target < 0 || target >= next.length) return list;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const save = async () => {
    if (!draft.name.trim()) {
      setError('A collection needs a name.');
      return;
    }
    setBusy(true);
    setError('');
    const payload = {
      name: draft.name.trim(),
      slug: draft.slug.trim() || slugify(draft.name),
      description: draft.description,
      cover_image: draft.cover_image,
      sort_order: Number(draft.sort_order) || 0,
      is_active: draft.is_active,
      seo_title: draft.seo_title,
      seo_description: draft.seo_description,
      product_ids: members.map((m) => m.product_id),
    };
    try {
      const url = draft.id ? `/api/admin/collections/${draft.id}` : '/api/admin/collections';
      // writeAdmin, not adminFetch (write choke point): it throws on any non-2xx,
      // so the success branch below is structurally unreachable on a failure.
      await writeAdmin(url, {
        method: draft.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      setNotice(draft.id ? 'Collection updated.' : 'Collection created.');
      setEditing(false);
      await load();
    } catch (e) {
      setError(e instanceof AdminWriteError ? e.message : 'Save failed — check the connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (c: Collection) => {
    if (!window.confirm(`Delete “${c.name}”? Its product links go with it; the products themselves stay.`)) return;
    setBusy(true);
    try {
      await writeAdmin(`/api/admin/collections/${c.id}`, { method: 'DELETE' });
      setNotice(`“${c.name}” deleted.`);
      await load();
    } catch (e) {
      setError(e instanceof AdminWriteError ? e.message : 'Delete failed — check the connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const liveCount = useMemo(() => collections.filter((c) => c.is_active !== 0).length, [collections]);

  return (
    <div>
      <CollectionFillPanel />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-800">Collections</h1>
          <p className="mt-1 text-xs text-gray-500">
            {collections.length} collections · {liveCount} live. A collection is a hand-picked set of products with its own page.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="rounded-md bg-gray-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-gray-800"
        >
          + New collection
        </button>
      </div>

      {notice && <p className="mb-4 rounded-md border border-green-100 bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</p>}
      {error && !editing && <p className="mb-4 rounded-md border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {editing && (
        <section className="mb-8 rounded-lg border border-gray-200 bg-white">
          <div className="border-b border-gray-100 px-4 py-3">
            <h2 className="text-sm font-semibold text-gray-800">
              {draft.id ? 'Edit collection' : 'New collection'}
            </h2>
          </div>

          <div className="grid gap-4 p-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-600">Name</span>
              <input
                value={draft.name}
                onChange={(e) => onName(e.target.value)}
                className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm"
                placeholder="Cosy Nursery Essentials"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-600">URL slug</span>
              <input
                value={draft.slug}
                onChange={(e) => { setSlugTouched(true); setDraft((d) => ({ ...d, slug: slugify(e.target.value) })); }}
                className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm font-mono text-xs"
                placeholder="cosy-nursery-essentials"
              />
              <span className="mt-1 block text-[11px] text-gray-400">/collections/{draft.slug || '…'}</span>
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-medium text-gray-600">Description</span>
              <textarea
                value={draft.description}
                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                rows={2}
                className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-600">Cover image URL</span>
              <input
                value={draft.cover_image}
                onChange={(e) => setDraft((d) => ({ ...d, cover_image: e.target.value }))}
                className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm font-mono text-xs"
                placeholder="/api/uploads/…jpg"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-gray-600">Sort order</span>
                <input
                  type="number"
                  value={draft.sort_order}
                  onChange={(e) => setDraft((d) => ({ ...d, sort_order: Number(e.target.value) }))}
                  className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm"
                />
              </label>
              <label className="flex items-end gap-2 pb-2">
                <input
                  type="checkbox"
                  checked={draft.is_active}
                  onChange={(e) => setDraft((d) => ({ ...d, is_active: e.target.checked }))}
                  className="h-4 w-4"
                />
                <span className="text-xs font-medium text-gray-600">Live on the site</span>
              </label>
            </div>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-600">SEO title (optional)</span>
              <input
                value={draft.seo_title}
                onChange={(e) => setDraft((d) => ({ ...d, seo_title: e.target.value }))}
                className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-600">SEO description (optional)</span>
              <input
                value={draft.seo_description}
                onChange={(e) => setDraft((d) => ({ ...d, seo_description: e.target.value }))}
                className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm"
              />
            </label>
          </div>

          <div className="border-t border-gray-100 p-4">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
              Products in this collection ({members.length})
            </h3>

            <div className="flex flex-wrap gap-2">
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); searchProducts(); } }}
                placeholder="Search products by name"
                className="min-w-[220px] flex-1 rounded-md border border-gray-200 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={searchProducts}
                disabled={searching || q.trim().length < 2}
                className="rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 disabled:opacity-50"
              >
                {searching ? 'Searching…' : 'Search'}
              </button>
            </div>

            {hits.length > 0 && (
              <ul className="mt-2 max-h-56 overflow-auto rounded-md border border-gray-100">
                {hits.map((p) => {
                  const already = members.some((m) => m.product_id === p.id);
                  return (
                    <li key={p.id} className="flex items-center gap-2 border-b border-gray-50 px-3 py-2 last:border-0">
                      <span className="min-w-0 flex-1 truncate text-sm text-gray-800">{p.name}</span>
                      <button
                        type="button"
                        onClick={() => addMember(p)}
                        disabled={already}
                        className="rounded border border-gray-300 px-2 py-1 text-xs font-semibold text-gray-700 disabled:opacity-40"
                      >
                        {already ? 'Added' : 'Add'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {members.length === 0 ? (
              <p className="mt-3 text-xs text-gray-400">No products yet — search above and add them in the order you want them shown.</p>
            ) : (
              <ol className="mt-3 space-y-1">
                {members.map((m, i) => (
                  <li key={m.product_id} className="flex items-center gap-2 rounded-md border border-gray-100 px-2 py-1.5">
                    <span className="w-5 text-right text-[11px] text-gray-400">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-sm text-gray-800">{m.name}</span>
                    <button type="button" onClick={() => move(i, -1)} className="rounded border border-gray-200 px-1.5 text-xs text-gray-500" aria-label={`Move ${m.name} up`}>↑</button>
                    <button type="button" onClick={() => move(i, 1)} className="rounded border border-gray-200 px-1.5 text-xs text-gray-500" aria-label={`Move ${m.name} down`}>↓</button>
                    <button type="button" onClick={() => removeMember(m.product_id)} className="rounded border border-gray-200 px-2 text-xs text-red-600" aria-label={`Remove ${m.name}`}>Remove</button>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {error && <p className="px-4 pb-2 text-sm text-red-700">{error}</p>}

          <div className="flex items-center gap-2 border-t border-gray-100 px-4 py-3">
            <button
              type="button"
              onClick={save}
              disabled={busy}
              className="rounded-md bg-gray-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? 'Saving…' : draft.id ? 'Save changes' : 'Create collection'}
            </button>
            <button
              type="button"
              onClick={() => { setEditing(false); setError(''); }}
              className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700"
            >
              Cancel
            </button>
          </div>
        </section>
      )}

      <div className="overflow-hidden rounded-lg border border-gray-100 bg-white">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-100 bg-gray-50">
            <tr>
              <th className="p-3 text-left text-xs font-medium text-gray-500">Name</th>
              <th className="hidden p-3 text-left text-xs font-medium text-gray-500 sm:table-cell">Products</th>
              <th className="hidden p-3 text-left text-xs font-medium text-gray-500 sm:table-cell">Status</th>
              <th className="p-3 text-right text-xs font-medium text-gray-500">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={4} className="p-8 text-center text-gray-400">Loading...</td></tr>
            ) : collections.length === 0 ? (
              <tr><td colSpan={4} className="p-8 text-center text-gray-400">No collections yet — “New collection” makes the first one.</td></tr>
            ) : (
              collections.map((c) => (
                <tr key={c.id} className="border-b border-gray-50 hover:bg-gray-50">
                  <td className="p-3">
                    <span className="font-medium text-gray-800">{c.name}</span>
                    <span className="block font-mono text-[11px] text-gray-400">/collections/{c.slug}</span>
                  </td>
                  <td className="hidden p-3 text-gray-500 sm:table-cell">{c.product_count}</td>
                  <td className="hidden p-3 sm:table-cell">
                    <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${c.is_active !== 0 ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                      {c.is_active !== 0 ? 'Live' : 'Hidden'}
                    </span>
                  </td>
                  <td className="p-3 text-right">
                    <button type="button" onClick={() => openEdit(c)} className="text-xs font-medium text-gray-700 hover:text-gray-900">Edit</button>
                    <Link href={`/collections/${c.slug}`} target="_blank" className="ml-3 text-xs text-gray-400 hover:text-accent">View</Link>
                    <button type="button" onClick={() => remove(c)} disabled={busy} className="ml-3 text-xs text-red-600 hover:text-red-700 disabled:opacity-50">Delete</button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
