import { accessoryFor, fitting, referenceCut } from '../fitting';
import { cuts, tailoring, previewFor, outfitDescription } from '../look-preview';
import { type Piece } from '../wardrobe';

test.each([
  ['Women’s sleeveless V-neck mini dress', { pants: false, sleeve: 'none', neck: 'v', hem: 0.61 }],
  ['Long-sleeve navy midi dress', { hem: 0.24, sleeve: 'long' }],
  ['Women’s wide leg jumpsuit', { pants: true, wide: true }],
  ['Green kurta palazzo set', { pants: true, wide: true, kurta: true }],
  ['Flared lehenga', { shape: -0.18, pants: false }],
  ['Rose silk saree', { drape: true, pants: false }],
  ['Black jeans', { pants: true, trouser: '#212121' }],
  ['White shirt dress', { pants: false }],
  ['Striped dress shirt', { buttons: true, pants: true }],
  ['Denim jacket', { buttons: true, sleeve: 'long' }],
])('maps %s to its own silhouette', (name, expected) => {
  const match = fitting(name)!;
  expect(tailoring(referenceCut(match.garment, name), name, '#212121')).toMatchObject(expected);
});
test('adult mini hemlines do not enable children or non-garments', () => {
  for (const name of ['Toddler mini dress', 'Kids mini dress', 'Watch strap', 'Dress fabric', 'Dress socks'])
    expect(fitting(name)).toBeNull();
});
test('a swap keeps the top and applies the selected bottom separately', () => {
  const top: Piece = { role: 'top', name: 'Red long sleeve top', shade: 'red', image: '', slug: 'top' };
  const skirt: Piece = { role: 'skirt', name: 'Blue midi skirt', shade: 'blue', image: '', slug: 'skirt' };
  expect(previewFor([top, skirt], false)).toMatchObject({
    color: '#b63332',
    bottom: '#517ba7',
    pants: false,
    hem: 0.24,
    sleeve: 'long',
  });
  expect(previewFor([top, { ...skirt, role: 'jeans', name: 'Blue jeans' }], false)).toMatchObject({
    color: '#b63332',
    trouser: '#517ba7',
    pants: true,
  });
});
test('category hints resolve missing audience labels and block unsuitable previews', () => {
  expect(fitting('Olive Slim Fit Trousers', "Men's Wardrobe")).toMatchObject({ male: true, garment: 'trousers' });
  expect(fitting('Grey plain sweater', "Men's Wardrobe")?.male).toBe(true);
  expect(fitting('Grey plain sweater', "Women's Wardrobe")?.garment).toBe('top');
  expect(fitting('Black jeans', "Girls' & Boys' Clothing")).toBeNull();
  expect(fitting('Desk top', 'Home office')).toBeNull();
  expect(fitting('Men’s navy shirt', "Women's Wardrobe")).toBeNull();
});

test('each showroom selection has a distinct default garment configuration', () => {
  const styles = cuts.map((cut) => JSON.stringify(tailoring(cut, '', '#09464a')));
  expect(new Set(styles).size).toBe(cuts.length);
  expect(tailoring('Co-ord set', 'Slim fit set', '#fff')).toMatchObject({ coordinatedSet: true, wide: false });
  expect(tailoring('Top & jeans', 'Blue denim', '#385599')).toMatchObject({ denim: true });
});

test.each([
  ['Pink saree with unstitched blouse', 'Saree'],
  ['Scallop trim tee', 'T-shirt'],
  ['Black straight leg pant', 'Trousers'],
  ['Grey joggers', 'Trousers'],
  ['Navy blue printed shrug', 'Jacket'],
  ['Embroidered suit set', 'Kurta set'],
])('handles catalogue wording for %s', (name, expected) => {
  const match = fitting(name, "Women's Wardrobe")!;
  expect(referenceCut(match.garment, name)).toBe(expected);
});
test('only supported accessories can open a matching preview', () => {
  expect(fitting('Analog Watch for Women')?.garment).toBe('accessory');
  expect(accessoryFor('Analog Watch for Women')).toBe('watch');
  expect(fitting('Black Sling Bag')?.garment).toBe('accessory');
  expect(accessoryFor('Black running shoes')).toBe('trainer');
  for (const name of ['Watch case', 'Boys tee', 'Unstitched suit set', 'Saree fall', 'Saree shapewear'])
    expect(fitting(name)).toBeNull();
});

test('announces each selected cut, the garment colour and only relevant hemlines', () => {
  for (const cut of cuts) {
    const model = {
      male: false, short: true, color: '', trouser: '', bag: '', jewels: false,
      ...tailoring(cut, 'Mini', '#abcdef'),
    };
    const label = outfitDescription(model, hex => hex === '#abcdef' ? 'Test colour' : 'Neutral');
    expect(label).toContain(cut + ' in Test colour.');
    expect(label.includes('Mini hemline.')).toBe(cut === 'Dress' || cut === 'Skirt');
    expect(outfitDescription({ ...model, male: true }, () => 'Blue')).toBe('Shirt in Blue. No handbag.');
  }
});
