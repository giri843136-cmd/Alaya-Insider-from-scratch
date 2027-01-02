import getDb from './db';

export interface BrandSummary {
  total: number;
  departments: Array<{ name: string; slug: string; count: number }>;
}

/** Live counts only: what a brand page can truthfully say about its products. */
export function brandSummary(brandId: string, db = getDb()): BrandSummary {
  const rows = db.prepare(`
    SELECT c.name, c.slug, COUNT(*) AS count
    FROM products p LEFT JOIN categories c ON c.id = p.category_id
    WHERE p.brand_id = ? AND p.status = 'published' AND p.deleted_at IS NULL
    GROUP BY c.id ORDER BY count DESC, c.name
  `).all(brandId) as Array<{ name: string | null; slug: string | null; count: number | string }>;
  return {
    total: rows.reduce((sum, row) => sum + Number(row.count), 0),
    departments: rows.flatMap((row) => (row.name && row.slug ? [{ name: row.name, slug: row.slug, count: Number(row.count) }] : [])),
  };
}

export function brandTitle(name: string, summary: BrandSummary): string {
  const top = summary.departments[0];
  const named = top ? `${name}: ${top.name} — Alaya Insider` : '';
  return named && named.length <= 65 ? named : `${name} — Alaya Insider`;
}

/** The owner's own words first. Counts and departments fill in when those are short. */
export function brandDescription(name: string, own: string | null | undefined, summary: BrandSummary): string {
  const text = (own || '').trim();
  if (text.length >= 70 || !summary.total) return text || `Curated ${name} picks on Alaya Insider.`;
  const places = summary.departments.slice(0, 2).map((d) => d.name).join(' and ');
  const facts = `Browse ${summary.total} ${name} ${summary.total === 1 ? 'product' : 'products'}${places ? ` in ${places}` : ''} on Alaya Insider, then check the current price and details with the store.`;
  return text ? `${text.replace(/[.\s]+$/, '')}. ${facts}` : facts;
}
