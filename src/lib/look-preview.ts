import { shoes, upper, lower, swatches, type Piece, type Role } from './wardrobe';

export type StyleModel = {
  cut?: Cut;
  male: boolean;
  short: boolean;
  color: string;
  trouser: string;
  bag: string;
  jewels: boolean;
  shoe?: string;
  trainers?: boolean;
  watch?: boolean;
  bracelet?: boolean;
  earrings?: boolean;
  metal?: string;
  hem?: number;
  shape?: number;
  bottom?: string;
  kurta?: boolean;
  belt?: string;
  sleeve?: 'none' | 'short' | 'long';
  neck?: 'v' | 'round';
  pants?: boolean;
  wide?: boolean;
  denim?: boolean;
  coordinatedSet?: boolean;
  jacket?: boolean;
  under?: string;
  buttons?: boolean;
  drape?: boolean;
  buckle?: boolean;
  shades?: boolean;
  socks?: string;
};

export const cuts = [
  'Dress',
  'Top & jeans',
  'Kurta set',
  'Skirt',
  'Saree',
  'Jumpsuit',
  'Lehenga',
  'Co-ord set',
  'Shirt',
  'T-shirt',
  'Trousers',
  'Jacket',
  'Top',
] as const;
export type Cut = (typeof cuts)[number];
export const searchTerms: Record<Cut, string> = {
  Dress: 'dress',
  'Top & jeans': 'jeans',
  'Kurta set': 'kurta',
  Skirt: 'skirt',
  Saree: 'saree',
  Jumpsuit: 'jumpsuit',
  Lehenga: 'lehenga',
  'Co-ord set': 'co ord',
  Shirt: 'shirt',
  'T-shirt': 't-shirt',
  Trousers: 'trousers',
  Jacket: 'jacket',
  Top: 'top',
};
export function cutFor(role: Role, name: string): Cut {
  if (/\bjumpsuits?\b/i.test(name)) return 'Jumpsuit';
  if (/\blehenga\b/i.test(name)) return 'Lehenga';
  const roles: Partial<Record<Role, Cut>> = {
    sari: 'Saree',
    ethnic: 'Kurta set',
    kurta: 'Kurta set',
    jeans: 'Top & jeans',
    trousers: 'Trousers',
    ethnicBottom: 'Trousers',
    skirt: 'Skirt',
    set: 'Co-ord set',
    tee: 'T-shirt',
    shirt: 'Shirt',
    top: 'Top',
    layer: 'Jacket',
  };
  return roles[role] || 'Dress';
}
// Style cues only. No sizing, inferred measurements or reconstruction of prints.
export function tailoring(cut: Cut, name: string, colour: string): Partial<StyleModel> {
  const kurta = cut === 'Kurta set',
    drape = cut === 'Saree';
  const pants = !['Dress', 'Lehenga', 'Saree', 'Skirt'].includes(cut);
  const coordinated = ['Jumpsuit', 'Co-ord set'].includes(cut);
  const lowerOnly = ['Top & jeans', 'Trousers', 'Skirt'].includes(cut);
  const hem = /\bmini\b/i.test(name) ? 0.61 : /\bknee\b/i.test(name) ? 0.44 : /\bmidi\b/i.test(name) ? 0.24 : 0;
  const shape = /\b(bodycon|pencil|sheath|straight)\b/i.test(name)
    ? 0.56
    : /\b(flared|tiered|a[- ]line|lehenga)\b/i.test(name)
      ? -0.18
      : 0;
  const sleeve = /\b(sleeveless|strapless|tank|cami)\b/i.test(name)
    ? 'none'
    : /\b(long|full|three[ -]quarter|3\/4)[ -]sleeves?\b/i.test(name) ||
        /\b(sweaters?|pullovers?|sweatshirts?|hoodies?)\b/i.test(name) ||
        cut === 'Jacket'
      ? 'long'
      : /\b(short|cap|puff|half)[ -]sleeves?\b/i.test(name) ||
          ['Shirt', 'T-shirt', 'Top & jeans', 'Trousers', 'Saree', 'Lehenga', 'Skirt'].includes(cut)
        ? 'short'
        : kurta
          ? 'long'
          : 'none';
  return {
    cut,
    kurta,
    drape,
    pants,
    hem,
    shape: cut === 'Lehenga' ? -0.18 : shape,
    sleeve,
    denim: cut === 'Top & jeans',
    coordinatedSet: cut === 'Co-ord set',
    wide:
      (cut === 'Co-ord set' && !/\b(slim|skinny|tapered)\b/i.test(name)) ||
      /\b(wide|palazzo|sharara)\b/i.test(name),
    jacket: cut === 'Jacket',
    buttons: cut === 'Shirt' || cut === 'Jacket' || /\bbutton[- ]down\b/i.test(name),
    buckle: /\b(buckle|belted)\b/i.test(name),
    neck: /\bv[- ]?neck\b/i.test(name) ? 'v' : 'round',
    color: lowerOnly ? '#fff8ea' : colour,
    bottom: cut === 'Skirt' ? colour : undefined,
    trouser: coordinated || lowerOnly ? colour : kurta ? '#f4ebd9' : '#354566',
  };
}

