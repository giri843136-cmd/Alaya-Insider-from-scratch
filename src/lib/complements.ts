import getDb from './db';
import { railProduct } from './rail-product';

type Match = [RegExp, string[], string];
const plans:Match[]=[
  [/\b(dress|gown|kurta|saree|anarkali|jumpsuit)\b/i,['earrings','handbag','sandals','bracelet','clutch','necklace'],'Complete the look'],
  [/\b(shirt|blazer|trousers|jeans|chinos)\b/i,['belt','loafers','watch','sunglasses'],'Style it with'],
  [/\b(backpack|suitcase|trolley|duffel)\b/i,['travel pouch','umbrella','sunglasses','earbuds','water bottle'],'For the journey'],
  [/\b(headphones|earbuds|buds|speaker|smartphone)\b/i,['backpack','laptop sleeve','desk lamp','power bank'],'For your daily setup'],
  [/\b(sofa|lamp|armchair|chair|cushion)\b/i,['rug','throw','table lamp','cushion cover','planter'],'Finish the room'],
  [/\b(mixer grinder|air fryer|toaster|cookware)\b/i,['chopping board','mixing bowl','spatula','storage container'],'For the kitchen'],
  [/\b(lipstick|mascara|eyeliner|blush)\b/i,['makeup remover','makeup pouch','compact mirror','lip balm'],'For your beauty kit'],
  [/\b(football|treadmill|yoga mat)\b/i,['sports socks','duffel','water bottle','towel'],'For your workout'],
];
export function complements(product:{name:string;id:string}) {
  if(/\b(kids?|girls?|boys?|junior|baby)\b/i.test(product.name))return null;
  const plan=plans.find(([pattern])=>pattern.test(product.name));
  if(!plan)return null;
  const db=getDb();
  const productAudience=/\b(women|womens|ladies)\b/i.test(product.name)?'women':/\b(men|mens)\b/i.test(product.name)?'men':'';
  const skip=productAudience==='men'?/\b(women|womens|ladies)\b/i:productAudience==='women'?/\b(men|mens)\b/i:null;
  const found=new Set([product.id]);
  const query=db.prepare(`SELECT p.id,p.name,p.slug,p.primary_image,p.image_alt,b.name AS brand_name,c.name AS category_name
    FROM products p LEFT JOIN brands b ON b.id=p.brand_id LEFT JOIN categories c ON c.id=p.category_id
    WHERE p.name LIKE ? AND p.status='published' AND p.deleted_at IS NULL
    AND COALESCE(p.primary_image,'')<>'' AND COALESCE(p.availability,'')<>'out_of_stock'
    AND ((p.global_active=1 AND (COALESCE(p.global_affiliate_url,'')<>'' OR COALESCE(p.us_affiliate_url,'')<>''))
      OR (p.india_active=1 AND COALESCE(p.india_affiliate_url,'')<>'')) LIMIT 18`);
  const products=[];
  for(const term of plan[1]){
    const match=new RegExp('\\b'+term+'s?\\b','i');
    if(match.test(product.name))continue;
    const pool=query.all('%'+term+'%') as Parameters<typeof railProduct>[0][];
    const pick=pool.find(p=> !found.has(p.id) && match.test(p.name) && !skip?.test(p.name) &&
      !/\b(baby|junior|kids?|girls?|boys?|belted|watch strap|watch band|cover for|earbuds case)\b/i.test(p.name));
    if(pick){found.add(pick.id);products.push(railProduct(pick));}
    if(products.length===4)break;
  }
  return products.length?{title:plan[2],products}:null;
}
