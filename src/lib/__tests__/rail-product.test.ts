import { railLabel, railProduct } from '../rail-product';

test('display only strips isolated replacement characters', () => {
  expect(railLabel('Kurta Set \uFFFD Navy')).toBe('Kurta Set Navy');
  expect(railLabel('\uFFFD Linen \uFFFD')).toBe('Linen');
  expect(railLabel('Caf\uFFFD 10\uFFFDml')).toBe('Caf\uFFFD 10\uFFFDml');
  expect(railLabel('Model  A')).toBe('Model  A');
  expect(railLabel('Café • रंग ₹499')).toBe('Café • रंग ₹499');
});

test('rail output keeps navigation and images without exposing full catalogue rows', () => {
  const item = Object.freeze({
    id: '1', slug: 'blue-set', name: 'Set \uFFFD Blue', brand_name: 'Example',
    image_alt: 'Cotton \uFFFD Blue', primary_image: '/blue.webp', india_asin: 'test-seed',
    global_affiliate_url: 'https://example.org/', full_description: 'Long copy', seo_title: 'Legacy copy',
  });
  expect(railProduct(item)).toStrictEqual({
    id: '1', slug: 'blue-set', name: 'Set Blue', brand_name: 'Example',
    image_alt: 'Cotton Blue', primary_image: '/blue.webp', india_asin: 'test-seed', category_name: '',
  });
  expect(item.name).toBe('Set \uFFFD Blue');
});
