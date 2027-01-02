/**
 * Product type and shopper qualifiers are stronger evidence than marketing prose.
 * A query for socks must not return a cap whose brand is SocksXpress; "jeans"
 * must not return a shirt branded Pepe Jeans; a colour cannot silently disappear.
 *
 * This narrow, shared guard handles unambiguous catalogue nouns. Unknown words
 * keep the existing search behaviour. Titles are tested at word boundaries,
 * after removing the leading brand only when it matches the stored brand.
 * An explicitly typed full brand name still returns that brand's products.
 */
import { boundedDamerauLevenshtein, foldQueryWords, foldWords, parseQuery } from './fuzzy-match';

const TYPES: readonly (readonly string[])[] = [
  ['ring','rings'], ['heel','heels','stiletto','stilettos'], ['bedsheet','bedsheets','bed sheet','bed sheets','bed linen'], ['toy','toys'], ['curtain','curtains'], ['anklet','anklets'], ['sunglasses','sunglass'], ['jumpsuit','jumpsuits'], ['sweater','sweaters','pullover','pullovers'],
  ['lamp','lamps'], ['pillow','pillows'], ['puzzle','puzzles'], ['doll','dolls'],
  ['thermometer','thermometers'], ['massager','massagers'], ['helmet','helmets'], ['tyre','tyres','tire','tires'],
  ['paintbrush','paintbrushes'], ['scissors'], ['drill bit','drill bits'], ['drill','drills'], ['screwdriver','screwdrivers'],
  ['planter','planters'], ['watering can','watering cans'], ['suitcase','suitcases'],
  ['figurine','figurines'], ['coin','coins'], ['balloon','balloons'], ['candle','candles'],
  ['sofa','sofas','couch','couches'], ['dog food','puppy food'], ['cat food','kitten food'],
  ['hammer','hammers'], ['book','books'], ['notebook','notebooks'], ['guitar','guitars'],
  ['vacuum cleaner','vacuum cleaners','robot vacuum','robot vacuums','vacuum','vacuums'],
  ['bottle','bottles'], ['flask','flasks'], ['carafe','carafes'], ['pump','pumps'],
  ['lens','lenses'], ['bowl','bowls'], ['container','containers'], ['dispenser','dispensers'],
  ['cushion','cushions'], ['slipcover','slipcovers'], ['throw','throws'], ['blanket','blankets'],
  ['magnet','magnets'], ['organizer','organizers','organiser','organisers'], ['mat','mats'],
  ['hose','hoses'], ['detergent','detergents'], ['filter','filters'], ['string','strings'],
  ['pick','picks'], ['shelf','shelves'], ['tripod','tripods'],
  ['power bank','power banks','powerbank','powerbanks'],
  ['phone','phones','smartphone','smartphones','mobile','mobiles','iphone','iphones','cellphone','cellphones'],
  ['tablet','tablets','ipad','ipads'], ['camera','cameras'], ['tv','tvs','television','televisions'],
  ['smartwatch','smartwatches','smart watch','smart watches'], ['watch','watches','smartwatch','smartwatches'],
  ['headphone','headphones'], ['earbud','earbuds','airpods'], ['earphone','earphones'],
  ['machine','machines'], ['washer','washers'], ['refrigerator','refrigerators','fridge','fridges'],
  ['cover','covers'], ['pouch','pouches'], ['holder','holders'], ['protector','protectors'],
  ['strap','straps'], ['band','bands'], ['mount','mounts'], ['cable','cables'],
  ['keyboard','keyboards'], ['mouse','mice'], ['monitor','monitors'], ['printer','printers'],
  ['face wash','face washes','facewash','facewashes','facial wash','facial washes','facial cleanser','facial cleansers','face cleanser','face cleansers'],
  ['sunscreen','sunscreens','sunblock'], ['shampoo','shampoos'], ['lipstick','lipsticks'],
  ['perfume','perfumes'], ['mascara','mascaras'], ['serum','serums'],
  ['earring','earrings'], ['necklace','necklaces'], ['bangle','bangles'], ['bracelet','bracelets'],
  ['jean', 'jeans'], ['chino','chinos','chino pant','chino pants','chino trouser','chino trousers','chinos pants','chinos trousers'], ['pant', 'pants', 'trouser', 'trousers'], ['sock', 'socks'],
  ['polo tshirt','polo tshirts','polo shirt','polo shirts','polo collar tshirt','polo collar tshirts','polo collar shirt','polo collar shirts','polo tee','polo tees'],
  ['tshirt','tshirts','tee','tees'], ['shirt', 'shirts'], ['saree', 'sarees', 'sari', 'saris'], ['kurta', 'kurtas', 'kurti', 'kurtis'],
  ['dress', 'dresses'], ['bikini', 'bikinis'], ['swimsuit', 'swimsuits', 'swimwear'],
  ['vest', 'vests'], ['sandals', 'sandal'], ['sneakers', 'sneaker'], ['boots', 'boot'],
  ['skirt', 'skirts'], ['shorts'], ['sweatshirt', 'sweatshirts'], ['hoodie', 'hoodies'],
  ['cap', 'caps'], ['hat', 'hats'], ['jacket', 'jackets'], ['coat', 'coats'],
  ['blouse', 'blouses'], ['handbag', 'handbags'], ['backpack', 'backpacks'], ['shoe', 'shoes'],
  ['slipper', 'slippers'], ['legging', 'leggings'], ['wallet', 'wallets'], ['belt', 'belts'],
  ['duffel bag','duffel bags','duffle bag','duffle bags','duffel holdall bag','duffle holdall bag','duffel','duffle'],
  ['passport holder','passport holders','passport wallet','passport wallets'],
  ['toiletry bag','toiletry bags','toiletry pouch','toiletry pouches','toiletry case','toiletry cases'],
  ['bag', 'bags'], ['sleeve', 'sleeves'], ['case', 'cases'], ['stand', 'stands'], ['jersey', 'jerseys'],
  ['tote','totes'], ['towel','towels'], ['desk','desks'],
  ['dining table','dining tables','table dining','tables dining'], ['placemat','placemats','place mat','place mats'], ['table runner','table runners','dining table runner','dining table runners'], ['tablecloth','tablecloths','table cloth','table cloths'], ['table','tables'], ['trolley','trolleys'],
  ['laptop', 'laptops'], ['charger', 'chargers'], ['mixer', 'mixers'], ['grinder', 'grinders'],
  ['blender', 'blenders'], ['fryer', 'fryers'], ['accessory', 'accessories'],
  ['football', 'footballs', 'soccer'], ['ball', 'balls'], ['jar', 'jars'], ['liner', 'liners'], ['rack', 'racks'], ['tray', 'trays'],
];
const STOP = new Set(['for', 'with', 'and', 'the', 'of', 'in', 'a']);
/**
 * Candidate text alternatives for an unfinished product class. These are only
 * vocabulary candidates: autocomplete MUST verify a published matching row
 * before offering any of them. Never silently rewrite a completed query.
 */
