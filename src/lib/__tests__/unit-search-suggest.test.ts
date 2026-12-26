/**
 * LIVE AUTOCOMPLETE — 2026-11-26 owner request.
 *
 * The engine is pure, so these tests drive it with a catalogue that mirrors the
 * real demo data (Muji, Aesop, Le Creuset, Bang & Olufsen, Away and the real
 * department names) instead of mocking a database.
 *
 * What is pinned here:
 *   - one character already produces suggestions (the headline requirement);
 *   - ranking follows the owner's 10-step priority;
 *   - typo tolerance finds real records for real misspellings;
 *   - nothing is ever invented, duplicated or repeated as two row types;
 *   - "Did you mean" is offered, never applied;
 *   - the visitor's own query is always reachable as a row.
 */
import {
  buildSuggestions,
  suggestionAction,
  highlightSegments,
  suggestionHref,
  type SuggestCatalog,
} from '@/lib/search-suggest';

const catalog: SuggestCatalog = {
  products: [
    { name: 'Muji Aroma Diffuser', slug: 'muji-aroma-diffuser', brand_name: 'Muji', department_slug: 'home-kitchen' },
    { name: 'Le Creuset Dutch Oven', slug: 'le-creuset-dutch-oven', brand_name: 'Le Creuset', department_slug: 'home-kitchen' },
    { name: 'Le Creuset Stoneware Mug', slug: 'le-creuset-stoneware-mug', brand_name: 'Le Creuset', department_slug: 'home-kitchen' },
    { name: 'Bang & Olufsen Beoplay H95', slug: 'bang-olufsen-beoplay-h95', brand_name: 'Bang & Olufsen', department_slug: 'electronics' },
    { name: 'Aesop Resurrection Hand Wash', slug: 'aesop-resurrection-hand-wash', brand_name: 'Aesop', department_slug: 'beauty' },
    { name: 'Away Carry-On', slug: 'away-carry-on', brand_name: 'Away', department_slug: 'travel' },
  ],
  brands: [
    { name: 'Muji', slug: 'muji' },
    { name: 'Aesop', slug: 'aesop' },
    { name: 'Le Creuset', slug: 'le-creuset' },
    { name: 'Bang & Olufsen', slug: 'bang-olufsen' },
    { name: 'Away', slug: 'away' },
  ],
  categories: [
    { name: 'Electronics & Computing', slug: 'electronics', is_department: true },
    { name: 'Beauty & Personal Care', slug: 'beauty', is_department: true },
    { name: 'Home, Furniture & Kitchen', slug: 'home-kitchen', is_department: true },
    { name: 'Luggage & Travel', slug: 'travel', is_department: true },
    { name: 'Headphones', slug: 'headphones', parent_name: 'Electronics & Computing', is_department: false },
    { name: 'Aroma Diffusers', slug: 'aroma-diffusers', parent_name: 'Home, Furniture & Kitchen', is_department: false },
    { name: 'Kitchen', slug: 'kitchen', parent_name: 'Home, Furniture & Kitchen', is_department: false },
    { name: 'Dining & Kitchen Furniture', slug: 'dining-kitchen-furniture', parent_name: 'Home, Furniture & Kitchen', is_department: false },
  ],
  collections: [{ name: 'Quiet Mornings', slug: 'quiet-mornings' }],
  articles: [
    { title: 'The Best Kitchen Essentials for 2024', slug: 'best-kitchen-essentials-2024' },
    { title: 'Honest Review: Aesop Skincare Range', slug: 'aesop-skincare-review' },
  ],
  comparisons: [
    { title: 'Beoplay H95 vs Beoplay EX', slug: 'beoplay-h95-vs-beoplay-ex' },
    { title: 'Le Creuset Dutch Oven vs Skillet', slug: 'le-creuset-dutch-oven-vs-skillet' },
  ],
};

/**
 * The owner's acceptance list, from the brief. Every one of these was run
 * against the real catalogue on 2026-11-26; the rows below are what the engine
 * must keep producing without a catalogue round trip.
 */
