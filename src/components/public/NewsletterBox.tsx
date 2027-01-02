'use client';
import Link from 'next/link';
import { useState } from 'react';
import { recordNewsletterRequest } from '@/lib/shopping-metrics';

interface Props {
  title?: string; subtitle?: string; ctaText?: string; source?: string; compact?: boolean; dark?: boolean;
}

export default function NewsletterBox({ title = 'Get the Good Finds First', subtitle = 'One useful email with curated products, shopping guides and new discoveries.', ctaText = 'Join Free', source = 'website', compact = false, dark = false }: Props) {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'pending' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault(); setStatus('loading');
    try {
      const res = await fetch('/api/newsletter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, source }) });
      const data = await res.json();
      if (res.ok) recordNewsletterRequest(source);
      if (res.status === 202) { setStatus('pending'); setMessage(data.message || 'Request saved. Email delivery is delayed.'); setEmail(''); }
      else if (res.ok) { setStatus('success'); setMessage(data.message || 'Thank you!'); setEmail(''); }
      else { setStatus('error'); setMessage(data.error || 'Something went wrong.'); }
    } catch { setStatus('error'); setMessage('Unable to subscribe. Please try again.'); }
  };

  if (status === 'pending') return (
    <p className={`mx-auto max-w-md py-5 text-center text-sm ${dark ? 'text-white/80' : 'text-ink-muted'}`} role="status">{message}</p>
  );

  if (status === 'success') {
    return (
      /* The success panel fades in rather than snapping over the form, and it
         is announced (role=status) either way — the motion is decoration, the
         live region is the information. */
      <div className={`fade-in-up ${compact ? 'py-2' : 'py-10'} text-center`} role="status">
        <span className={`mx-auto flex h-11 w-11 items-center justify-center rounded-full ${dark ? 'bg-white/10 text-white' : 'bg-sage/10 text-sage'}`}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5" /></svg>
        </span>
        <p className={`mt-3 text-sm font-medium ${dark ? 'text-white' : 'text-green-700'}`}>{message}</p>
      </div>
    );
  }

  return (
    // 2026-11-19: `compact` is a standalone block (PDP, journal footer), so it
    // centres itself instead of rendering a left title over a centred form.
    <div className={compact ? 'mx-auto max-w-md text-center' : 'py-10 text-center sm:py-14'}>
      {title && (
        <h3 className={`font-display tracking-[-0.015em] ${compact ? 'text-lg' : 'text-2xl sm:text-[32px]'} ${dark ? 'text-white' : 'text-accent'}`}>{title}</h3>
      )}
      {subtitle && (
        <p className={`mx-auto mt-2 max-w-sm text-[13px] leading-relaxed ${title ? 'mb-6' : 'mb-5'} ${dark ? 'text-white/50' : 'text-ink-muted'}`}>{subtitle}</p>
      )}
      <form
        onSubmit={handleSubmit}
        aria-busy={status === 'loading'}
        className={`mx-auto flex max-w-md flex-col gap-2.5 ${compact ? '' : 'sm:flex-row'}`}
      >
        <label className="sr-only" htmlFor={`newsletter-email-${source}`}>Email address</label>
        <input
          id={`newsletter-email-${source}`}
          type="email"
          value={email}
          onChange={e => setEmail(e.target.value)}
          placeholder="your@email.com"
          required
          autoComplete="email"
          className={`h-12 flex-1 rounded-full px-5 text-[13px] outline-none transition ${
            dark
              ? 'border border-white/15 bg-white/[0.06] text-white placeholder-white/35 focus:border-white/40 focus:bg-white/[0.09]'
              : 'border border-line bg-white text-ink placeholder:text-ink-muted/50 focus:border-accent'
          }`}
        />
        <button
          type="submit"
          disabled={status === 'loading'}
          className={`h-12 shrink-0 rounded-full px-7 text-[13px] font-medium transition disabled:opacity-60 ${
            dark ? 'bg-white text-accent hover:bg-white/90' : 'bg-accent text-white hover:bg-accent-light'
          }`}
        >
          {status === 'loading' ? 'Joining…' : ctaText}
        </button>
      </form>
      {status === 'error' && <p className="mt-3 text-[12px] text-red-400" role="alert">{message}</p>}
      <p className={`mt-4 text-[14px] ${dark ? 'text-white/80' : 'text-ink-muted/50'}`}>
        Confirm by email to get a welcome letter and up to one weekly edit. Unsubscribe anytime. See our <Link href="/privacy-policy" className="underline underline-offset-2 hover:opacity-80">privacy policy</Link>.
      </p>
    </div>
  );
}