export function autocompleteTypeAlternatives(query: string): string[] {
  const words = foldQueryWords(query);
  const last = words.at(-1);
  if (!last) return [];
  // A compound apparel type is typed as separate words on mobile.
  if (words.length >= 2 && last === 't') return [[...words.slice(0, -1), 't shirt'].join(' ')];
  if (words.at(-2) === 't' && ['s','sh','shi','shir'].includes(last)) return [[...words.slice(0, -2), 't shirt'].join(' ')];
  if (last.length < 2 || TYPES.some(group => group.includes(last))) return [];
  const prefix = words.slice(0,-1);
  const previous = productTypeIntent(prefix.join(' '));
  const accessory = new Set(['bag','backpack','case','cover','cable','charger','wallet','holder','stand','sleeve','pouch','lens','strap','protector','filter','container','bowl']);
  const preferences: Record<string,string> = {jean:'jeans', sock:'socks', headphone:'headphones', earbud:'earbuds', earphone:'earphones', tshirt:'t shirt'};
  const choices = TYPES.flatMap(group => {
    const matches = group.filter(term => term.startsWith(last));
    const typo = !matches.length && last.length >= 4 ? group.filter(term => !term.includes(' ') && boundedDamerauLevenshtein(last,term,1) <= 1) : [];
    const candidates = matches.length ? matches : typo;
    if (!candidates.length) return [];
    const preferred = preferences[group[0]];
    const best = preferred && candidates.includes(preferred.replace(/ /g,'')) ? preferred
      : [...candidates].sort((a,b)=>a.length-b.length || a.localeCompare(b))[0];
    const score = (matches.length ? 100 : 40) + (previous && accessory.has(group[0]) ? 20 : 0) - best.length;
    return [{text:[...prefix,best].join(' '),score,prefix:matches.length > 0}];
  });
  const hasPrefix = choices.some(x => x.prefix);
  return Array.from(new Set(choices.filter(x => !hasPrefix || x.prefix).sort((a,b)=>b.score-a.score || a.text.localeCompare(b.text)).map(x=>x.text))).slice(0,3);
}

const MODIFIERS: readonly (readonly string[])[] = [
  ['men', 'mens', 'male'], ['women', 'womens', 'female'], ['boy', 'boys'], ['girl', 'girls'],
  ['grey', 'gray'], ['color', 'colour'],
];
const FIXED_QUALIFIERS = new Set([
  'black','white','red','blue','green','pink','grey','gray','brown','beige','navy','purple','yellow',
  'orange','maroon','cream','ivory','burgundy','men','mens','male','women','womens','female',
  'boy','boys','girl','girls','air','wireless','bluetooth',
]);

