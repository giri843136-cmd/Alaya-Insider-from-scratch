import type Database from 'better-sqlite3';
import {getCatalogueRevision} from './catalogue-revision';
import {isLinkedSupplierImage} from './linked-supplier-images';
import {shoppingMarkets} from './shopping-markets';
import {railLabel} from './rail-product';
import {photoResolver} from './supplier-photo-lookup';
import {MAX_LOOK_PICKS,describe, type Audience, type Role, type Piece, type Occasion, type Wardrobe, type Slot, validSlug, occasions, shadeOf, lower, upper, shoes, clothing, one} from './wardrobe';

type Item=Piece & {audience:Audience; markets:number; code:string; plain:boolean; rating:number; clicks:number};
type Row={name:string;slug:string;primary_image:string;category:string;sub:string;india_active:number;global_active:number;india_affiliate_url:string;global_affiliate_url:string;us_affiliate_url:string;global_store_label:string;rating:number|null;click_count:number|null};
type Pool=Map<Role,Item[]>;
const cached=new WeakMap<object,{revision:number;until:number;pool:Pool}>();
const fromFashion=`WITH RECURSIVE fashion(id) AS (
  SELECT id FROM categories WHERE slug='fashion'
  UNION SELECT c.id FROM categories c JOIN fashion f ON c.parent_id=f.id)
  SELECT p.name,p.slug,p.primary_image,p.gallery_images,p.india_active,p.global_active,p.india_affiliate_url,
    p.global_affiliate_url,p.us_affiliate_url,p.global_store_label,p.rating,p.click_count,c.name AS category,sc.name AS sub
  FROM products p LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN categories sc ON sc.id=p.subcategory_id
  WHERE p.status='published' AND p.deleted_at IS NULL AND COALESCE(p.availability,'')<>'out_of_stock'
    AND p.primary_image<>'' AND (p.category_id IN (SELECT id FROM fashion) OR p.subcategory_id IN (SELECT id FROM fashion))
    AND (p.india_active=1 OR p.global_active=1)
    AND COALESCE(p.global_market_scope,'worldwide')<>'us_only'`;
