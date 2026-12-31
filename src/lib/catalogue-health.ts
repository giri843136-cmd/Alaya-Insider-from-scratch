import type Database from 'better-sqlite3';

export type DepartmentCoverage = {name:string;slug:string;live:number;drafts:number;example:string|null};

// Count each product once under its primary department, including descendants.
export function departmentCoverage(db:Database.Database):DepartmentCoverage[] {
  return db.prepare(`WITH RECURSIVE departments(root,id) AS (
      SELECT id,id FROM categories WHERE parent_id IS NULL AND slug<>'__parked-legacy__'
      UNION SELECT d.root,c.id FROM departments d JOIN categories c ON c.parent_id=d.id
    ), grouped AS (
      SELECT COALESCE(NULLIF(category_id,''),subcategory_id) AS category,
        SUM(CASE WHEN status='published' THEN 1 ELSE 0 END) AS live,
        SUM(CASE WHEN status='draft' THEN 1 ELSE 0 END) AS drafts,
        MIN(CASE WHEN status='draft' THEN id ELSE NULL END) AS example
      FROM products WHERE deleted_at IS NULL AND status IN ('published','draft')
      GROUP BY COALESCE(NULLIF(category_id,''),subcategory_id)
    )
    SELECT c.name,c.slug,COALESCE(SUM(g.live),0) AS live,COALESCE(SUM(g.drafts),0) AS drafts,
      MIN(g.example) AS example
    FROM departments d JOIN categories c ON c.id=d.root LEFT JOIN grouped g ON g.category=d.id
    GROUP BY c.id,c.name,c.slug ORDER BY live, c.name`).all() as DepartmentCoverage[];
}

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
  // Follow each product's primary category once, even when its child is set.
  // Group the products before walking the small taxonomy.
  const coverage=departmentCoverage(db);
  return {summary,duplicates,review,coverage};
}