export interface ProductTextFilter { sql: string; params: string[] }
/** Only reviewed exact authored shelf phrases. No broad textual or approximate category fallback. */
export function authoredSearchShelf(query:string){
  return foldQueryWords(query).join(' ')==='handcrafted home accents'
    ? {name:'Handcrafted Home Accents',slug:'handcrafted-home-accents',parentSlug:'handmade-artisan-objects',departmentSlug:'collectibles-art-handmade'} : null;
}
export function authoredShelfFilter(query:string):ProductTextFilter|null{
  const shelf=authoredSearchShelf(query);
  return shelf?{sql:"EXISTS (SELECT 1 FROM categories authored_leaf JOIN categories authored_parent ON authored_leaf.parent_id=authored_parent.id JOIN categories authored_root ON authored_parent.parent_id=authored_root.id WHERE authored_leaf.id IN (p.category_id,p.subcategory_id) AND authored_leaf.slug=? AND authored_leaf.name=? AND authored_parent.slug=? AND authored_root.slug=? AND authored_root.parent_id IS NULL)",params:[shelf.slug,shelf.name,shelf.parentSlug,shelf.departmentSlug]}:null;
}
export interface ProductTypeIntent {
  type: readonly string[];
  modifiers: string[];
  excluded: readonly string[];
  categoryNames: readonly string[];
  titleEvidence: readonly string[];
  endEvidence: readonly string[];
  sizeEvidence: boolean;
}
type TypeRule = Pick<ProductTypeIntent,'excluded'|'categoryNames'> & Partial<Pick<ProductTypeIntent,'titleEvidence'|'endEvidence'|'sizeEvidence'>>;
// Compatibility mentions are not device listings. Keep the inverse search
// (e.g. "phone case" or "case for iPhone") on the accessory shelf.
const DEVICE_ADDONS = 'bag bags backpack backpacks wallet wallets sleeve sleeves pouch pouches handbag handbags satchel tote crossbody case cases cover covers holder holders protector protectors stand stands mount mounts charger chargers cable cables'.split(' ');
const device = (extra = '', categoryNames: string[] = []): TypeRule => ({
  excluded: extra ? [...DEVICE_ADDONS, ...extra.split(' ')] : DEVICE_ADDONS, categoryNames,
});
/** Garments whose titles mention another garment, a trim or a finish. */
const OTHER_GARMENTS = ['dress','dresses','skirt','skirts','jacket','jackets','coat','coats','jumpsuit','jumpsuits','romper','rompers','sweater','sweaters','blazer','blazers','blouse','blouses','swimsuit','bikini','tankini'];
const TYPE_RULES: Record<string, TypeRule> = {
  // 2027-01-02, measured live: 'heels' led with suitcases on '8 Wheels', 'ring'
  // with sweaters that have a metal ring trim, 'jeans' with denim skirts and
  // 't shirt' with midi dresses.
  ring: {excluded: [...OTHER_GARMENTS,'top','tops','set','sets','leggings','shirt','shirts','bra','pants','trousers','shorts','camisole','ring light','ring lights','key ring','sandal','sandals','slipper','slippers','flats','chappal','chappals','ring holder','ring stand','ring box','spaghetti'], categoryNames: []},
  heel: {excluded: ['heel pad','heel pads','heel cushion','heel cream','heel balm','heel socks','sock','socks','cracked heel','cracked heels'], categoryNames: []},
  jean: {excluded: [...OTHER_GARMENTS,'shorts','short','shirt','shirts','top','tops','vest','bag','bags','belt'], categoryNames: []},
  tshirt: {excluded: [...OTHER_GARMENTS,'lounge','pajama','pajamas','pyjama','pyjamas','nightwear'], categoryNames: []},
  toy: {excluded: ['toy box','toy storage','toy organizer','toy organiser','dress','dresses','shirt','shirts','tshirt','tshirts'], categoryNames: []},
  // The literal item noun is required. Category labels are deliberately NOT
  // admitted as alternative product evidence: each of these shelves also
  // contains other product classes and compatibility accessories.
  'dining table': {excluded:['placemat','placemats','place mat','place mats','table mat','table mats','tablecloth','tablecloths','table cloth','table cloths','table linen','table linens','runner','runners','table runner','table runners','table cover','table covers','dining table cover','dining table covers','cover for','for dining table','for dining tables','table protector','table protectors','napkin','napkins','coaster','coasters','dining table chair','dining table chairs','chair cover','chair covers','dinnerware','tableware'],categoryNames:[]},
  'duffel bag': {excluded:['duffel bag cover','duffle bag cover','duffel cover','duffle cover','duffel bag strap','duffle bag strap','replacement strap','bag cover','bag covers','for duffel','for duffle','duffel bag insert','duffle bag insert'],categoryNames:[],titleEvidence:['bag','bags','holdall','holdalls']},
  'passport holder': {excluded:['passport holder strap','passport holder insert','passport wallet insert','passport wallet cover','passport holder cover','for passport holder','for passport holders','for passport wallet','passport holder keychain','passport holder replacement'],categoryNames:[]},
  'toiletry bag': {excluded:['toiletry bag insert','toiletry pouch insert','toiletry case insert','toiletry bag hook','toiletry pouch hook','toiletry bag strap','toiletry bag cover','replacement strap','for toiletry bag','for toiletry pouch','for toiletry case','refill','refills'],categoryNames:[]},
  sofa: {excluded: ['cover','covers','cushion','cushions','slipcover','slipcovers','throw','throws','blanket','blankets','protector','protectors'], categoryNames: ['sofas','sofa sets','sofa beds','sectional sofas','couches']},
  'dog food': {excluded: ['bowl','bowls','container','containers','dispenser','dispensers','scoop','scoops','mat','mats','toy','toys','shirt','shirts','top','tops','bag','bags'], categoryNames: ['dog food','dry dog food','wet dog food','puppy food']},
  'cat food': {excluded: ['bowl','bowls','container','containers','dispenser','dispensers','scoop','scoops','mat','mats','toy','toys','shirt','shirts','top','tops','bag','bags'], categoryNames: ['cat food','dry cat food','wet cat food','kitten food']},
  hammer: {excluded: ['shoe','shoes','sneaker','sneakers','lamp','lamps','candle','candles','ring','rings','pendant','pendants','texture','finish','planter','planters','bell','bells','kadhai'], categoryNames: ['hammers','claw hammers','mallets']},
  book: {excluded: ['pendant','pendants','necklace','necklaces','bedsheet','bedsheets','sheet','sheets','cover','covers','stand','stands','bag','bags','shelf','shelves','book fold','t shirt','t shirts','tshirt','tshirts','tee','tees','hoodie','hoodies','sweatshirt','sweatshirts'], categoryNames: ['books','fiction books','non-fiction books','writing books']},
  notebook: {excluded: ['tote','totes','bag','bags','backpack','backpacks','sleeve','sleeves','case','cases','cover','covers','pouch','pouches'], categoryNames: ['notebooks','notepads','writing notebooks','notebook computers']},
  guitar: {excluded: ['case','cases','bag','bags','strap','straps','stand','stands','strings','string','pick','picks','accessory','accessories'], categoryNames: ['guitars','acoustic guitars','electric guitars','bass guitars']},
  // Bare "vacuum" is a cleaner search, not vacuum-insulated drinkware.
  // The actual December 31 autocomplete suggested a Borosil teapot for car vacuum.
  'vacuum cleaner': {
    excluded: ['bag','bags','filter','filters','hose','hoses','accessory','accessories','replacement','insulated','insulation','teapot','carafe','flask','bottle','bottles','mug','mugs','tumbler','pump','pumps'],
    categoryNames: ['vacuum cleaners','robot vacuums','car vacuum cleaners'],
    titleEvidence: ['cleaner','cleaners','robot','car','handheld','cordless','suction','wet','dry','stick','canister'],
  },
  // Covers/sleeves for a bottle are not the bottle. Avoid excluding a real
  // bottle which happens to include a lid, cap, or protective sleeve.
  bottle: {excluded: ['bottle cover','bottle covers','bottle sleeve','bottle sleeves','bottle holder','bottle holders','bottle brush','bottle brushes','bottle opener','bottle openers','cover for','sleeve for','holder for','replacement cap'], categoryNames: []},

  // A generic pants search describes the standalone garment, not a kurta
  // that includes it. Likewise a belt is not a bathrobe with a tie. Explicit
  // combined-piece queries are handled below and retain their full meaning.
  chino: {excluded:['kurta','kurtas','kurti','kurtis','dupatta','saree','sari','dress','dresses','shirt','shirts','tshirt','tshirts','top','tops','blouse','blouses','suit set','shorts','short'],categoryNames:[]},
  pant: {excluded:['kurta','kurtas','kurti','kurtis','dupatta','dupatta set','saree','sari','dress','dresses','shirt','shirts','tshirt','tshirts','top','tops','blouse','blouses','suit set'],categoryNames:[]},
  belt: {excluded:['bathrobe','bathrobes','bath robe','bath robes','robe','robes','kurta','kurtas','dress','dresses','coat','coats','trench coat','shirt','shirts','skirt','skirts','belt loops','belt loop','pants','trousers'],categoryNames:[]},
  bangle: {excluded:['bangle box','bangle boxes','bangle holder','bangle holders','bangle stand','bangle stands','bangle organizer','bangle organiser'],categoryNames:[]},
  'polo tshirt': {excluded:['round neck','crew neck','v neck'],categoryNames:[]},
  shirt: {excluded: ['tshirt','tshirts','dress','dresses'], categoryNames: []},
  lamp:{excluded:['bulb','bulbs','shade','shades','holder','holders'],categoryNames:[]},
  helmet:{excluded:['visor','visors','liner','liners','bag','bags','mount','mounts'],categoryNames:[]},
  // "Drill" is also a fabric/style word in jerseys and shoes.
  drill:{excluded:['bits','bit','chuck','holder','holders','jersey','jerseys','shirt','shirts','tshirt','tshirts','shoe','shoes','sneaker','sneakers','trouser','trousers','pants','shorts','jacket','jackets','collar','cotton'],categoryNames:['drills','power drills','cordless drills','hammer drills','impact drills']},
  pillow:{excluded:['case','cases','cover','covers','pillowcase','pillowcases'],categoryNames:[]},
  'power bank': {excluded: ['case','cases','pouch','pouches','cover','covers','holder','holders','organizer','organiser','backpack','backpacks','trolley','suitcase','bag','bags'], categoryNames: []},
  suitcase:{excluded:['cover','covers','strap','straps','tag','tags'],categoryNames:[]},
  candle:{excluded:['holder','holders','stand','stands'],categoryNames:[]},
  // 'Dress' is also a watch style: two Guess 'Dress Analog Watch' rows led this search.
  dress: {excluded: ['watch','watches','shoes','pants','socks','material','materials','trousers'], categoryNames: []},
  phone: device('headphones earbuds sling strap tripod cardholder adapter', ['smartphones','mobile phones','cell phones']),
  tablet: device('tableware keyboard supplement supplements', ['tablets & ipads']),
  tv: device('unit units cabinet cabinets console consoles shelf rack remote trolley wall', ['televisions']),
  camera: device('strap straps lens tripod'),
  watch: device('strap straps band bands box boxes'),
  smartwatch: device('strap straps band bands box boxes'),
  headphone: device(), earbud: device(), earphone: device(),
  machine: device('detergent cleaner powder liquid inlet hose filter trolley'),
  washer: device('detergent cleaner powder liquid hose filter'),
  refrigerator: device('magnet magnets organizer organizers organiser organisers mat mats liner liners container containers tray trays', ['refrigerators','fridges','mini refrigerators']),
  mouse: {
    excluded: ['pad','pads','mat','mats','trap','traps'],
    categoryNames: ['computer mice','gaming mice','mice'],
    titleEvidence: ['wireless','wired','bluetooth','usb','gaming','optical','dpi','ergonomic','computer','logitech'],
  },
  // 'Simple face wash' returned a Simplee dress and a kurta as relaxed matches.
  // Treat the whole cleanser phrase as a class, not three fuzzy words.
  'face wash': {excluded: ['brush','brushes','dispenser','dispensers','sonic vibration','cleansing device','cleansing devices','electric facial cleanser'], categoryNames: []},
  shampoo: {excluded: ['brush','brushes','massager'], categoryNames: []},
  monitor: device(), printer: device('ink toner cartridge cartridges'),
  laptop: {
    excluded: ['bag','bags','backpack','backpacks','sleeve','sleeves','case','cases','cover','covers','stand','stands','charger','chargers','adapter','adapters','skin','skins','protector','protectors','pouch','pouches','tote','totes','desk','desks','table','tables','trolley','trolleys','luggage','suitcase','suitcases','handbag','handbags','holder','holders','organizer','organiser','folio','folios'],
    categoryNames: ['laptops & notebooks','laptops','notebook computers','gaming laptops','business laptops'],
    // A class word in an accessory name is insufficient. Outside a narrow
    // device category, demand a device specification/model signal too.
    titleEvidence: ['intel','amd','ryzen','celeron','pentium','snapdragon','core','processor','cpu','gpu','ram','ssd','hdd','chromebook','macbook','notebook','windows','ultrabook','ddr4','ddr5','thinkpad','ideapad','vivobook','zenbook','aspire','travelmate','inspiron','latitude','spectre','legion'],
  },
  football: {
    excluded: ['jersey','jerseys','shirt','shirts','tshirt','tshirts','sweatshirt','sweatshirts','hoodie','hoodies','boot','boots','shoe','shoes','sneaker','sneakers','slide','slides','bag','bags','backpack','backpacks','cap','caps','sandal','sandals','shorts','pant','pants','sock','socks','themed','glove','gloves','guard','guards','pump','pumps','net','nets','goal','goals','cone','cones','jacket','jackets','coat','coats','towel','towels','tote','totes','bottle','bottles','mug','mugs','poster','posters','keyring','keyrings','keychain','keychains','blanket','blankets','sticker','stickers','scarf','scarves','accessory','accessories'],
    categoryNames: ['footballs','football balls','soccer balls'],
    // "Soccer" on a team jacket is not ball evidence. Require a ball noun,
    // construction/size signal or an actual title ending in Football.
    titleEvidence: ['ball','balls','footballs','matchball','matchballs','stitched','inflatable'],
    endEvidence: ['football','footballs'], sizeEvidence: true,
  },
  grinder: { excluded: [], categoryNames: ['mixer grinders','mixer grinder'] },
  fryer: { excluded: ['accessory','accessories','liner','liners','parchment','paper','mat','mats','rack','racks'], categoryNames: ['air fryers','air fryer'] },
};
const NO_RULE = { excluded: [], categoryNames: [], titleEvidence: [], endEvidence: [], sizeEvidence: false };
const isFixedQualifier = (word: string) => FIXED_QUALIFIERS.has(word) || /^(?:\d+|[a-z]+\d+[a-z]*|pro|max|plus|ultra|mini|galaxy|pixel|redmi|oneplus)$/.test(word) || TYPES.some((group) => group.includes(word));

