import type Database from 'better-sqlite3';
import {mpIdFromSlug,mpIdFromUrl} from './mp-id';

// Read-only queues. Never send destination URLs, visitor identifiers or raw
// photo URLs to the report. Only catalog editors see supplier references.
export function shoppingGaps(db:Database.Database, canEdit:boolean) {
  const searches = db.prepare(`SELECT LOWER(TRIM(query)) AS term, COUNT(*) AS attempts,
    SUM(CASE WHEN results_count=0 THEN 1 ELSE 0 END) AS misses
    FROM search_logs WHERE created_at >= datetime('now','-30 days')
    AND query NOT LIKE '%[redacted]%' AND TRIM(query)<>''
    GROUP BY LOWER(TRIM(query)) HAVING SUM(CASE WHEN results_count=0 THEN 1 ELSE 0 END)>0
    ORDER BY misses DESC, attempts DESC, term LIMIT 15`).all();
  if (!canEdit) return { searches, photos:null };
  const statement = db.prepare(`SELECT id,name,slug,primary_image FROM products
    WHERE status='published' AND deleted_at IS NULL AND slug LIKE '%-mp%'
    AND primary_image LIKE 'https://img.tatacliq.com/%'
    ORDER BY click_count DESC, id`);
  // SQLite streams the scan. The PostgreSQL adapter exposes only all/get/run.
  const rows = (typeof statement.iterate === 'function' ? statement.iterate() : statement.all()) as Iterable<{id:string;name:string;slug:string;primary_image:string}>;
  let conflicts=0;
  const examples=[];
  for (const row of rows) {
    const expected=mpIdFromSlug(row.slug);
    const actual=mpIdFromUrl(row.primary_image);
    if (!expected || !actual || expected===actual) continue;
    conflicts++;
    if (examples.length<15) examples.push({id:row.id,name:row.name,expected:'MP'+expected,actual:'MP'+actual});
  }
  return {searches,photos:{conflicts,examples}};
}
