import getDb from './db';
import { railProduct } from './rail-product';

const guides = [
  ['electronics','headphones','Headphones for daily use','For a long commute, check the weight and how the ear cushions sit. For a shared desk, compare microphone controls and whether two devices can stay connected.'],
  ['fashion','linen','Linen for warm days','A fabric name alone tells you little about opacity. Check the linen percentage, lining and care label. Compare the finished garment measurements with a piece you own.'],
  ['travel','backpack','A better daily carry','Start with the largest item you carry. Check the usable laptop sleeve dimensions, then look for a water bottle pocket and straps wide enough for a loaded bag.'],
  ['home-kitchen','lamp','Light for a reading corner','Match the lamp height to the seat beside it. Check the bulb fitting and where the switch sits. A shade that hides the bulb from your eye line helps limit glare.'],
  ['home-appliances','mixer grinder','Kitchen prep essentials','Choose jars for the portions you actually make. Compare the smallest usable jar, lid seal, cleaning instructions and local replacement parts before comparing wattage.'],
  ['beauty','lipstick','Everyday lip colour','Compare finishes in daylight and check the exact shade code. Retailers may use the same main image for multiple shades. Check return restrictions before opening.'],
] as const;

export function guideSets() {
  const db=getDb();
  const select=db.prepare(`WITH RECURSIVE tree(id) AS (
    SELECT id FROM categories WHERE slug=?
    UNION SELECT c.id FROM categories c JOIN tree t ON t.id=c.parent_id)
    SELECT p.id,p.slug,p.name,p.image_alt,p.primary_image,b.name AS brand_name,c.name AS category_name
    FROM products p JOIN categories c ON p.category_id=c.id LEFT JOIN brands b ON b.id=p.brand_id
    WHERE p.category_id IN (SELECT id FROM tree) AND p.name LIKE ?
    AND p.status='published' AND p.deleted_at IS NULL AND COALESCE(p.availability,'')<>'out_of_stock'
    AND COALESCE(p.primary_image,'')<>'' AND
    ((p.global_active=1 AND (COALESCE(p.global_affiliate_url,'')<>'' OR COALESCE(p.us_affiliate_url,'')<>''))
    OR (p.india_active=1 AND COALESCE(p.india_affiliate_url,'')<>''))
    ORDER BY p.published_at DESC,p.id LIMIT 20`);
  return guides.flatMap(([category,search,title,note])=>{
    const rows=select.all(category,'%'+search+'%') as Parameters<typeof railProduct>[0][];
    const seen=new Set<string>();
    const products=rows.filter(p=>{
      const key=p.name.toLowerCase().replace(/[^a-z0-9]/g,'');
      if(!/^[a-z0-9-]{1,220}$/i.test(p.slug)||!key||seen.has(key)||/wonderchef-select-mixer-grinder-750w/.test(p.slug))return false;
      seen.add(key);
      return true;
    }).slice(0,6).map(railProduct);
    if(products.length<2)return [];
    const href='/products?'+new URLSearchParams({category,search,sort:'relevance'});
    const compare='/compare?'+new URLSearchParams({slugs:products.slice(0,3).map(p=>p.slug).join(',')})+'#your-comparison';
    return [{category,search,title,note,products,href,compare}];
  });
}
