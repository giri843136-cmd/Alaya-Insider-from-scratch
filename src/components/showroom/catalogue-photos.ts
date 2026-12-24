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
export const lookIds = Object.keys(looks) as Look[];
export function referenceFor(garment?: string, male = false, name = ''): Look {
  if (male) return 'mens';
  if (/\b(kurtas?|kurtis?|salwar|anarkali|sharara)\b/i.test(name) && garment==='set') return 'kurta';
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
