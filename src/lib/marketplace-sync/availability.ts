/**
 * MARKETPLACE SYNC — the availability vocabulary.
 *
 * One function, because the whole feature depends on every source meaning the
 * same thing by the same word. Values match `products.availability`:
 *
 *   'in_stock' | 'out_of_stock' | ''   ('' = we have not been told — the honest
 *                                       default, and what every row keeps until
 *                                       a marketplace actually answers)
 *
 * Kept separate from the planner so the Amazon leg and the feed leg cannot drift
 * into two different spellings of "sold out" — the failure mode that makes a
 * storefront show "in stock" on an empty shelf.
 */
export type Availability = '' | 'in_stock' | 'out_of_stock';

export const AVAILABILITY_VALUES: readonly Availability[] = ['', 'in_stock', 'out_of_stock'];

/** A three-valued marketplace answer as the stored vocabulary. */
export function reconcilAvailability(available: boolean | null): Availability {
  if (available === true) return 'in_stock';
  if (available === false) return 'out_of_stock';
  return '';
}

/** Whether the public page should render the sold-out state. */
export function isSoldOut(availability: string | null | undefined): boolean {
  return String(availability ?? '') === 'out_of_stock';
}
