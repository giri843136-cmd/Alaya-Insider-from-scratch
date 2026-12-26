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
import { foldQueryWords, foldWords, parseQuery } from './fuzzy-match';

const TYPES: readonly (readonly string[])[] = [
  ['jean', 'jeans'], ['pant', 'pants', 'trouser', 'trousers'], ['sock', 'socks'],
  ['shirt', 'shirts'], ['saree', 'sarees', 'sari', 'saris'], ['kurta', 'kurtas', 'kurti', 'kurtis'],
  ['dress', 'dresses'], ['bikini', 'bikinis'], ['swimsuit', 'swimsuits', 'swimwear'],
  ['vest', 'vests'], ['sandals', 'sandal'], ['sneakers', 'sneaker'], ['boots', 'boot'],
  ['skirt', 'skirts'], ['shorts'], ['sweatshirt', 'sweatshirts'], ['hoodie', 'hoodies'],
  ['cap', 'caps'], ['hat', 'hats'], ['jacket', 'jackets'], ['coat', 'coats'],
  ['blouse', 'blouses'], ['handbag', 'handbags'], ['backpack', 'backpacks'], ['shoe', 'shoes'],
  ['slipper', 'slippers'], ['legging', 'leggings'], ['wallet', 'wallets'], ['belt', 'belts'],
  ['bag', 'bags'], ['sleeve', 'sleeves'], ['case', 'cases'], ['stand', 'stands'], ['jersey', 'jerseys'],
  ['phone','phones','smartphone','smartphones','mobile phone','mobile phones','iphone','iphones'],
  ['camera','cameras'], ['washing machine','washing machines'],
  ['refrigerator','refrigerators','fridge','fridges'], ['sofa','sofas','couch','couches'],
  ['dog food','puppy food'], ['cat food','kitten food'], ['hammer','hammers'],
  ['book','books'], ['notebook','notebooks'], ['guitar','guitars'], ['vacuum cleaner','vacuum cleaners'],
  ['cover','covers'], ['protector','protectors'], ['strap','straps'], ['tripod','tripods'],
  ['lens','lenses'], ['bowl','bowls'], ['container','containers'], ['dispenser','dispensers'],
  ['cable','cables'], ['holder','holders'], ['mount','mounts'], ['pouch','pouches'],
  ['cushion','cushions'], ['slipcover','slipcovers'], ['throw','throws'], ['blanket','blankets'],
  ['magnet','magnets'], ['organizer','organizers','organiser','organisers'], ['mat','mats'],
  ['hose','hoses'], ['detergent','detergents'], ['filter','filters'], ['string','strings'],
  ['band','bands'], ['pick','picks'], ['shelf','shelves'], ['screen guard','screen guards'],
  ['headphone','headphones'], ['earbud','earbuds'], ['watch','watches','smartwatch','smartwatches'],
  ['tote','totes'], ['towel','towels'], ['desk','desks'], ['table','tables'], ['trolley','trolleys'],
  ['laptop', 'laptops'], ['charger', 'chargers'], ['mixer', 'mixers'], ['grinder', 'grinders'],
  ['blender', 'blenders'], ['fryer', 'fryers'], ['accessory', 'accessories'],
  ['football', 'footballs', 'soccer'], ['ball', 'balls'], ['jar', 'jars'], ['liner', 'liners'], ['rack', 'racks'], ['tray', 'trays'],
];
const STOP = new Set(['for', 'with', 'and', 'the', 'of', 'in', 'a']);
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
const TYPE_RULES: Record<string, TypeRule> = {
  phone: {
    excluded: ['headphone','headphones','earphone','earphones','earbud','earbuds','bag','bags','case','cases','cover','covers','protector','protectors','charger','chargers','cable','cables','holder','holders','stand','stands','strap','straps','mount','mounts','pouch','pouches','accessory','accessories','smartwatch','watch','watches','screen guard'],
    categoryNames: ['smartphones','mobile phones','mobile phones & smartphones','cell phones','feature phones'],
  },
  camera: {
    excluded: ['bag','bags','handbag','handbags','pouch','pouches','case','cases','cover','covers','strap','straps','tripod','tripods','mount','mounts','holder','holders','lens','lenses','protector','protectors','accessory','accessories'],
    categoryNames: ['digital cameras','cameras','dslr cameras','mirrorless cameras','action cameras','instant cameras','security cameras'],
  },
  'washing machine': {
    excluded: ['cover','covers','stand','stands','mat','mats','hose','hoses','detergent','cleaner','cleaners','curtain','curtains','accessory','accessories','bag','bags'],
    categoryNames: ['washing machines','washing machine','washers'],
  },
  refrigerator: {
    excluded: ['container','containers','organizer','organizers','organiser','organisers','mat','mats','cover','covers','magnet','magnets','tray','trays','liner','liners','bag','bags','accessory','accessories'],
    categoryNames: ['refrigerators','fridges','mini refrigerators'],
  },
  sofa: {
    excluded: ['cover','covers','cushion','cushions','slipcover','slipcovers','throw','throws','blanket','blankets','protector','protectors'],
    categoryNames: ['sofas','sofa sets','sofa beds','sectional sofas','couches'],
  },
  'dog food': {
    excluded: ['bowl','bowls','container','containers','dispenser','dispensers','scoop','scoops','mat','mats','toy','toys','shirt','shirts','top','tops','bag','bags'],
    categoryNames: ['dog food','dry dog food','wet dog food','puppy food'],
  },
  'cat food': {
    excluded: ['bowl','bowls','container','containers','dispenser','dispensers','scoop','scoops','mat','mats','toy','toys','shirt','shirts','top','tops','bag','bags'],
    categoryNames: ['cat food','dry cat food','wet cat food','kitten food'],
  },
  hammer: {
    excluded: ['shoe','shoes','sneaker','sneakers','lamp','lamps','candle','candles','ring','rings','pendant','pendants','texture','finish','planter','planters','bell','bells','kadhai'],
    categoryNames: ['hammers','claw hammers','mallets'],
  },
  book: {
    excluded: ['pendant','pendants','necklace','necklaces','bedsheet','bedsheets','sheet','sheets','cover','covers','stand','stands','bag','bags','shelf','shelves','book fold'],
    categoryNames: ['books','fiction books','non-fiction books','children’s books','writing books'],
  },
  notebook: {
    excluded: ['tote','totes','bag','bags','backpack','backpacks','sleeve','sleeves','case','cases','cover','covers','pouch','pouches'],
    categoryNames: ['notebooks','notepads','writing notebooks','notebook computers'],
  },
  guitar: {
    excluded: ['case','cases','bag','bags','strap','straps','stand','stands','strings','string','pick','picks','accessory','accessories'],
    categoryNames: ['guitars','acoustic guitars','electric guitars','bass guitars'],
  },
  'vacuum cleaner': {
    excluded: ['bag','bags','filter','filters','hose','hoses','accessory','accessories','replacement'],
    categoryNames: ['vacuum cleaners','robot vacuums'],
  },
  headphone: { excluded: ['case','cases','cover','covers','stand','stands','pad','pads','cushion','cushions','accessory','accessories'], categoryNames: ['headphones','over ear headphones','on ear headphones'] },
  earbud: { excluded: ['case','cases','cover','covers','tips','accessory','accessories'], categoryNames: ['earbuds','true wireless earbuds'] },
  watch: { excluded: ['strap','straps','band','bands','case','cases','cover','covers','protector','protectors','holder','holders','box','boxes'], categoryNames: ['watches','smartwatches','analog watches','digital watches'] },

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
const isFixedQualifier = (word: string) => FIXED_QUALIFIERS.has(word) || /^\d+$/.test(word) || TYPES.some((group) => group.includes(word));

function isAdjacentTypo(word: string, target: string): boolean {
  // Recognise a keyboard transposition, not an arbitrary edit-distance neighbour
  // (e.g. 'shock' is a different product from 'sock').
  if (word.length < 4 || word.length !== target.length || word === target) return false;
  const index = [...word].findIndex((letter, i) => letter !== target[i]);
  if (index < 0 || index + 1 >= word.length) return false;
  return word.slice(0, index) + word[index + 1] + word[index] + word.slice(index + 2) === target;
}

export function productTypeIntent(query: string, allowAdjacentTypo = false): ProductTypeIntent | null {
  const rawWords = parseQuery(query).content.filter((word) => !STOP.has(word));
  // Fold explicit compound product classes into a single logical token.
  // A typed accessory after a compound still wins (washing machine cover).
  const words: string[] = [];
  for (let i = 0; i < rawWords.length; i++) {
    const pair = rawWords.slice(i, i + 2).join(' ');
    if (TYPES.some((group) => group.includes(pair)) && i + 1 < rawWords.length) {
      words.push(pair);
      i++;
    } else words.push(rawWords[i]);
  }
  // Numbers after an explicit specification word (e.g. football size 5)
  // are qualifiers, unlike unrelated standalone packaging numbers.
  const allWords = foldQueryWords(query);
  const specificationNumbers = allWords.filter((word, index) => /^\d+$/.test(word) && ['size','spf','gen','generation'].includes(allWords[index - 1]));
  // Last explicit type wins (Pepe Jeans polo shirt means a shirt). Earlier
  // type-looking words can still qualify the title/brand.
  const typeFor = (word: string) => TYPES.find((group) => group.includes(word))
    ?? (allowAdjacentTypo ? TYPES.find((group) => group.some((term) => isAdjacentTypo(word, term))) : undefined);
  let typeIndex = words.length - 1;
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
  const rule = TYPE_RULES[type[0]] ?? NO_RULE;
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
    params: [...words.map((word) => "%" + word + "%"), ...words.map((word) => "% " + word + " %")],
  };
}