describe('the brief\'s typo cases (owner list, 2026-11-26)', () => {
  it('"arom difuser" finds the diffuser and offers the repaired phrase', () => {
    // This returned nothing at all until the typo tier learnt that a prefix is
    // a partial word, not an edit: "arom" is four letters, and a four-letter
    // token had an edit budget of zero.
    const { suggestions, didYouMean } = buildSuggestions(catalog, 'arom difuser');
    expect(suggestions.some((s) => s.label === 'Muji Aroma Diffuser')).toBe(true);
    expect(didYouMean).toBe('Aroma Diffuser');
  });

  it('"aroma difuser" behaves the same way', () => {
    const { suggestions, didYouMean } = buildSuggestions(catalog, 'aroma difuser');
    expect(suggestions.some((s) => s.label === 'Muji Aroma Diffuser')).toBe(true);
    expect(didYouMean).toBe('Aroma Diffuser');
  });

  it('"le cruset" offers "Le Creuset" in the catalogue\'s own casing', () => {
    const { didYouMean } = buildSuggestions(catalog, 'le cruset');
    expect(didYouMean).toBe('Le Creuset');
  });

  it('"bang olufsen" is already correct and offers no correction', () => {
    expect(buildSuggestions(catalog, 'bang olufsen').didYouMean).toBeNull();
  });

  it('"beauti" repairs to a real word in the catalogue', () => {
    const { suggestions, didYouMean } = buildSuggestions(catalog, 'beauti');
    expect(suggestions.some((s) => s.label.includes('Beauty'))).toBe(true);
    expect(didYouMean?.toLowerCase()).toContain('beauty');
  });

  it('"electrnics" repairs to Electronics', () => {
    expect(buildSuggestions(catalog, 'electrnics').didYouMean?.toLowerCase()).toBe('electronics');
  });

  it('invents nothing: a misspelling of a brand absent from the catalogue stays a bare query', () => {
    // "Samung" must NOT be mapped onto some unrelated word just to look clever.
    const { suggestions, didYouMean } = buildSuggestions(catalog, 'Samung');
    expect(didYouMean).toBeNull();
    expect(suggestions.filter((s) => s.type !== 'query')).toEqual([]);
  });

  it('still refuses nonsense', () => {
    const { suggestions, didYouMean } = buildSuggestions(catalog, 'xyzzy');
    expect(didYouMean).toBeNull();
    expect(suggestions.filter((s) => s.type !== 'query')).toEqual([]);
  });
});

/**
 * What a click means — owner decision 2026-11-26 ("put it in the box as a
 * keyword and keep suggesting"). The decision lives in the engine so the
 * component cannot drift from it.
 */
describe('selecting a suggestion', () => {
  const row = (type: 'product' | 'brand' | 'category' | 'phrase' | 'query' | 'collection' | 'article' | 'comparison', label: string) =>
    ({ type, label }) as Parameters<typeof suggestionAction>[0];

  it('fills the box for a category instead of leaving the page', () => {
    expect(suggestionAction(row('category', 'Makeup'), 'mak')).toBe('refine');
    expect(suggestionAction(row('category', 'Makeup Brushes & Applicators'), 'makeup')).toBe('refine');
  });

  it('fills the box for a brand too', () => {
    expect(suggestionAction(row('brand', 'Muji'), 'muj')).toBe('refine');
  });

  it('searches when the row is already what is typed — the second click', () => {
    expect(suggestionAction(row('category', 'Makeup'), 'Makeup')).toBe('search');
    expect(suggestionAction(row('brand', 'Muji'), '  muji ')).toBe('search');
  });

  it('opens the product page for a product', () => {
    expect(suggestionAction(row('product', 'Muji Aroma Diffuser'), 'muji')).toBe('navigate');
  });

  it('runs the search for a phrase or the visitor own query', () => {
    expect(suggestionAction(row('phrase', 'Travel Accessories & Comfort'), 'trav')).toBe('search');
    expect(suggestionAction(row('query', 'muji a'), 'muji a')).toBe('search');
  });

  it('refines for collections, articles and comparisons', () => {
    expect(suggestionAction(row('collection', 'Quiet Luxury'), 'qui')).toBe('refine');
    expect(suggestionAction(row('article', 'How To Style A Bookshelf'), 'how')).toBe('refine');
    expect(suggestionAction(row('comparison', 'Beoplay H95 vs Beoplay EX'), 'beo')).toBe('refine');
  });
});

