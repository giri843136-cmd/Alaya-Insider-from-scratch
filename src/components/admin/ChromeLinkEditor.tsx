'use client';

import type { ChromeLink } from '@/lib/chrome-defaults';

/**
 * JOB B (owner, 2026-11-20): one editor for every chrome link list — the
 * header rail and the four footer columns. Move up/down (no drag library),
 * inline label/href editing, a visibility toggle, add and remove. The server
 * normalises `sort` to the array index, so the list order IS the storefront
 * order.
 */
export default function ChromeLinkEditor({
  items,
  onChange,
  emptyHint,
}: {
  items: ChromeLink[];
  onChange: (next: ChromeLink[]) => void;
  emptyHint?: string;
}) {
  const update = (index: number, patch: Partial<ChromeLink>) => {
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [row] = next.splice(index, 1);
    next.splice(target, 0, row);
    onChange(next.map((item, i) => ({ ...item, sort: i })));
  };

  const remove = (index: number) => onChange(items.filter((_, i) => i !== index).map((item, i) => ({ ...item, sort: i })));

  const add = () =>
    onChange([...items, { label: 'New link', href: '/products', visible: true, sort: items.length }]);

  return (
    <div>
      {items.length === 0 && (
        <p className="mb-2 text-xs text-gray-400">{emptyHint || 'No links yet — add one below.'}</p>
      )}
      <ul className="space-y-2">
        {items.map((item, index) => (
          <li key={index} className="flex flex-wrap items-center gap-2 rounded-md border border-gray-200 bg-white p-2">
            <div className="flex flex-col">
              <button
                type="button"
                aria-label={`Move ${item.label} up`}
                onClick={() => move(index, -1)}
                disabled={index === 0}
                className="px-1 text-xs text-gray-400 hover:text-accent disabled:opacity-30"
              >
                ▲
              </button>
              <button
                type="button"
                aria-label={`Move ${item.label} down`}
                onClick={() => move(index, 1)}
                disabled={index === items.length - 1}
                className="px-1 text-xs text-gray-400 hover:text-accent disabled:opacity-30"
              >
                ▼
              </button>
            </div>
            <input
              type="text"
              value={item.label}
              maxLength={60}
              onChange={(e) => update(index, { label: e.target.value })}
              aria-label={`Label for link ${index + 1}`}
              className="w-36 min-w-0 px-2 py-1.5 border border-gray-200 rounded text-sm"
            />
            <input
              type="text"
              value={item.href}
              onChange={(e) => update(index, { href: e.target.value })}
              aria-label={`Href for link ${index + 1}`}
              className="flex-1 min-w-[10rem] px-2 py-1.5 border border-gray-200 rounded text-sm font-mono text-xs"
            />
            <label className="flex items-center gap-1.5 text-xs text-gray-500">
              <input
                type="checkbox"
                checked={item.visible}
                onChange={(e) => update(index, { visible: e.target.checked })}
              />
              Visible
            </label>
            <button
              type="button"
              onClick={() => remove(index)}
              className="text-xs text-gray-400 hover:text-red-500"
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={add}
        className="mt-3 px-3 py-1.5 border border-gray-200 rounded text-xs text-gray-600 hover:border-accent hover:text-accent"
      >
        + Add link
      </button>
    </div>
  );
}
