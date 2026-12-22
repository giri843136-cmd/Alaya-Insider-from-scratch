// A retailer description may say "pair with a dress" on a listing for shoes.
// Use a bounded set of whole title words for the four Outfit Atelier tabs.
const itemWords: Record<string, string[]> = {
  dress: ['dress', 'dresses', 'gown', 'gowns'],
  handbag: ['handbag', 'handbags', 'tote', 'satchel', 'clutch', 'sling bag', 'shoulder bag', 'bucket bag'],
  earrings: ['earrings', 'earring', 'jhumka', 'jhumkas'],
  sunglasses: ['sunglasses', 'sunglass'],
};
const palette: Record<string, string[]> = {
  teal: ['teal', 'green', 'turquoise'], merlot: ['merlot', 'wine', 'burgundy', 'maroon'],
  champagne: ['champagne', 'beige', 'gold'], midnight: ['midnight', 'navy', 'black'],
  orchid: ['orchid', 'purple', 'lavender'], cognac: ['cognac', 'tan', 'brown'],
  black: ['black'], ivory: ['ivory', 'cream', 'white'],
};

export function atelierMatches(category: string, term: string, style?: string) {
  if (!style || category !== 'fashion' || !Object.hasOwn(itemWords, term)) return null;
  const [piece, shade, hem] = style.split('-');
  if (piece !== term) return null;
  const avoid = ['kids', 'kid', 'children', 'baby', 'boys', 'girls', 'girl', 'boy', 'men', 'mens', 'junior'];
  if (term === 'dress') avoid.push('dress shirt', 'dress shoes', 'dress pants', 'dress material', 'dress socks', 'unstitched');
  const title = "(' ' || LOWER(REPLACE(REPLACE(REPLACE(REPLACE(p.name, '-', ' '), ',', ' '), '/', ' '), '''', ' ')) || ' ')";
  // Only the number of placeholders varies. All words are bound separately.
  const any = (words: string[]) => '(' + words.map(() => title + ' LIKE ?').join(' OR ') + ')';
  const patterns = (words: string[]) => words.map(w => '% ' + w + ' %');
  const names = itemWords[term];
  const filter = { sql: any(names) + ' AND NOT ' + any(avoid), params: patterns([...names, ...avoid]) };
  const rank: string[] = [];
  const values: string[] = [];
  if (term === 'dress' && (hem === 'midi' || hem === 'maxi')) {
    rank.push('CASE WHEN ' + any([hem]) + ' THEN 0 ELSE 1 END');
    values.push(...patterns([hem]));
  }
  if ((term === 'dress' || term === 'handbag') && Object.hasOwn(palette, shade)) {
    rank.push('CASE WHEN ' + any(palette[shade]) + ' THEN 0 ELSE 1 END');
    values.push(...patterns(palette[shade]));
  }
  return { filter, rank, values };
}