function read(row:Row,cataloguePhoto:ReturnType<typeof photoResolver>):Item|null{
  if(!validSlug(row.slug)||!row.name||!row.primary_image)return null;
  // A supplier may attach a different variant. Never show those pixels as this SKU.
  // Keep a labelled metadata-only selection for direct links, saved looks and searches.
  const image=cataloguePhoto(row)||'/studio/photo-pending.svg#'+row.slug;
  const d=describe(row.name,row.category||'',row.sub||'');
  if(!d || !(/^\/(?![\/\\\\])/.test(row.primary_image)||isLinkedSupplierImage(row.primary_image)))return null;
  const markets=shoppingMarkets(row);
  if(!markets)return null;
  const name=railLabel(row.name);
  return {...d,markets,slug:row.slug,name,image,shade:shadeOf(row.name),rating:Number(row.rating)||0,clicks:Number(row.click_count)||0,
    code:name.toLowerCase().replace(/\s*\([^()]*\)\s*$/,'').replace(/[^a-z0-9]/g,''),
    plain:!/(floral|print|paisley|striped|checkered|embroider|embellish|sequin|graphic|multicolou?r|plaid)/i.test(name)};
}
function catalogue(db:Database.Database){
  const cataloguePhoto=photoResolver(db);
  const revision=getCatalogueRevision(db), old=cached.get(db);
  if(old && revision===old.revision && old.until>Date.now())return old.pool;
  const pool:Pool=new Map(), counts=new Map<string,number>();
  // Bound JS classification by subcategory so a large dress import cannot
  // crowd out older footwear and accessories. Direct and saved slugs bypass this sample.
  const statement=db.prepare(fromFashion+` AND p.slug IN (
    SELECT slug FROM (
      SELECT slug, ROW_NUMBER() OVER (
        PARTITION BY category_id, subcategory_id, india_active, global_active
        ORDER BY click_count DESC, created_at DESC, id DESC
      ) AS position_in_group,
      ROW_NUMBER() OVER (PARTITION BY category_id,subcategory_id,india_active,global_active
        ORDER BY created_at DESC,id DESC) AS newest FROM products
      WHERE status='published' AND deleted_at IS NULL AND COALESCE(availability,'')<>'out_of_stock'
        AND COALESCE(global_market_scope,'worldwide')<>'us_only'
        AND primary_image<>'' AND (india_active=1 OR global_active=1)
        AND (category_id IN (SELECT id FROM fashion) OR subcategory_id IN (SELECT id FROM fashion))
    ) ranked WHERE position_in_group<=240 OR newest<=24
  ) ORDER BY p.created_at DESC,p.id DESC`);
  const rows=typeof statement.iterate==='function'?statement.iterate():statement.all();
  for(const row of rows){
    const item=read(row as Row,cataloguePhoto);
    if(item?.image.startsWith('/studio/photo-pending.svg'))continue;
    if(!item)continue;
    const key=item.role+item.audience+item.markets, count=counts.get(key)||0;
    if(count>=240)continue;
    counts.set(key,count+1);
    const bucket=pool.get(item.role)||[];
    bucket.push(item);
    pool.set(item.role,bucket);
  }
  if(revision!==null)cached.set(db,{revision,until:Date.now()+300000,pool});
  return pool;
}
function publicItem({slug,name,image,role,shade}:Item):Piece{return {slug,name,image,role,shade};}
function casual(m:Occasion){return m==='Everyday';}
type Part=[string,Role[]];
// Technical running/training shoes are not interchangeable with ordinary
// casual sneakers. Offer a casual streetwear edit, not a dress-code or exercise
// performance claim when no fitted garments or dress-code evidence exists.
function athleticAnchor(a:Item){
  return a.role==='trainer'&&/\b(?:running|walking|training|gym|sports|athletic)\b/i.test(a.name);
}
function recipe(a:Item,audience:Audience,mode:Occasion):Part[]{
  const roles:Part[]=[], r=a.role, men=audience==='men';
  if(athleticAnchor(a)){
    if(mode!=='Everyday')return [];
    return [['Top',['tee','top','shirt']],['Bottoms',['jeans','trousers']],['Socks',['socks']],['Bag',['bag']],['Eyewear',['shades']]];
  }
  // Formality comes from the anchor itself: a blazer, suit, gown or heels
  // never get sneakers and a printed tee, whatever occasion was picked.
  const formal=['layer','dress','sari','ethnic','heel','loafer'].includes(r)||/\b(blazer|suit|gown|formal|tailored)\b/i.test(a.name);
  const day=formal?false:casual(mode), work=formal?true:mode==='Work', party=!day&&!work;
  const ethnic=['ethnic','ethnicBottom','sari','kurta','jutti'].includes(r);
  const primary=one.includes(r)||upper.includes(r)||lower.includes(r);
  if(r==='layer'){
    // A layer goes OVER a top; it never replaces the Top slot.
    roles.push(['Under layer', men?['shirt']:['top','shirt']]);
    roles.push(['Bottoms', men?['trousers','jeans']:['trousers','skirt','jeans']]);
  }else if(!primary && !men && r!=='belt' && r!=='socks'){
    roles.push(['Outfit',ethnic||mode==='Festive'?['ethnic','sari','dress']:['dress','set']]);
  }else if(!one.includes(r)){
    if(!upper.includes(r))roles.push(['Top',ethnic?['kurta']:men?(day?['tee','shirt']:['shirt','tee']):day?['top','tee','shirt']:['shirt','top']]);
    if(!lower.includes(r))roles.push(['Bottoms',ethnic?(men?['trousers','ethnicBottom']:['ethnicBottom','trousers']):day?['jeans','trousers','skirt']:['trousers','skirt','jeans']]);
  }
  if(!shoes.includes(r)){
    const choice:Role[]=ethnic?['jutti','sandal','heel','flat','loafer']:formal?['loafer','heel','flat','sandal']:men?(day?['trainer','loafer','sandal']:['loafer','trainer','sandal']):
      day?['trainer','flat','sandal','loafer']:work?['loafer','flat','heel','sandal']:['heel','sandal','flat','loafer'];
    roles.push(['Shoes',choice]);
  }
  if(men){
    if(r!=='belt'&&!ethnic)roles.push(['Belt',['belt']]);
    if(r!=='pendant')roles.push(['Necklace',['pendant']]);
    if(r!=='watch')roles.push(['Watch',['watch']]);
    if(r!=='shades'&&day&&!formal)roles.push(['Eyewear',['shades']]);
    if(r!=='socks'&& !ethnic)roles.push(['Socks',['socks']]);
  }else{
    if(r!=='bag'&&r!=='clutch')roles.push(['Bag',party||ethnic?['clutch','bag']:['bag','clutch']]);
    if(r!=='earrings')roles.push(['Earrings',['earrings']]);
    if(r!=='watch' && (work||day))roles.push(['Watch',['watch']]);
    if(r!=='bracelet')roles.push(['Bracelet',['bracelet']]);
    if(r!=='pendant'&& !/high neck|turtleneck/i.test(a.name))roles.push(['Necklace',['pendant']]);
    if(day&&r!=='shades'&&!formal)roles.push(['Eyewear',['shades']]);
  }
  // LK-08: never emit the same slot label twice.
  const seen=new Set<string>(), unique:Part[]=[];
  for(const part of roles){ if(!seen.has(part[0])){ seen.add(part[0]); unique.push(part); } }
  return unique;
}
const warm=['red','wine','yellow','orange','tan','brown','beige','gold','ivory','green'];
function tones(anchor:string,mode:Occasion){
  const gold=warm.includes(anchor);
  const neutral=gold?['brown','tan','beige','ivory','gold','white','black']:['black','white','silver','navy','grey','ivory','tan'];
  const accents=gold?['wine','green','teal']:['wine','teal','pink'];
  return mode==='Evening'?['black',gold?'gold':'silver',...accents,...neutral]:
    mode==='Festive'?['gold','ivory','wine','silver',...neutral]:mode==='Work'?['black','brown','navy','beige',...neutral]:neutral;
}
const mood:Record<Occasion,RegExp>={
  Everyday:/\b(casual|cotton|linen|canvas|day|jeans|denim|crossbody|sling|studs?|hoops?)\b/i,
  Work:/\b(formal|tailored|solid|classic|oxford|leather|structured|tote|studs?|analog)\b/i,
  Evening:/\b(satin|silk|metallic|patent|crystal|drop|dangler|party|slingback|evening|clutch)\b/i,
  Festive:/\b(ethnic|silk|gold|embellished|embroidery|embroidered|jhumkas?|jhumkis?|kundan|potli|pearl)\b/i,
};
function stable(s:string){
  let n=0;for(const c of s)n=(n*31+c.charCodeAt(0))>>>0;
  return n%11;
}
function formalAnchor(a:Item){ return ['layer','dress','sari','ethnic','heel','loafer'].includes(a.role)||/\b(blazer|suit|gown|formal|tailored)\b/i.test(a.name); }
function compatible(a:Item,b:Item,who:Audience,market:number){
  return !!(market&b.markets) && a.slug!==b.slug && a.code!==b.code && a.image!==b.image &&
    (b.audience==='any'||b.audience===who) && (b.audience!=='any'||!clothing.includes(b.role)||b.role==='tee'||/unisex/i.test(b.name));
}
function noteFor(a:Item,mode:Occasion){
  if(athleticAnchor(a)){
    if(mode!=='Everyday')return 'Running and athletic shoes have a specific intended use. We have not verified that this footwear suits this occasion; try the Everyday edit or choose another starting piece.';
    return 'Style athletic footwear with casual separates and socks. This is a streetwear idea, not verified workout clothing or footwear compatibility; check the retailer for size, material and intended activity.';
  }
  const first = !a.plain ? 'Let the pattern lead. Keep the other large pieces quiet.' :
   a.shade ? 'Use '+a.shade+' as the starting colour. Repeat one accent in two small details.' :
   'Start with the proportions of your first piece and repeat one colour in the accessories.';
  const end={
    Everyday:'For a walking day, check the sole and leave room for a light layer.',
    Work:'Check how the outfit sits when seated and whether a jacket can move over it.',
    Evening:'Choose one detail to catch the light and keep the rest low-key.',
    Festive:'Balance embroidery with a simpler accessory. Check what the set includes before adding separates.',
  };
  return first+' '+end[mode];
}
export function outfit(db:Database.Database,slug='',mode:Occasion='Everyday',saved:string[]=[],preferIndia=true):Wardrobe|null {
  const cataloguePhoto=photoResolver(db);
  if(slug&&!validSlug(slug))return null;
  const lookup=db.prepare(fromFashion+' AND p.slug=?');
  function fresh(id:string){
    const row=lookup.get(id) as Row|undefined;
    return row?read(row,cataloguePhoto):null;
  }
  const selected=slug?fresh(slug):null;
  if(slug&&!selected)return null;
  const pool=catalogue(db);
  const seeds:[Role,Audience][]=[['dress','women'],['shirt','men'],['ethnic','women'],['jeans','women'],['sari','women'],['tee','men'],['kurta','women'],['trousers','men'],['top','women'],['layer','men']];
  const starters:Item[]=[];
  for(const [role,who] of seeds){
    const found=(pool.get(role)||[]).find(x=>x.audience===who && x.slug!==slug && x.image!==selected?.image &&
      !starters.some(s=>s.image===x.image||s.code===x.code));
    if(found)starters.push(found);
  }
  const anchor=selected||starters[0]; if(!anchor)return null;
  const market=anchor.markets===3?(preferIndia?1:2):anchor.markets;
  const who=audienceFor(anchor);
  const stored=saved.slice(0,MAX_LOOK_PICKS).filter(validSlug).map(fresh).filter((p):p is Item=>!!p);
  const proposals=occasions.map(m=>{
    const palette=tones(anchor.shade,m);
    const plans=recipe(anchor,who,m);
    const groups=plans.map(([label,roles])=>{
      const ranked=roles.flatMap((r,i)=>(pool.get(r)||[]).filter(b=>compatible(anchor,b,who,market)).map(b=>{
        const shade=b.shade?palette.indexOf(b.shade):-1;
        let score=stable(anchor.slug+'|'+m+'|'+b.slug)-i*12;
        if(shade!==-1)score+=Math.max(2,17-shade*2);
        if(mood[m].test(b.name))score+=15;
        if(b.plain&&!anchor.plain)score+=14;
        if(b.audience===who)score+=5;
        if(m==='Work'||formalAnchor(anchor)) {
          if(/distressed|ripped|sequin|party|graphic|printed|print|denim|sneaker|trainer|jogger/i.test(b.name))score-=34;
        }
        if(m==='Everyday'&&/stiletto|bridal/i.test(b.name))score-=25;
        score+=Math.min(8,(b.rating||0)*2);
        score+=Math.min(8,Math.log10(1+(b.clicks||0))*3);
        return {b,score};
      })).sort((x,y)=>y.score-x.score);
      const picks:Item[]=[];
      const keep=stored.find(b=>roles.includes(b.role)&&compatible(anchor,b,who,market));
      if(keep)picks.push(keep);
      for(const {b} of ranked){
        if(picks.some(p=>p.code===b.code||p.image===b.image))continue;
        picks.push(b);
        if(picks.length>=7)break;
      }
      return {label,picks};
    });
    return {mode:m,note:noteFor(anchor,m),groups};
  });
  // Re-check the small finalist list on every request, including a warm pool.
  // Only public shopping fields reach the browser.
  const candidates=new Set([...starters,anchor,...proposals.flatMap(g=>g.groups.flatMap(s=>s.picks))].map(i=>i.slug));
  const query=db.prepare(fromFashion+' AND p.slug IN ('+[...candidates].map(()=>'?').join(',')+')');
  const live=new Map<string,Item>();
  for(const row of query.all(...candidates) as Row[]){
    const item=read(row,cataloguePhoto);if(item)live.set(item.slug,item);
  }
  if(!live.has(anchor.slug))return null;
  const featured=new Set<string>();
  const ensembles=proposals.map(({mode,note,groups})=>{
    const used=new Set([anchor.image]);
    const slots:Slot[]=[];
    for(const {label,picks} of groups){
      const options:Piece[]=[];
      for(const pick of picks){
        const item=live.get(pick.slug);
        if(!item||item.role!==pick.role||used.has(item.image)||!compatible(anchor,item,who,market))continue;
        used.add(item.image);options.push(publicItem(item));
        if(options.length===5)break;
      }
      // Rotate strong alternatives across occasions without overriding an explicit selection.
      if(options.length){
        const first=options[0];
        if(featured.has(first.slug) && !saved.includes(first.slug)){
          const alternative=options.findIndex(x=>x.role===first.role&&!featured.has(x.slug));
          if(alternative>0)options.unshift(...options.splice(alternative,1));
        }
        featured.add(options[0].slug);
        slots.push({label,options});
      }
      if(slots.length>=MAX_LOOK_PICKS)break;
    }
    return {mode,note,slots};
  });
  return {male:who==='men',anchor:publicItem(anchor),ensembles,market:market===1?'India':'Worldwide',
    starters:starters.filter(s=>s.slug!==anchor.slug&&live.has(s.slug)).map(s=>publicItem(live.get(s.slug)!)),
    restored:saved.every(s=>ensembles.find(e=>e.mode===mode)?.slots.some(x=>x.options[0].slug===s))};
}

