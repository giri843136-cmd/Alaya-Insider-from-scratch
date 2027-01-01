'use client';

import {usOnlyVisible} from '@/lib/global-market-scope';
import { clickMarket, regionalLink } from '@/lib/retailer-destination';
import { useState } from 'react';
import PaidLinkTag from './PaidLinkTag';
import HandoffNotice from './HandoffNotice';
import { sendClickBeacon } from '@/lib/click-beacon';
import { safeOutboundUrl, withAffiliateTracking } from '@/lib/outbound-url';
import { resolveDestination, storeRegionLabel, type ResolvedDestination, type StoreSlot } from '@/lib/store-labels';

interface Props { product: any; compact?: boolean; }

interface Destination {
  key: string;
  href: string;
  /** Host without `www.` — what the visitor is actually being sent to. */
  host: string;
  /**
   * What the shopper reads as the shop: "amazon.com", "amazon.in", the
   * admin's "Store name" override, or a real retailer's host. Never "Retailer"
   * and never the opaque short link itself (owner, 2026-11-30).
   */
  provider: string;
  isAmazon: boolean;
  /** 'amazon' | 'brand' (ChicMe …) | 'retailer' — drives the disclosure line. */
  program: ResolvedDestination['program'];
  /** True when the href is an Amazon short link we labelled by its column. */
  viaShortLink: boolean;
  countryLabel: string;
  flag: string;
  /** True when the raw href forwarded through an affiliate/network host. */
  viaHop: boolean;
}

/**
 * Shopping destination selector.
 *
 * Product links are rendered as DIRECT amazon.in / amazon.com anchors (no
 * internal /go/ redirector; affiliate URLs stay direct and tagged).
 * rel/target are kept on every anchor. Clicks are tracked by a
 * fire-and-forget beacon that does NOT replace the anchor — the href stays a
 * direct Amazon URL.
 *
 * The enriched product carries amazon_in_url / amazon_us_url (direct, tagged)
 * and live_store (which store the visitor's geo resolves to). No price data
 * is displayed anywhere in this component (TASK 5): the only pricing copy is
 * the single honest pattern mandated by the compliance runbook.
 *
 * AUDIT 2026-11-26 — three defects fixed here:
 *  1. The card advertised "Amazon.in"/"India" (and the CTA "Check price on
 *     Amazon.in") for whatever the href happened to be. The label is now read
 *     off the resolved URL's host, so a non-Amazon destination is named as the
 *     retailer it really is and never masquerades as Amazon.
 *  2. An href that failed the http(s) guard rendered as a link to the current
 *     page (href=""). A destination without a valid absolute URL is dropped and
 *     the panel falls back to "Shopping links are temporarily unavailable"
 *     instead of offering a button that goes nowhere.
 *  3. `global_active` was ignored for the US card because amazon_us_url was
 *     checked first; both stores now honour their own admin switch.
 */
