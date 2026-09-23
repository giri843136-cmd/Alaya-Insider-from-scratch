'use client';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { useToast } from '@/components/admin/ToastProvider';
import ProductPicker from '@/components/admin/ProductPicker';

import { useState, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';

export default function EditArticle() {
  const { id } = useParams();
  const router = useRouter();
  const [form, setForm] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  // Step 4: quiet auto-dismissing success; persistent-until-dismissed failure.
  const { success: showSuccess, error: showError } = useToast();
  const contentRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    adminFetch(`/api/admin/articles/${id}`).then(r => r.json()).then(d => {
      if (d.article) {
        const a = d.article;
        // related_products is stored as JSON-in-TEXT — normalize to a real
        // array in state so the PUT single-encodes it (never double-encodes).
        try {
          a.related_products = typeof a.related_products === 'string'
            ? JSON.parse(a.related_products || '[]')
            : (a.related_products || []);
        } catch { a.related_products = []; }
        setForm(a);
      }
    });
  }, [id]);

  // P9: explicit marker insertion at the author's cursor — never inferred.
  const insertMarker = (slug: string) => {
    setForm((f: any) => {
      if (!f) return f;
      const marker = `[product:${slug}]`;
      const ta = contentRef.current;
      const at = ta?.selectionStart ?? (f.content || '').length;
      const before = (f.content || '').slice(0, at);
      const after = (f.content || '').slice(ta?.selectionEnd ?? at);
      return { ...f, content: `${before}${marker}${after}` };
    });
    requestAnimationFrame(() => contentRef.current?.focus());
  };
  const addRelated = (slug: string) =>
    setForm((f: any) => ({ ...f, related_products: [...new Set([...(f.related_products || []), slug])] }));
  const removeRelated = (slug: string) =>
    setForm((f: any) => ({ ...f, related_products: (f.related_products || []).filter((s: string) => s !== slug) }));

  const handleSave = async () => {
    if (!form) return;
    setSaving(true);
    try {
      await writeAdmin(`/api/admin/articles/${id}`, {
        method: 'PUT', body: JSON.stringify(form),
      });
      showSuccess('Saved');
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Save failed');
      showError(`${msg} — the article was not saved`);
    }
    setSaving(false);
  };

  if (!form) return <p className="text-gray-400 text-sm">Loading...</p>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-gray-800">Edit Article</h1>
        <div className="flex gap-2">
          <select value={form.status} onChange={e => setForm((f: any) => ({ ...f, status: e.target.value }))}
            className="px-3 py-2 border border-gray-200 rounded-md text-sm bg-white">
            <option value="draft">Draft</option><option value="published">Published</option>
          </select>
          <button onClick={handleSave} disabled={saving} className="px-5 py-2 bg-accent text-white text-sm rounded-md disabled:opacity-50">
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
      <div className="bg-white border border-gray-100 rounded-lg p-6 space-y-5 max-w-2xl">
        {form && (
          <ProductPicker
            onInsertMarker={insertMarker}
            relatedSlugs={form.related_products || []}
            onAddRelated={addRelated}
            onRemoveRelated={removeRelated}
          />
        )}
        <div><label className="text-sm font-medium mb-1 block">Title</label>
          <input type="text" value={form.title} onChange={e => setForm((f: any) => ({ ...f, title: e.target.value }))}
            className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
        <div><label className="text-sm font-medium mb-1 block">Subtitle</label>
          <input type="text" value={form.subtitle || ''} onChange={e => setForm((f: any) => ({ ...f, subtitle: e.target.value }))}
            className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
        <div><label className="text-sm font-medium mb-1 block">Excerpt</label>
          <textarea rows={2} value={form.excerpt || ''} onChange={e => setForm((f: any) => ({ ...f, excerpt: e.target.value }))}
            className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
        <div><label className="text-sm font-medium mb-1 block">Content (HTML)</label>
          <textarea ref={contentRef} rows={12} value={form.content || ''} onChange={e => setForm((f: any) => ({ ...f, content: e.target.value }))}
            className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm font-mono" /></div>
        <div><label className="text-sm font-medium mb-1 block">SEO Title</label>
          <input type="text" value={form.seo_title || ''} onChange={e => setForm((f: any) => ({ ...f, seo_title: e.target.value }))}
            className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
        <div><label className="text-sm font-medium mb-1 block">Meta Description</label>
          <textarea rows={2} value={form.seo_description || ''} onChange={e => setForm((f: any) => ({ ...f, seo_description: e.target.value }))}
            className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
      </div>
    </div>
  );
}
