'use client';

/**
 * Outbound handoff notice — "you are leaving now, here is where you are going".
 *
 * The pattern being replaced names the destination *after* the click and
 * thanks the shopper for it ("nice find!"). It reads as a congratulation, and
 * naming a marketplace after the fact is guesswork: the click beacon is
 * deliberately fire-and-forget (see click-beacon.ts), so nothing can come back
 * from the server before the browser navigates.
 *
 * This version says what we actually know, before the shopper commits:
 *
 *   - The retailer name is resolved from the REAL href with the same resolver
 *     the buy panel uses (store-labels.resolveDestination), which unwraps
 *     affiliate hops. Naming the middleman (rzekl.com) as the shop would be a
 *     lie the shopper discovers one page later.
 *   - It says plainly that the retailer sets the price, the stock and the
 *     returns. We do not control any of those and should not imply we do.
 *   - It never claims the deal is good, the item is in stock, or that the
 *     shopper saved money. None of that is known at click time.
 *
 * The notice is announced politely (role="status"), because a shopper who has
 * just clicked a link benefits from hearing the handoff even if they never see
 * the banner; it is not an error (role="alert") and must not interrupt.
 */

export interface HandoffNoticeProps {
  /** Retailer as the shopper will see it on arrival, e.g. "Amazon.in". */
  store: string;
  /**
   * True when the raw link goes through a forwarding host. The notice then
   * says a hop is happening instead of pretending the destination is direct.
   */
  viaHop?: boolean;
  className?: string;
}

/**
 * Wording rules this copy follows, so a future edit cannot quietly regress it:
 *   - the marketplace is named by the shopper's word for it, not the network's
 *   - no exclamation marks: this is a handoff, not an event
 *   - no promise about price, stock, delivery or returns
 */
export function handoffCopy(store: string, viaHop = false): string {
  const name = String(store || '').trim() || 'the retailer';
  return viaHop
    ? `Opening ${name} through a partner link. The price, stock and returns are set by ${name} — we do not control them.`
    : `Opening ${name}. The price, stock and returns are set by ${name} — we do not control them.`;
}

export default function HandoffNotice({ store, viaHop = false, className }: HandoffNoticeProps) {
  const name = String(store || '').trim() || 'the retailer';
  return (
    <div
      role="status"
      aria-live="polite"
      className={className}
    >
      <p className="text-[12.5px] leading-relaxed text-ink">
        Opening <strong className="font-semibold">{name}</strong>
        {viaHop ? ' through a partner link' : ''}. The price, stock and returns are set by {name} — we
        do not control them.
      </p>
    </div>
  );
}