export default function DestinationSelector({ product, compact = false }: Props) {
  const p = product;
  const usOnly=p.global_market_scope==='us_only';
  const permitted=usOnlyVisible(p.global_market_scope,p.visitor_country);
  // Which destination the shopper just committed to. Rendered as a polite
  // status line; nothing is asked of the network, because the beacon must stay
  // fire-and-forget and the browser is about to hand the page over.
  const [handoff, setHandoff] = useState<{ store: string; viaHop: boolean } | null>(null);

  const toDestination = (
    key: string,
    raw: unknown,
    slotOverride?: StoreSlot,
    labelOverride?: string,
    regionOverride?: string,
  ): Destination | null => {
    const safe = safeOutboundUrl(raw);
    if (!safe) return null;
    const href = withAffiliateTracking(safe, String(p.slug || ''));
    const slot: StoreSlot = slotOverride ?? (key === 'in' ? 'india' : 'global');
    const identity = resolveDestination(
      href,
      slot,
      labelOverride ?? (key === 'in' ? p.india_store_label : p.global_store_label),
      p.brand_name,
    );
    // An old US URL can coexist with the newer merchant name. Keep the
    // visible store consistent with the actual Amazon link and disclosure.
    const provider = identity.isAmazon && /^(?:tata\s*cliq|ajio)(?:\s|$|\.)/i.test(identity.store)
      ? resolveDestination(href, slot).store : identity.store;
    const amazon = identity.isAmazon;
    const countryLabel = regionOverride || (/^(?:tata\s*cliq|ajio)(?:\s|$|\.)/i.test(provider) ? 'India' : storeRegionLabel(identity, slot));
    const flag = !amazon
      ? (countryLabel === 'India' ? '🇮🇳' : countryLabel==='United States'?'🇺🇸':'🌍')
      : provider === 'amazon.in' ? '🇮🇳'
      : provider === 'amazon.com' ? '🇺🇸'
      : '🌍';
    return {
      key,
      href,
      host: identity.host,
      provider,
      isAmazon: amazon,
      program: identity.program,
      viaShortLink: identity.viaShortLink,
      countryLabel,
      flag,
      viaHop: identity.viaHop,
    };
  };

  const indiaDest = !usOnly && p.india_active
    ? toDestination('in', regionalLink(p.india_affiliate_url, p.amazon_in_url))
    : null;
  const usDest = permitted && p.global_active
    ? toDestination('us',usOnly?p.global_affiliate_url:regionalLink(p.us_affiliate_url, p.amazon_us_url) || p.global_affiliate_url,undefined,undefined,usOnly?'United States':undefined)
    : null;

  const extraDests = (!usOnly && Array.isArray(p.additional_retailers) ? p.additional_retailers : [])
    .filter((entry: any) => entry && entry.active !== false && entry.active !== 0)
    .map((entry: any, idx: number) => {
      const countryStr = String(entry.country || entry.market || '').trim();
      const slot: StoreSlot = /india|^in$/i.test(countryStr) ? 'india' : 'global';
      const label = String(entry.name || entry.store_name || entry.retailer || entry.label || '').trim() || undefined;
      return toDestination(`extra-${idx}`, entry.url || entry.affiliate_url, slot, label, countryStr || undefined);
    })
    .filter(Boolean) as Destination[];

  const primaryStore = p.live_store === 'us' ? 'us' : 'in';
  const ordered = [
    ...(primaryStore === 'us' ? [usDest, indiaDest] : [indiaDest, usDest]),
    ...extraDests,
  ].filter(Boolean) as Destination[];
  // The same href under multiple columns is one destination, not duplicate choices.
  const destinations = ordered.filter((d, i) => ordered.findIndex((o) => o.href === d.href) === i);

  if (destinations.length === 0) {
    return (
      <div className="bg-gray-50 rounded-xl p-6 text-center">
        <p className="text-sm text-gray-400">{usOnly?'This merchant serves United States shoppers only.':'Shopping links are temporarily unavailable.'}</p>
      </div>
    );
  }

  const handleClick = (d: Destination) => {
    setHandoff({ store: d.provider, viaHop: d.viaHop });
    // TASK 18: durable transport (sendBeacon, image-ping fallback) — replaces
    // bare fetch(), which the browser cancels when the tab unloads mid-request.
    try {
      sendClickBeacon({
        product_id: p.id,
        ...(usOnly?{store:'us',destination_type:'global'} as const:clickMarket(d.href, /^india$|^in$/i.test(d.countryLabel))),
        source_page: typeof window !== 'undefined' ? window.location.pathname : '',
      }, {analyticsProductSlug:p.slug});
    } catch {
      /* best effort — never block navigation */
    }
  };

  // TASK 5 — the one honest pricing pattern. No live/reference/price-claim
  // copy anywhere in this component.
  const honestPriceNote =
    "We don't publish prices here — the price changes constantly. Tap to see today's price and availability.";
  // The disclosure has to match the link it sits beside (owner, 2026-12-04).
  // "As an Amazon Associate…" is Amazon's sentence for Amazon links; printed
  // under a ChicMe link it claimed a program that link does not use.
  const companyDisclosure = 'We may earn a commission from qualifying purchases made through this link.';

  const primary = destinations[0];
  const secondary = destinations.slice(1);
  /** Amazon's own sentence only where an Amazon link is actually rendered. */
  const disclosureFor = (d: Destination) =>
    d.isAmazon ? 'As an Amazon Associate I earn from qualifying purchases.' : companyDisclosure;
  const anyAmazon = destinations.some((d) => d.isAmazon);
  const allAmazon = destinations.every((d) => d.isAmazon);

  const card = (d: Destination, isPrimary: boolean) => (
    <a
      key={d.key}
      /* Stable hook for tests and analytics; also the anchor the handoff
         notice is announced beside. */
      id={`buy-${d.key}`}
      data-store={d.provider}
      href={d.href}
      target="_blank"
      rel="noopener noreferrer nofollow sponsored"
      onClick={() => handleClick(d)}
      className={
        isPrimary
          ? 'group block rounded-xl border p-5 transition-all duration-200 hover:shadow-md border-accent/15 bg-accent/[0.015] hover:border-accent/30'
          : 'group block rounded-xl border border-gray-200 p-5 transition-all duration-200 hover:shadow-md hover:border-gray-300 bg-white'
      }
    >
      <div className="flex items-start gap-3.5">
        <div
          className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
            isPrimary ? 'bg-accent/[0.04]' : 'bg-sage/[0.08]'
          }`}
          aria-hidden="true"
        >
          <span className="text-lg">{d.flag}</span>
        </div>
        <div className="flex-1 min-w-0">
          <span
            className={`text-[10px] font-semibold uppercase tracking-[0.1em] ${
              isPrimary ? 'text-accent/35' : 'text-sage'
            }`}
          >
            {d.countryLabel}
          </span>
          <h3 className="text-[15px] font-semibold text-accent mt-0.5 leading-snug">
            {d.isAmazon ? `Shop on ${d.provider}` : `Shop at ${d.provider}`}
          </h3>
          {d.viaShortLink && (
            <p className="text-[11px] text-gray-400 mt-0.5">
              Opens Amazon&apos;s shortened link — it takes you to the {d.provider} store.
            </p>
          )}
          <p className="text-[12px] text-ink-muted mt-1 leading-relaxed">{usOnly?'United States only. Confirm delivery eligibility with the merchant. '+honestPriceNote:honestPriceNote}</p>
          <div
            className={
              isPrimary
                ? 'mt-3.5 inline-flex items-center gap-1.5 px-5 py-2 bg-accent text-white text-[13px] font-medium rounded-lg group-hover:bg-accent-light transition-colors'
                : 'mt-3.5 inline-flex items-center gap-1.5 px-5 py-2 border border-accent text-accent text-[13px] font-medium rounded-lg group-hover:bg-accent group-hover:text-white transition-colors'
            }
          >
            {d.isAmazon ? `Check price on ${d.provider}` : `Check price at ${d.provider}`}
            <span className="sr-only"> (opens in a new tab)</span>
          </div>
          <PaidLinkTag className="mt-1.5" />
          {/* TASK 27: disclosure must be >=14px and >=4.5:1 against its
              background. text-[14px] font-medium on white is ~7.0:1. */}
          <p className="text-[14px] font-medium text-gray-600 mt-1">{disclosureFor(d)}</p>
        </div>
      </div>
    </a>
  );

  return (
    <div className={compact ? '' : 'my-10'}>
      <div className={compact ? 'mb-4' : 'mb-6'}>
        <h2 className={`font-semibold text-accent ${compact ? 'text-base' : 'text-[17px]'}`}>
          {allAmazon ? 'Buy on Amazon' : 'Where to buy'}
        </h2>
        <p className="sr-only">
          {primary.isAmazon
            ? `Opens ${primary.provider} in a new tab — the price and availability you see there are Amazon's.`
            : `Opens ${primary.provider} in a new tab — the price and availability you see there are ${primary.provider}'s.`}
        </p>
      </div>

      {handoff && (
        <div className="mb-3">
          <HandoffNotice
            store={handoff.store}
            viaHop={handoff.viaHop}
            className="rounded-lg border border-accent/15 bg-accent/[0.015] px-4 py-3"
          />
        </div>
      )}

      <div className={`grid gap-3 ${secondary.length > 0 ? 'grid-cols-1' : 'grid-cols-1 max-w-md'}`}>
        {card(primary, true)}
        {secondary.map((d) => card(d, false))}
      </div>

      {/* The price sentence and the disclosure live ON each card, beside the
          button they describe — repeating them underneath duplicated the copy
          the owner saw twice on the live page (2026-12-04). */}
    </div>
  );
}
