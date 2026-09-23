'use client';
/**
 * P9 (owner ruling 2026-09-23): EXPLICIT product reference picker.
 *
 * The author searches the catalogue (admin products twin — the same
 * allow-listed rows the public API serves) and either inserts an explicit
 * [product:slug] marker at the cursor (inline body link) or adds the product
 * to the article's related_products column (the "Products referenced in this
 * article" block). Nothing is inferred from the article text: every product
 * link in a published article was named here by a person, which is the
 * mechanism the owner approved to avoid links to the wrong product.
 */
import { adminFetch } from '@/lib/admin-auth-context';
import { useState } from 'react';

export default function ProductPicker({ onInsertMarker, relatedSlugs, onAddRelated, onRemoveRelated }: {
  onInsertMarker: (slug: string) => void;
  relatedSlugs: string[];
  onAddRelated: (slug: string) => void;
  onRemoveRelated: (slug: string) => void;
}) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const search = async () => {
    if (!q.trim()) return;
    setBusy(true);
    setErr('');
    try {
      const r = await adminFetch(`/api/admin/products?search=${encodeURIComponent(q.trim())}&limit=8`);
      const d = await r.json();
      setResults(d.products || []);
      setOpen(true);
      if ((d.products || []).length === 0) setErr('No published product matches that name.');
    } catch {
      setErr('Product search failed — try again.');
    }
    setBusy(false);
  };

  return (
    <div className="border border-gray-100 rounded-md p-3 bg-gray-50">
      <label className="text-sm font-medium text-gray-700 mb-1 block">Product references (P9: explicit, never auto-inferred)</label>
      <div className="flex gap-2">
        <input
          type="text"
          value={q}
          placeholder="Search products by name…"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }}
          className="flex-1 px-3 py-2 border border-gray-200 rounded-md text-sm bg-white"
        />
        <button type="button" onClick={search} disabled={busy}
          className="px-4 py-2 bg-gray-800 text-white text-sm rounded-md disabled:opacity-50">
          {busy ? '…' : 'Search'}
        </button>
      </div>
      {err && <p className="text-xs text-red-600 mt-1">{err}</p>}
      {open && results.length > 0 && (
        <ul className="mt-2 divide-y divide-gray-100 bg-white border border-gray-100 rounded-md max-h-56 overflow-y-auto">
          {results.map((p) => (
            <li key={p.slug} className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="text-sm text-gray-700 truncate">{p.name}{p.brand_name ? <span className="text-gray-400"> — {p.brand_name}</span> : null}</span>
              <span className="flex gap-1 shrink-0">
                <button type="button" onClick={() => { onInsertMarker(p.slug); }}
                  title="Insert [product:slug] at the cursor"
                  className="px-2 py-1 text-xs bg-accent text-white rounded">Insert link</button>
                {relatedSlugs.includes(p.slug) ? (
                  <button type="button" onClick={() => onRemoveRelated(p.slug)}
                    className="px-2 py-1 text-xs border border-gray-200 rounded">Remove from list</button>
                ) : (
                  <button type="button" onClick={() => onAddRelated(p.slug)}
                    className="px-2 py-1 text-xs border border-gray-200 rounded">Add to list</button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {relatedSlugs.length > 0 && (
        <p className="text-xs text-gray-500 mt-2">
          Referenced products (rendered as the in-article block): {relatedSlugs.join(', ')}
        </p>
      )}
      <p className="text-xs text-gray-400 mt-1">
        Publishing requires every reference to resolve to a live product, and at least one reference to exist.
      </p>
    </div>
  );
}