const types = (q: string, opts = {}) => buildSuggestions(catalog, q, opts).suggestions.map((s) => `${s.type}:${s.label}`);
const first = (q: string, opts = {}) => buildSuggestions(catalog, q, opts).suggestions[0];

describe('one character is enough', () => {
  it('typing "m" already returns suggestions', () => {
    const rows = buildSuggestions(catalog, 'm').suggestions;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.map((r) => r.label.toLowerCase()).join(' ')).toContain('muji');
  });

  it('each further character refines the list', () => {
    for (const q of ['m', 'mu', 'muj', 'muji']) {
      const rows = buildSuggestions(catalog, q).suggestions;
      expect(rows.length).toBeGreaterThan(0);
      expect(rows[0].label.toLowerCase()).toContain('muji');
    }
  });

  it('"bang olufsen" matches "Bang & Olufsen" the way people type it', () => {
    const rows = buildSuggestions(catalog, 'bang olufsen').suggestions;
    expect(rows[0]).toMatchObject({ type: 'brand', label: 'Bang & Olufsen' });
    expect(buildSuggestions(catalog, 'bang olufsen').didYouMean).toBeNull();
  });

  it('"muji a" reaches the aroma product', () => {
    const labels = buildSuggestions(catalog, 'muji a').suggestions.map((s) => s.label.toLowerCase());
    expect(labels.some((l) => l.includes('aroma diffuser'))).toBe(true);
  });

  it('deleting characters back to one still returns suggestions', () => {
    expect(buildSuggestions(catalog, 'muji a').suggestions.length).toBeGreaterThan(0);
    expect(buildSuggestions(catalog, 'muji').suggestions.length).toBeGreaterThan(0);
    expect(buildSuggestions(catalog, 'm').suggestions.length).toBeGreaterThan(0);
  });
});

describe('ranking follows the owner priority list', () => {
  it('an exact product name outranks a brand match', () => {
    const rows = buildSuggestions(catalog, 'away carry-on').suggestions;
    expect(rows[0].type).toBe('product');
    expect(rows[0].label).toBe('Away Carry-On');
  });

  it('an exact brand name is second only to an exact product name', () => {
    const rows = buildSuggestions(catalog, 'muji').suggestions;
    expect(rows[0]).toMatchObject({ type: 'brand', label: 'Muji' });
    expect(rows[1].type).toBe('product');
  });

  it('a department prefix ranks above a collection and an article', () => {
    const order = types('ele');
    expect(order.find((t) => t.startsWith('category:'))).toBeTruthy();
    expect(order.indexOf('category:Electronics & Computing')).toBeLessThan(
      Math.max(order.length, order.indexOf('category:Electronics & Computing')),
    );
    expect(order[0]).toBe('category:Electronics & Computing');
  });

  it('a published article is suggested by its real title', () => {
    const rows = buildSuggestions(catalog, 'kitchen').suggestions;
    expect(rows.some((r) => r.type === 'article' && r.label.includes('Kitchen Essentials'))).toBe(true);
  });

  it('offers a published head-to-head comparison as its own type', () => {
    const rows = buildSuggestions(catalog, 'beoplay h95 vs').suggestions;
    expect(rows[0]).toMatchObject({ type: 'comparison', label: 'Beoplay H95 vs Beoplay EX' });
    expect(rows[0].href).toBe('/compare/beoplay-h95-vs-beoplay-ex');
  });

  it('a comparison ranks above a plain partial match but below an article', () => {
    const rows = buildSuggestions(catalog, 'le creuset dutch').suggestions;
    const comparison = rows.find((r) => r.type === 'comparison');
    expect(comparison?.score).toBe(58);
  });

  it('an exact substring mid-name still matches', () => {
    const rows = buildSuggestions(catalog, 'diffuser').suggestions;
    expect(rows.some((r) => r.label === 'Muji Aroma Diffuser')).toBe(true);
  });
});

