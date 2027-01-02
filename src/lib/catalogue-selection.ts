import { fitsDepartment } from './shopper-copy';
import { withCheckedPrices } from './checked-price';
import getDb from './db';
import { railProduct } from './rail-product';

/** The ordered pools cost about 4 ms per department at 20,000 products, on every
 * homepage view. Five minutes is well inside how often a retailer feed changes. */
const POOL_MS = 5 * 60_000;
const pools = new Map<string, { at: number; rows: unknown[] }>();
function pooled<T>(id: string, load: () => T[]): T[] {
  if (process.env.NODE_ENV === 'test') return load();
  const hit = pools.get(id);
  if (hit && Date.now() - hit.at < POOL_MS) return hit.rows as T[];
  const rows = load();
  pools.set(id, { at: Date.now(), rows });
  return rows;
}

type Department = {id:string; name:string; slug:string; isEmpty?:boolean};

// Products with our own written recommendation come first, then those added by
// hand from a brand's store, then the newest; the old query took whichever rows
// the database returned first. One small candidate pool per department. Keep the original admin order,
// skip rows already used by a home rail and never surface an empty category.
export function departmentSelection(departments: Department[], reserved: Set<string>) {
  const db=getDb();
  const query=db.prepare(`WITH RECURSIVE tree(id) AS (
    SELECT id FROM categories WHERE id = ?
    UNION SELECT c.id FROM categories c JOIN tree t ON t.id=c.parent_id
  )
  SELECT p.id,p.name,p.slug,p.primary_image,p.image_alt,b.name AS brand_name, p.current_price,p.currency,p.price_updated_at,p.sync_source,p.availability,p.india_active,p.global_active,
    p.india_affiliate_url,p.global_affiliate_url,p.us_affiliate_url,p.affiliate_url,p.additional_retailers, sc.name AS subcategory_name
  FROM products p LEFT JOIN brands b ON p.brand_id=b.id
  LEFT JOIN categories sc ON sc.id=p.subcategory_id
  WHERE p.category_id IN (SELECT id FROM tree) AND p.status='published'
    AND p.deleted_at IS NULL AND COALESCE(p.availability,'')<>'out_of_stock'
    AND COALESCE(p.primary_image,'')<>'' AND TRIM(p.name)<>''
    AND ((p.india_active=1 AND COALESCE(p.india_affiliate_url,'')<>'')
    OR (p.global_active=1 AND COALESCE(p.global_affiliate_url,'')<>''))
  ORDER BY CASE WHEN COALESCE(p.why_we_recommend,'')<>'' THEN 0 ELSE 1 END,
    CASE WHEN COALESCE(p.sync_source,'')='' THEN 0 ELSE 1 END, p.published_at DESC, p.id
  LIMIT 12`);
  const seen=new Set(reserved);
  const picks=[];
  for(const dept of departments){
    if(dept.isEmpty)continue;
    const pool=pooled(dept.id, () => query.all(dept.id) as Array<Parameters<typeof railProduct>[0] & {subcategory_name?: string}>);
    // Keep thin listings accessible in the catalogue. A featured department
    // should have enough shoppable options for a four-item comparison.
    if (pool.length < 4) continue;
    const item=pool.find(p=>!seen.has(p.id) && fitsDepartment(dept.slug, p.name, p.subcategory_name || ''));
    if(!item)continue;
    seen.add(item.id);
    picks.push(railProduct({...withCheckedPrices([item])[0], category_name:dept.name}));
    if(picks.length===8)break;
  }
  return picks;
}

/** The featured pick prefers editors' picks, then the most-clicked live
 * item. When that already exists in the clicked rail, reuse its exact first
 * record (same ordering); query all live products only for the zero-click
 * fallback. No cache or change to which item may be displayed. */
export function homepageFallbackCandidates<T>(editors: readonly T[], clicked: readonly T[], load: () => T[]): T[] {
  if (editors.length) return [];
  if (clicked.length) return clicked.slice(0, 1);
  return load();
}
