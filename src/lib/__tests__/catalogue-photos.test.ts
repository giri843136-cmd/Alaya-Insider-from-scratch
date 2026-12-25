import { existsSync, readFileSync } from 'node:fs';
import { exhibits } from '../../components/showroom/departments';
import { looks, referenceFor, roomPhoto } from '../../components/showroom/catalogue-photos';

test('department photos follow slugs regardless of display order', () => {
  const assets = exhibits.map(([slug]) => roomPhoto(slug));
  expect(assets).toEqual(
    [0, 1, 2, 3, 5, 12, 4, 6, 7, 8, 9, 10, 11, 13, 14].map((id) => '/studio/r' + id + '.webp'),
  );
  expect(roomPhoto('constructor')).toBe('/studio/cover.webp');
  for (const path of [...assets, ...Object.values(looks).map((item) => item.image)])
    expect(existsSync('public' + path)).toBe(true);
});
test('the outfit board and product links share the same references', () => {
  expect(referenceFor('sari')).toEqual(referenceFor('saree'));
  expect(referenceFor('saree')).toEqual('saree');
  expect(referenceFor('ethnic')).toEqual('kurta');
  expect(referenceFor('set', false, 'Kurta palazzo set')).toEqual('kurta');
  expect(referenceFor('jeans')).toEqual('denim');
  expect(referenceFor('dress')).toEqual('merlot');
  expect(referenceFor('shirt', true)).toEqual('mens');
});
test('showroom and catalogue entry points use still photographs', () => {
  for (const name of [
    'showroom/Showroom',
    'showroom/Studio',
    'showroom/ReferencePhoto',
    'public/Header',
    'public/ProductCard',
  ]) {
    const text = readFileSync('src/components/' + name + '.tsx', 'utf8');
    expect(text).not.toMatch(/\b3D\b|<canvas|<Stage|\.\/viewer|from ['"]three/i);
  }
});
test('the outfit editor keeps photo modes available and loads the 3D renderer lazily', () => {
  const editor = readFileSync('src/components/looks/LookBoard.tsx', 'utf8');
  const reference = readFileSync('src/components/looks/LiveReference.tsx', 'utf8');
  for (const label of ['3D style', 'Model image', 'Product photos']) {
    expect(editor).toContain(label);
  }
  expect(editor).not.toMatch(/<canvas|<Stage|\.\/viewer|from ['"]three/i);
  expect(editor).toContain('<LiveReference');
  expect(reference).toContain('<ReferencePhoto');
  expect(reference).toContain("dynamic(()=>import('./FittedView'),{ssr:false})");
  expect(reference).toContain('onFailure={fallback}');
});
test.each([
  ['dress', false, 'Green Regular Fit Wrap Sheath Dress', 'wrap'],
  ['shirt', true, 'Navy Solid Slim-Fit Cotton-Blend Shirt', 'navy'],
  ['ethnic', false, 'Blue Mandarin Collar Kurta With Pants', 'blue'],
  ['jeans', false, 'Blue Wide Leg High Rise Patch Pocketed Denim Jeans', 'cargo'],
  ['sari', false, 'Turquoise Woven Saree', 'turquoise'],
  ['tee', true, 'Sage Cotton Regular Fit Polo T-Shirt', 'sage'],
  ['kurta', false, 'Blue Striped Rayon Straight Kurta', 'stripes'],
  ['trousers', true, 'Grey Regular Fit Solid Trousers', 'navy'],
  ['top', false, 'Mustard Cotton Striped Longline Top', 'mustard'],
  ['layer', true, 'Green Regular Fit Velocity Track Jacket', 'track'],
  ['dress', false, 'Black Floral Maxi Dress', 'floral'],
])('reference for %s / %s / %s', (role, male, name, expected) => {
  expect(referenceFor(String(role), Boolean(male), String(name))).toEqual(expected);
});
