/**
 * The date a stored price was really read from the shop.
 *
 * Shoppers see this date, so it may only move with evidence: a save that
 * confirms the price says when it was read (`price_checked_at`), and a save that
 * changes the price or the shop without saying so clears the old date.
 */
const LINKS = ['india_affiliate_url', 'global_affiliate_url', 'us_affiliate_url', 'affiliate_url'] as const;
const MAX_AGE_MS = 7 * 86_400_000;

type Row = Record<string, unknown>;

export function nextPriceDate(existing: Row, data: Row, now = Date.now()): { value: string | null; error?: string } {
  const current = (existing.price_updated_at as string | null) ?? null;
  if (data.price_checked_at !== undefined) {
    const at = Date.parse(String(data.price_checked_at));
    if (!(Number(data.current_price) > 0)) return { value: current, error: 'Send the price that was read together with the check date' };
    if (!Number.isFinite(at) || at > now + 60_000 || now - at > MAX_AGE_MS) return { value: current, error: 'The check date must be within the last 7 days' };
    return { value: new Date(Math.min(at, now)).toISOString() };
  }
  const priceChanged = (data.current_price !== undefined && Number(data.current_price) !== Number(existing.current_price))
    || (data.currency !== undefined && data.currency !== existing.currency);
  const shopChanged = LINKS.some((key) => data[key] !== undefined && String(data[key] ?? '') !== String(existing[key] ?? ''));
  return { value: priceChanged || shopChanged ? null : current };
}