function isAdjacentTypo(word: string, target: string): boolean {
  // Recognise a keyboard transposition, not an arbitrary edit-distance neighbour
  // (e.g. 'shock' is a different product from 'sock').
  if (word.length < 4 || word.length !== target.length || word === target) return false;
  const index = [...word].findIndex((letter, i) => letter !== target[i]);
  if (index < 0 || index + 1 >= word.length) return false;
  return word.slice(0, index) + word[index + 1] + word[index] + word.slice(index + 2) === target;
}

/** A missing letter or repeated keystroke is strong typo evidence; do not
 * reinterpret arbitrary substitutions as product classes (shock != sock).
 */
function isMissingOrRepeatedLetter(word: string, target: string): boolean {
  if (word.length < 4 || Math.abs(word.length-target.length)!==1) return false;
  if (word.length < target.length) {
    return [...target].some((_,i) => target.slice(0,i)+target.slice(i+1)===word);
  }
  return [...word].some((letter,i) => (letter===word[i-1] || letter===word[i+1]) && word.slice(0,i)+word.slice(i+1)===target);
}

export function productTypeIntent(query: string, allowAdjacentTypo = false): ProductTypeIntent | null {
  const rawWords = parseQuery(query.replace(/\bsmart[- ]+watch(es)?\b/gi, 'smartwatch').replace(/\bt[- ]+shirts?\b/gi, "tshirt")).content.filter((word) => !STOP.has(word));
  // Treat a known compound product noun as one class, while allowing a later
  // accessory noun (dog food bowl, vacuum cleaner filter) to take precedence.
  const words: string[] = [];
  for (let i = 0; i < rawWords.length; i++) {
    const triple = rawWords.slice(i,i+3).join(' ');
    if (i+2<rawWords.length&&TYPES.some(group=>group.includes(triple))) {words.push(triple);i+=2;continue;}
    const pair = rawWords.slice(i, i + 2).join(' ');
    if (i + 1 < rawWords.length && TYPES.some((group) => group.includes(pair))) {
      words.push(pair);
      i++;
    } else words.push(rawWords[i]);
  }
  // Brand-specific devices must not broaden to their entire family.
  const family = ['iphone','ipad','airpods'].find((model) => words.includes(model) || words.includes(model + 's'));
  // Numbers after an explicit specification word (e.g. football size 5)
  // are qualifiers, unlike unrelated standalone packaging numbers.
  const allWords = foldQueryWords(query);
  const specificationNumbers = allWords.filter((word, index) => /^\d+$/.test(word) && ['size','spf','gen','generation'].includes(allWords[index - 1]));
  // Last explicit type wins (Pepe Jeans polo shirt means a shirt). Earlier
  // type-looking words can still qualify the title/brand.
  const typeFor = (word: string) => TYPES.find((group) => group.includes(word))
    ?? (allowAdjacentTypo ? TYPES.find((group) => group.some((term) => isAdjacentTypo(word, term) || isMissingOrRepeatedLetter(word,term))) : undefined);
  const beforeFor = foldQueryWords(query).indexOf('for');
  const primary = beforeFor > 0 ? foldQueryWords(query).slice(0, beforeFor) : [];
  let typeIndex = words.length - 1;
  const accessory = words.findIndex((w) => primary.includes(w) && (DEVICE_ADDONS.includes(w) || ['lens','lenses','bowl','bowls','container','containers','filter','filters','strings','string','cushion','cushions','tray','trays','tripod','tripods'].includes(w)));
  if (accessory >= 0 && typeFor(words[accessory])) typeIndex = accessory;
  while (typeIndex >= 0 && !typeFor(words[typeIndex])) typeIndex--;
  if (typeIndex < 0) return null;
  let type = typeFor(words[typeIndex]);
  if (!type) return null;
  let modifiers = words.filter((word, index) => index !== typeIndex && !type!.includes(word));
  // "football ball" means the ball itself. Football is also used on team
  // clothing, boots and themed travel bags, which are not footballs.
  if (type[0] === 'ball' && modifiers.some((word) => ['football','footballs','soccer'].includes(word))) {
    type = TYPES.find((group) => group[0] === 'football')!;
    modifiers = modifiers.filter((word) => !type!.includes(word));
  }
  if (['boots','shoe'].includes(type[0]) && modifiers.some((word) => ['football','footballs','soccer'].includes(word))) type = ['boot','boots','shoe','shoes'];
  // "kitchen mixer grinder" is the same appliance as "mixer grinder";
  // kitchen is the department context, not a required word in its title.
  if (['mixer','grinder','blender','fryer'].includes(type[0])) modifiers = modifiers.filter((word) => word !== 'kitchen');
  modifiers = [...new Set([...modifiers, ...specificationNumbers])];
  const baseRule = TYPE_RULES[type[0]] ?? NO_RULE;
  // A user who explicitly asks for a kurta with pants, or a robe with a
  // belt, is looking for a combined garment; do not exclude that noun.
  // Generic set-of-two pants still require a standalone pants title.
  const rule = type[0] === 'book' && !modifiers.some(w => ['palette','palettes'].includes(w))
    // A cosmetic named Look Book is not reading material. Restrict this
    // exclusion to an unambiguous makeup-product phrase instead of excluding
    // lookbooks or genuine books about cosmetics. Explicit palette searches
    // must still be able to find the named cosmetic.
    ? {...baseRule, excluded: [...baseRule.excluded, 'look book eye shadow palette', 'look book eye shadow palettes', 'look book eyeshadow palette', 'look book eyeshadow palettes']}
    : ['pant','belt','bangle'].includes(type[0]) && modifiers.some(w =>
      baseRule.excluded.some(term => foldQueryWords(term).includes(w)))
      ? {...baseRule,excluded:[]} : baseRule;
  if (family || words.some(w=>['galaxy','pixel','redmi','oneplus'].includes(w))) modifiers = [...new Set([...modifiers, ...allWords.filter((w) => /^\d+$/.test(w))])];
  if (family && type.includes(family)) {
    type = family === 'airpods' ? [family] : [family, family + 's'];
    return { ...NO_RULE, ...rule, type, modifiers, categoryNames: [] };
  }
  return { type, modifiers, ...NO_RULE, ...rule };
}

