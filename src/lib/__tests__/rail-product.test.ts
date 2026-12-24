import { railLabel, railProduct } from '../rail-product';

test('display only strips isolated replacement characters', () => {
  expect(railLabel('Kurta Set \uFFFD Navy')).toBe('Kurta Set Navy');
  expect(railLabel('\uFFFD Linen \uFFFD')).toBe('Linen');
  expect(railLabel('Caf\uFFFD 10\uFFFDml')).toBe('Caf\uFFFD 10\uFFFDml');
  expect(railLabel('Model  A')).toBe('Model  A');
  expect(railLabel('Café • रंग ₹499')).toBe('Café • रंग ₹499');
});

test('railLabel strips trailing barcode / SKU parentheticals but keeps colour words', () => {
  expect(railLabel('Crimsoune Club Beige Skinny Fit Solid Trousers (8909125812661)'))
    .toBe('Crimsoune Club Beige Skinny Fit Solid Trousers');
  expect(railLabel("Levi's Men's Striped Slim Fit Linen Shirt (5401249931530)"))
    .toBe("Levi's Men's Striped Slim Fit Linen Shirt");
  expect(railLabel('Tommy Hilfiger Black Cotton Regular Fit Logo Printed T-Shirt (8909059715106DMP)'))
    .toBe('Tommy Hilfiger Black Cotton Regular Fit Logo Printed T-Shirt');
  expect(railLabel('Miss Claire Artist Pen Eyeliner - Black (Black)')).toBe('Miss Claire Artist Pen Eyeliner - Black');
  expect(railLabel('Borosil 400W Nutrifresh Mixer Grinder 2 Polycarbonate Jars ( Purple )'))
    .toBe('Borosil 400W Nutrifresh Mixer Grinder 2 Polycarbonate Jars ( Purple )');
  expect(railLabel('Puma Silver KING ULTIMATE FG/AG Women\'s Football Shoes')).toBe('Puma Silver KING ULTIMATE FG/AG Women\'s Football Shoes');
});

test('railLabel caps runaway import titles at a word boundary', () => {
  const long = railLabel('Women\'s Rhinestone Plaid Pattern Halter Neck Sleeveless Bodycon Mini Dress Hollow-out Sparkle Party Dress With Extra Long Import Tail That Keeps Going');
  expect(long.length).toBeLessThanOrEqual(122);
  expect(long.endsWith('…')).toBe(true);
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
    current_price: null, previous_price: null,
  });
  expect(item.name).toBe('Set \uFFFD Blue');
});

test('bad separators are cleaned even when a SKU was also removed',()=>{
  expect(railLabel('Cotton \uFFFD Blue (1234567890)')).toBe('Cotton Blue');
});
