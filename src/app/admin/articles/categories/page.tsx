'use client';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { useToast } from '@/components/admin/ToastProvider';
import { useState, useEffect } from 'react';
import Link from 'next/link';

export default function ArticleCategories() {
  const [categories, setCategories] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const { error: showError, success: showSuccess } = useToast() as any;

  const load = () => adminFetch('/api/admin/article-categories').then((r) => r.json()).then((d) => setCategories(d.categories || []));
  useEffect(() => { load(); }, []);

  const fail = (e: any) => showError?.(e instanceof AdminWriteError ? e.error : (e?.message || 'Failed'));

  const create = async () => {
    if (!name.trim()) return;
    try {
      await writeAdmin('/api/admin/article-categories', { method: 'POST', body: JSON.stringify({ name: name.trim() }) });
      setName(''); showSuccess?.('Category created'); load();
    } catch (e) { fail(e); }
  };
  const rename = async (id: string) => {
    if (!editName.trim()) return;
    try {
      await writeAdmin('/api/admin/article-categories', { method: 'PATCH', body: JSON.stringify({ id, name: editName.trim() }) });
      setEditing(null); showSuccess?.('Category renamed'); load();
    } catch (e) { fail(e); }
  };
  const remove = async (id: string) => {
    if (!confirm('Delete this category? Only empty categories can be deleted.')) return;
    try {
      await writeAdmin(`/api/admin/article-categories?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      showSuccess?.('Category deleted'); load();
    } catch (e) { fail(e); }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-gray-800">Article categories</h1>
        <Link href="/admin/articles" className="text-sm underline">← Articles</Link>
      </div>
      <div className="bg-white border border-gray-100 rounded-lg p-4 mb-6 flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New category name" className="flex-1 border rounded-md px-3 py-2 text-sm" />
        <button onClick={create} className="px-4 py-2 bg-accent text-white text-sm rounded-md">Add category</button>
      </div>
      <div className="bg-white border border-gray-100 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr><th className="text-left px-4 py-3">Name</th><th className="text-left px-4 py-3">Slug</th><th className="px-4 py-3" /></tr>
          </thead>
          <tbody>
            {categories.map((c: any) => (
              <tr key={c.id} className="border-b border-gray-50">
                <td className="px-4 py-3">
                  {editing === c.id ? (
                    <input value={editName} onChange={(e) => setEditName(e.target.value)} className="border rounded px-2 py-1" />
                  ) : c.name}
                </td>
                <td className="px-4 py-3 text-gray-500">{c.slug}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {editing === c.id ? (
                    <>
                      <button onClick={() => rename(c.id)} className="mr-3 text-accent">Save</button>
                      <button onClick={() => setEditing(null)} className="mr-3">Cancel</button>
                    </>
                  ) : (
                    <button onClick={() => { setEditing(c.id); setEditName(c.name); }} className="mr-3 text-accent">Rename</button>
                  )}
                  <button onClick={() => remove(c.id)} className="text-red-600">Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
