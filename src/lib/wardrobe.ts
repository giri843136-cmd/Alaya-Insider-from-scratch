// Shared vocabulary. Never infer stock, a body size, a discount or a fit from the title.
export const roleNames = {
  dress:'Dress', sari:'Saree', set:'Co-ord set', ethnic:'Kurta set', kurta:'Kurta',
  top:'Top', shirt:'Shirt', tee:'T-shirt', layer:'Layer', trousers:'Trousers', jeans:'Jeans',
  skirt:'Skirt', ethnicBottom:'Bottoms', trainer:'Sneakers', loafer:'Shoes', sandal:'Sandals',
  heel:'Heels', flat:'Flats', jutti:'Traditional shoes', bag:'Bag', clutch:'Clutch',
  earrings:'Earrings', pendant:'Necklace', bracelet:'Wristwear', shades:'Sunglasses',
  watch:'Watch', belt:'Belt', socks:'Socks',
};
export type Role = keyof typeof roleNames;
export type Audience = 'women'|'men'|'any';
export const occasions = ['Everyday','Work','Evening','Festive'] as const;
export type Occasion = typeof occasions[number];
export const validSlug = (v:unknown): v is string => typeof v==='string' && /^[a-z0-9-]{1,220}$/i.test(v);
export function occasionOf(s?:string):Occasion {
  return occasions.find(x=>x.toLowerCase()===s?.toLowerCase())||'Everyday';
}
export function fashionGroup(category?:string|null){
  return !!category&&/fashion|wardrobe|jewell?ery|footwear|accessories|handbags|clothing|apparel|watches|shoes|dresses|denim|tops, shirts|leather goods/i.test(category);
}
const rules:[Role,RegExp][]=[
  ['sari',/\b(sarees?|saris?)\b/],
  ['ethnic',/\bsuit sets?\b|\b(lehenga|salwar suit|sharara set|anarkali set|kurta|kurti)\b.*\b(set|sets|pyjamas?|pajamas?|pants?|palazzos?|churidars?|trousers?|dupatta|skirt)\b|\blehenga\b/],
  ['set',/\b((?:shirts?|tops?|blouses?) (?:with|and) (?:matching )?(?:pants|trousers|palazzos?)|co ords?|coords?|coordinated set|(?:two|2) pieces? (?:outfit|set)|tracksuit set|pantsuit)\b/],
  ['kurta',/\b(kurtas?|kurtis?|anarkali)\b/],
  ['dress',/\b(dress|dresses|gowns?|jumpsuits?)\b/],
  ['layer',/\b(blazers?|cardigans?|jackets?|coats?|shrugs?|raincoats?|trench)\b/],
  ['ethnicBottom',/\b(palazzos?|churidars?|salwars?|dhoti|ethnic pants|patiala)\b/],
  ['skirt',/\bskirts?\b/],
  ['tee',/\b(t shirts?|tshirts?|polo shirts?|tees?)\b/],
  ['shirt',/\bshirts?\b/],
  ['top',/\b(tops?|blouses?|tunics?|camisoles?|sweaters?|sweatshirts?|hoodies?|pullovers?)\b/],
  ['jeans',/\bjeans\b/],
  ['trousers',/\b(trousers?|pants?|shorts?|chinos?|palazzos?|trackpants?|sweatpants?|leggings?|tights)\b/],
  ['watch',/\b(watches|watch|smartwatch)\b/],
  ['earrings',/\b(earrings?|jhumk[ai]s?|studs?|hoops?)\b/],
  ['bracelet',/\b(bangles?|bracelets?)\b/],
  ['pendant',/\b(necklaces?|pendants?|chokers?|neck chains?|mangalsutras?)\b/],
  ['socks',/\bsocks?\b/],
  ['clutch',/\b(clutches|clutch|potli)\b/],
  ['bag',/\b(handbags?|totes?|satchels?|sling bags?|shoulder bags?|crossbody bags?|purses?|backpacks?|hobo bags?|bucket bags?)\b/],
  ['jutti',/\b(juttis?|mojaris?|kolhapuris?)\b/],
  ['trainer',/\b(sneakers?|trainers?|running shoes?|sports shoes?|walking shoes?)\b/],
  ['heel',/\b(heels?|pumps|stilettos?|wedges?)\b/],
  ['flat',/\b(flats?|ballerinas?|ballet shoes?)\b/],
  ['loafer',/\b(loafers?|moccasins?|brogues?|oxfords|derbies|formal shoes?)\b/],
  ['sandal',/\bsandals?|sandels?|flip flops?|sliders?|slides?\b/],
  ['shades',/\bsunglasses\b/],
  ['belt',/\bbelts?\b/],
];
export const shoes:Role[]=['trainer','heel','jutti','flat','sandal','loafer'];
export const lower:Role[]=['trousers','skirt','jeans','ethnicBottom'];
export const upper:Role[]=['shirt','top','tee','kurta'];
export const one:Role[]=['dress','sari','set','ethnic'];
export const clothing=[...one,...upper,...lower,'layer'] as Role[];
export const accessories:Role[]=['watch','bracelet','earrings','pendant','shades','belt','bag','clutch','socks'];
export type Description = {role:Role; audience:Audience};
export function describe(name:string,category='',sub=''):Description|null{
  const text=name.toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const group=(category+' '+sub).toLowerCase().replace(/['’]/g,'');
  if(!text || /\b(kids?|boys?|girls?|baby|babies|infants?|children|childrens|junior|toddler|teens?|dolls?|puppy|dog|costume|school uniform)\b/.test(text+' '+group))return null;
  if(/\b(footballs?|cricket|football shoes|racket|cycling|goalkeeper|underwear|lingerie|sleepwear|nightwear|nightdress|night dresses?|night gowns?|nightgowns?|nighty|nighties|nightie|bra|briefs|boxers?|shapewear|innerwear|gym|yoga|track pants|joggers|training|pyjama set|scrubs|petticoat|blouse piece only|saree cover|dress material|dress fabric|dress shoes|dress shirt|watch strap|watch band|watch box|watch case|watch covers?|jewellery box|jewelry box|storage|organiser|organizer|gift card|face wash|bath towel)\b/.test(text))return null;
  // Ankle jewellery and coordinated multi-piece sets cannot truthfully fill a
  // single necklace, bracelet or earring slot. A watch with a bracelet band
  // is a watch; a mangalsutra bracelet is wristwear, not a necklace.
  if(/\b(?:anklets?|ankle (?:chains?|bracelets?)|toe rings?|foot jewell?ery)\b/.test(text))return null;
  const jewelKinds=[/\b(?:earrings?|jhumk[ai]s?)\b/,/\b(?:necklaces?|pendants?|chokers?|neck chains?|mangalsutras?)\b/,/\b(?:bracelets?|bangles?)\b/];
  if(/\b(?:sets?|combos?|bundles?)\b/.test(text)&&jewelKinds.filter(r=>r.test(text)).length>1)return null;
  if(/\bunstitched\b/.test(text)&&!(/\b(saree|sari)\b.*\bunstitched blouse/.test(text)))return null;
  const gender=(s:string):Audience=>/\bunisex\b/.test(s)?'any':/\b(womens?|ladies|woman|female)\b/.test(s)?'women':/\b(mens?|man|male)\b/.test(s)?'men':'any';
  const primary=gender(text),secondary=gender(group);
  if(primary!=='any' && secondary!=='any' && primary!==secondary)return null;
  let audience=primary==='any'?secondary:primary;
  const footwear=/footwear|shoes &|shoes and/.test(group);
  const jewellery=/jewell?ery|watches/.test(group);
  const bags=/handbags|leather goods/.test(group);
  const clothes=/wardrobe|clothing|denim, trousers|dresses &/.test(group);
  const chain=/\bchains?\b/.test(text) && !/\b(key|wallet|handbag|anklets?|ankle|waist|bag|extension|watch|strap|belt|sunglasses)\b/.test(text) &&
    (jewellery||/\b(gold|silver|plated|neck|jewellery|jewelry)\b/.test(text));
  const role=rules.find(([r,pattern])=>pattern.test(text) && (!footwear||shoes.includes(r)||r==='socks') &&
    (!jewellery||['watch','bracelet','pendant','earrings'].includes(r)) &&
    (!bags||['belt','bag','clutch'].includes(r))&&(!clothes||r==='socks'||clothing.includes(r)))?.[0] ?? (chain&&!bags&&!clothes&&!footwear?'pendant':undefined);
  if(!role)return null;
  if(audience==='any' && ['dress','sari','skirt','heel','clutch','bag','top','earrings','pendant'].includes(role))audience='women';
  if(role==='sari' && /sarees? (blouse|shapewear|belt)|saree fall/.test(text))return null;
  return {role,audience};
}

export const swatches: Record<string,string> = {
  black:'#2a2928',white:'#fffcf4',ivory:'#f2e5cc',beige:'#ddc7a4',tan:'#b78050',brown:'#72412e',gold:'#c9a357',silver:'#b5b7ba',
  navy:'#273956',blue:'#517ba7',grey:'#88898b',red:'#b63332',wine:'#78213b',pink:'#d998a3',green:'#52705a',teal:'#206765',purple:'#816095',yellow:'#dfa932',orange:'#d88044',
};
const aliases:Record<string,string>={cream:'ivory',champagne:'gold',khaki:'beige',camel:'tan',cognac:'tan',mocha:'brown',maroon:'wine',burgundy:'wine',magenta:'pink',rose:'pink',gray:'grey',charcoal:'grey',olive:'green',sage:'green',lavender:'purple',lilac:'purple',mauve:'purple',turquoise:'teal',mustard:'yellow',coral:'orange'};
const tones = new RegExp('\\b('+[...Object.keys(swatches),...Object.keys(aliases)].join('|')+')\\b','i');
export function shadeOf(name:string){
  const word=name.match(tones)?.[0]?.toLowerCase()||'';
  return aliases[word]||word;
}
export type Piece = {slug:string; name:string; image:string; role:Role; shade:string};
export type Slot = {label:string; options:Piece[]};
export type Ensemble = {mode:Occasion; note:string; slots:Slot[]};
export type Wardrobe = {male:boolean;anchor:Piece; ensembles:Ensemble[]; starters:Piece[]; market:'India'|'Worldwide'; restored:boolean};
export function outfitUrl(slug:string,mode:Occasion,picks:string[]=[]){
  const q=new URLSearchParams({piece:slug,occasion:mode.toLowerCase()});
  if(picks.length)q.set('picks',picks.join(','));
  return '/looks?'+q;
}

// The anchor has a separate URL field. Keep the server, editor and device
// transfer limit in sync, including eight long imported product slugs.
export const MAX_LOOK_PICKS=8;
export const MAX_PICK_TEXT=MAX_LOOK_PICKS*221;
export function parseLookPicks(value:string){
  if(value.length>MAX_PICK_TEXT)return [];
  const slugs=value.split(',');
  return slugs.length<=MAX_LOOK_PICKS&&slugs.every(validSlug)?slugs:[];
}
