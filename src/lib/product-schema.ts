/**
 * schema.org Product JSON-LD builder.
 *
 * TASK 3 (Amazon compliance) still governs everything EXCEPT one owner ruling:
 *
 *   - 2026-11-26 (agent-readiness audit): "mark products up with Offer schema
 *     including price and currency". An `Offer` is therefore emitted — but only
 *     from the catalogue's own `current_price`, and only when that value is a
 *     positive number. Nothing is fetched, estimated or defaulted, and
 *     `availability` stays absent because this catalogue tracks no stock.
 *     A product with no price emits no `offers` at all, which is every product
 *     in the catalogue today.
 *   - Everything else is unchanged: no `aggregateRating`, no `Review`, no
 *     live-price fields, and images stay local. Rating/review inputs remain
 *     accepted-and-ignored on purpose.
 */

import { stripProductDescriptionClaims, hasArticleTestBasis, hasComparativeBasis, descriptionOpinionBasis } from '@/lib/seo';
import { SITE_URL } from '@/lib/structured-data';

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
  //
  // The image origin falls back to the app's canonical SITE_URL (the same
  // default sitemap.ts, canonicalMeta and ogMeta already use) so a storefront
  // that never set NEXT_PUBLIC_SITE_URL cannot ship a RELATIVE schema.org
  // image — a path Google cannot attribute to any host, which silently costs
  // the image in rich results. `url` below stays env-gated on purpose: the
  // product page's canonical tag already carries it, and the pinned contract
  // in product-schema.test.ts is that a schema built without a configured
  // origin omits `url`.
  if (p.primary_image) {
    const raw = String(p.primary_image).trim();
    const site = (process.env.NEXT_PUBLIC_SITE_URL || SITE_URL).replace(/\/+$/, '');
    // Root-relative ONLY — and `//host/path` is NOT root-relative, it is a
    // protocol-relative URL pointing at somebody else's server. The old
    // predicate `startsWith('/')` accepted it, so an off-site image could be
    // emitted verbatim (or, after origin resolution, prefixed into a URL that
    // resolves nowhere). Neither belongs in structured data.
    const isRootRelative = raw.startsWith('/') && !raw.startsWith('//');
    const isOnSite = raw.startsWith('http://') || raw.startsWith('https://')
      ? raw.startsWith(`${site}/`)
      : false;
    if (isRootRelative) {
      schema.image = `${site}${raw}`;
    } else if (isOnSite) {
      schema.image = raw;
    }
  }

  // Page URL (not the Amazon destination — that lives in the visible CTA).
  const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '');
  if (p.slug && site) schema.url = `${site}/product/${p.slug}`;

  // Offer — owner request 2026-11-26 ("mark products up with Offer schema
  // including price and currency").
  //
  // The rule that has not moved: NOTHING IS INVENTED. An Offer is emitted only
  // when the catalogue itself carries a positive price for this product; the
  // number is the stored price, in the stored currency, for the product's own
  // page. No price is fetched, derived, rounded up from a range, or defaulted,
  // and `availability` is still absent because the catalogue does not track
  // stock. A product with no price emits no offers at all — which is every
  // product today.
  const stored = Number(p.current_price);
  const price = Number.isFinite(stored) && stored > 0 ? stored : null;
  if (price !== null && p.slug) {
    schema.offers = {
      '@type': 'Offer',
      url: `${site || SITE_URL}/product/${p.slug}`,
      price: price.toFixed(2),
      priceCurrency: String(p.currency || 'USD').toUpperCase(),
    };
  }

  // Still deliberately absent: aggregateRating (ratingValue/reviewCount) and
  // Review — no verified review source exists.
  return schema;
}
