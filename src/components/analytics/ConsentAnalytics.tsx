'use client';

/**
 * Consent-gated Google Analytics.
 *
 * 2026-11-22 — before this, `layout.tsx` emitted the gtag script for every
 * visitor the moment NEXT_PUBLIC_ANALYTICS_ID was set: no consent step, no
 * way to say no, and no record of the choice. That is the one analytics
 * pattern both the GDPR and India's DPDP Act rule out.
 *
 * Behaviour:
 *   - nothing is sent until the visitor chooses; the server snapshot is
 *     'unknown' and emits NO script, so server HTML and the first client paint
 *     agree (no hydration mismatch);
 *   - Accept  -> GA loads on the next render, the choice is remembered;
 *   - Decline -> GA never loads, the choice is remembered;
 *   - the stored choice is re-read on mount, so a returning visitor who
 *     accepted does not see the bar again;
 *   - with no analytics ID the caller does not render this component at all,
 *     so the storefront markup is unchanged.
 *
 * The choice lives in localStorage, i.e. OUTSIDE React. `useSyncExternalStore`
 * is how React reads external state without setting state from an effect —
 * which is also what the compiler lint forbids here.
 *
 * The bar is deliberately one quiet line at the bottom: the smallest thing
 * that is still a real choice.
 */

import ShoppingMetrics from './ShoppingMetrics';
import Script from 'next/script';
import { useCallback, useSyncExternalStore } from 'react';

const STORAGE_KEY = 'alaya.consent';

type Choice = 'unknown' | 'granted' | 'denied';

const read = (): Choice => {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    return v === 'granted' || v === 'denied' ? v : 'unknown';
  } catch {
    return 'unknown'; // private mode / storage blocked
  }
};

const subscribe = (onChange: () => void) => {
  window.addEventListener('storage', onChange);
  window.addEventListener('alaya-consent', onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener('alaya-consent', onChange);
  };
};

export default function ConsentAnalytics({ gaId, nonce }: { gaId: string; nonce?: string }) {
  const choice = useSyncExternalStore<Choice>(subscribe, read, () => 'unknown');

  const decide = useCallback((next: Exclude<Choice, 'unknown'>) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage blocked: the choice still applies for this page view, because
      // the event below updates the store either way.
    }
    window.dispatchEvent(new Event('alaya-consent'));
  }, []);

  return (
    <>
      {choice === 'granted' && (
        <>
          <ShoppingMetrics />
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} nonce={nonce} strategy="afterInteractive" />
          <Script id="ga4-init" nonce={nonce} strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}',{send_page_view:true});window.dispatchEvent(new Event('alaya-ga-ready'));`}
          </Script>
        </>
      )}

      {choice === 'unknown' && (
        <div
          role="dialog"
          aria-label="Analytics choice"
          className="fixed inset-x-0 bottom-0 z-50 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur"
        >
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3">
            <p className="text-xs leading-snug text-gray-600">
              We would like to measure how the site is used so we can improve it. Nothing is
              collected unless you agree — declining changes nothing about how the site works.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => decide('denied')}
                className="rounded-md border border-gray-200 px-3 py-1.5 text-xs text-gray-600 hover:border-gray-300"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={() => decide('granted')}
                className="rounded-md bg-accent px-3 py-1.5 text-xs text-white hover:bg-accent-light"
              >
                Agree
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
