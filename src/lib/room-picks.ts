import type Database from 'better-sqlite3';
import {shoppingMarkets,type ShoppingLinks} from './shopping-markets';
import {railLabel} from './rail-product';
import {validSlug} from './wardrobe';
import {photoResolver} from './supplier-photo-lookup';

// Search by object, never by an arbitrary user term. Items retain their original
// category and retailer route. These shelves do not promote empty collections.
const rooms:Record<string,[string,string[]]>={
  'lawn-garden':['For a planted balcony',['planter','plant stand','watering can','hanging pot','garden pot']],
  'collectibles-art-handmade':['For a display shelf',['figurine','sculpture','handcrafted vase','carved wood','decorative box','statue','ceramic vase']],
  'toys-games':['For the playroom',['soft toy','wooden toy','plush toy','squirrel toy','cotton toy','stuffed toy','puzzle','stacking toy','toy basket']],
  'arts-crafts-sewing':['For a creative desk',['sketchbook','paint brush','paintbrush','embroidery kit','craft kit','pencil case','desk organiser','pencil pouch','scissors']],
  'automotive-mobility':['For the road',['car charger','car mount','car organiser','steering wheel cover','car perfume','car freshener','travel mug','car air freshener']],
  'tools-home-improvement-industrial':['For a workbench',['screwdriver','tool kit','measuring tape','tool box','cordless drill','work light','desk lamp']],
  'party-seasonal-gifts':['For the gift table',['gift set','gift box','scented candle','gift hamper']],
  'home-appliances':['For laundry day',['washing machine','laundry bag','laundry basket','drying rack','garment steamer']],
  'electronics':['For a listening corner',['headphones','earbuds','bluetooth speaker','wireless charger']],
  'home-kitchen':['For a reading corner',['armchair','table lamp','cushion cover','throw blanket','side table']],
  'health-wellness':['For a home workout',['yoga mat','exercise mat','resistance band','sports bottle','yoga block']],
  'travel':['For a weekend away',['suitcase','trolley bag','duffel bag','packing cube','travel pouch']],
  'beauty':['For the dressing table',['eau de parfum','eau de toilette','body mist','perfume','vanity mirror']],
  'sports-fitness-outdoors':['For a day on the trail',['hiking backpack','rucksack','sports bottle','sunglasses','hiking shoes']],
};
export type RoomPick={name:string;slug:string;category:string;image:string};
export function roomPicks(db:Database.Database,room:string,india:boolean){
  if(!Object.hasOwn(rooms,room))return null;
  const [title,terms]=rooms[room];
  const matches=terms.map(t=>new RegExp('\\b'+t+'s?\\b','i'));
  const q=db.prepare(`SELECT p.name,p.slug,p.primary_image,p.gallery_images,c.name AS category,p.india_active,p.global_active,
    p.india_affiliate_url,p.us_affiliate_url,p.global_affiliate_url,p.global_store_label
    FROM products p JOIN categories c ON c.id=p.category_id
    WHERE p.status='published' AND p.deleted_at IS NULL AND COALESCE(p.availability,'')<>'out_of_stock'
    AND (p.india_active=1 OR p.global_active=1)
    AND COALESCE(p.global_market_scope,'worldwide')<>'us_only'
    AND (${terms.map(()=>'p.name LIKE ?').join(' OR ')}) ORDER BY p.created_at DESC,p.id DESC LIMIT 180`);
  const rows=q.all(...terms.map(t=>'%'+t+'%')) as (ShoppingLinks & {name:string;slug:string;primary_image:string;gallery_images?:string;category:string})[];
  const buckets:RoomPick[][]=terms.map(()=>[]);
  const used=new Set<string>();
  const resolvePhoto=photoResolver(db);
  for(const row of rows){
    if(!validSlug(row.slug)||!row.name||!(shoppingMarkets(row)&(india?1:2)))continue;
    const image=resolvePhoto(row);
    if(!image||used.has(image))continue;
    if(/\b(case for|cover for|replacement|print(ed)? (dress|shirt|kurta)|toy print|car perfume refill|gift box only)\b/i.test(row.name))continue;
    const i=matches.findIndex(re=>re.test(row.name));
    if(i===-1||buckets[i].length>=4)continue;
    used.add(image);
    buckets[i].push({name:railLabel(row.name),category:row.category,slug:row.slug,image});
  }
  const items=Array.from({length:4},(_,n)=>buckets.flatMap(b=>b[n]||[])).flat().slice(0,4);
  return {title,items};
}
