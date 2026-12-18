import type getDb from '@/lib/db';

/**
 * Shared registry of every database column that references uploaded `/api/uploads/*` media URLs.
 * Keeps Media Library deletion safety and Automation hygiene audits aligned without duplication.
 */
export const MEDIA_USAGE_SOURCES: [string, string[]][] = [
  ['categories', ['image', 'banner_image', 'banner_image_mobile']],
  ['products', ['primary_image', 'thumbnail', 'gallery_images']],
  ['hero_slides', ['desktop_image', 'tablet_image', 'mobile_image', 'image', 'image_mobile']],
  ['collections', ['cover_image', 'image']],
  ['articles', ['featured_image', 'image', 'content']],
  ['brands', ['logo']],
];

/**
 * Count occurrences of each uploaded asset URL across all storefront tables.
 */
export function buildMediaUsageMap(db: ReturnType<typeof getDb>): Map<string, number> {
  const refs = new Map<string, number>();
  for (const [table, columns] of MEDIA_USAGE_SOURCES) {
    let available: string[] = [];
    try {
      available = (db.prepare(`PRAGMA table_info(${table})`).all() as any[]).map((c) => String(c.name));
    } catch {
      continue;
    }
    for (const column of columns) {
      if (!available.includes(column)) continue;
      let rows: any[] = [];
      try {
        rows = db.prepare(`SELECT ${column} AS v FROM ${table} WHERE ${column} IS NOT NULL AND ${column} <> ''`).all() as any[];
      } catch {
        continue;
      }
      for (const row of rows) {
        for (const m of String(row.v).matchAll(/\/api\/uploads\/[A-Za-z0-9._-]+/g)) {
          refs.set(m[0], (refs.get(m[0]) || 0) + 1);
        }
      }
    }
  }
  return refs;
}
