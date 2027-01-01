import {listingPhoto} from './supplier-photo-lookup';
import {regionalCatalogueSql} from './global-market-scope';
import {shoppingMarkets,type ShoppingLinks} from './shopping-markets';
import {recommendationAudience,sameRecommendationAudience} from './recommendation-relevance';
import {productTypeMatchesName} from './product-search-relevance';
import getDb from './db';
import { railProduct } from './rail-product';

type Match = [RegExp, string[], string];
const plans:Match[]=[
  [/\b(backpack|suitcase|trolley|duffel)\b/i,['travel pouch','umbrella','sunglasses','earbuds','water bottle'],'For the journey'],
  [/\b(smartphone|mobile phone|iphone|galaxy [asz]\d+)\b/i,['phone stand','power bank','earbuds','phone holder'],'For your phone'],
  [/\b(speakers?|soundbar)\b/i,['speaker stand','speaker bag','audio cable','cable organiser'],'For your sound system'],
  [/\b(headphones?|earbuds?|earphones?|in[- ]ear buds)\b/i,['headphone stand','earphone pouch','cable organiser','audio splitter'],'For your listening setup'],
  [/\b(laptop|notebook computer|monitor|keyboard|mouse|webcam)\b/i,['laptop stand','wireless mouse','desk mat','desk lamp','keyboard'],'Build a desk setup'],
  [/\b(washing machine|washer dryer|front load washer|top load washer)\b/i,['laundry basket','drying rack','laundry detergent','laundry bag','washing machine stand'],'For laundry day'],
  [/\b(coffee maker|coffee grinder|espresso machine|french press)\b/i,['coffee mug','milk frother','coffee grinder','kitchen scale'],'For your coffee corner'],
  [/\b(bedsheet|bed sheet|pillowcase|duvet|comforter)\b/i,['pillow cover','throw blanket','bedside lamp','cushion cover'],'Layer the bedroom'],
  [/\b(cleanser|face wash|moisturiser|moisturizer|sunscreen)\b/i,['headband','face towel','toiletry bag','travel pouch'],'Organise your skincare shelf'],
  [/\b(sofa|lamp|armchair|chair|cushion)\b/i,['rug','throw','table lamp','cushion cover','planter'],'Finish the room'],
  [/\b(air fryer)\b/i,['silicone tongs','kitchen tongs','oven mitt','silicone brush','food thermometer'],'For air frying'],
  [/\b(wall painting|wall art|framed print)\b/i,['picture hook','picture hanger','measuring tape','spirit level'],'For hanging art'],
  [/\b(mixer grinder|toaster|cookware)\b/i,['chopping board','mixing bowl','spatula','storage container'],'For the kitchen'],
  [/\b(lipstick|mascara|eyeliner|blush)\b/i,['makeup remover','makeup pouch','compact mirror','lip balm'],'For your beauty kit'],
  [/\b(football|treadmill|yoga mat)\b/i,['sports socks','duffel','water bottle','sports towel'],'For your workout'],
];
export function complements(product:{name:string;id:string;primary_image?:string|null} & ShoppingLinks,db=getDb(),preferredMarket?:1|2,country?:string|null) {
  if(/\b(kids?|girls?|boys?|junior|baby)\b/i.test(product.name))return null;
  const plan=plans.find(([pattern])=>pattern.test(product.name));
  if(!plan)return null;
  if(/\bfootball\b/i.test(product.name)&&/\b(?:jerseys?|shirts?|tees?|boots?|shoes?|sneakers?|shorts?|bags?|socks?)\b/i.test(product.name))return null;
  let markets=shoppingMarkets(product);
  if(!markets)return null;
  if(preferredMarket && (markets&preferredMarket))markets=preferredMarket;
  const normalized=(title:string)=>title.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const seenTitles=new Set([normalized(product.name)]);
  const audience=recommendationAudience(product.name);
  if(/\b(?:case for|cover for|compatible with|replacement|screen protector|washing machine stand|speaker stand|phone holder|phone stand|laptop stand|headphone stand|laundry detergent)\b/i.test(product.name))return null;
  if(/\b(?:iphone|mobile phone|smartphone|laptop|speaker|washing machine)\b/i.test(product.name)&&/\b(?:case|cover|charger|adapter|cable|sleeve|protector|holder|pouch)\b/i.test(product.name))return null;
  const images=new Set([product.primary_image]);
  const found=new Set([product.id]);
  // Search once per product, partitioning the shortlist so one common term
  // cannot crowd every other accessory out. Terms come only from plans above.
  const terms=plan[1].filter(term=>!new RegExp('\\b'+term+'s?\\b','i').test(product.name));
  if(!terms.length)return null;
  const predicates=terms.map(()=> 'p.name LIKE ?');
  const group=predicates.map((test,i)=>'WHEN '+test+' THEN '+i).join(' ');
  const args=terms.map(term=>'%'+term+'%');
  // Limit by preliminary market availability before ranking. Otherwise a
  // flood of 36 recent listings from a different market can hide every
  // eligible local accessory. The exact URL/market check still runs below.
  const local=`(p.india_active=1 AND COALESCE(p.india_affiliate_url,'')<>'' )`;
  const secondary=`(p.global_active=1 AND (COALESCE(p.global_affiliate_url,'')<>'' OR COALESCE(p.us_affiliate_url,'')<>''))`;
  const localSecondary=`REPLACE(LOWER(TRIM(COALESCE(p.global_store_label,''))),' ','') IN ('ajio','tatacliq')`;
  const marketTerms=[];
  if(markets&1)marketTerms.push(local,`(${secondary} AND ${localSecondary})`);
  if(markets&2)marketTerms.push(`(${secondary} AND NOT (${localSecondary}))`);
  const query=db.prepare(`SELECT * FROM (SELECT ROW_NUMBER() OVER (PARTITION BY CASE ${group} END ORDER BY p.created_at DESC,p.id) AS position_in_group,p.id,p.name,p.slug,p.india_active,p.global_active,p.india_affiliate_url,p.global_affiliate_url,p.us_affiliate_url,p.global_store_label,p.global_market_scope,p.primary_image,p.gallery_images,p.image_alt,b.name AS brand_name,c.name AS category_name
    FROM products p LEFT JOIN brands b ON b.id=p.brand_id LEFT JOIN categories c ON c.id=p.category_id
    WHERE (${predicates.join(' OR ')}) AND p.status='published' AND p.deleted_at IS NULL${regionalCatalogueSql(country)}
    AND COALESCE(p.availability,'')<>'out_of_stock'
    AND (${marketTerms.join(' OR ')}) ) ranked WHERE position_in_group<=36 ORDER BY position_in_group,id`);
  const products=[];
  const photo=listingPhoto(db);
  const pool=(query.all(...args,...args) as (Parameters<typeof railProduct>[0]&ShoppingLinks)[]).map(photo);
  for(const term of terms){
    const match=new RegExp('\\b'+term+'s?\\b','i');
    if(match.test(product.name))continue;
    const pick=pool.find(p=> !found.has(p.id) && Boolean(p.primary_image) && !images.has(p.primary_image) && (shoppingMarkets(p)&markets) && match.test(p.name) && productTypeMatchesName(term,p.name,p.brand_name,false,term,p.category_name) && !match.test(p.name.split(/\bwith\b/i).slice(1).join(' ')) && !seenTitles.has(normalized(p.name)) && sameRecommendationAudience(audience,recommendationAudience(p.name)) &&
      !/\b(baby|junior|kids?|girls?|boys?|belted|watch strap|watch band|cover for|earbuds case|case for|replacement|compatible with|printed t-shirt|graphic tee|phone case|earbud case|power bank case)\b/i.test(p.name));
    if(pick){seenTitles.add(normalized(pick.name));markets&=shoppingMarkets(pick);images.add(pick.primary_image);found.add(pick.id);products.push(railProduct(pick));}
    if(products.length===4)break;
  }
  return products.length?{title:plan[2],products}:null;
}