// SQL shared by SQLite and the PostgreSQL adapter. Every query value is bound.
const NAME = "LOWER(COALESCE(p.name, ''))";
const BRAND = "LOWER(TRIM(COALESCE(b.name, '')))";
const TITLE = "(CASE WHEN " + BRAND + " <> '' AND SUBSTR(" + NAME + ", 1, LENGTH(" + BRAND + ") + 1) = " + BRAND + " || ' ' THEN SUBSTR(" + NAME + ", LENGTH(" + BRAND + ") + 2) ELSE " + NAME + " END)";
function wordsSql(column: string): string {
  let sql = column;
  for (const symbol of ['-', '/', '.', ',', '(', ')', '&', '_', ':', '+', "'"]) {
    sql = "REPLACE(" + sql + ", '" + symbol.replace(/'/g, "''") + "', ' ')";
  }
  return "(' ' || " + sql + " || ' ')";
}

function tokenFilter(column: string, words: readonly string[], rawColumn = column): ProductTextFilter {
  const text = wordsSql(column);
  // The cheap substring probe prevents repeated punctuation-folding of
  // unrelated rows. CASE short-circuits on both supported SQL engines.
  const probe = words.map(() => rawColumn + " LIKE ?").join(' OR ');
  const exact = words.map(() => text + " LIKE ?").join(' OR ');
  return {
    sql: "(CASE WHEN (" + probe + ") THEN (" + exact + ") ELSE FALSE END)",
    params: [...words.map((word) => "%" + word.replace(/ /g, "%") + "%"), ...words.map((word) => "% " + word + " %")],
  };
}

