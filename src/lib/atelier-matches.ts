// A retailer description may say "pair with a dress" on a listing for shoes.
// Use a bounded set of whole title words for the Outfit Atelier tabs.
const itemWords: Record<string, string[]> = {
  shirt: ['shirt', 'shirts'],
  necklace: ['necklace','necklaces','pendant'],
  bracelet: ['bracelet','bracelets','bangles','bangle'],
  belt: ['belt','belts'],
  sandals: ['sandals','sandal'],
  socks: ['socks','ankle socks'],
  trousers: ['trouser', 'trousers', 'chinos', 'pants'],
  loafers: ['loafers', 'loafer', 'moccasins'],
  watch: ['watch', 'watches'],
  dress: ['dress', 'dresses', 'gown', 'gowns'],
  handbag: ['handbag', 'handbags', 'tote', 'satchel', 'clutch', 'sling bag', 'shoulder bag', 'bucket bag'],
  earrings: ['earrings', 'earring', 'jhumka', 'jhumkas'],
  sunglasses: ['sunglasses', 'sunglass'],
};
const palette: Record<string, string[]> = {
  teal: ['teal', 'green', 'turquoise'],
  merlot: ['merlot', 'wine', 'burgundy', 'maroon'],
  champagne: ['champagne', 'beige', 'gold'],
  midnight: ['midnight', 'navy', 'black'],
  orchid: ['orchid', 'purple', 'lavender'],
  cognac: ['cognac', 'tan', 'brown'],
  brown: ['brown', 'coffee', 'chocolate'],
  black: ['black'],
  'deep-teal':['teal','turquoise'],'rose-pink':['pink','rose'],'stone-grey':['grey','gray','stone'],
  'cognac-brown':['cognac','brown','tan'],'antique-gold':['gold','champagne'],'sage-green':['green','sage'],
  'royal-blue':['blue','royal'],crimson:['crimson','red'],charcoal:['black','charcoal'],
  terracotta:['orange','terracotta','coral'],mustard:['yellow','mustard'],sage:['green','sage'],
  gold:['gold'],silver:['silver'],
  ivory: ['ivory', 'cream', 'white'],
};

export function atelierMatches(category: string, term: string, style?: string) {
  if (!style || category !== 'fashion' || !Object.hasOwn(itemWords, term)) return null;
  const [piece, ...tokens] = style.split('-');
  const hem = term==='dress' && ['mini','knee','midi','maxi'].includes(tokens.at(-1) || '') ? tokens.pop() : '';
  const shade = tokens.join('-');
  if (piece !== term) return null;
  const avoid = ['kids', 'kid', 'children', 'baby', 'boys', 'girls', 'girl', 'boy', 'junior'];
  const menswear = ['shirt', 'trousers', 'loafers', 'watch','belt'].includes(term);
  if (menswear) avoid.push('women', 'womens', 'ladies', 'woman', 'female', 'kurti');
  else if(term!=='socks') avoid.push('men', 'mens', 'male');
  if (term === 'shirt') avoid.push('t shirt', 't shirts', 'shirt dress', 'tshirt', 'night suit');
  if (term === 'watch') avoid.push('watch strap', 'watch band', 'watch case', 'watch box');
  if (term === 'dress')
    avoid.push('dress shirt', 'dress shoes', 'dress pants', 'dress material', 'dress socks', 'unstitched');
  const title =
    "(' ' || LOWER(REPLACE(REPLACE(REPLACE(REPLACE(p.name, '-', ' '), ',', ' '), '/', ' '), '''', ' ')) || ' ')";
  // Only the number of placeholders varies. All words are bound separately.
  const any = (words: string[]) => '(' + words.map(() => title + ' LIKE ?').join(' OR ') + ')';
  const patterns = (words: string[]) => words.map((w) => '% ' + w + ' %');
  const names = itemWords[term];
  const filter = { sql: any(names) + ' AND NOT ' + any(avoid), params: patterns([...names, ...avoid]) };
  const rank: string[] = [];
  const values: string[] = [];
  if (term === 'dress' && hem) {
    rank.push('CASE WHEN ' + any([hem]) + ' THEN 0 ELSE 1 END');
    values.push(...patterns([hem]));
  }
  if ((menswear || term === 'dress' || term === 'handbag') && Object.hasOwn(palette, shade)) {
    rank.push('CASE WHEN ' + any(palette[shade]) + ' THEN 0 ELSE 1 END');
    values.push(...patterns(palette[shade]));
  }
  return { filter, rank, values };
}
