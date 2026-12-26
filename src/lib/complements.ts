import {listingPhoto} from './supplier-photo-lookup';
import {shoppingMarkets,type ShoppingLinks} from './shopping-markets';
import getDb from './db';
import { railProduct } from './rail-product';

type Match = [RegExp, string[], string];
const plans:Match[]=[
  [/\b(backpack|suitcase|trolley|duffel)\b/i,['travel pouch','umbrella','sunglasses','earbuds','water bottle'],'For the journey'],
  [/\b(smartphone|mobile phone|iphone)\b/i,['power bank','phone stand','earbuds','phone holder'],'For your phone'],
  [/\b(headphones|earbuds|buds|speaker)\b/i,['backpack','desk mat','desk lamp','power bank'],'For your daily setup'],
  [/\b(laptop|notebook computer|monitor|keyboard|mouse|webcam)\b/i,['laptop stand','wireless mouse','desk mat','desk lamp','keyboard'],'Build a desk setup'],
  [/\b(washing machine|washer dryer)\b/i,['laundry basket','drying rack','laundry bag','clothes pegs'],'For laundry day'],
  [/\b(coffee maker|coffee grinder|espresso machine|french press)\b/i,['coffee mug','milk frother','coffee grinder','kitchen scale'],'For your coffee corner'],
  [/\b(bedsheet|bed sheet|pillowcase|duvet|comforter)\b/i,['pillow cover','throw blanket','bedside lamp','cushion cover'],'Layer the bedroom'],
  [/\b(cleanser|face wash|moisturiser|moisturizer|sunscreen)\b/i,['headband','face towel','toiletry bag','travel pouch'],'Organise your skincare shelf'],
  [/\b(sofa|lamp|armchair|chair|cushion)\b/i,['rug','throw','table lamp','cushion cover','planter'],'Finish the room'],
  [/\b(mixer grinder|air fryer|toaster|cookware)\b/i,['chopping board','mixing bowl','spatula','storage container'],'For the kitchen'],
  [/\b(lipstick|mascara|eyeliner|blush)\b/i,['makeup remover','makeup pouch','compact mirror','lip balm'],'For your beauty kit'],
  [/\b(football|treadmill|yoga mat)\b/i,['sports socks','duffel','water bottle','sports towel'],'For your workout'],
];
export function complements(product:{name:string;id:string;primary_image?:string|null} & ShoppingLinks,db=getDb()) {
  if(/\b(kids?|girls?|boys?|junior|baby)\b/i.test(product.name))return null;
  const plan=plans.find(([pattern])=>pattern.test(product.name));
  if(!plan)return null;
  let markets=shoppingMarkets(product);
  if(!markets)return null;
  const images=new Set([product.primary_image]);
  const productAudience=/\b(women|womens|ladies)\b/i.test(product.name)?'women':/\b(men|mens)\b/i.test(product.name)?'men':'';
  const skip=productAudience==='men'?/\b(women|womens|ladies)\b/i:productAudience==='women'?/\b(men|mens)\b/i:null;
  const found=new Set([product.id]);
  const query=db.prepare(`SELECT p.id,p.name,p.slug,p.india_active,p.global_active,p.india_affiliate_url,p.global_affiliate_url,p.us_affiliate_url,p.global_store_label,p.primary_image,p.gallery_images,p.image_alt,b.name AS brand_name,c.name AS category_name
    FROM products p LEFT JOIN brands b ON b.id=p.brand_id LEFT JOIN categories c ON c.id=p.category_id
    WHERE p.name LIKE ? AND p.status='published' AND p.deleted_at IS NULL
    AND COALESCE(p.availability,'')<>'out_of_stock'
    AND ((p.global_active=1 AND (COALESCE(p.global_affiliate_url,'')<>'' OR COALESCE(p.us_affiliate_url,'')<>''))
      OR (p.india_active=1 AND COALESCE(p.india_affiliate_url,'')<>'')) ORDER BY p.created_at DESC LIMIT 36`);
  const products=[];
  const photo=listingPhoto(db);
  for(const term of plan[1]){
    const match=new RegExp('\\b'+term+'s?\\b','i');
    if(match.test(product.name))continue;
    const pool=(query.all('%'+term+'%') as (Parameters<typeof railProduct>[0]&ShoppingLinks)[]).map(photo);
    const pick=pool.find(p=> !found.has(p.id) && Boolean(p.primary_image) && !images.has(p.primary_image) && (shoppingMarkets(p)&markets) && match.test(p.name) && !skip?.test(p.name) &&
      !/\b(baby|junior|kids?|girls?|boys?|belted|watch strap|watch band|cover for|earbuds case)\b/i.test(p.name));
    if(pick){markets&=shoppingMarkets(pick);images.add(pick.primary_image);found.add(pick.id);products.push(railProduct(pick));}
    if(products.length===4)break;
  }
  return products.length?{title:plan[2],products}:null;
}
