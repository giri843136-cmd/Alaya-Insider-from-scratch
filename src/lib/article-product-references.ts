/**
 * P9 (owner ruling 2026-09-23): journal monetisation — product references.
 *
 * MECHANISM (owner-approved): EXPLICIT selection, never inferred.
 *   1. [product:slug] body markers, inserted by the editor's product picker;
 *      the journal page transforms them server-side into inline links.
 *   2. articles.related_products — the existing schema column, now read and
 *      rendered as the "Products referenced in this article" block.
 *   3. Pre-existing /product/ links inside content HTML count as references.
 *
 * ENFORCEMENT (owner ruling, amended): the PRIMARY control is at PUBLISH —
 * the save handler refuses an article that cannot resolve every marker it
 * contains (422 naming the unresolvable slug) or that references no catalogue
 * product at all. Tag-match / body-scan auto-linking is deliberately NOT
 * implemented: linking by coincidence of words produces links to the wrong
 * product — the trust failure the owner named. The render-time assertion in
 * archive-server-render.guard.test.ts remains as a SECOND net, not the
 * primary control.
 *
 * GRANDFATHERED EXCEPTION (recorded in FINDINGS-BATCH2.md): the three
 * articles published before P9 (best-kitchen-essentials-2024,
 * aesop-skincare-review, smart-home-products-2024) carry zero product
 * references. They are left untouched and exempt from the rule; the ledger
 * records them so no one mistakes "no finding" for "already compliant".
 */
import getDb from '@/lib/db';

/** [product:slug] markers — the explicit body-reference mechanism. */
export function extractMarkers(content: string): string[] {
  const out: string[] = [];
  const re = /\[product:([a-z0-9-]+)\]/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content || '')) !== null) out.push(m[1].toLowerCase());
  return [...new Set(out)];
}

/** /product/<slug> hrefs already written into the content HTML. */
export function extractProductHrefs(content: string): string[] {
  const out: string[] = [];
  const re = /\/product\/([a-z0-9-]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content || '')) !== null) out.push(m[1].toLowerCase());
  return [...new Set(out)];
}

/** Parse the related_products JSON column defensively. */
export function parseRelatedProducts(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

/**
 * All product slugs an article references, by kind. A reference is EXPLICIT:
 * the author named this product, via marker, picker column, or a link they
 * wrote themselves. Nothing here is inferred from article text.
 */
export function extractAllReferences(content: string, relatedProducts: unknown) {
  return {
    markers: extractMarkers(content),
    related: parseRelatedProducts(relatedProducts).map((s) => s.toLowerCase()),
    hrefs: extractProductHrefs(content),
  };
}

export interface ReferenceCheck {
  ok: boolean;
  /** 422 message naming every unresolvable slug, or null when ok. */
  error: string | null;
  /** True when the article references at least one product. */
  hasReferences: boolean;
  /** Slugs that do not resolve to a live published row, deduped. */
  unresolvable: string[];
}

/**
 * Publish-time validation. Every reference must resolve to a LIVE PUBLISHED
 * product row (status='published' AND deleted_at IS NULL) — a marker pointing
 * at a draft, soft-deleted or never-existing product is refused BY NAME.
 */
export function validateArticleReferences(content: string, relatedProducts: unknown): ReferenceCheck {
  const { markers, related, hrefs } = extractAllReferences(content, relatedProducts);
  const all = [...new Set([...markers, ...related, ...hrefs])];
  const hasReferences = all.length > 0;
  if (!hasReferences) {
    return {
      ok: false,
      hasReferences,
      unresolvable: [],
      error:
        'Cannot publish: the article references no catalogue product. Add at least one ' +
        '[product:slug] marker (use the product picker), a related product, or an existing ' +
        '/product/ link — an article with no outbound product path is not publishable under the P9 ruling.',
    };
  }
  const db = getDb();
  const live = db.prepare("SELECT 1 FROM products WHERE slug = ? AND status = 'published' AND deleted_at IS NULL");
  const unresolvable = all.filter((slug) => !live.get(slug));
  if (unresolvable.length > 0) {
    return {
      ok: false,
      hasReferences,
      unresolvable,
      error:
        `Cannot publish: product reference${unresolvable.length === 1 ? '' : 's'} not found or not live: ` +
        unresolvable.join(', ') +
        '. Fix or remove the [product:...] marker(s) and related products naming them — ' +
        'markers must point at a published product.',
    };
  }
  return { ok: true, hasReferences, unresolvable: [], error: null };
}

export interface RenderedArticle {
  /** Content with [product:slug] markers replaced by inline product links. */
  html: string;
  /** Markers that did NOT resolve (unresolvable markers render verbatim). */
  unresolved: string[];
  /** Ordered, deduped slugs successfully rendered (markers + related). */
  rendered: string[];
}

interface LinkRow {
  name: string;
  slug: string;
}

/**
 * Render-time transform (the SECOND net): [product:slug] → inline link to the
 * live product page. Unresolvable markers render VERBATIM — silently dropping
 * them would hide the defect the publish gate exists to catch.
 */
export function renderArticleMarkers(content: string): RenderedArticle {
  const markers = extractMarkers(content);
  if (markers.length === 0) return { html: content || '', unresolved: [], rendered: [] };
  const db = getDb();
  const bySlug = db.prepare("SELECT name, slug FROM products WHERE slug = ? AND status = 'published' AND deleted_at IS NULL");
  const resolved = new Map<string, LinkRow>();
  const unresolved: string[] = [];
  // OWNER RULING 2026-09-24: a slug reserved by a purge TOMBSTONE renders no
  // card and no orphan marker — it is stripped from the rendered HTML and not
  // reported unresolved (it is not a fixable defect; it is a delete).
  let purged = new Set<string>();
  try {
    // Lazy require: keeps this module loadable when product-purge is absent.
    const { getPurgedSlug } = require('./product-purge');
    purged = new Set(markers.filter((s) => getPurgedSlug(s)));
  } catch { /* purge module unavailable: no stripping */ }
  for (const slug of markers) {
    const row = bySlug.get(slug) as LinkRow | undefined;
    if (row) resolved.set(slug, row);
    else if (purged.has(slug)) { /* tombstoned: dropped from render AND from unresolved */ }
    else unresolved.push(slug);
  }
  const html = (content || '').replace(/\[product:([a-z0-9-]+)\]/gi, (whole, slug: string) => {
    const row = resolved.get(slug.toLowerCase());
    if (row) return `<a href="/product/${row.slug}" class="text-accent underline underline-offset-2 font-medium">${row.name}</a>`;
    if (purged.has(slug.toLowerCase())) return ''; // purged: no card, no orphan marker
    return whole;
  });
  return { html, unresolved, rendered: [...resolved.keys()] };
}
