'use client';

import type { ReactNode } from 'react';
import { sendClickBeacon } from '@/lib/click-beacon';
import { clickMarket, safeOutboundUrl, withAffiliateTracking } from '@/lib/outbound-url';

/**
 * FIX I — the comparison-page CTA as a tiny client component.
 *
 * The inline onClick click-beacon used to sit directly on anchors inside the
 * /compare/[slug] SERVER component, which made every published comparison
 * render 500 with "Event handlers cannot be passed to Client Component
 * props". This component owns the anchor (and the beacon) on the client;
 * markup and behaviour are unchanged: a direct Amazon anchor (never /go/),
 * target=_blank, rel="noopener noreferrer nofollow sponsored", and the
 * beacon fires on CLICK only (not on view).
 */
export default function CtaLink({
  href,
  productId,
  productSlug,
  destinationType,
  className,
  children,
}: {
  href: string;
  productId: string;
  productSlug?: string;
  destinationType: 'global' | 'india';
  store?: string;
  className?: string;
  children: ReactNode;
}) {
  // AUDIT 2026-11-26: no valid destination → no anchor. A buy button whose href
  // is empty reloads the current page, which reads as a purchase attempt that
  // went nowhere; say so plainly instead.
  const destination = safeOutboundUrl(href);
  if (!destination) {
    return (
      <span className={`${className || ''} cursor-not-allowed opacity-60`} aria-disabled="true">
        Shopping link unavailable
      </span>
    );
  }

  return (
    <a
      href={withAffiliateTracking(destination, productSlug || '')}
      target="_blank"
      rel="noopener noreferrer nofollow sponsored"
      onClick={() => {
        // TASK 18: durable transport (sendBeacon, image-ping fallback) —
        // a click that navigates away must still be recorded.
        try {
          sendClickBeacon({
            product_id: productId,
            ...clickMarket(destination, destinationType),
            source_page: typeof window !== 'undefined' ? window.location.pathname : '',
          }, {analyticsProductSlug:productSlug});
        } catch {
          /* best effort — never block navigation */
        }
      }}
      className={className}
    >
      {children}
    </a>
  );
}
