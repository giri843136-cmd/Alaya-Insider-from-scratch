import {regionalCatalogueSql} from './global-market-scope';
import {activeMarkets} from './priority-audit';
import {cataloguePhoto} from './catalogue-photo';
import getDb from './db';
import { railProduct } from './rail-product';
import { productTypeMatchesName } from './product-search-relevance';

const guides = [
  ['electronics','headphones','Headphones for daily use','For a long commute, check the weight and how the ear cushions sit. For a shared desk, compare microphone controls and whether two devices can stay connected.'],
  ['fashion','linen','Linen for warm days','A fabric name alone tells you little about opacity. Check the linen percentage, lining and care label. Compare the finished garment measurements with a piece you own.'],
  ['travel','backpack','A better daily carry','Start with the largest item you carry. Check the usable laptop sleeve dimensions, then look for a water bottle pocket and straps wide enough for a loaded bag.'],
  ['home-kitchen','lamp','Light for a reading corner','Match the lamp height to the seat beside it. Check the bulb fitting and where the switch sits. A shade that hides the bulb from your eye line helps limit glare.'],
  ['home-appliances','mixer grinder','Kitchen prep essentials','Choose jars for the portions you actually make. Compare the smallest usable jar, lid seal, cleaning instructions and local replacement parts before comparing wattage.'],
  ['beauty','lipstick','Everyday lip colour','Compare finishes in daylight and check the exact shade code. Retailers may use the same main image for multiple shades. Check return restrictions before opening.'],
] as const;

const fitGuides = [
  ['fashion','bangle','Browse bangles','Compare the listing’s inner dimensions and included pieces.'],
  ['fashion','pants','Browse standalone trousers','Compare the exact garment chart and check the included pieces.'],
  ['fashion','belt','Browse belts','Compare the usable adjustment range and buckle-to-hole length.'],
  ['fashion','socks','Browse socks','Match the brand’s stated length range to the shoes you wear.'],
] as const;

export function guideSets(only?:string,country?:string|null) {
  const db=getDb();
  const select=db.prepare(`WITH RECURSIVE tree(id) AS (
    SELECT id FROM categories WHERE slug=?
    UNION SELECT c.id FROM categories c JOIN tree t ON t.id=c.parent_id)
    SELECT p.id,p.slug,p.name,p.image_alt,p.primary_image,p.gallery_images,p.global_store_label,p.global_market_scope,p.india_active,p.global_active,p.global_affiliate_url,p.us_affiliate_url,p.india_affiliate_url,b.name AS brand_name,c.name AS category_name
    FROM products p JOIN categories c ON p.category_id=c.id LEFT JOIN brands b ON b.id=p.brand_id
    WHERE p.category_id IN (SELECT id FROM tree) AND p.name LIKE ?
    AND p.status='published' AND p.deleted_at IS NULL${regionalCatalogueSql(country)} AND COALESCE(p.availability,'')<>'out_of_stock'
    AND COALESCE(p.primary_image,'')<>'' AND
    ((p.global_active=1 AND (COALESCE(p.global_affiliate_url,'')<>'' OR COALESCE(p.us_affiliate_url,'')<>''))
    OR (p.india_active=1 AND COALESCE(p.india_affiliate_url,'')<>''))
    ORDER BY p.published_at DESC,p.id LIMIT 60`);
  return (only?[...guides,...fitGuides]:guides).flatMap(([category,search,title,note])=>{
    if(only&&only!==search)return [];
    const rows=select.all(category,'%'+search+'%') as (Parameters<typeof railProduct>[0]&Parameters<typeof activeMarkets>[0]&{primary_image:string;gallery_images:string})[];
    const seen=new Set<string>();
    const products=rows.filter(p=>{
      if(!activeMarkets(p).length)return false;
      p.primary_image=cataloguePhoto(p);
      if(!p.primary_image)return false;
      if(only==='linen'&&(!/\blinen\b/i.test(p.name)||!/\bshirts?\b/i.test(p.name)||/\bt[- ]?shirts?\b|\bdress\b/i.test(p.name)))return false;
      if(only==='lamp'&&(!/\blamps?\b/i.test(p.name)||!/\b(table|desk|bedside)\b/i.test(p.name)))return false;
      if(only==='backpack'&&!/\blaptop\b/i.test(p.name))return false;
      if(only&&fitGuides.some(g=>g[1]===only)&&!productTypeMatchesName(only,p.name,p.brand_name,false,only,p.category_name))return false;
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

// Practical exercises for narrowing a shortlist, independent of brand claims.
export const fieldNotes:Record<string,[string,string,string]> = {
  electronics:['Compare headphones for your commute',
    'Glasses can open a gap in an over-ear cushion. If you wear frames, try the headphones with them on and check for pressure at the temples. For a bag that is already full, compare the size of the folded case.',
    'Switch from a laptop call to music on your phone. If you need both connected at once, look for explicit multipoint support. A list of paired devices alone does not establish that.'],
  fashion:['Read a linen listing in three steps',
    'Start with the fibre percentages. A linen blend can feel very different depending on the second fibre. Then look for a lining, especially in pale skirts and dresses. Finally check whether the care instructions fit your routine.',
    'Lay a garment you like flat and measure across the chest or waistband. Compare like with like. A body chart and a finished garment chart measure different things.'],
  travel:['Fit a backpack to your daily load',
    'Measure your laptop with its sleeve on. Screen size is a diagonal measurement, so it cannot tell you whether the corners will clear a curved zip. Check the opening as well as the pocket.',
    'List the three things you reach for most. If your bottle, pass and keys all need the same pocket, more capacity in the main compartment will do little to improve the commute.'],
  'home-kitchen':['Plan a reading light before ordering',
    'Sit where you normally read and measure the height from the tabletop to your eyes. Compare that with the shade position. A bare bulb visible from the chair can make a beautiful lamp uncomfortable.',
    'Trace the base on paper at its listed diameter. Leave space for a book and check the cable path to the nearest socket. Verify the bulb fitting and whether the bulb is included.'],
  'home-appliances':['Pick jars for the way you cook',
    'Compare the smallest jar first if you make chutney in short batches. For batters, check the usable wet capacity and the lid seal. The largest number on the box may describe a different jar.',
    'Match the exact model code to its replacement jars and couplers. Check the permitted run time and rest interval in the manual. Wattage alone cannot tell you which machine suits your routine.'],
  beauty:['Narrow down a lipstick shade',
    'Use the code on a lipstick you already wear as a reference. Compare swatches on a similar skin tone in daylight. A shared product photo may represent the whole range.',
    'Decide whether you want a sheer tint or one-pass coverage. Check the shade and finish again in the retailer selection, then read the return conditions before opening the seal.'],
};