function modifierFilter(word: string): ProductTextFilter {
  const terms = MODIFIERS.find((group) => group.includes(word)) ?? TYPES.find((group) => group.includes(word)) ?? [word];
  const title = tokenFilter(NAME, terms);
  const brand = tokenFilter(BRAND, terms);
  return { sql: "(" + title.sql + " OR " + brand.sql + ")", params: [...title.params, ...brand.params] };
}

/** The exact shelf must match the class plus every shopper qualifier. */
export function productTypeFilter(query: string, fuzzy = false, original = query): ProductTextFilter | null {
  const intent = productTypeIntent(query, fuzzy);
  if (!intent) return null;
  const classWord = tokenFilter(TITLE, intent.type, NAME);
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
  const negative = intent.excluded.length ? tokenFilter(TITLE, intent.excluded, NAME) : null;
  const qualified = intent.modifiers.filter((word) => !fuzzy || isFixedQualifier(word)).map(modifierFilter);
  const conditions = [...(negative ? [{sql: "NOT " + negative.sql, params: negative.params}] : []), ...qualified];
  // Run accessory exclusions and qualifiers only for rows with class
  // evidence. Otherwise 20 anti-keywords × 57k irrelevant rows stalls search.
  const sql = conditions.length
    ? "(CASE WHEN " + type.sql + " THEN (" + conditions.map((f) => f.sql).join(" AND ") + ") ELSE FALSE END)"
    : type.sql;
  const params = [...type.params, ...conditions.flatMap((f) => f.params)];
  // The exact full brand query is legitimate, e.g. Pepe Jeans or Calvin Klein
  // Jeans. It cannot accidentally admit a mere brand substring ('jeans').
  return fuzzy ? { sql, params } : {
    sql: "(" + sql + " OR " + BRAND + " = LOWER(?) OR " + NAME + " = LOWER(?))",
    params: [...params, original, original],
  };
}

