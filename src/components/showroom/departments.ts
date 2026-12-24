export type Department = { slug: string; name: string; is_live: boolean };
export const exhibits = [
  ['fashion', 0, 'Outfit Atelier', 'Choose a look to see the styling details.'],
  ['electronics', 50, 'Listening room', 'Pair warm wood with dark headphones for a quiet listening corner.'],
  ['home-appliances', 51, 'Laundry studio', 'Tuck woven baskets beside a front loader to keep towels within reach.'],
  ['beauty', 25, 'Vanity shelf', 'Group glass bottles on a tray beside a warm stone finish.'],
  ['home-kitchen', 30, 'Reading corner', 'Frame a low chair with a floor lamp and a soft throw.'],
  ['travel', 48, 'Travel essentials', 'Choose a compact bag that sits neatly on top of a wheeled case.'],
  ['health-wellness', 28, 'Movement studio', 'Keep a mat and light weights together near a window.'],
  ['toys-games', 35, 'Playroom', 'Mix natural wood with soft colours for a calm play space.'],
  ['sports-fitness-outdoors', 39, 'Trail pack', 'Pair a trail pack with sturdy boots and a water bottle.'],
  ['automotive-mobility', 40, 'Car interior', 'Use a seat organiser to keep small travel essentials close.'],
  ['arts-crafts-sewing', 42, 'Artist’s table', 'Group brushes by size and keep the centre of your table clear.'],
  ['tools-home-improvement-industrial', 44, 'Workshop', 'Keep your drill and bits together in a fitted case.'],
  ['lawn-garden', 47, 'Garden corner', 'Place a woven chair beside a flowering planter.'],
  ['collectibles-art-handmade', 53, 'Sculpture gallery', 'Leave space around a curved sculpture to let its shadow stand out.'],
  ['party-seasonal-gifts', 54, 'Gift studio', 'Match satin ribbon to the wrapping paper for a tonal finish.'],
] as const;
export const fabrics = [
  ['Deep teal', '#064143'],
  ['Merlot', '#701832'],
  ['Ivory', '#ffffff'],
  ['Midnight', '#20232f'],
  ['Orchid', '#784a77'],
  ['Rose pink', '#d998a3'],
  ['Mustard', '#dfa932'],
  ['Terracotta', '#d88044'],
  ['Stone grey', '#88898b'],
  ['Cognac brown', '#72412e'],
  ['Antique gold', '#c9a357'],
  ['Sage green', '#52705a'],
  ['Crimson', '#b63332'],
  ['Royal blue', '#517ba7'],
  ['Charcoal', '#2a2928'],
] as const;
export const bags = [
  ['Cognac', '#53221b'],
  ['Black', '#151319'],
  ['Ivory', '#f7e6c5'],
  ['Gold', '#c9a357'],
  ['Silver', '#b5b7ba'],
  ['Crimson', '#b63332'],
  ['Sage', '#52705a'],
  ['No bag', ''],
] as const;
export function availableRooms(departments: Department[]) {
  return exhibits.flatMap(([slug, kind, title, detail]) => {
    const department = departments.find((d) => d.slug === slug);
    return department ? [{ ...department, kind, title, detail }] : [];
  });
}
export type Room = ReturnType<typeof availableRooms>[number];
