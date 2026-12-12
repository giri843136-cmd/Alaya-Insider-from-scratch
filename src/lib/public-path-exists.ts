/**
 * THE DATABASE HALF OF THE 404 ANSWER (see src/lib/public-404.ts for the rule).
 *
 * Every question here is answered with the same predicate the page itself uses
 * — a draft is not live, a soft-deleted row is not live, an inactive collection
 * is not live — so the proxy can never 404 something the page would render, nor
 * leave a dead link to the blank-body bug.
 *
 * Costs one primary-key lookup per request to a public detail URL, on a
 * prepared statement, only for GET/HEAD. Anything that cannot be answered with
 * certainty says "exists" (true), because a false 404 is worse than a slow one.
 */
import getDb from '@/lib/db';
import { lookupCategoryRedirect } from '@/lib/category-redirects';
import type { PublicResourcePath } from '@/lib/public-404';

function row(sql: string, ...params: unknown[]): unknown {
  return getDb().prepare(sql).get(...params);
}

export function publicResourceExists(target: PublicResourcePath): boolean {
  const { kind, slug, segments } = target;

  switch (kind) {
    case 'product': {
      // Slugs are minted lower-case; a case variant is the same resource.
      const q = `SELECT 1 AS ok FROM products
                  WHERE slug = ? AND status = 'published' AND deleted_at IS NULL`;
      return Boolean(row(q, slug) || (slug !== slug.toLowerCase() && row(q, slug.toLowerCase())));
    }
    case 'brand':
      return Boolean(row('SELECT 1 AS ok FROM brands WHERE slug = ?', slug));
    case 'journal':
      // The page must not serve a draft (fixed alongside this file).
      return Boolean(row(`SELECT 1 AS ok FROM articles
                           WHERE slug = ? AND status = 'published' AND deleted_at IS NULL`, slug));
    case 'collection':
      return Boolean(row('SELECT 1 AS ok FROM collections WHERE slug = ? AND is_active = 1', slug));
    case 'comparison':
      return Boolean(row(`SELECT 1 AS ok FROM comparisons WHERE slug = ? AND status = 'published'`, slug));
    case 'page':
      return Boolean(row('SELECT 1 AS ok FROM pages WHERE slug = ?', slug));
    case 'category': {
      // Any node with this slug keeps the URL alive: a flat legacy URL
      // (/category/dresses) resolves through the page's own redirect, so the
      // slug existing is enough. Only a slug that names nothing anywhere, at
      // any depth, is certainly dead.
      if (row('SELECT 1 AS ok FROM categories WHERE slug = ?', slug)) return true;
      // The hand-audited fate table may still carry a permanent redirect.
      const path = `/category/${segments.join('/')}`;
      try {
        return Boolean(lookupCategoryRedirect(path));
      } catch {
        return true; // cannot judge → assume alive
      }
    }
    default:
      return true;
  }
}
