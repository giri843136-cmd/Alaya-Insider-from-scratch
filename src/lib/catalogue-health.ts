import type Database from 'better-sqlite3';

// Read-only. Never hit affiliate URLs to simulate availability or clicks.
export function catalogueHealth(db:Database.Database) {
  const published="p.status='published' AND p.deleted_at IS NULL";
  const summary=db.prepare(`SELECT
    COUNT(CASE WHEN COALESCE(p.primary_image,'')='' THEN 1 END) AS missing_images,
    COUNT(CASE WHEN p.availability='out_of_stock' THEN 1 END) AS sold_out,
    COUNT(CASE WHEN NOT ((p.india_active=1 AND COALESCE(p.india_affiliate_url,'')<>'')
      OR (p.global_active=1 AND (COALESCE(p.us_affiliate_url,'')<>'' OR COALESCE(p.global_affiliate_url,'')<>''))
      OR COALESCE(p.additional_retailers,'') NOT IN ('','[]')) THEN 1 END) AS missing_destinations,
    COUNT(CASE WHEN p.name LIKE '%�%' THEN 1 END) AS damaged_names
    FROM products p WHERE ${published}`).get();
  const duplicates=db.prepare(`SELECT MIN(p.id) AS id,MIN(p.name) AS name, COUNT(*) AS copies
    FROM products p WHERE ${published} AND trim(p.name)<>''
    GROUP BY LOWER(trim(p.name)),p.brand_id HAVING COUNT(*)>1
    ORDER BY COUNT(*) DESC,MIN(p.name) LIMIT 12`).all();
  const review=db.prepare(`SELECT p.id,p.name, m.last_result,m.checked_at
    FROM product_market_sync m JOIN products p ON p.id=m.product_id
    WHERE ${published} AND m.last_result IN ('failed','unavailable')
    ORDER BY m.checked_at DESC LIMIT 12`).all();
  return {summary,duplicates,review};
}
