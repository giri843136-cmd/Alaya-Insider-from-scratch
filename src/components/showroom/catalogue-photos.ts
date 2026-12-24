// Stable image IDs are independent of department display order.
import type { exhibits } from './departments';
export const roomPhotos: Record<(typeof exhibits)[number][0], number> = {
  fashion: 0,
  electronics: 1,
  'home-appliances': 2,
  beauty: 3,
  'home-kitchen': 5,
  travel: 12,
  'health-wellness': 4,
  'toys-games': 6,
  'sports-fitness-outdoors': 7,
  'automotive-mobility': 8,
  'arts-crafts-sewing': 9,
  'tools-home-improvement-industrial': 10,
  'lawn-garden': 11,
  'collectibles-art-handmade': 13,
  'party-seasonal-gifts': 14,
};
export function roomPhoto(slug: string) {
  return Object.hasOwn(roomPhotos, slug)
    ? '/studio/r' + roomPhotos[slug as keyof typeof roomPhotos] + '.webp'
    : '/studio/cover.webp';
}
export const looks = {
  wrap: {
    title: 'Green wrap dress',
    image: '/studio/looks/wrap.webp',
    term: 'dress',
    tip: 'Pair a ruffled neckline with small gold studs and a structured brown bag.',
  },
  blue: {
    title: 'Blue kurta set',
    image: '/studio/looks/blue.webp',
    term: 'kurta',
    tip: 'Keep the long line of a buttoned kurta flowing with tonal trousers and a neutral clutch.',
  },
  cargo: {
    title: 'Wide-leg denim',
    image: '/studio/looks/cargo.webp',
    term: 'jeans',
    tip: 'Tuck in a white tee to balance the volume of wide-leg cargo jeans.',
  },
  turquoise: {
    title: 'Turquoise saree',
    image: '/studio/looks/turquoise.webp',
    term: 'saree',
    tip: 'Carry the gold in the woven border through to the bangles and earrings.',
  },
  stripes: {
    title: 'Striped kurta',
    image: '/studio/looks/stripes.webp',
    term: 'kurta',
    tip: 'Pair a vertical stripe with simple black trousers and low heels.',
  },
  mustard: {
    title: 'Mustard tunic',
    image: '/studio/looks/mustard.webp',
    term: 'top',
    tip: 'Slim black trousers give a flared, longline top a clean finish.',
  },
  floral: {
    title: 'Floral maxi dress',
    image: '/studio/looks/floral.webp',
    term: 'dress',
    tip: 'Let a small floral print stand out with black heels and understated jewellery.',
  },
  navy: {
    title: 'Navy shirt and grey trousers',
    image: '/studio/looks/navy.webp',
    term: 'shirt',
    tip: 'Tuck a dark shirt into pale trousers and match a black belt to the shoes.',
  },
  sage: {
    title: 'Sage polo',
    image: '/studio/looks/sage.webp',
    term: 'polo',
    tip: 'Pair a light polo with dark trousers and white trainers.',
  },
  track: {
    title: 'Colour-block jacket',
    image: '/studio/looks/track.webp',
    term: 'jacket',
    tip: 'Keep one bright colour under a neutral zip jacket.',
  },

  merlot: {
    title: 'Merlot dress',
    image: '/studio/looks/merlot.webp',
    term: 'dress',
    tip: 'Let the deep red take the lead. Keep jewellery delicate and pair it with neutral heels.',
  },
  saree: {
    title: 'Teal saree',
    image: '/studio/looks/saree.webp',
    term: 'saree',
    tip: 'Pick up the warm tones of the border with gold earrings and a slim bangle.',
  },
  kurta: {
    title: 'Rose kurta',
    image: '/studio/looks/kurta.webp',
    term: 'kurta',
    tip: 'Pair a rose kurta with matching trousers and a loosely draped dupatta.',
  },
  denim: {
    title: 'Everyday denim',
    image: '/studio/looks/denim.webp',
    term: 'jeans',
    tip: 'Tuck a simple white tee into blue jeans and finish with clean white shoes.',
  },
  mens: {
    title: 'Ivory shirt',
    image: '/studio/m4.webp',
    term: 'shirt',
    tip: 'Pair a relaxed ivory shirt with chocolate trousers for a soft contrast.',
  },
} as const;
export type Look = keyof typeof looks;
export const lookIds = ['merlot', 'saree', 'kurta', 'denim', 'mens'] as Look[];
// Curated studio references. Never substitute these images for retailer assets.
export function forMen(id: Look) {
  return ['mens', 'navy', 'sage', 'track'].includes(id);
}
export function galleryChoices(featured: Look) {
  return lookIds.includes(featured) ? lookIds : [featured, ...lookIds];
}
export function referenceFor(garment?: string, male = false, name = ''): Look {
  const text = name.toLowerCase();
  if (male) {
    if (garment === 'layer' || /\btrack jacket\b/.test(text)) return 'track';
    if (garment === 'tee' || /\bpolo\b/.test(text)) return 'sage';
    if (/\b(navy|blue|grey|gray|formal)\b/.test(text)) return 'navy';
    return 'mens';
  }
  if (garment === 'dress') {
    if (/\b(floral|flower|black)\b/.test(text)) return 'floral';
    if (/\b(green|emerald|wrap)\b/.test(text)) return 'wrap';
  }
  if (['sari', 'saree'].includes(garment || '') && /\b(turquoise|woven|brocade)\b/.test(text))
    return 'turquoise';
  if (['kurta', 'ethnic', 'set'].includes(garment || '')) {
    if (/\b(striped|stripes|stripe)\b/.test(text)) return 'stripes';
    if (/\b(blue|sleeveless|mandarin)\b/.test(text)) return 'blue';
  }
  if (garment === 'jeans' && /\b(wide|cargo|patch)\b/.test(text)) return 'cargo';
  if (garment === 'top' && /\b(mustard|yellow|tunic|longline)\b/.test(text)) return 'mustard';
  if (/\b(kurtas?|kurtis?|salwar|anarkali|sharara)\b/i.test(name) && garment === 'set') return 'kurta';
  switch (garment) {
    case 'sari':
    case 'saree':
    case 'lehenga':
      return 'saree';
    case 'ethnic':
    case 'ethnicBottom':
    case 'kurta':
    case 'jutti':
      return 'kurta';
    case 'shirt':
    case 'tee':
    case 'jeans':
    case 'top':
    case 'trousers':
    case 'layer':
    case 'trainer':
    case 'set':
      return 'denim';
    default:
      return 'merlot';
  }
}
