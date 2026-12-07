'use client';
import Link from 'next/link';
import { useState } from 'react';
import { getSaved, mergeSaved } from '@/lib/wishlist';

type Item = {slug: string; name: string; brand?: string; image?: string};
export default function ExploreTogether({ items }: { items: Item[] }) {
  const [selected, setSelected] = useState<string[]>(items.map(item => item.slug));
  const [message, setMessage] = useState('');
  function addSelected() {
    const chosen = items.filter(item => selected.includes(item.slug));
    const existing = getSaved();
    if (new Set([...existing.map(i => i.slug), ...chosen.map(i => i.slug)]).size > 200) { setMessage('Your list can hold up to 200 products.'); return; }
    mergeSaved(chosen);
    const now = getSaved();
    setMessage(chosen.every(item => now.some(p => p.slug === item.slug)) ? 'Added to your saved list on this device.' : 'Could not save on this device. Check your browser storage settings.');
  }
  return <section className="mt-14 rounded-xl border border-line bg-white p-5 sm:p-7"><h2 className="text-xl font-bold">Explore together</h2><p className="mt-1 text-sm text-ink-muted">Related choices from this category, not a claim about what customers bought together. Select items to save for later.</p>
    <ul className="mt-4 divide-y divide-line">{items.map((item, index) => <li key={item.slug} className="flex items-start gap-3 py-3 text-sm"><input type="checkbox" id={`bundle-${index}`} checked={selected.includes(item.slug)} onChange={event => setSelected(event.target.checked ? [...selected, item.slug] : selected.filter(s => s !== item.slug))} className="mt-1 h-4 w-4 accent-[#355e5a]"/><label htmlFor={`bundle-${index}`} className="sr-only">Select {item.name}</label><Link href={`/product/${item.slug}`} className="underline underline-offset-2">{item.name}</Link></li>)}</ul>
    <div className="mt-4 flex flex-wrap items-center gap-4"><button type="button" disabled={!selected.length} onClick={addSelected} className="rounded bg-forest px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Add selected to list</button><Link href="/saved" className="text-sm underline">View list</Link></div><p className="mt-2 text-sm text-ink-muted" role="status">{message}</p>
  </section>;
}