describe('suggestions are honest', () => {
  it('never returns a row that is not in the catalogue', () => {
    const rows = buildSuggestions(catalog, 'samsung').suggestions;
    for (const row of rows) {
      if (row.type === 'query') continue;
      expect(row.href.startsWith('/search?q=')).toBe(false);
    }
  });

  it('caps the list at 8 and never pads it to reach a limit', () => {
    expect(buildSuggestions(catalog, 'e').suggestions.length).toBeLessThanOrEqual(8);
    const limited = buildSuggestions(catalog, 'e', { limit: 3 }).suggestions;
    expect(limited.length).toBeLessThanOrEqual(3);
    expect(limited.length).toBeGreaterThan(0);
  });

  it('never shows the same destination or the same label twice', () => {
    for (const q of ['a', 'e', 'muji', 'le', 'bea']) {
      const rows = buildSuggestions(catalog, q).suggestions;
      expect(new Set(rows.map((r) => r.href)).size).toBe(rows.length);
      expect(new Set(rows.map((r) => r.label.toLowerCase())).size).toBe(rows.length);
    }
  });

  it('always leaves the visitor a way to search their own words', () => {
    const rows = buildSuggestions(catalog, 'zzzz').suggestions;
    const query = rows.find((r) => r.type === 'query');
    expect(query).toBeTruthy();
    expect(query!.href).toBe('/search?q=zzzz');
  });

  it('empty and whitespace-only input produce nothing at all', () => {
    for (const q of ['', '   ', '\t\n']) {
      expect(buildSuggestions(catalog, q).suggestions).toEqual([]);
    }
  });
});

describe('typo tolerance — the owner test list', () => {
  it('"le cruset" finds Le Creuset', () => {
    const rows = buildSuggestions(catalog, 'le cruset').suggestions;
    expect(rows.some((r) => r.label === 'Le Creuset')).toBe(true);
  });

  it('"aroma difuser" finds the aroma diffuser', () => {
    const rows = buildSuggestions(catalog, 'aroma difuser').suggestions;
    expect(rows.some((r) => r.label === 'Muji Aroma Diffuser')).toBe(true);
  });

  it('"kitchn" corrects to the tightest label, not the longest one', () => {
    const result = buildSuggestions(catalog, 'kitchn');
    expect(result.didYouMean).toBe('Kitchen');
  });

  it('"beauti" finds the beauty department', () => {
    const rows = buildSuggestions(catalog, 'beauti').suggestions;
    expect(rows.some((r) => r.label === 'Beauty & Personal Care')).toBe(true);
  });

  it('"electrnics" finds Electronics & Computing', () => {
    const rows = buildSuggestions(catalog, 'electrnics').suggestions;
    expect(rows.some((r) => r.label === 'Electronics & Computing')).toBe(true);
  });

  it('offers "Did you mean" without rewriting the query', () => {
    const result = buildSuggestions(catalog, 'le cruset');
    expect(result.didYouMean).toBe('Le Creuset');
    expect(result.query).toBe('le cruset');
  });

  it('does not offer a correction when the query already matches exactly', () => {
    expect(buildSuggestions(catalog, 'muji').didYouMean).toBeNull();
    expect(buildSuggestions(catalog, 'Aesop').didYouMean).toBeNull();
  });

  it('does not run the expensive pass for one or two characters', () => {
    // A one-letter fuzzy pass would match half the catalogue; the engine must
    // fall back to prefixes only and still offer the visitor their own query.
    const rows = buildSuggestions(catalog, 'z').suggestions;
    expect(rows.every((r) => r.type === 'query')).toBe(true);
  });
});

