/**
 * Product JSON-LD for an affiliate publisher. Stored prices are not an
 * approved, current public price feed and are not displayed on these pages.
 * Do not assert an Offer, availability or reviews until supported, matching
 * information is visible to visitors and sourced reliably.
 */

import { stripProductDescriptionClaims, hasArticleTestBasis, hasComparativeBasis, descriptionOpinionBasis } from '@/lib/seo';
import { isPermittedSupplierImageLink, LINKED_IMAGE_SOURCE } from './linked-supplier-images';
import { mpIdFromSlug, mpIdFromUrl } from './mp-id';
import { SITE_URL } from '@/lib/structured-data';

export interface SchemaProductInput {
  name?: string;
  short_description?: string;
  brand_name?: string;
  primary_image?: string;
  image_source?: string;
  slug?: string;
  global_market_scope?:string;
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
  if(p.global_market_scope==='us_only')schema.description=[schema.description,'This merchant serves United States shoppers only.'].filter(Boolean).join(' ');
  if (p.brand_name) schema.brand = { '@type': 'Brand', name: jsonLdSafeText(p.brand_name) };

  // Local assets or an explicitly permissioned supplier image whose
  // marketplace identifier matches this exact listing.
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
    } else if (isOnSite || (p.image_source === LINKED_IMAGE_SOURCE &&
      raw.startsWith('https://img.tatacliq.com/') && isPermittedSupplierImageLink(raw) &&
      mpIdFromSlug(p.slug || '') && mpIdFromSlug(p.slug || '') === mpIdFromUrl(raw))) {
      schema.image = raw;
    }
  }

  // Page URL (not the Amazon destination — that lives in the visible CTA).
  const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '');
  if (p.slug && site) schema.url = `${site}/product/${p.slug}`;

  // No current, visible, verified offer or review is available here. Stored
  // catalogue numbers can be stale and this page is not the seller's checkout.

  return schema;
}