export function previewFor(pieces: Piece[], male: boolean) {
  const by = (...roles: Role[]) => pieces.find((p) => roles.includes(p.role));
  const colour = (p: Piece | undefined, fallback: string) => (p?.shade && swatches[p.shade]) || fallback;
  const top = by(...upper),
    bottom = by(...lower),
    kurta = by('ethnic', 'kurta');
  const main = by('dress', 'sari', 'set') || kurta || by('layer') || top || bottom;
  if (!main || /\bdhoti\b/i.test(main.name)) return null;
  if (male && (main.role !== 'shirt' || !bottom || bottom.role === 'skirt')) return null;
  const hand = by('bag', 'clutch'),
    wrist = by('watch', 'bracelet'),
    neck = by('pendant'),
    ear = by('earrings');
  const metal = [ear, wrist, neck].some((p) => p?.shade === 'silver') ? '#c5c9ce' : '#dfa951';
  const mainColour = colour(main, '#fff8ea');
  const cut = cutFor(main.role, main.name);
  const spec = tailoring(cut, main.name, mainColour);
  if (cut === 'Jacket') spec.under = colour(top, '#fff8ea');
  if (bottom) {
    const base = tailoring(
      cutFor(bottom.role, bottom.name),
      bottom.name,
      colour(bottom, bottom.role === 'jeans' ? '#354566' : '#59473a'),
    );
    spec.pants = base.pants;
    spec.trouser = base.trouser;
    spec.wide = base.wide;
    spec.denim = base.denim;
    if (bottom.role === 'skirt') Object.assign(spec, { hem: base.hem, shape: base.shape, bottom: base.bottom });
  }
  const model: StyleModel = {
    male,
    short: !!spec.hem,
    color: mainColour,
    trouser: '#59473a',
    ...spec,
    trainers: !!by('trainer'),
    shoe: colour(by(...shoes), '#543b30'),
    bag: hand ? colour(hand, '#865735') : '',
    watch: !!by('watch'),
    bracelet: !!by('bracelet'),
    jewels: !!neck,
    earrings: !!ear,
    metal,
    shades: !!by('shades'),
    socks: by('socks') ? colour(by('socks'), '#f4ebd9') : undefined,
    belt: by('belt') ? colour(by('belt'), '#3e2c26') : undefined,
  };
  return model;
}


// Describe the geometry currently displayed, including the main colour of
// separates. The neutral top that accompanies a skirt is not its fabric.
export function outfitDescription(look: StyleModel, colourName: (hex: string) => string) {
  const cut = look.male ? 'Shirt' : look.cut;
  const lower = cut === 'Top & jeans' || cut === 'Trousers';
  const fabric = lower ? look.trouser : cut === 'Skirt' ? look.bottom ?? look.color : look.color;
  const hemline = cut === 'Dress' || cut === 'Skirt'
    ? (look.hem === 0.61 ? 'Mini' : look.hem === 0.44 ? 'Knee-length' : look.hem === 0.24 ? 'Midi' : 'Maxi') + ' hemline.'
    : '';
  return [
    (cut ?? 'Outfit') + ' in ' + colourName(fabric) + '.',
    hemline,
    look.bag ? 'With a handbag.' : 'No handbag.',
  ].filter(Boolean).join(' ');
}
