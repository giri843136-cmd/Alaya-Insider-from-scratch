/**
 * GUARD — a number written the way a person writes it is still a number.
 *
 * Owner report, 2026-11-29: every row of a real workbook was refused because
 * `current_price` said `$1,299.00` and `rating` said `4.5 out of 5 stars` —
 * "exceeds its 12-character limit (18 characters)". The values were correct and
 * unambiguous; the importer demanded a bare number. The owner decides (same
 * day): read them, and say what was read.
 *
 * The line this test holds: FORMATTING is removed, MEANING is never invented.
 * A range is two prices, so it stays refused.
 */
import { parseImportCsv, normalizeNumericText } from '@/lib/product-import';

const HEAD = 'name,category,brand,asin,current_price,previous_price,rating,review_count\n';
/** Cells are quoted the way Excel quotes them: the values contain commas. */
const q = (v?: string) => (/[",]/.test(v ?? '') ? `"${(v ?? '').replace(/"/g, '""')}"` : (v ?? ''));
const row = (cells: { price?: string; prev?: string; rating?: string; reviews?: string }) =>
  `Guard Lamp,Shape Home,Shape Brand,B07K2SWBB6,${q(cells.price)},${q(cells.prev)},${q(cells.rating)},${q(cells.reviews)}\n`;

describe('normalizeNumericText', () => {
  it('strips currency symbols, codes and thousands separators', () => {
    expect(normalizeNumericText('$1,299.00')).toEqual({ kind: 'value', value: '1299.00' });
    expect(normalizeNumericText('₹1,299')).toEqual({ kind: 'value', value: '1299' });
    expect(normalizeNumericText('INR 1,299.00')).toEqual({ kind: 'value', value: '1299.00' });
    expect(normalizeNumericText('42.5')).toEqual({ kind: 'value', value: '42.5' });
  });

  it('reads the star / out-of tail', () => {
    expect(normalizeNumericText('4.5 out of 5 stars')).toEqual({ kind: 'value', value: '4.5' });
    expect(normalizeNumericText('4.5 stars')).toEqual({ kind: 'value', value: '4.5' });
    expect(normalizeNumericText('4.5/5')).toEqual({ kind: 'value', value: '4.5' });
  });

  it('REFUSES a range — it names two prices, not one', () => {
    expect(normalizeNumericText('$18.99 - $24.99').kind).toBe('range');
    expect(normalizeNumericText('18.99–24.99').kind).toBe('range');
    expect(normalizeNumericText('1,299.00 to 1,599.00').kind).toBe('range');
  });

  it('takes the number the cell LEADS with, and ignores the note after it', () => {
    // The owner's notes are not part of the number.
    expect(normalizeNumericText('$1,299.00 (approx.)')).toEqual({ kind: 'value', value: '1299.00' });
    expect(normalizeNumericText('1,299.00 USD only')).toEqual({ kind: 'value', value: '1299.00' });
    expect(normalizeNumericText('4.5 (2,481 ratings)')).toEqual({ kind: 'value', value: '4.5' });
    expect(normalizeNumericText('INR 1,299.00')).toEqual({ kind: 'value', value: '1299.00' });
  });

  it('finds the number behind the owner\'s label', () => {
    // The exact cell from the 2026-11-29 report that was refused as 18 characters:
    expect(normalizeNumericText('Rated 4.5 out of 5')).toEqual({ kind: 'value', value: '4.5' });
    expect(normalizeNumericText('Cost: $1,299.00 (approx.)')).toEqual({ kind: 'value', value: '1299.00' });
    expect(normalizeNumericText('Size 10, $49.99')).toEqual({ kind: 'value', value: '49.99' });
    expect(normalizeNumericText('Price 1,299.00 USD')).toEqual({ kind: 'value', value: '1299.00' });
    // A SKU-like token is not a number: B0ABC123 must not read as 0.
    expect(normalizeNumericText('B0ABC123')).toEqual({ kind: 'value', value: 'B0ABC123' });
  });

  it('two currency marks is a range, even without a dash', () => {
    expect(normalizeNumericText('$18.99 / $24.99').kind).toBe('range');
    expect(normalizeNumericText('$18.99 or $24.99').kind).toBe('range');
  });

  it('leaves real prose alone (it will fail the number check, with its own words)', () => {
    expect(normalizeNumericText('about forty')).toEqual({ kind: 'value', value: 'about forty' });
    expect(normalizeNumericText('')).toEqual({ kind: 'empty' });
  });
});

describe('through the parser', () => {
  it('the exact 18-character cells that were refused now import, with a named warning', () => {
    const r = parseImportCsv(HEAD + row({ price: '$1,299.00', rating: '4.5 out of 5 stars', reviews: '2,481' }));
    const parsed = r.rows[0];
    expect(parsed.errors).toEqual([]);
    expect(parsed.current_price).toBe(1299);
    expect(parsed.rating).toBe(4.5);
    expect(parsed.review_count).toBe(2481);
    expect(parsed.warnings.join(' | ')).toMatch(/current_price read as 1299\.00/);
    expect(parsed.warnings.join(' | ')).toMatch(/rating read as 4\.5/);
  });

  it('a price range is still a named refusal, quoting the cell', () => {
    const r = parseImportCsv(HEAD + row({ price: '$18.99 - $24.99' }));
    expect(r.rows[0].errors.join(' ')).toMatch(/is a range/);
    expect(r.rows[0].errors.join(' ')).toMatch(/\$18\.99 - \$24\.99/);
  });

  it('a bare number is untouched and produces no warning (no noise)', () => {
    const r = parseImportCsv(HEAD + row({ price: '42.5', rating: '4.5' }));
    expect(r.rows[0].errors).toEqual([]);
    expect(r.rows[0].warnings.join(' ')).not.toMatch(/read as/);
  });

  it('an empty numeric cell stays empty — never zero, never a default', () => {
    const r = parseImportCsv(HEAD + row({}));
    expect(r.rows[0].errors).toEqual([]);
    expect(r.rows[0].current_price).toBeNull();
    expect(r.rows[0].rating).toBeNull();
  });
});