// Resolve a small list for transfer previews and recently viewed starters.
// Never trust a name, destination, image or category supplied by a browser.
export function wardrobePieces(db:Database.Database,requested:string[]){
  const cataloguePhoto=photoResolver(db);
  const ids=Array.from(new Set(requested.filter(validSlug))).slice(0,24);
  if(!ids.length)return [];
  const rows=db.prepare(fromFashion+' AND p.slug IN ('+ids.map(()=>'?').join(',')+')').all(...ids) as Row[];
  const live=new Map<string,Piece>();
  for(const row of rows){
    const item=read(row,cataloguePhoto);
    if(item)live.set(item.slug,publicItem(item));
  }
  return ids.flatMap(id=>live.get(id)||[]);
}

function audienceFor(anchor:Item):Audience{
  return anchor.audience!=='any'?anchor.audience:
    /\b(women|ladies|female|woman)\b/i.test(anchor.name)?'women':
    /\b(men|mens|male|man)\b/i.test(anchor.name)?'men':
    ['dress','sari','skirt','heel','clutch','bag','top','earrings','pendant'].includes(anchor.role)?'women':
    anchor.role==='belt'||anchor.role==='shirt'?'men':'women';
}

// Explicit searches bypass both the recommendation sample and its revision cache.
// Read the current catalogue on every request, including newly imported products.
export function findFashion(db:Database.Database,term:string,slug='',slot='',mode:Occasion='Everyday',india=true){
  const cataloguePhoto=photoResolver(db);
  const q=term.trim().toLowerCase();
  if(q.length<2||q.length>100||!!slug!==!!slot)return [];
  const raw=slug&&db.prepare(fromFashion+' AND p.slug=?').get(slug) as Row|undefined;
  const anchor=raw?read(raw,cataloguePhoto):null;
  if(slug&&!anchor)return [];
  const who=anchor?audienceFor(anchor):'any';
  const roles=anchor?recipe(anchor,who,mode).find(([name])=>name===slot)?.[1]:null;
  if(anchor&&!roles)return [];
  const market=anchor&&anchor.markets!==3?anchor.markets:india?1:2;
  const results:Piece[]=[];
  // Allow intervening brand/style words and any ordering. Bind every term.
  const terms=q.match(/[\p{L}\p{N}]+/gu);
  if(!terms)return [];
  const words=terms.length<=8?terms:[q];
  const predicates=words.map(()=>'(instr(lower(p.name),?)>0 OR instr(lower(p.slug),?)>0)');
  const stmt=db.prepare(fromFashion+`
    AND ${predicates.join(' AND ')}
    ORDER BY (p.slug=?) DESC,(instr(lower(p.name),?)>0) DESC,p.created_at DESC,p.id DESC`);
  const args=[...words.flatMap(word=>[word,word]),q,q];
  const rows=typeof stmt.iterate==='function'?stmt.iterate(...args):stmt.all(...args);
  for(const row of rows){
    const wordList=((row as Row).name+' '+(row as Row).slug).toLowerCase().split(/[^\p{L}\p{N}]+/u);
    if(terms.length<=8&&!words.every(word=>wordList.some(token=>{
      // Complete nouns should not match unrelated prefixes (baggy, dressy).
      if(word==='bag'||word==='bags')return /^(?:hand)?bags?$/.test(token);
      if(/^(?:men|women|shirt|ring|watch|top|dress|shoe|chain|skirt|belt)$/.test(word)){
        return token===word||token===word+(/^(watch|dress)$/.test(word)?'es':'s');
      }
      return token.startsWith(word);
    })))continue;
    const item=read(row as Row,cataloguePhoto);
    if(!item)continue;
    if(anchor&&(!roles?.includes(item.role)||!compatible(anchor,item,who,market)))continue;
    results.push(publicItem(item));
    if(results.length===18)break;
  }
  return results;
}