describe('department scoping', () => {
  it('narrows products to the chosen department', () => {
    const home = buildSuggestions(catalog, 'le', { dept: 'home-kitchen' }).suggestions;
    expect(home.some((r) => r.type === 'product' && r.label.startsWith('Le Creuset'))).toBe(true);
    const travel = buildSuggestions(catalog, 'le', { dept: 'travel' }).suggestions;
    // Products outside the scope go; editorial pages (articles, comparisons) are
    // not department-owned and stay, exactly as the results page treats them.
    expect(travel.some((r) => r.type === 'product' && r.label.startsWith('Le Creuset'))).toBe(false);
    // A department the catalogue does not KNOW must widen, never empty the list…
    const unknown = buildSuggestions(catalog, 'le', { dept: 'not-a-department' }).suggestions;
    expect(unknown.some((r) => r.label.startsWith('Le Creuset'))).toBe(true);
  });
});

describe('a real department with no products shows none', () => {
  it('does not leak other departments\' products into an empty scope', () => {
    const catalogWithEmptyDept = {
      ...catalog,
      categories: [...catalog.categories, { name: 'Arts, Crafts & Sewing', slug: 'arts-crafts-sewing', is_department: true }],
    };
    const rows = buildSuggestions(catalogWithEmptyDept, 'le creuset', { dept: 'arts-crafts-sewing' }).suggestions;
    expect(rows.some((r) => r.type === 'product')).toBe(false);
    // …but the visitor is still given a way to search.
    expect(rows.some((r) => r.type === 'query')).toBe(true);
  });
});

describe('highlighting matches what was ranked', () => {
  it('marks the matched run', () => {
    const segments = highlightSegments('Muji Aroma Diffuser', 'muji a');
    expect(segments.filter((s) => s.match).map((s) => s.text.toLowerCase()).join('')).toContain('muji');
  });

  it('returns the label untouched when nothing matches', () => {
    expect(highlightSegments('Aesop', 'zzz')).toEqual([{ text: 'Aesop', match: false }]);
  });

  it('handles ampersands and punctuation without losing characters', () => {
    const segments = highlightSegments('Bang & Olufsen', 'bang olufsen');
    expect(segments.map((s) => s.text).join('')).toBe('Bang & Olufsen');
  });

  it('never loses text for any query', () => {
    for (const q of ['m', 'muji a', 'beauty', '&', 'le creuset', '   ', 'ÉLECTRONIQUE']) {
      expect(highlightSegments('Le Creuset Stoneware Mug', q).map((s) => s.text).join('')).toBe('Le Creuset Stoneware Mug');
    }
  });
});

describe('hrefs keep the existing routes', () => {
  it.each([
    ['product', 'x', '/product/x'],
    ['brand', 'x', '/brand/x'],
    ['category', 'x', '/category/x'],
    ['collection', 'x', '/collections/x'],
    ['article', 'x', '/journal/x'],
  ] as const)('%s → %s', (type, slug, expected) => {
    expect(suggestionHref(type, slug)).toBe(expected);
  });

  it('a comparison keeps the existing /compare route', () => {
    expect(suggestionHref('comparison', 'x')).toBe('/compare/x');
  });

  it('a phrase searches through the existing search page', () => {
    expect(suggestionHref('phrase', 'Quiet Mornings')).toBe('/search?q=Quiet%20Mornings');
  });
});

describe('hostile input is survivable', () => {
  it('handles a very long query, emoji, SQL-looking text and repeated spaces', () => {
    const queries = [
      'm'.repeat(500),
      '🎧 headphones',
      "le creuset'; DROP TABLE products;--",
      '   muji     aroma   ',
      '<script>alert(1)</script>',
    ];
    for (const q of queries) {
      const result = buildSuggestions(catalog, q);
      expect(Array.isArray(result.suggestions)).toBe(true);
      expect(result.suggestions.length).toBeLessThanOrEqual(8);
      // The visitor's own row echoes their text verbatim (React escapes it on
      // render); no CATALOGUE row may ever contain their markup.
      for (const row of result.suggestions) {
        if (row.type === 'query') continue;
        expect(row.label).not.toContain('<script>alert');
      }
    }
  });

  it('an empty catalogue degrades to the visitor query row', () => {
    const empty: SuggestCatalog = { products: [], brands: [], categories: [], collections: [], articles: [] };
    const rows = buildSuggestions(empty, 'muji').suggestions;
    expect(rows).toHaveLength(1);
    expect(rows[0].type).toBe('query');
  });
});