export function productTypeModifierTerms(word: string): readonly string[] {
  if (['iphone','ipad','airpods'].includes(word)) return [word];
  return MODIFIERS.find((group) => group.includes(word)) ?? TYPES.find((group) => group.includes(word)) ?? [word];
}

/** Chino searches may use an exact, committed adult wardrobe leaf as gender evidence.
 * Never infer a shopper's gender from a brand or from a generic bottoms category. */
const CHINO_WARDROBES={
  men:{leaf:'denim-trousers-shorts',parent:'men-s-wardrobe',name:'Denim, Trousers & Shorts'},
  women:{leaf:'denim-trousers-skirts',parent:'women-s-wardrobe',name:'Denim, Trousers & Skirts'},
} as const;
const CHINO_GENDERS={men:['men','mens','male','man','mans'],women:['women','womens','female','woman','womans']} as const;
const YOUTH=['boy','boys','girl','girls','kid','kids','child','children','junior','juniors','baby','babies','toddler','toddlers','teen','teens','youth','infant','infants'];
const COLOURS=new Set(['black','white','red','blue','green','pink','grey','gray','brown','beige','navy','purple','yellow','orange','maroon','cream','ivory','burgundy']);
export function chinoAdultGender(word:string):'men'|'women'|null{
  return (CHINO_GENDERS.men as readonly string[]).includes(word)?'men':(CHINO_GENDERS.women as readonly string[]).includes(word)?'women':null;
}
export type ChinoCategoryContext={categorySlug?:string|null;parentSlug?:string|null;departmentSlug?:string|null};
function chinoShelf(gender:'men'|'women'):ProductTextFilter{
  const w=CHINO_WARDROBES[gender];
  return {sql:"EXISTS (SELECT 1 FROM categories chino_leaf JOIN categories chino_parent ON chino_leaf.parent_id=chino_parent.id JOIN categories chino_root ON chino_parent.parent_id=chino_root.id WHERE chino_leaf.id IN (p.category_id,p.subcategory_id) AND chino_leaf.slug=? AND chino_leaf.name=? AND chino_parent.slug=? AND chino_root.slug='fashion' AND chino_root.parent_id IS NULL)",params:[w.leaf,w.name,w.parent]};
}
function chinoGenderFilter(gender:'men'|'women'):ProductTextFilter{
  const opposite=gender==='men'?'women':'men';
  const genderTitle="REPLACE("+TITLE+", '’', ' ')";
  const positive=tokenFilter(genderTitle,CHINO_GENDERS[gender],NAME),negative=tokenFilter(genderTitle,[...CHINO_GENDERS[opposite],...YOUTH],NAME);
  const shelf=chinoShelf(gender),conflictingShelf=chinoShelf(opposite);
  return {sql:"(("+positive.sql+" OR "+shelf.sql+") AND NOT "+negative.sql+" AND NOT "+conflictingShelf.sql+")",params:[...positive.params,...shelf.params,...negative.params,...conflictingShelf.params]};
}
function chinoCategoryMatches(gender:'men'|'women',categoryName:string|null|undefined,ctx:ChinoCategoryContext|undefined):boolean{
 const w=CHINO_WARDROBES[gender];
 return ctx?.categorySlug===w.leaf&&ctx.parentSlug===w.parent&&ctx.departmentSlug==='fashion'&&categoryName===w.name;
}

