import { deepStrictEqual } from 'node:assert';
import { catalogueHref } from '../catalogue-controls';

test('filter changes replace the old form and keep the sort and unrelated settings', () => {
  let checked = 0;
  for (const search of ['', '  ', 'B&O + 20%', '  blue jeans ', 'कुर्ता']) {
    for (const category of ['', 'electronics', 'fashion', 'children']) {
      for (const brand of ['', 'a', 'b', 'a-b']) {
        for (const [minPrice, maxPrice] of [['', ''], ['0', '100'], ['', '40'], ['12.50', '']]) {
          for (const minRating of ['', '3', '4']) {
            for (const flags of [0, 1, 2, 3]) {
              for (const sort of ['popular', 'name_asc', 'featured']) {
                const editorsPick = Boolean(flags & 1);
                const trending = Boolean(flags & 2);
                const stale = '?page=19&q=ghost&search=old&category=old&brand=x&brand=y&min_price=5&max_price=6&min_rating=5&editors_pick=true&trending=true&gender=women&sort=' + sort;
                const href = catalogueHref(stale, {search, category, brand, minPrice, maxPrice, minRating, editorsPick, trending});
                const expected = new URLSearchParams({gender: 'women', sort});
                if (search.trim()) expected.append('search', search.trim());
                if (category) expected.append('category', category);
                if (brand) expected.append('brand', brand);
                if (minPrice) expected.append('min_price', minPrice);
                if (maxPrice) expected.append('max_price', maxPrice);
                if (minRating) expected.append('min_rating', minRating);
                if (editorsPick) expected.append('editors_pick', 'true');
                if (trending) expected.append('trending', 'true');
                const actual = new URL(href, 'https://example.org');
                deepStrictEqual([...actual.searchParams].sort(), [...expected].sort());
                checked++;
              }
            }
          }
        }
      }
    }
  }
  expect(checked).toBe(11520);
  expect(catalogueHref('?q=old&page=2', {search:'', category:'', brand:'', minPrice:'', maxPrice:'', minRating:''})).toBe('/products');
});