// Authenticated coverage audit. Count every published fashion SKU, including
// exclusions. Yield between pages so a dashboard audit does not freeze shopping.
export async function fashionCoverage(db:Database.Database,files:{men:Set<string>;women:Set<string>;products:Set<string>}){
  const cataloguePhoto=photoResolver(db);
  const totals={published:0,style:0,standalone:0,fitted:0,photoReview:0};
  const revision=getCatalogueRevision(db);
  const query=db.prepare(`WITH RECURSIVE fashion(id) AS (
    SELECT id FROM categories WHERE slug='fashion'
    UNION SELECT c.id FROM categories c JOIN fashion f ON c.parent_id=f.id)
    SELECT p.id,p.name,p.slug,p.primary_image,p.gallery_images,p.availability,
      p.india_active,p.global_active,p.india_affiliate_url,p.global_affiliate_url,p.us_affiliate_url,
      p.global_store_label,c.name AS category,sc.name AS sub
    FROM products p LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN categories sc ON sc.id=p.subcategory_id
    WHERE p.status='published' AND p.deleted_at IS NULL AND p.id>?
      AND (p.category_id IN (SELECT id FROM fashion) OR p.subcategory_id IN (SELECT id FROM fashion))
    ORDER BY p.id LIMIT 500`);
  // Text UUIDs on the storefront, numeric IDs on older imports. SQLite
  // orders integers below strings, so an empty string would skip all integers.
  let after:string|number=-1;
  for(;;){
    const rows=query.all(after) as (Row&{id:string;availability:string})[];
    for(const row of rows){
      totals.published++;
      if(!cataloguePhoto(row))totals.photoReview++;
      if(files.products.has(row.slug))totals.standalone++;
      if(row.availability==='out_of_stock'||!(row.india_active||row.global_active))continue;
      const item=read(row,cataloguePhoto);
      if(!item)continue;
      totals.style++;
      if((audienceFor(item)==='men'?files.men:files.women).has(item.slug))totals.fitted++;
    }
    if(rows.length<500)break;
    after=rows[rows.length-1].id;
    await new Promise<void>(resolve=>setImmediate(resolve));
  }
  return {...totals,changed:revision!==getCatalogueRevision(db)};
}