function modifierFilter(word: string): ProductTextFilter {
  const terms = productTypeModifierTerms(word);
  const title = tokenFilter(NAME, terms);
  const brand = tokenFilter(BRAND, terms);
  return { sql: "(" + title.sql + " OR " + brand.sql + ")", params: [...title.params, ...brand.params] };
}

/** The exact shelf must match the class plus every shopper qualifier. */
export function productTypeFilter(query: string, fuzzy = false, original = query): ProductTextFilter | null {
  const intent = productTypeIntent(query, fuzzy);
  if (!intent) return null;
  const apparel = ['shirt','tshirt','polo tshirt'].includes(intent.type[0]);
  const normalizedTitle = apparel
    ? "REPLACE(REPLACE(' ' || " + TITLE + ", ' t-shirt', ' tshirt'), ' t shirt', ' tshirt')" : TITLE;
  const classWord = tokenFilter(normalizedTitle, intent.type, apparel ? normalizedTitle : NAME);
  const evidence: ProductTextFilter[] = [];
  if (intent.titleEvidence.length) evidence.push(tokenFilter(TITLE, intent.titleEvidence, NAME));
  if (intent.endEvidence.length) evidence.push({
    sql: "(" + intent.endEvidence.map(() => "RTRIM(" + wordsSql(TITLE) + ") LIKE ?").join(' OR ') + ")",
    params: intent.endEvidence.map((word) => "% " + word),
  });
  if (intent.sizeEvidence) {
    const size = tokenFilter(TITLE, ['size'], NAME);
    const number = tokenFilter(TITLE, ['3','4','5'], NAME);
    evidence.push({sql: "(" + size.sql + " AND " + number.sql + ")", params: [...size.params, ...number.params]});
  }
  const titleType = evidence.length ? {
    sql: "(CASE WHEN " + classWord.sql + " THEN (" + evidence.map((f) => f.sql).join(' OR ') + ") ELSE FALSE END)",
    params: [...classWord.params, ...evidence.flatMap((f) => f.params)],
  } : classWord;
  const type = intent.categoryNames.length ? {
    sql: "(" + titleType.sql + " OR EXISTS (SELECT 1 FROM categories product_type_category WHERE product_type_category.id IN (p.category_id, p.subcategory_id) AND LOWER(product_type_category.name) IN (" + intent.categoryNames.map(() => '?').join(',') + ")))",
    params: [...titleType.params, ...intent.categoryNames],
  } : titleType;
  const negative = intent.excluded.length ? tokenFilter(normalizedTitle, intent.excluded, apparel ? normalizedTitle : NAME) : null;
  const qualified = intent.modifiers.filter((word) => !fuzzy || isFixedQualifier(word) || (intent.type[0]==='chino'&&Boolean(chinoAdultGender(word)))).map(word=>{
    if(intent.type[0]==='chino'){
      const gender=chinoAdultGender(word);
      if(gender)return chinoGenderFilter(gender);
      if(COLOURS.has(word))return tokenFilter(TITLE,productTypeModifierTerms(word),NAME);
    }
    return modifierFilter(word);
  });
  const conditions = [...(negative ? [{sql: "NOT " + negative.sql, params: negative.params}] : []), ...qualified];
  // Run accessory exclusions and qualifiers only for rows with class
  // evidence. Otherwise 20 anti-keywords × 57k irrelevant rows stalls search.
  const sql = conditions.length
    ? "(CASE WHEN " + type.sql + " THEN (" + conditions.map((f) => f.sql).join(" AND ") + ") ELSE FALSE END)"
    : type.sql;
  const params = [...type.params, ...conditions.flatMap((f) => f.params)];
  const strictChinoQualifier=intent.type[0]==='chino'&&intent.modifiers.some(w=>chinoAdultGender(w)||COLOURS.has(w));
  // The exact full brand query is legitimate, e.g. Pepe Jeans or Calvin Klein
  // Jeans. It cannot accidentally admit a mere brand substring ('jeans').
  return fuzzy ? { sql, params } : {
    sql: "(" + sql + " OR " + BRAND + " = LOWER(?)"+(strictChinoQualifier?'':" OR "+NAME+" = LOWER(?)")+")",
    params: [...params, original,...(strictChinoQualifier?[]:[original])],
  };
}

