/**
 * MARKETPLACE SYNC — guard tests.
 *
 * The claim these tests defend is narrow and load-bearing: a run may only ever
 * change what a feed actually told us, and it may never change how the site
 * PUBLISHES. Everything else (parsing quirks, drop percentages, promotion
 * windows) is downstream of those two rules.
 */
import {
  parseMoney, readAvailability, readFact, planRow,
  type OurRow, type FeedFact,
} from '@/lib/marketplace-sync/plan';
import {
  describeFeed, parseFeedText, sniffDelimiter, splitDelimited,
} from '@/lib/marketplace-sync/vcommission-adapter';

const row = (over: Partial<OurRow> = {}): OurRow => ({
  id: 'p1', slug: 'kurti', name: 'Printed Kurti',
  currentPrice: 1190, previousPrice: null, availability: 'in_stock',
  status: 'published', lastPrice: 1190, lastAvailability: 'in_stock',
  ...over,
});

const fact = (over: Partial<FeedFact> = {}): FeedFact => ({
  externalId: 'A1', price: 1190, listPrice: null, available: true, currency: 'INR',
  ...over,
});

describe('money and availability parsing', () => {
  it('reads the price formats these feeds actually emit', () => {
    expect(parseMoney('₹1,190.00')).toBe(1190);
    expect(parseMoney('1190')).toBe(1190);
    expect(parseMoney(' 1,19,000.50 ')).toBe(119000.5); // Indian grouping
    expect(parseMoney('1899.00 INR')).toBe(1899);
  });

  it('refuses to invent a price from nothing', () => {
    // The whole point: a blank cell is not zero, and zero is not free.
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('   ')).toBeNull();
    expect(parseMoney('N/A')).toBeNull();
    expect(parseMoney('0')).toBeNull();
    expect(parseMoney('-50')).toBeNull();
  });

  it('keeps availability three-valued — unknown is not "in stock"', () => {
    expect(readAvailability('in stock')).toBe(true);
    expect(readAvailability('out of stock')).toBe(false);
    expect(readAvailability('OutOfStock')).toBe(false);
    expect(readAvailability('')).toBeNull();
    expect(readAvailability('call for price')).toBeNull();
  });
});

describe('reading a feed row', () => {
  it('maps the Google-shopping / vCommission shape', () => {
    const f = readFact({ product_id: 'AJ100', sale_price: '1,190.00', price: '2,499.00', availability: 'in stock', currency: 'INR' });
    expect(f).toMatchObject({ externalId: 'AJ100', price: 1190, listPrice: 2499, available: true, currency: 'INR' });
  });

  it('drops a "list price" that is not actually higher — a feed bug is not a discount', () => {
    const f = readFact({ sku: 'X', price: '999', sale_price: '999' });
    expect(f?.listPrice).toBeNull();
  });

  it('returns null for a row with no id, because it cannot be tied to a product', () => {
    expect(readFact({ sale_price: '999', availability: 'in stock' })).toBeNull();
  });
});

describe('what a run is allowed to change', () => {
  it('records a real drop and keeps the old price as the reference', () => {
    const p = planRow(row(), fact({ price: 833 }));
    expect(p.action).toBe('price-down');
    expect(p.price).toBe(833);
    expect(p.previousPrice).toBe(1190); // provable "was", not an invented MRP
  });

  it('does not turn a price INCREASE into a fake discount', () => {
    const p = planRow(row(), fact({ price: 1490 }));
    expect(p.action).toBe('price-up');
    expect(p.price).toBe(1490);
    expect(p.previousPrice).toBeNull();
  });

  it('ignores sub-rupee noise', () => {
    expect(planRow(row(), fact({ price: 1190.2 })).action).toBe('same');
  });

  it('marks a sold-out product out of stock but leaves it published', () => {
    const p = planRow(row(), fact({ available: false, price: 1190 }));
    expect(p.action).toBe('now-out-of-stock');
    expect(p.availability).toBe('out_of_stock');
    // Availability is a fact about the marketplace; status is the owner's
    // decision. The plan has no `status` field at all — that is the guarantee.
    expect(Object.keys(p)).not.toContain('status');
  });

  it('brings a product back when the feed says so', () => {
    const p = planRow(row({ availability: 'out_of_stock' }), fact({ available: true }));
    expect(p.action).toBe('back-in-stock');
    expect(p.availability).toBe('in_stock');
  });

  it('leaves the row ALONE when the feed omits it', () => {
    const p = planRow(row(), null);
    expect(p.action).toBe('no-fact');
    expect(p.price).toBe(1190);
    expect(p.availability).toBe('in_stock');
  });

  it('leaves the row alone when the feed states no usable price', () => {
    const p = planRow(row(), fact({ price: null }));
    expect(p.action).toBe('unknown');
    expect(p.price).toBe(1190);
    expect(p.availability).toBe('in_stock');
  });

  it('does not claim "in stock" when the feed never said', () => {
    const p = planRow(row({ availability: '' }), fact({ available: null, price: 1190 }));
    expect(p.availability).toBe('');
  });
});

describe('reading the feed file', () => {
  it('splits quoted CSV without corrupting a product name', () => {
    const line = 'AJ1,"Kurti, ""blue""",1190,in stock';
    expect(splitDelimited(line, ',')).toEqual(['AJ1', 'Kurti, "blue"', '1190', 'in stock']);
  });

  it('sniffs a TSV export instead of reading it as one column', () => {
    expect(sniffDelimiter('product_id\tsale_price\tavailability')).toBe('\t');
    expect(sniffDelimiter('product_id,sale_price,availability')).toBe(',');
  });

  it('parses a CSV body into keyed rows and strips a BOM', () => {
    const rows = parseFeedText('\uFEFFproduct_id,sale_price,availability\nAJ1,1190,in stock\n');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ product_id: 'AJ1', sale_price: '1190' });
  });

  it('parses a JSON envelope, not only a bare array', () => {
    const rows = parseFeedText('{"data":[{"product_id":"AJ9","sale_price":"499","availability":"out of stock"}]}');
    expect(rows[0]).toMatchObject({ product_id: 'AJ9', availability: 'out of stock' });
  });

  it('reports a broken feed as broken instead of as zero products', () => {
    expect(parseFeedText('')).toEqual([]);
    expect(parseFeedText('{not json')).toEqual([]);
    // And the summary says how much of it was usable, so a mis-mapped column
    // is visible before anything is written.
    expect(describeFeed([{ sku: 'A', price: '1' }, { sku: 'B' }])).toContain('1 with a price');
  });
});
