import { productTypeMatchesName } from '../product-search-relevance';
import { relaxedQueries } from '../search-relax';

test.each([
  ['heels', 'American Tourister Airconic 2.0 Grey 8 Wheels Trolley', false],
  ['heels', 'Womens Black Casual Thong Block Heels', true],
  ['ring', 'High Neck Long Sleeve Beaded Knit Sweater Hollow Ring Detail', false],
  ['ring', 'Bata Comfit Womens Beige Toe Ring Sandals', false],
  ['ring', 'Mia by Tanishq 14k Yellow Gold Ring for Women', true],
  ['rings', 'Silver Toned Adjustable Ring', true],
  ['jeans', 'Womens Vintage Denim Jacket Jeans Collar', false],
  ['jeans', 'Womens Barrel Jeans High Waisted', true],
  ['t shirt', 'Womens Casual Striped Midi Dress Short Sleeve T Shirt Dress', false],
  ['t shirt', 'Puma Mens Black Cotton T-Shirt', true],
  ['bedsheet', 'Womens Leopard Sleeveless Bodycon Dress', false],
  ['bed sheet', 'Bombay Dyeing Blue Cotton Double Bedsheet', true],
  ['toys', 'Fabindia Grey Squirrel Toy', true],
] as [string, string, boolean][])('"%s" against "%s" is %s', (query, name, expected) => {
  expect(productTypeMatchesName(query, name, null)).toBe(expected);
});

test('bed sizes are left out before giving up', () => {
  expect(relaxedQueries('bedsheet king size')[0]).toEqual({ term: 'bedsheet', dropped: 'king size' });
});
