import { isSearchResponse } from '@/lib/search-response';

describe('isSearchResponse', () => {
  const valid = { products: [], articles: [], categories: [], fuzzy: false, suggestion: null };
  it('accepts a valid response', () => expect(isSearchResponse(valid)).toBe(true));
  it('accepts suggested and populated results', () => expect(isSearchResponse({ ...valid, fuzzy: true, suggestion: 'diffuser', products: [{ slug: 'muji-aroma-diffuser' }] })).toBe(true));
  it.each([null, undefined, [], {}, { ...valid, products: null }, { ...valid, fuzzy: 'false' }, { ...valid, suggestion: 42 }])('rejects malformed payload %p', (payload) => expect(isSearchResponse(payload)).toBe(false));
});
