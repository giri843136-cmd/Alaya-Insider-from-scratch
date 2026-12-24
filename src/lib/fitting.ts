import { cutFor, type Cut } from './look-preview';
import { accessories, describe, fashionGroup, shoes } from './wardrobe';

// A colour family and silhouette can seed a styling session. They cannot
// establish the actual measurements, print or construction of a garment.
//
// Fabric indices are positions in `departments.ts` `fabrics`. Colour matching
// is best-match, not first-match: every family found in the title is scored by
// how early it is mentioned (the leading colour words describe the garment),
// then by specificity, so "Black and White" reads as black and a blue dress
// no longer collapses onto near-black midnight.

export type GarmentKind =
  | 'dress'
  | 'shirt'
  | 'tee'
  | 'top'
  | 'trousers'
  | 'jeans'
  | 'kurta'
  | 'set'
  | 'jumpsuit'
  | 'saree'
  | 'lehenga'
  | 'skirt'
  | 'layer'
  | 'accessory';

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

export function fitting(
  name: string,
  category = '',
  subcategory = '',
): {
  male: boolean;
  fabric: number;
  midi: boolean;
  garment: GarmentKind;
} | null {
  const group = category + ' ' + subcategory;
  const sareeWithBlouse = /\b(?:sarees?|saris?)\b.*\bunstitched blouse\b/i.test(name);
  if (/\bunstitched\b/i.test(name) && !sareeWithBlouse) return null;
  if (category && !fashionGroup(category) && !fashionGroup(subcategory)) return null;
  if (/\b(children|kids?|babies|baby|girls?|boys?|toddler|juniors?)\b/i.test(group)) return null;
  if (
    /\b(kids?|babies|baby|boys?|girls?|junior|toddlers?|children|infants?|teens?|dolls?|costume|maternity|material|shapewear|nightwear|sleepwear|watch case|saree fall|saree belt|blouse piece only|lingerie|underwear|watch strap|watch band|watch box|saree cover|storage|hangers?|dress socks|dress fabric)\b/i.test(
      name,
    )
  )
    return null;
  if (/\bdress shoes?\b/i.test(name)) return null; // footwear, not a dress
  const fabric = bestFabric(name);
  const midi = /\b(midi|knee length)\b/i.test(name);
  const men = /\b(men|mens|man|male)\b/i,
    women = /\b(women|womens|woman|ladies|female)\b/i;
  if ((men.test(name) && women.test(group)) || (women.test(name) && men.test(group))) return null;
  const male = men.test(name) || (!women.test(name) && men.test(group));
  if (/\bdress shirts?\b/i.test(name)) return { male, fabric, midi, garment: 'shirt' };
  if (/\b(jumpsuits?)\b/i.test(name)) return { male, fabric, midi, garment: 'jumpsuit' };
  if (
    /\b(shirts?|tops?|blouses?)\b.*\b(with|and|&)\s+(?:wide leg |matching )?(pants|trousers|palazzos?)\b/i.test(
      name,
    )
  )
    return { male, fabric, midi, garment: 'set' };
  if (/\b(co[- ]?ords?|(?:two|2)[ -]pieces? (?:outfit|set)|tracksuit set)\b/i.test(name))
    return { male, fabric, midi, garment: 'set' };
  if (/\b(sarees?|saris?)\b/i.test(name)) return { male: false, fabric, midi, garment: 'saree' };
  if (/\b(lehenga)\b/i.test(name)) return { male: false, fabric, midi, garment: 'lehenga' };
  if (/\b(dresses|dress|gowns?)\b/i.test(name)) {
    if (male) return null;
    return { male: false, fabric, midi, garment: 'dress' };
  }
  if (/\b(kurtas?|kurtis?|anarkali|salwar suit|sharara|suit sets?)\b/i.test(name))
    return { male, fabric, midi, garment: 'kurta' };
  if (/\b(blazers?|cardigans?|jackets?|coats?|shrugs?|raincoats?|trench)\b/i.test(name)) return { male, fabric, midi, garment: 'layer' };
  if (/\bjeans\b/i.test(name)) return { male, fabric, midi, garment: 'jeans' };
  if (/\b(trousers?|pants?|chinos?|palazzos?|trackpants?|joggers?|sweatpants?|leggings?|tights)\b/i.test(name)) return { male, fabric, midi, garment: 'trousers' };
  if (/\bskirts?\b/i.test(name)) return { male: false, fabric, midi, garment: 'skirt' };
  if (/\b(t[- ]?shirts?|tees?)\b/i.test(name)) return { male, fabric, midi, garment: 'tee' };
  if (/\bshirts?\b/i.test(name)) return { male, fabric, midi, garment: 'shirt' };
  if (/\b(tops?|blouses?|tunics?|sweaters?|sweatshirts?|hoodies?|pullovers?|camisoles?)\b/i.test(name))
    return { male, fabric, midi, garment: 'top' };
  // Share the supported accessory vocabulary with the outfit board.
  const role = accessoryFor(name);
  if (role && (accessories.includes(role) || shoes.includes(role))) {
    return { male, fabric, midi, garment: 'accessory' };
  }
  return null;
}

export function referenceCut(garment: GarmentKind, name: string): Cut {
  if (garment === 'saree') return 'Saree';
  if (garment === 'lehenga') return 'Lehenga';
  if (garment === 'jumpsuit') return 'Jumpsuit';
  if (garment === 'accessory') return 'Dress';
  return cutFor(garment, name);
}
export function accessoryFor(name: string) {
  return describe(name)?.role;
}

export type Reference = {
  slug: string;
  name: string;
  image: string;
  male: boolean;
  fabric: number;
  midi: boolean;
  garment?: GarmentKind;
};