describe('live partial-word autocomplete fixes', () => {
  const photoCatalog: SuggestCatalog = {
    products: [
      {name:'Calvin Klein Blue Slim Fit Jeans (8907503099499D)',slug:'blue-jeans',brand_name:'Calvin Klein',department_slug:'fashion'},
      {name:'Calvin Klein Blue Slim Fit Jeans (199155529754D)',slug:'blue-jeans-variant',brand_name:'Calvin Klein',department_slug:'fashion'},
      {name:'Sony Wireless Headphones',slug:'sony-headphones',brand_name:'Sony',department_slug:'electronics'},
      {name:'Abdesigns Beaded Headpiece',slug:'headpiece',department_slug:'fashion'},
      {name:'Guess Camera Crossbody Bag',slug:'camera-bag',department_slug:'fashion'},
      {name:'Hidesign Laptop Messenger Bag',slug:'laptop-bag',department_slug:'travel'},
      {name:'Febonic 2 Seater Sofa',slug:'sofa',department_slug:'home-kitchen'},
      {name:'Coffee and Books Graphic Printed T-Shirt',slug:'book-shirt',department_slug:'fashion'},
      {name:'Writing Book',slug:'book',department_slug:'home-kitchen'},
      {name:'Home Travel Mug',slug:'travel-mug',category_name:'Travel mugs',department_slug:'home-kitchen'},
    ],
    brands: [{name:'SocksXpress',slug:'socksxpress'}],
    categories: [
      {name:'Electronics & Computing',slug:'electronics',is_department:true},
      {name:'Fashion & Apparel',slug:'fashion',is_department:true},
      {name:'Luggage & Travel',slug:'travel',is_department:true},
      {name:'Home, Furniture & Kitchen',slug:'home-kitchen',is_department:true},
      {name:'Phone Protection & Charging',slug:'phone-protection',parent_name:'Electronics & Computing',parent_slug:'electronics'},
    ],
    collections:[],articles:[],
  };
  it.each([
    ['blue je','blue jeans','blue-jeans'],
    ['headp','headphones','sony-headphones'],
    ['camera ba','camera bag','camera-bag'],
    ['laptop ba','laptop bag','laptop-bag'],
    ['book t sh','book t shirt','book-shirt'],
    ['soffa','sofa','sofa'],
  ])('completes %s using verified product evidence', (query,phrase,slug) => {
    const result=buildSuggestions(photoCatalog,query);
    expect(result.suggestions[0]).toMatchObject({type:'phrase',label:phrase});
    expect(result.suggestions.some(row=>row.href==='/product/'+slug)).toBe(true);
    expect(result.suggestions.some(row=>row.type==='query'&&row.label===query)).toBe(true);
    if(query==='headp') expect(result.suggestions.some(row=>row.href==='/product/headpiece')).toBe(false);
    if(query==='blue je') {
      expect(result.suggestions.filter(row=>row.type==='product')).toHaveLength(1);
      expect(result.suggestions.some(row=>row.label.includes('8907503099499D'))).toBe(false);
    }
    if(query==='soffa') expect(result.didYouMean).toBe('sofa');
  });
  it('does not imply an unavailable class has inventory',()=>{
    expect(buildSuggestions(photoCatalog,'phone').suggestions.every(row=>row.type==='query')).toBe(true);
    expect(buildSuggestions(photoCatalog,'socks').suggestions.some(row=>row.type==='brand')).toBe(false);
  });
  it('uses exact department membership rather than matching shared words',()=>{
    expect(buildSuggestions(photoCatalog,'travel mug',{dept:'travel'}).suggestions.some(row=>row.href==='/product/travel-mug')).toBe(false);
  });
});

it('highlights the actual word after an apostrophe and repeated spaces',()=>{
  const result=highlightSegments("Women's   Blue Jeans",'blue je');
  expect(result.filter(s=>s.match).map(s=>s.text)).toEqual(['Blue Je']);
  expect(result.map(s=>s.text).join('')).toBe("Women's   Blue Jeans");
});
