// A colour family and silhouette can seed a styling session. They cannot
// establish the actual measurements, print or construction of a garment.
//
// Fabric indices are positions in `departments.ts` `fabrics`. Colour matching
// is best-match, not first-match: every family found in the title is scored by
// how early it is mentioned (the leading colour words describe the garment),
// then by specificity, so "Black and White" reads as black and a blue dress
// no longer collapses onto near-black midnight.

export type GarmentKind =
  | 'dress' | 'shirt' | 'tee' | 'top' | 'trousers' | 'jeans' | 'kurta'
  | 'saree' | 'lehenga' | 'skirt' | 'layer' | 'accessory';

type Family = { pattern: RegExp; fabric: number; specific: number };

const families: Family[] = [
  { pattern: /\b(teal|turquoise)\b/i, fabric: 0, specific: 3 },
  { pattern: /\b(green|olive|sage)\b/i, fabric: 11, specific: 2 },
  { pattern: /\b(red|crimson|scarlet)\b/i, fabric: 12, specific: 2 },
  { pattern: /\b(burgundy|wine|maroon|merlot)\b/i, fabric: 1, specific: 3 },
  { pattern: /\b(white|cream|ivory|beige|ecru)\b/i, fabric: 2, specific: 2 },
  { pattern: /\b(navy|midnight)\b/i, fabric: 3, specific: 3 },
  { pattern: /\b(blue|royal)\b/i, fabric: 13, specific: 2 },
  { pattern: /\b(black|charcoal)\b/i, fabric: 14, specific: 2 },
  { pattern: /\b(purple|lilac|orchid|lavender|mauve)\b/i, fabric: 4, specific: 3 },
  { pattern: /\b(pink|rose|magenta)\b/i, fabric: 5, specific: 2 },
  { pattern: /\b(yellow|mustard)\b/i, fabric: 6, specific: 2 },
  { pattern: /\b(orange|coral)\b/i, fabric: 7, specific: 2 },
  { pattern: /\b(grey|gray)\b/i, fabric: 8, specific: 2 },
  { pattern: /\b(brown|tan|beige|khaki|camel|cognac|mocha)\b/i, fabric: 9, specific: 2 },
  { pattern: /\b(gold|champagne)\b/i, fabric: 10, specific: 3 },
];

function bestFabric(name: string): number {
  const scored = families
    .map((f) => ({ ...f, at: name.search(f.pattern) }))
    .filter((f) => f.at >= 0)
    .sort((a, b) => a.at - b.at || b.specific - a.specific);
  return scored[0]?.fabric ?? 2; // ivory is the neutral fallback, never a guess at a named colour
}

export function fitting(name: string): {
  male: boolean; fabric: number; midi: boolean; garment: GarmentKind;
} | null {
  if (/\b(kids?|baby|boys?|girls?|junior|infant|teen|doll|costume|maternity|mini|unstitched|material)\b/i.test(name)) return null;
  if (/\bdress shoes?\b/i.test(name)) return null; // footwear, not a dress
  const fabric = bestFabric(name);
  const midi = /\b(midi|knee length)\b/i.test(name);
  const male = /\b(men|mens|man)\b/i.test(name);
  // One-piece / traditional silhouettes — wearable in the atelier as the dress
  // form, with the garment kind recorded so the UI can label it honestly.
  if (/\b(sarees?|saris?)\b/i.test(name)) return { male: false, fabric, midi, garment: 'saree' };
  if (/\b(lehenga|salwar suit|sharara|anarkali set)\b/i.test(name)) return { male: false, fabric, midi, garment: 'lehenga' };
  if (/\b(dress|gown|jumpsuit)\b/i.test(name)) {
    if (/\b(men|mens|dress shirt|dressing)\b/i.test(name) && !/\b(dress|gown)\b/i.test(name)) return null;
    return { male: false, fabric, midi, garment: 'dress' };
  }
  if (/\b(kurtas?|kurtis?|anarkali)\b/i.test(name)) return { male, fabric, midi, garment: 'kurta' };
  if (/\b(blazers?|cardigans?|jackets?|coats?)\b/i.test(name)) return { male, fabric, midi, garment: 'layer' };
  if (/\bjeans\b/i.test(name)) return { male, fabric, midi, garment: 'jeans' };
  if (/\b(trousers?|pants|chinos?)\b/i.test(name)) return { male, fabric, midi, garment: 'trousers' };
  if (/\bskirts?\b/i.test(name)) return { male: false, fabric, midi, garment: 'skirt' };
  if (/\bt[- ]?shirts?\b/i.test(name)) return { male, fabric, midi, garment: 'tee' };
  if (/\bshirts?\b/i.test(name)) return { male, fabric, midi, garment: 'shirt' };
  if (/\b(tops?|blouses?|tunics?)\b/i.test(name)) return { male: false, fabric, midi, garment: 'top' };
  // Accessories are referenceable: they style the model (belt, watch, shoes,
  // jewellery) rather than being rejected outright.
  if (/\b(watches?|belts?|socks?|sneakers?|trainers?|loafers?|heels?|sandals?|flats?|juttis?|earrings?|necklaces?|bangles?|bracelets?|handbags?|sunglasses?)\b/i.test(name)) {
    return { male, fabric, midi, garment: 'accessory' };
  }
  return null;
}

export type Reference = { slug: string; name: string; image: string; male: boolean; fabric: number; midi: boolean; garment?: GarmentKind };
