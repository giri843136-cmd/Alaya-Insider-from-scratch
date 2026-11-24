'use client';

/**
 * The contact form is the only interactive part of /contact.
 *
 * 2026-11-24: split out of the page so the page itself can be a SERVER
 * component. A `'use client'` page cannot export metadata and cannot emit
 * server-built JSON-LD — which is why /contact had no title, no description,
 * no canonical, and no page entity. The markup this component returns is the
 * same block the page used to render, byte for byte.
 */
import { useState } from 'react';

export default function ContactForm() {
  const [form, setForm] = useState({ name: '', email: '', reason: '', message: '' });
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [responseMsg, setResponseMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('loading');
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (res.ok) {
        setStatus('success');
        setResponseMsg(data.message);
      } else {
        setStatus('error');
        setResponseMsg(data.error);
      }
    } catch {
      setStatus('error');
      setResponseMsg('Something went wrong. Please try again.');
    }
  };

  return (
  <div className="max-w-xl">

  {status === 'success' ? (
    <div className="rounded-lg border border-forest/20 bg-forest/5 p-6 text-center">
      <p className="font-semibold text-forest">{responseMsg}</p>
    </div>
  ) : (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <label className="mb-1 block text-[12px] font-semibold text-[#0f1111]">Name</label>
        <input type="text" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
          className="w-full px-4 py-2.5 border rounded-md border border-cardline px-3 py-2.5 text-[14px] text-[#0f1111] outline-none focus:border-forest" />
      </div>
      <div>
        <label className="mb-1 block text-[12px] font-semibold text-[#0f1111]">Email *</label>
        <input type="email" required value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
          className="w-full px-4 py-2.5 border rounded-md border border-cardline px-3 py-2.5 text-[14px] text-[#0f1111] outline-none focus:border-forest" />
      </div>
      <div>
        <label className="mb-1 block text-[12px] font-semibold text-[#0f1111]">Reason</label>
        <select value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))}
          className="w-full px-4 py-2.5 border rounded-md border border-cardline bg-white px-3 py-2.5 text-[14px] text-[#0f1111] outline-none focus:border-forest">
          <option value="">Select a reason</option>
          <option value="general">General Inquiry</option>
          <option value="product">Product Question</option>
          <option value="partnership">Partnership / Business</option>
          <option value="feedback">Feedback</option>
          <option value="correction">Content Correction</option>
          <option value="other">Other</option>
        </select>
      </div>
      <div>
        <label className="mb-1 block text-[12px] font-semibold text-[#0f1111]">Message *</label>
        <textarea required rows={5} value={form.message} onChange={e => setForm(f => ({ ...f, message: e.target.value }))}
          className="w-full px-4 py-2.5 border rounded-md border border-cardline px-3 py-2.5 text-[14px] text-[#0f1111] outline-none focus:border-forest resize-none" />
      </div>
      {status === 'error' && <p className="text-[13px] text-[#b12704]">{responseMsg}</p>}
      <button type="submit" disabled={status === 'loading'}
        className="rounded-md bg-forest px-6 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-forest-deep disabled:opacity-50">
        {status === 'loading' ? 'Sending...' : 'Send Message'}
      </button>
    </form>
  )}
  </div>
  );
}
