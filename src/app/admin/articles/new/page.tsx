'use client';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { useToast } from '@/components/admin/ToastProvider';
import ProductPicker from '@/components/admin/ProductPicker';

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import slugify from 'slugify';
// UNIT AC3 (owner ruling, 2026-09-28): the soft-flag banner — advisory only,
// the save always succeeds; claimFlags arrives in the POST answer.
import { ClaimFlagBanner, type ClaimFlag } from '@/lib/claim-flag';

export default function NewArticle() {
  const [form, setForm] = useState({
    title: '', slug: '', subtitle: '', content: '', excerpt: '', featured_image: '',
    category_id: '', status: 'draft', is_featured: false, reading_time: 0,
    seo_title: '', seo_description: '', related_products: [] as string[],
    test_period: '', test_method: '', reviewer_name: '', reviewer_date: '', verdict: '',
  });
  const [categories, setCategories] = useState<Array<{ id: string; name: string; slug: string }>>([]);
  const [saving, setSaving] = useState(false);
  // Step 4: quiet auto-dismissing success; persistent-until-dismissed failure.
  const { error: showError } = useToast();

  useEffect(() => {
    adminFetch('/api/admin/article-categories')
      .then((r) => (r.ok ? r.json() : { categories: [] }))
      .then((d) => setCategories(d.categories || []))
      .catch(() => {});
  }, []);
  const router = useRouter();
  const contentRef = useRef<HTMLTextAreaElement | null>(null);
  // UNIT AC3: advisory flags from the last save (null until the first save).
  const [claimFlags, setClaimFlags] = useState<ClaimFlag[] | null>(null);

  // P9: explicit marker insertion at the author's cursor — never inferred.
  const insertMarker = (slug: string) => {
    setForm((f) => {
      const marker = `[product:${slug}]`;
      const ta = contentRef.current;
      const at = ta?.selectionStart ?? f.content.length;
      return { ...f, content: f.content.slice(0, at) + marker + f.content.slice(ta?.selectionEnd ?? at) };
    });
    requestAnimationFrame(() => contentRef.current?.focus());
  };
  const addRelated = (slug: string) =>
    setForm((f) => ({ ...f, related_products: [...new Set([...f.related_products, slug])] }));
  const removeRelated = (slug: string) =>
    setForm((f) => ({ ...f, related_products: f.related_products.filter((s) => s !== slug) }));

  const handleSave = async () => {
    if (!form.title.trim()) {
      showError('Article title is required.');
      return;
    }
    setSaving(true);
    const slug = form.slug || slugify(form.title, { lower: true, strict: true });
    try {
      const data = await writeAdmin('/api/admin/articles', {
        method: 'POST',
        body: JSON.stringify({ ...form, slug }),
      });
      // UNIT AC3: capture the advisory flags (save already succeeded) so the
      // banner is visible if navigation back to the list is interrupted.
      setClaimFlags(Array.isArray(data?.claimFlags) ? data.claimFlags : []);
      router.push('/admin/articles');
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Save failed');
      showError(`${msg} — the article was not created`);
    }
    setSaving(false);
  };

  return (
    <div>
      {/* UNIT AC3: amber advisory — renders nothing until a save returns flags. */}
      {claimFlags && <ClaimFlagBanner flags={claimFlags} />}
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-gray-800">New Article</h1>
        <div className="flex gap-2">
          <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))}
            className="px-3 py-2 border border-gray-200 rounded-md text-sm bg-white">
            <option value="draft">Draft</option>
            <option value="published">Published</option>
          </select>
          <button onClick={handleSave} disabled={saving}
            className="px-5 py-2 bg-accent text-white text-sm rounded-md disabled:opacity-50">
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
      <div className="bg-white border border-gray-100 rounded-lg p-6 space-y-5 max-w-2xl">
        <ProductPicker
          onInsertMarker={insertMarker}
          relatedSlugs={form.related_products}
          onAddRelated={addRelated}
          onRemoveRelated={removeRelated}
        />
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1 block">Title</label>
          <input type="text" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
            className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
        </div>
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1 block">Category</label>
          <select value={form.category_id} onChange={e => setForm(f => ({ ...f, category_id: e.target.value }))}
            className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm bg-white">
            <option value="">Uncategorised</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1 block">Subtitle</label>
          <input type="text" value={form.subtitle} onChange={e => setForm(f => ({ ...f, subtitle: e.target.value }))}
            className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
        </div>
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1 block">Excerpt</label>
          <textarea rows={2} value={form.excerpt} onChange={e => setForm(f => ({ ...f, excerpt: e.target.value }))}
            className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
        </div>
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1 block">Content (HTML)</label>
          <textarea ref={contentRef} rows={12} value={form.content} onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
            className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm font-mono" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-sm font-medium text-gray-700 mb-1 block">Reading Time (min)</label>
            <input type="number" value={form.reading_time} onChange={e => setForm(f => ({ ...f, reading_time: parseInt(e.target.value) || 0 }))}
              className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
          </div>
          <div>
            <label className="text-sm font-medium text-gray-700 mb-1 block">Featured Image URL</label>
            <input type="text" value={form.featured_image} onChange={e => setForm(f => ({ ...f, featured_image: e.target.value }))}
              className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-600">
          <input type="checkbox" checked={form.is_featured} onChange={e => setForm(f => ({ ...f, is_featured: e.target.checked }))} />
          Featured Article
        </label>
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1 block">SEO Title</label>
          <input type="text" value={form.seo_title} onChange={e => setForm(f => ({ ...f, seo_title: e.target.value }))}
            className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
        </div>
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1 block">Meta Description</label>
          <textarea rows={2} value={form.seo_description} onChange={e => setForm(f => ({ ...f, seo_description: e.target.value }))}
            className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
        </div>
        {/* UNIT P2: the five review-basis fields — the SAME gate the product
            path uses. An experiential claim in the title or excerpt cannot
            be PUBLISHED until these are filled; drafts pass freely. */}
        <div className="border-t border-gray-200 pt-4">
          <p className="text-xs font-medium text-gray-500 mb-3">Review basis (required to publish a title or excerpt that makes an experience claim — e.g. &quot;Honest Review&quot;, &quot;a three-month test&quot;)</p>
          <div className="grid grid-cols-2 gap-4">
            <div><label className="text-xs text-gray-500 mb-1 block">Test period</label>
              <input type="text" value={form.test_period} onChange={e => setForm(f => ({ ...f, test_period: e.target.value }))}
                placeholder="e.g. three months" className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
            <div><label className="text-xs text-gray-500 mb-1 block">Reviewer name</label>
              <input type="text" value={form.reviewer_name} onChange={e => setForm(f => ({ ...f, reviewer_name: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
            <div><label className="text-xs text-gray-500 mb-1 block">Reviewer date</label>
              <input type="text" value={form.reviewer_date} onChange={e => setForm(f => ({ ...f, reviewer_date: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
          </div>
          <div className="mt-3"><label className="text-xs text-gray-500 mb-1 block">Test method</label>
            <textarea rows={2} value={form.test_method} onChange={e => setForm(f => ({ ...f, test_method: e.target.value }))}
              className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
          <div className="mt-3"><label className="text-xs text-gray-500 mb-1 block">Verdict</label>
            <textarea rows={2} value={form.verdict} onChange={e => setForm(f => ({ ...f, verdict: e.target.value }))}
              className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" /></div>
        </div>
      </div>
    </div>
  );
}
