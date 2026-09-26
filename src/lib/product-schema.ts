/**
 * schema.org Product JSON-LD builder.
 *
 * TASK 3 (Amazon compliance): no official price/rating source is wired into
 * structured data, so this builder must never ASSERT a price, price range,
 * availability, star rating or review count — `offers` (incl. the old
 * editorial-reference fallback) and `aggregateRating` are removed outright,
 * not merely omitted when data is missing. Only editorial facts are emitted:
 *   @type Product with name, description, brand, image (local only) and url.
 *
 * Price/rating-shaped inputs are accepted (callers still pass full product
 * rows) and deliberately ignored — a compile-time reminder that no caller
 * can accidentally reintroduce a commercial claim through this builder.
 */

import { stripProductDescriptionClaims, hasArticleTestBasis, hasComparativeBasis, descriptionOpinionBasis } from '@/lib/seo';

export interface SchemaProductInput {
  name?: string;
  short_description?: string;
  brand_name?: string;
  primary_image?: string;
  slug?: string;
  /** Ignored on purpose — see module docblock. */
  live_price?: unknown;
  live_currency?: unknown;
  live_store?: unknown;
  current_price?: unknown;
  currency?: unknown;
  rating?: unknown;
  review_count?: unknown;
  why_we_recommend?: string | null;
  buying_advice?: string | null;
  pros?: string | null;
  cons?: string | null;
  best_for?: string | null;
  // UNIT U: the five basis fields — test_method drives the comparative path.
  test_period?: string | null;
  test_method?: string | null;
  reviewer_name?: string | null;
  reviewer_date?: string | null;
  verdict?: string | null;
}

/**
 * UNIT 2 (owner ruling, 2026-09-23): JSON-LD is the ONE data-driven place
 * imported text could mint markup — JSON.stringify does not escape "<" or
 * ">", so a "</script>" sequence inside any schema field would break out of
 * the ld+json block and become a stored XSS. Every string value in the
 * emitted schema passes through jsonLdSafeText (control sequences and
 * script-breaking prefixes neutralised). The page's script-tag count is
 * invariant against imported content: the archive render guard plus the
 * import-security test pin it (owner baseline: 14 scripts, 0 inline
 * handlers).
 */
function jsonLdSafeText(v: unknown): unknown {
  if (typeof v !== 'string') return v;
  return v.replace(/[\u0000-\u001f]/g, ' ').replace(/<\s*\/?\s*script/gi, 'banned-script');
}

/**
 * UNIT R + UNIT U (owner rulings, 2026-09-26): the JSON-LD description is an
 * EMITTED product string, so it passes the SAME shared claim gate — and the
 * SAME U1 tiers — as the page's meta and visible descriptions:
 *   experiential  → emits only with the five basis fields filled;
 *   superlative   → NEVER emits on opinion prose; the one path back is a
 *                   comparative test_method naming the products compared;
 *   soft wording  → emits on non-restating opinion basis only.
 * Re-applying the gate at the schema boundary means the structured data can
 * never re-emit a claim the page removed. Nothing invented; an emptied
 * description emits NO description key (the unspecified state).
 */
function gatedSchemaDescription(p: SchemaProductInput): string {
  const { description } = stripProductDescriptionClaims(String(p.short_description || ''), {
    judgmentBasis: descriptionOpinionBasis(p as any, { exclude: 'short_description' as any }),
    testBasis: hasArticleTestBasis(p as any),
    comparativeBasis: hasComparativeBasis(p.test_method),
  });
  return description;
}

export function buildProductSchema(p: SchemaProductInput): Record<string, any> {
  const schema: Record<string, any> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: jsonLdSafeText(p.name),
  };
  if (p.short_description) {
    const gated = gatedSchemaDescription(p);
    if (gated) schema.description = jsonLdSafeText(gated);
  }
  if (p.brand_name) schema.brand = { '@type': 'Brand', name: jsonLdSafeText(p.brand_name) };

  // Image: local assets only. Relative /uploads paths are resolved against
  // NEXT_PUBLIC_SITE_URL when available; any off-site (Amazon/brand CDN)
  // URL is dropped rather than asserted in structured data.
  if (p.primary_image) {
    const img = String(p.primary_image);
    const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '');
    const isLocal = img.startsWith('/') || (!!site && img.startsWith(`${site}/`));
    if (isLocal) {
      schema.image = img.startsWith('/') && site ? `${site}${img}` : img;
    }
  }

  // Page URL (not the Amazon destination — that lives in the visible CTA).
  const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '');
  if (p.slug && site) schema.url = `${site}/product/${p.slug}`;

  // Deliberately absent: offers (price/priceCurrency/availability),
  // aggregateRating (ratingValue/reviewCount), Review — see module docblock.
  return schema;
}