/** Client-side counterpart of productTypeFilter for the prefetched suggest list. */
export function productTypeMatchesName(
  query: string, name: string, brand: string | null | undefined, fuzzy = false, original = query,
  categoryName?: string | null, categoryLabel = false,
): boolean {
  const intent = productTypeIntent(query, fuzzy);
  if (!intent) return true;
  const fullBrand = String(brand || '').trim().toLowerCase();
  const fullName = name.toLowerCase();
  if (!fuzzy && (fullName === original.trim().toLowerCase() || (fullBrand && fullBrand === original.trim().toLowerCase()))) return true;
  const title = fullBrand && fullName.startsWith(fullBrand + ' ') ? fullName.slice(fullBrand.length + 1) : fullName;
  const orderedTitleWords = foldWords(title);
  const titleWords = new Set(orderedTitleWords);
  const titlePhrase = ' ' + orderedTitleWords.join(' ') + ' ';
  const titleHas = (term: string) => term.includes(' ') ? titlePhrase.includes(' ' + term + ' ') : titleWords.has(term);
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
  return intent.modifiers.filter((word) => !fuzzy || isFixedQualifier(word)).every((word) => {
    const variants = MODIFIERS.find((group) => group.includes(word)) ?? TYPES.find((group) => group.includes(word)) ?? [word];
    return variants.some((term) => term.includes(' ') ? qualifierPhrase.includes(' ' + term + ' ') : qualifiers.has(term));
  });
}
