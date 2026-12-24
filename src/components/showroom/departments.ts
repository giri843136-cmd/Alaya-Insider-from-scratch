export type Department = { slug: string; name: string; is_live: boolean };
export const exhibits = [
  ['fashion', 0, 'Outfit Atelier', 'Choose a model, style an outfit and find similar pieces in the catalogue.'],
  ['electronics', 50, 'Listening room', 'Inspect the headband, ear cups and fit from every side.'],
  ['home-appliances', 51, 'Laundry studio', 'Turn the washer to see the controls, door and hose layout.'],
  ['beauty', 25, 'Vanity shelf', 'See how a sculpted fragrance bottle catches the light.'],
  ['home-kitchen', 30, 'Reading corner', 'Look around a low armchair, from the curved back to the seat.'],
  ['travel', 48, 'Carry-on case', 'Check the handle, wheels and shell from every angle.'],
  ['health-wellness', 28, 'Movement studio', 'Explore the rolled mats and carrying straps.'],
  ['toys-games', 35, 'Playroom', 'Turn a stack of colourful wooden rings.'],
  ['sports-fitness-outdoors', 39, 'Trail pack', 'Look at the shoulder straps, pockets and fastenings.'],
  ['automotive-mobility', 40, 'Driver’s seat', 'Inspect the finish and grip on a steering wheel cover.'],
  ['arts-crafts-sewing', 42, 'Artist’s table', 'Turn a studio pot filled with paintbrushes.'],
  [
    'tools-home-improvement-industrial',
    44,
    'Workshop',
    'Check the grip, battery base and chuck on a cordless drill.',
  ],
  ['lawn-garden', 47, 'Garden corner', 'Turn a leafy arrangement in a stone planter.'],
  ['collectibles-art-handmade', 53, 'Sculpture gallery', 'See the changing silhouette of a sculpted loop.'],
  ['party-seasonal-gifts', 54, 'Gift studio', 'Explore the wrapping, ribbon and bow on a gift box.'],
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
