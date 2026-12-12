/**
 * GUARD — pressing "B" shows the shelf, not eight products from one brand.
 *
 * Owner (2026-11-27): "if user press B on search it should give some suggestions
 * like beauty and catagery name or sub catagery name if first letter is B it
 * should react right like a amazon but its not working."
 *
 * They were describing a ranking that was *correct* and a list that was wrong: a
 * bare `slice(0, limit)` on score gave every slot to products (a product prefix
 * scores 86, a department 78), so "B" returned eight Bang & Olufsen items and
 * "Beauty & Personal Care" never appeared at all.
 *
 * Pinned here:
 *   1. one letter surfaces departments/categories, above products;
 *   2. no single type can fill the whole dropdown on any query;
 *   3. a full query still ranks the exact thing first (the fix must not blunt
 *      precision to gain variety).
 */
import { buildSuggestions, mixSuggestions, type SuggestCatalog, type Suggestion } from '@/lib/search-suggest';

/** A catalogue shaped like the owner's: many "B" products, one B department. */
const catalog: SuggestCatalog = {
  products: Array.from({ length: 12 }, (_, i) => ({
    slug: `bang-olufsen-item-${i}`,
    name: `Bang & Olufsen Item ${i}`,
    brand_name: 'Bang & Olufsen',
  })) as any,
  brands: [{ slug: 'bang-olufsen', name: 'Bang & Olufsen' }] as any,
  categories: [
    { slug: 'beauty', name: 'Beauty & Personal Care', parent_name: null, is_department: true },
    { slug: 'beauty-tools', name: 'Beauty Tools', parent_name: 'beauty', is_department: false },
    { slug: 'bags-charms', name: 'Bags, Charms & Gemstones', parent_name: 'accessories', is_department: false },
    { slug: 'kitchen', name: 'Kitchen & Dining', parent_name: null, is_department: true },
  ] as any,
  collections: [],
  articles: [],
  comparisons: [],
};

const labels = (rows: Suggestion[]) => rows.map((r) => r.label);
const types = (rows: Suggestion[]) => rows.map((r) => r.type);

describe('one letter gives a storefront, not a brand page', () => {
  it('"b" surfaces the Beauty department and categories, above the products', () => {
    const { suggestions } = buildSuggestions(catalog, 'b', { limit: 8 });
    const names = labels(suggestions);

    expect(names).toContain('Beauty & Personal Care');
    expect(names).toContain('Beauty Tools'); // a subcategory, not only departments
    // The department/кategory rows come before any product row.
    const firstProduct = types(suggestions).indexOf('product');
    const lastCategory = types(suggestions).lastIndexOf('category');
    expect(lastCategory).toBeLessThan(firstProduct === -1 ? Infinity : firstProduct);
  });

  it('never lets one type fill every slot', () => {
    for (const query of ['b', 'ba', 'ban', 'bang', 'muji', 'kitchen']) {
      const { suggestions } = buildSuggestions(catalog, query, { limit: 8 });
      const counts = suggestions.reduce<Record<string, number>>((acc, row) => {
        acc[row.type] = (acc[row.type] ?? 0) + 1;
        return acc;
      }, {});
      for (const [type, n] of Object.entries(counts)) {
        if (type === 'query' || type === 'phrase') continue; // the fallback row is not a result set
        expect(n).toBeLessThan(suggestions.length); // some other type is always present
      }
    }
  });

  it('a full, exact query still puts the exact thing first', () => {
    const { suggestions } = buildSuggestions(catalog, 'beauty & personal care', { limit: 8 });
    expect(suggestions[0].label).toBe('Beauty & Personal Care');

    const brandQuery = buildSuggestions(catalog, 'bang & olufsen', { limit: 8 });
    expect(['brand', 'product']).toContain(brandQuery.suggestions[0].type);
    expect(brandQuery.suggestions[0].label).toContain('Bang & Olufsen');
  });

  it('the mix keeps the highest-scoring row of each type', () => {
    const rows: Suggestion[] = [
      { type: 'product', label: 'P1', href: '/p/1', score: 90 },
      { type: 'product', label: 'P2', href: '/p/2', score: 89 },
      { type: 'product', label: 'P3', href: '/p/3', score: 88 },
      { type: 'product', label: 'P4', href: '/p/4', score: 87 },
      { type: 'product', label: 'P5', href: '/p/5', score: 86 },
      { type: 'category', label: 'Beauty', href: '/c/b', score: 70 },
      { type: 'brand', label: 'Bose', href: '/b/bo', score: 60 },
    ];
    const mixed = mixSuggestions(rows as any, 5, true);
    expect(mixed).toHaveLength(5);
    expect(labels(mixed)[0]).toBe('Beauty'); // the shelf first
    expect(labels(mixed)[1]).toBe('Bose'); // then the brand
    expect(labels(mixed).filter((l) => l.startsWith('P'))).toEqual(['P1', 'P2', 'P3']); // best products only
  });
});
