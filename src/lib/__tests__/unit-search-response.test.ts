import { isSearchResponse } from '@/lib/search-response';

describe('isSearchResponse', () => {
  const valid = {
    products: [],
    articles: [],
    categories: [],
    fuzzy: false,
    suggestion: null,
  };

  it('accepts the documented empty-search response', () => {
    expect(isSearchResponse(valid)).toBe(true);
  });

  it('accepts populated result arrays and a suggested correction', () => {
    expect(isSearchResponse({
      ...valid,
      products: [{ slug: 'muji-aroma-diffuser' }],
      fuzzy: true,
      suggestion: 'diffuser',
    })).toBe(true);
  });

  it.each([
    null,
    undefined,
    [],
    {},
    { ...valid, products: null },
    { ...valid, articles: {} },
    { ...valid, categories: undefined },
    { ...valid, fuzzy: 'false' },
    { ...valid, suggestion: 42 },
  ])('rejects malformed/unexpected payloads: %p', (payload) => {
    expect(isSearchResponse(payload)).toBe(false);
  });
});
