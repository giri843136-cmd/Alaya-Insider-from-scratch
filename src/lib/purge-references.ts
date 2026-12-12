/**
 * OWNER RULING 2026-09-24 — the article side of permanent delete.
 *
 * A purge of a product that a PUBLISHED article references must be refused
 * until the owner chooses per article. This module is the SCAN: it finds
 * published articles referencing given slugs through the P9 mechanisms —
 * [product:slug] body markers, the related_products column, and /product/
 * hrefs the author wrote by hand — reusing extractAllReferences so the scan
 * can never drift from the publish gate.
 */
import { extractAllReferences } from './article-product-references';

export interface ArticleReference {
  id: string;
  title: string;
  slug: string;
  /** Which mechanism(s) named the product. */
  via: string[];
}

/** Published, live articles referencing ANY of the given slugs. */
export function publishedArticlesReferencing(slugs: string[]): ArticleReference[] {
  const wanted = new Set(slugs.map((s) => s.toLowerCase()));
  if (wanted.size === 0) return [];
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const getDb = require('./db').default;
  const db = getDb();
  const rows = db.prepare(
    "SELECT id, title, slug, content, related_products FROM articles WHERE status = 'published' AND deleted_at IS NULL",
  ).all() as any[];
  const out: ArticleReference[] = [];
  for (const a of rows) {
    const { markers, related, hrefs } = extractAllReferences(a.content, a.related_products);
    const via: string[] = [];
    if (markers.some((s) => wanted.has(s))) via.push('marker');
    if (related.some((s) => wanted.has(s))) via.push('related_products');
    if (hrefs.some((s) => wanted.has(s))) via.push('href');
    if (via.length > 0) out.push({ id: a.id, title: a.title, slug: a.slug, via });
  }
  return out;
}