/** Client-side counterpart of productTypeFilter for the prefetched suggest list. */
export function productTypeMatchesName(
  query: string, name: string, brand: string | null | undefined, fuzzy = false, original = query,
  categoryName?: string | null, categoryLabel = false, categoryContext?:ChinoCategoryContext,
): boolean {
  const intent = productTypeIntent(query, fuzzy);
  if (!intent) return true;
  const fullBrand = String(brand || '').trim().toLowerCase();
  const fullName = name.toLowerCase();
  const strictChinoQualifier=intent.type[0]==='chino'&&intent.modifiers.some(w=>chinoAdultGender(w)||COLOURS.has(w));
  if (!fuzzy && ((!strictChinoQualifier&&fullName === original.trim().toLowerCase()) || (fullBrand && fullBrand === original.trim().toLowerCase()))) return true;
  const title = fullBrand && fullName.startsWith(fullBrand + ' ') ? fullName.slice(fullBrand.length + 1) : fullName;
  const orderedTitleWords = foldWords(['shirt','tshirt','polo tshirt'].includes(intent.type[0])
    ? title.replace(/\bt[- ]+shirt(s?)\b/g, 'tshirt$1') : title);
  const titleWords = new Set(orderedTitleWords);
  const titlePhrase = ' ' + orderedTitleWords.join(' ') + ' ';
  const titleHas = (term: string) => term.includes(' ') ? titlePhrase.includes(' ' + term + ' ') : titleWords.has(term);
  if (orderedTitleWords.join(' ').match(/\bsmart watch(es)?\b/)) titleWords.add('smartwatch');
  const narrowCategory = intent.categoryNames.includes((categoryName || '').toLowerCase());
  if (!intent.type.some(titleHas) && !narrowCategory) return false;
  const requiresEvidence = intent.titleEvidence.length > 0 || intent.endEvidence.length > 0 || intent.sizeEvidence;
  if (requiresEvidence && !categoryLabel && !narrowCategory) {
    const hasEvidence = intent.titleEvidence.some((term) => titleWords.has(term))
      || intent.endEvidence.includes(orderedTitleWords[orderedTitleWords.length - 1])
      || (intent.sizeEvidence && titleWords.has('size') && ['3','4','5'].some((n) => titleWords.has(n)));
    if (!hasEvidence) return false;
  }
  if (intent.excluded.some(titleHas)) return false;
  const qualifierWords = [...foldWords(fullName), ...foldWords(fullBrand)];
  const qualifiers = new Set(qualifierWords);
  const qualifierPhrase = ' ' + qualifierWords.join(' ') + ' ';
  return intent.modifiers.filter((word) => !fuzzy || isFixedQualifier(word) || (intent.type[0]==='chino'&&Boolean(chinoAdultGender(word)))).every((word) => {
    const variants = productTypeModifierTerms(word);
    if(intent.type[0]==='chino'){
      const gender=chinoAdultGender(word);
      if(gender){
        const opposite=gender==='men'?'women':'men';
        return (CHINO_GENDERS[gender].some(titleHas)||chinoCategoryMatches(gender,categoryName,categoryContext))
          && ![...CHINO_GENDERS[opposite],...YOUTH].some(titleHas) && !chinoCategoryMatches(opposite,categoryName,categoryContext);
      }
      if(COLOURS.has(word))return variants.some(titleHas);
    }
    return variants.some((term) => term.includes(' ') ? qualifierPhrase.includes(' ' + term + ' ') : qualifiers.has(term));
  });
}

/** Within one relevance tier, listings whose price a shop has confirmed come
 * first. Thousands of imported rows were never found in their retailer's feed;
 * they may be discontinued, and they were leading everyday searches. */
export const SEARCH_CONFIRMED_ORDER = `CASE WHEN COALESCE(p.price_updated_at, '') <> '' THEN 0 ELSE 1 END`;

// Within one relevance tier prefer listings with their own photo before
// applying LIMIT. The resolver still checks IDs and recovers exact photos
// from published galleries for the remaining listings on each page.
export const SEARCH_PHOTO_ORDER = `CASE
  WHEN COALESCE(p.primary_image, '') = '' THEN 2
  WHEN p.primary_image LIKE 'https://img.tatacliq.com/%'
    AND LOWER(SUBSTR(p.slug, LENGTH(p.slug) - 17, 3)) = '-mp'
    AND LOWER(p.primary_image) NOT LIKE '%/' || LOWER(SUBSTR(p.slug, LENGTH(p.slug) - 16)) || '!_%' ESCAPE '!'
    THEN 1
  ELSE 0 END`;
