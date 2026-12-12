/** @jest-environment jsdom */
import { clearRecent, getRecent, recordRecent, RECENT_KEY } from '@/lib/recently-viewed';

describe('local browsing history', () => {
  beforeEach(() => localStorage.clear());
  it('keeps the latest visit first, deduplicates and is bounded', () => {
    for (let i = 0; i < 15; i++) recordRecent({ slug: `product-${i}`, name: `Product ${i}` });
    recordRecent({ slug: 'product-10', name: 'Updated' });
    expect(getRecent()).toHaveLength(12);
    expect(getRecent()[0]).toEqual({slug: 'product-10', name: 'Updated'});
    expect(getRecent().filter(p => p.slug === 'product-10')).toHaveLength(1);
    clearRecent();
    expect(getRecent()).toEqual([]);
  });
  it('ignores invalid storage safely', () => {
    localStorage.setItem(RECENT_KEY, '{');
    expect(getRecent()).toEqual([]);
    localStorage.setItem(RECENT_KEY, JSON.stringify([{ slug: '../bad', name: 'bad' }, { slug: 'good', name: 'Good' }]));
    expect(getRecent()).toEqual([{ slug: 'good', name: 'Good' }]);
  });
});

test('supports product slugs up to the importer limit', () => {
  localStorage.clear();
  const slug = 'long-product-name-'.repeat(8);
  recordRecent({slug, name: 'Long product name'});
  expect(getRecent()[0]?.slug).toBe(slug);
});
