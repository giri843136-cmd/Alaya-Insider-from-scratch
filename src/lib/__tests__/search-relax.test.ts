import { giftIdeas, relaxedQueries } from '../search-relax';
import { BUDGET_PRICE_DAYS, budgetFilter } from '../search-budget';

const terms = (q: string) => relaxedQueries(q).map((o) => o.term);

test.each([
  ['mens shoes size 9', 'mens shoes', 'size 9'],
  ['laptop bag 15.6 inch', 'laptop bag', '15.6 inch'],
  ['face serum for dry skin', 'face serum', 'for dry skin'],
  ['best air fryer', 'air fryer', 'best'],
  ['kids toys 3 year old', 'kids toys', '3 year old'],
])('%s is shortened and says what was left out', (query, term, dropped) => {
  expect(relaxedQueries(query)).toContainEqual({ term, dropped });
});

test('never proposes the original, an empty phrase or a word the shopper did not write', () => {
  expect(terms('saree')).toEqual([]);
  expect(terms('size 9')).toEqual([]);
  expect(terms('best')).toEqual([]);
  for (const t of terms('red cotton kurta for women size m')) {
    for (const word of t.split(' ')) expect('red cotton kurta for women size m'.split(' ')).toContain(word);
  }
});

test('gift queries name a person; gift sets stay ordinary product searches', () => {
  expect(giftIdeas('gift for mom')?.recipient).toBe('her');
  expect(giftIdeas('birthday gift ideas for husband')?.recipient).toBe('him');
  expect(giftIdeas('gifts')?.recipient).toBe('anyone');
  expect(giftIdeas('perfume gift set')).toBeNull();
  expect(giftIdeas('silver gift for wife')).toBeNull();
  expect(giftIdeas('saree')).toBeNull();
});

test('a budget search accepts prices checked within the stated window', () => {
  const now = Date.parse('2027-01-02T12:00:00Z');
  const { params } = budgetFilter({ term: 'dress', currency: 'INR', amount: 2000, operator: '<' }, now);
  expect(params[2]).toBe(new Date(now - BUDGET_PRICE_DAYS * 86400000).toISOString().slice(0, 19).replace('T', ' '));
});
