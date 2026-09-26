/**
 * TASK 7 (owner queue, landed 2026-09-23): canonical + meta.
 *
 * THE DEFECT: no public page emitted <link rel="canonical"> — the archive guard's
 * own thin-content regime marks thin subcategories noindex, but nothing anywhere
 * declared the single indexable URL for a page, so query-sorted and filtered
 * variants (/products?search=…, ?sort=…) are all equally canonical to a crawler.
 *
 * THE RULE (single source): every INDEXABLE public page self-canonicalizes to its
 * path-only form. Query strings are never canonical — /products?search=Aesop
 * canonicalizes to /products; /category/beauty/skincare canonicalizes to itself.
 *
 * Same base-URL rule as src/app/sitemap.ts:
 *   NEXT_PUBLIC_SITE_URL || 'https://alayainsider.com'
 */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://alayainsider.com';

/**
 * Build the canonical URL for a path. Self-canonical rule:
 * path-only, no query, no fragment, no trailing slash beyond root.
 */
export function canonicalFor(path: string): string {
  const clean = path.split('?')[0].split('#')[0];
  const noTrailing = clean.length > 1 ? clean.replace(/\/+$/, '') : clean;
  return `${SITE_URL}${noTrailing === '' ? '/' : noTrailing}`;
}

/**
 * Metadata fragment: spread into a page's metadata/generateMetadata return.
 * Emits alternates.canonical (renders <link rel="canonical"> in the head).
 */
export function canonicalMeta(path: string) {
  return { alternates: { canonical: canonicalFor(path) } };
}

// ── TASK 8: openGraph ────────────────────────────────────────────────────────

/** The ONLY site-default og image path. Emits nothing until the file exists. */
export const SITE_OG_IMAGE_PATH = 'images/og-default.jpg';

/**
 * Site-default og image — ABSOLUTE (og:image should be absolute for crawlers),
 * or undefined while the owner has not dropped the file. Never a 404.
 */
export function siteDefaultOgImage(): string | undefined {
  try {
    if (require('fs').existsSync(require('path').join(process.cwd(), 'public', SITE_OG_IMAGE_PATH))) {
      return `${SITE_URL}/${SITE_OG_IMAGE_PATH}`;
    }
  } catch { /* fs unavailable — treat as absent */ }
  return undefined;
}

/** og:image entries must be absolute. Relative site paths are absolutized. */
function absOgImage(src: string | undefined | null): { url: string } | undefined {
  if (!src) return undefined;
  const url = src.startsWith('http') ? src : `${SITE_URL}${src.startsWith('/') ? '' : '/'}${src}`;
  return { url };
}

/**
 * Per-page openGraph fragment. Mirrors the PAGE (title/description/url) and
 * attaches ONLY images the row actually carries — og:image follows the data,
 * never invention; a row with no image gets no og:image (recorded MISSING by
 * class in FINDINGS-BATCH2.md). Index pages pass no rowImage and inherit the
 * site default IFF the owner has supplied the file.
 */
export function ogMeta(opts: {
  path: string;
  title?: string;
  description?: string | null;
  type?: 'website' | 'article';
  rowImage?: string | null;
  /**
   * INDEX pages ONLY (opt-in, owner ruling "og:image follows the data,
   * never invention"): allows the site-default share image as the fallback
   * when the page carries no row image. Detail pages must NOT set this —
   * an imageless row (brand without logo, article without featured_image)
   * shares imageless; the default is never invented for a row.
   */
  allowSiteDefault?: boolean;
}) {
  const images: { url: string }[] = [];
  const row = absOgImage(opts.rowImage);
  if (row) images.push(row);
  else if (opts.allowSiteDefault) {
    const site = siteDefaultOgImage();
    if (site) images.push({ url: site });
  }
  return {
    openGraph: {
      title: opts.title,
      description: opts.description || undefined,
      url: canonicalFor(opts.path),
      type: opts.type || 'website',
      ...(images.length ? { images } : {}),
    },
  };
}

// ── TASK 15: title-claim policy ─────────────────────────────────────

/**
 * Judgment-claim basis: does the ROW carry the opinion fields that make a
 * superlative/preference claim ("Worth It?", "Best X", "Buy-It-For-Life")
 * defensible? Schema-audited: products have why_we_recommend / buying_advice /
 * pros / cons / best_for — JSON-in-TEXT columns must be parsed before judging.
 */
export function hasJudgmentBasis(row: {
  why_we_recommend?: string | null;
  buying_advice?: string | null;
  pros?: string | null;
  cons?: string | null;
  best_for?: string | null;
}): boolean {
  const text = (v?: string | null) => (typeof v === 'string' ? v.trim().length > 0 : false);
  if (text(row.why_we_recommend) || text(row.buying_advice) || text(row.best_for)) return true;
  const arr = (v?: string | null): any[] => {
    if (typeof v !== 'string' || !v.trim()) return [];
    try { const p = JSON.parse(v); return Array.isArray(p) ? p : []; } catch { return []; }
  };
  return arr(row.pros).length >= 2 && arr(row.cons).length >= 1;
}

/**
 * Experiential claims: stripped from GENERATED titles unconditionally — the
 * schema has NO testing/methodology/reviewer fields, so no row can support them
 * today (TASK 15 content plan is the path; until schema+data exist, the app
 * never emits them).
 */
const EXPERIENTIAL_RE = new RegExp(
  [
    'honest\\s+review',
    'honest\\s+verdict',
    'our\\s+verdict',
    'we\\s+recommend',
    'our\\s+recommendation',
    'we\\s+tested',
    'after\\s+\\d+\\s*(days?|weeks?|months?|years?)\\s+(of\\s+)?testing',
    // UNIT P: the noun form and duration phrases — "a three-month test",
    // "six week trial", "3 months of testing" are the same experiential
    // claim class as "tested". One shared pattern list, both surfaces.
    '\\btest(?:s|ed|ing)?\\b',
    '(?:two|three|four|five|six|seven|eight|nine|ten|\\d+)[\\s-]*(?:weeks?|months?|years?)[\\s-]*(?:long[\\s-]*)?(?:of[\\s-]+)?(?:test|trial|review|use)',
    '\\breview\\b',
    // UNIT R (owner-ruled, 2026-09-26): the two remaining prod meta-description
    // shapes — "Our honest take on whether ... is worth the price" and
    // "See our honest recommendation ...". Same honest-experience claim class,
    // so they join the SHARED list (the P2 precedent: patterns are extended,
    // never duplicated per-surface).
    'honest\\s+take',
    'our\\s+honest\\s+recommendation',
  ].join('|'),
  'i',
);

/** Judgment claims: stripped ONLY when the row lacks opinion basis. */
const JUDGMENT_RE = /(worth\s+it\??|buy-it-for-life|\bbest\b|\bultimate\b|top\s+pick|editor'?s\s+choice)/i;

/** Split an emitted title into segments on the em-dash/pipe separators. */
function segments(title: string): string[] {
  return title.split(/\s*[|—–]\s*/).filter((s) => s.trim().length > 0);
}

/** Reassemble segments with the separators that survive. */
function joinSegments(parts: string[]): string {
  const cleaned = parts.map((p) => p.trim()).filter(Boolean);
  if (cleaned.length === 0) return '';
  let out = cleaned[0];
  for (let i = 1; i < cleaned.length; i++) {
    // The SITE segment is joined with a pipe (site suffix); content segments with an em-dash.
    const curIsSite = /alaya\s+insider$/i.test(cleaned[i]);
    out += curIsSite ? ` | ${cleaned[i]}` : ` — ${cleaned[i]}`;
  }
  return out;
}

/**
 * TASK 15: strip review-claims a row cannot support from a GENERATED title.
 * Never reorders or invents copy — only removes unsupported segments/phrases
 * and cleans the leftover separators. Returns what was stripped so callers
 * (and the guard) can assert the strip actually happened.
 */
export function stripTitleClaims(
  title: string,
  opts: { judgmentBasis: boolean },
): { title: string; stripped: string[] } {
  const stripped: string[] = [];
  let parts = segments(title);
  const isSiteSegment = (s: string) => /alaya\s+insider/i.test(s);

  parts = parts.filter((seg) => {
    if (EXPERIENTIAL_RE.test(seg) && !isSiteSegment(seg)) {
      // Experiential claims are never emittable: drop the whole segment if it
      // is ONLY the claim, else excise the phrase inside the segment.
      const onlyClaim = seg.replace(EXPERIENTIAL_RE, '').replace(/[^\w&'.!? ]/g, '').trim().length === 0;
      stripped.push(seg);
      if (onlyClaim) return false;
      const inner = seg.replace(EXPERIENTIAL_RE, '').replace(/\s{2,}/g, ' ').trim();
      return inner.replace(/[^\w&'.!? ]/g, '').trim().length > 0;
      // NOTE: when the segment survives with the phrase excised, the caller
      // re-splits below to normalise separators.
    }
    return true;
  }).map((seg) => {
    if (EXPERIENTIAL_RE.test(seg) && !isSiteSegment(seg)) {
      const inner = seg.replace(EXPERIENTIAL_RE, '').replace(/\s{2,}/g, ' ').trim();
      return inner || seg;
    }
    return seg;
  });

  if (!opts.judgmentBasis) {
    parts = parts.map((seg) => {
      if (isSiteSegment(seg)) return seg;
      if (JUDGMENT_RE.test(seg)) {
        const inner = seg
          .replace(JUDGMENT_RE, '')
          .replace(/\s*[-–—:]\s*/g, ' ')
          .replace(/\s{2,}/g, ' ')
          .trim();
        stripped.push(seg);
        // Only-claim segments ("Worth It?") vanish; "Best X" degrades to "X".
        return inner.replace(/[^\w&' ]/g, '').trim().length > 0 ? inner : '';
      }
      return seg;
    }).filter((seg) => seg.length > 0);
    // Re-split and re-join: excision can leave stray inner separators.
    parts = joinSegments(parts).split(/\s*[|—–]\s*/).filter(Boolean);
  }

  return { title: joinSegments(parts), stripped };
}

/* ==========================================================================
 * UNIT P (owner ruling 2026-09-26): claim governance extends to ARTICLES.
 * REUSE, not a second implementation: the claim PATTERNS below are the
 * product sanitiser's own EXPERIENTIAL_RE / JUDGMENT_RE — one set of claim
 * definitions, now two surfaces. The title shape is identical (a title is a
 * title), so article titles compose stripTitleClaims with an
 * article-basis decision. The EXCERPT is plain prose (not separator-
 * segmented), so it gets a dedicated sentence-level stripper over the SAME
 * regexes — that shape difference is the ONLY reason a second entry point
 * exists; the patterns are not duplicated.
 * ========================================================================== */

/** The article-side basis decision: the five test fields, all non-empty. */
export function hasArticleTestBasis(row: {
  test_period?: string | null;
  test_method?: string | null;
  reviewer_name?: string | null;
  reviewer_date?: string | null;
  verdict?: string | null;
}): boolean {
  return [row.test_period, row.test_method, row.reviewer_name, row.reviewer_date, row.verdict]
    .every((v) => typeof v === 'string' && v.trim().length > 0);
}

/**
 * The ONE display-side gate for an article row's emitted title/excerpt —
 * used by the detail page (h1, breadcrumb, JSON-LD), the journal index
 * cards and the related-article cards, so EVERY emission of the title
 * passes through the same decision ("a claim with no basis is not
 * emitted" — UNIT P2). Experiential scope per P2a; nothing invented.
 */
export function safeArticleDisplay(row: { title?: string; excerpt?: string } & Parameters<typeof hasArticleTestBasis>[0]): { title: string; excerpt: string } {
  const basis = hasArticleTestBasis(row);
  const rawTitle = row.title || '';
  const rawExcerpt = row.excerpt || '';
  return basis
    ? { title: rawTitle, excerpt: rawExcerpt }
    : { title: stripArticleTitleClaims(rawTitle).title, excerpt: stripExcerptClaims(rawExcerpt).excerpt };
}

/**
 * Does the article title carry an EXPERIENTIAL claim? (The gate class per
 * UNIT P2a — judgment claims in article titles are the owner's separate P3
 * ruling, not gated here.)
 */
export function articleTitleHasClaim(title: string): boolean {
  const isSite = (s: string) => /alaya\s+insider/i.test(s);
  return segments(title).some((seg) => !isSite(seg) && EXPERIENTIAL_RE.test(seg));
}

/**
 * Strip unsupported claims from an article title (reuses the product
 * sanitiser). SCOPE (P2a): EXPERIENTIAL claims only — stripTitleClaims
 * always strips those; judgmentBasis: TRUE keeps judgment claims ("Best")
 * in article titles untouched, because extending governance to that class
 * is the owner's separate P3 ruling, still pending.
 */
export function stripArticleTitleClaims(title: string): { title: string; stripped: string[] } {
  const { title: strippedTitle, stripped } = stripTitleClaims(title, { judgmentBasis: true });
  // Claim excision can leave a leading label colon ("Honest Review: X" ->
  // ": X") when the claim opens the title with no separator before it —
  // clean the residue without touching anything else.
  const cleaned = stripped.length > 0 ? strippedTitle.replace(/^[\s:–—-]+/, '').trim() : strippedTitle;
  return { title: cleaned, stripped };
}

/**
 * Sentence-level claim stripper for article EXCERPTS (prose, not segments).
 * SCOPE (P2a): EXPERIENTIAL sentences only — a sentence carrying a test/
 * review/duration claim with no basis is REMOVED WHOLE (partial excision in
 * prose leaves mangled fragments, and "removal only" is the policy).
 * Judgment wording is the owner's separate P3 ruling and is untouched.
 * Nothing is invented.
 */
export function stripExcerptClaims(excerpt: string): { excerpt: string; stripped: string[] } {
  const stripped: string[] = [];
  if (!excerpt) return { excerpt, stripped };
  const sentences = excerpt.split(/(?<=[.!?])\s+/);
  const kept = sentences.filter((s) => {
    if (!EXPERIENTIAL_RE.test(s)) return true;
    stripped.push(s);
    return false;
  });
  return { excerpt: kept.join(' ').trim(), stripped };
}

/* ==========================================================================
 * UNIT R (owner ruling 2026-09-26): claim governance extends to PRODUCT
 * DESCRIPTIONS — the P4 gap, now ruled. REUSE, not a second implementation:
 * the SAME EXPERIENTIAL_RE / JUDGMENT_RE patterns and the SAME five-field
 * basis decision (hasArticleTestBasis, aliased hasProductTestBasis) as the
 * TASK 15 title gate and the UNIT P2 article gate. A product description is
 * plain prose (not separator-segmented), so it gets the sentence-level
 * stripper shape — the same shape stripExcerptClaims already uses. One set
 * of claim definitions, three surfaces (titles, article excerpts, product
 * descriptions).
 *
 * EMISSION MAP (grep-verified 2026-09-26): the /product/[slug] page emits
 * the short description as meta description + og:description, as the visible
 * <p> under the h1, routes why_we_recommend into the visible "Why We
 * Recommend It" block, and buildProductSchema emits it as the JSON-LD
 * description. ProductCard and every rail render NO short_description
 * (grep: empty) — the public /api/* JSON carries the raw field but JSON APIs
 * are not rendered copy.
 * ========================================================================== */

/**
 * The product-side basis decision IS the article one (the five test fields,
 * all non-empty) — an alias so call sites read correctly without a second
 * implementation drifting apart.
 */
export const hasProductTestBasis = hasArticleTestBasis;

/**
 * R — FIRST-PERSON claims ("we have tested", "we recommend") belong to the
 * strictest tier: they assert the ROW's own experience, so they require
 * test_period + test_method + reviewer_name + reviewer_date — a verdict
 * alone never satisfies the first-person tier (the ruling's core; the
 * article gate's five-field bar stays stricter still for article rows).
 * Checked over every gated description field.
 */
const FIRST_PERSON_RE = /\bwe\s+(?:have\s+)?(?:tested|tried|used|recommend)\b/i;

const PRODUCT_FIRST_PERSON_FIELDS: Array<[string, string]> = [
  ['short_description', 'description'],
  ['seo_description', 'meta description'],
  ['why_we_recommend', 'Why We Recommend It'],
  ['buying_advice', 'buying advice'],
];

export function assertProductFirstPerson(row: {
  short_description?: string | null;
  seo_description?: string | null;
  why_we_recommend?: string | null;
  buying_advice?: string | null;
  test_period?: string | null;
  test_method?: string | null;
  reviewer_name?: string | null;
  reviewer_date?: string | null;
}): { ok: boolean; error?: string } {
  for (const [col, label] of PRODUCT_FIRST_PERSON_FIELDS) {
    const v = String((row as any)[col] || '');
    if (v && FIRST_PERSON_RE.test(v)) {
      const missing = (
        [
          ['test_period', 'test_period'],
          ['test_method', 'test_method'],
          ['reviewer_name', 'reviewer_name'],
          ['reviewer_date', 'reviewer_date'],
        ] as Array<[string, string]>
      )
        .filter(([c]) => !String((row as any)[c] || '').trim())
        .map(([, l]) => l);
      if (missing.length > 0) {
        return {
          ok: false,
          error:
            `The ${label} speaks in the first person ("we have tested") — that claim needs a recorded test basis before it can be published. ` +
            `Fill: ${missing.join(', ')}. A verdict alone does not evidence a first-person claim (UNIT R3). ` +
            `Or remove the first-person wording from the ${label}.`,
        };
      }
    }
  }
  return { ok: true };
}

/**
 * R — sentence-level claim stripper for PRODUCT DESCRIPTIONS (prose, the
 * same shape as stripExcerptClaims, over the SAME regexes). An EXPERIENTIAL
 * sentence with no basis is removed WHOLE (phrase-excision in prose leaves
 * mangled fragments — measured at UNIT P2). Judgment wording ("the best",
 * "worth the price") is gated on the row's opinion basis
 * (hasJudgmentBasis: why_we_recommend / buying_advice / best_for /
 * pros+cons) — the two-tier composition of TASK 15, applied per sentence.
 * Nothing is invented; an emptied description means the caller renders
 * NOTHING (the unspecified state, exactly as the article path does).
 */
export function stripProductDescriptionClaims(
  description: string,
  opts: { judgmentBasis?: boolean } = {},
): { description: string; stripped: string[] } {
  const stripped: string[] = [];
  if (!description) return { description, stripped };
  const judgmentBasis = opts.judgmentBasis ?? false;
  const sentences = description.split(/(?<=[.!?])\s+/);
  const kept = sentences.filter((s) => {
    if (EXPERIENTIAL_RE.test(s)) {
      stripped.push(s);
      return false;
    }
    if (!judgmentBasis && JUDGMENT_RE.test(s)) {
      stripped.push(s);
      return false;
    }
    return true;
  });
  return { description: kept.join(' ').trim(), stripped };
}

/**
 * R — the ONE display-side gate for a product row's emitted description
 * fields (meta description + og:description, the visible short description,
 * the why_we_recommend block, and — via buildProductSchema — the JSON-LD
 * description). Two tiers: experiential claims always stripped; judgment
 * claims stripped only when the row lacks opinion basis. Used by the
 * product page; buildProductSchema applies the same stripper so the JSON-LD
 * cannot re-emit what the page removed.
 */
export function safeProductDescription(row: {
  short_description?: string | null;
  seo_description?: string | null;
  why_we_recommend?: string | null;
}): { description: string; metaDescription: string; whyWeRecommend: string } {
  const judgmentBasis = hasJudgmentBasis(row as any);
  const description = stripProductDescriptionClaims(String(row.short_description || ''), { judgmentBasis }).description;
  // The page's meta/og source is seo_description || short_description — gate
  // the COMPOSED string the page would actually emit (R: every emitted
  // string, including the fallback composition itself).
  const metaSource = String(row.seo_description || '') || String(row.short_description || '');
  const metaDescription = stripProductDescriptionClaims(metaSource, { judgmentBasis }).description;
  const whyWeRecommend = stripProductDescriptionClaims(String(row.why_we_recommend || ''), { judgmentBasis }).description;
  return { description, metaDescription, whyWeRecommend };
}

/**
 * R — PUBLISH-TIME gate (primary control, the P2c shape for products):
 * a claim-bearing description (short_description or seo_description) with an
 * empty five-field basis REFUSES publication naming the missing basis
 * fields. Returns { ok: true } when no claim exists OR the basis is filled.
 * The first-person tier is asserted separately (assertProductFirstPerson);
 * product-publish routes run BOTH.
 */
export function validateProductClaims(row: {
  name?: string;
  short_description?: string | null;
  seo_description?: string | null;
  why_we_recommend?: string | null;
  buying_advice?: string | null;
  pros?: string | null;
  cons?: string | null;
  best_for?: string | null;
  test_period?: string | null;
  test_method?: string | null;
  reviewer_name?: string | null;
  reviewer_date?: string | null;
  verdict?: string | null;
}): { ok: boolean; error?: string } {
  const judgmentBasis = hasJudgmentBasis(row as any);
  const desc = String(row.short_description || '');
  const seoDesc = String(row.seo_description || '');
  const hasClaim =
    (desc ? stripProductDescriptionClaims(desc, { judgmentBasis }).stripped.length > 0 : false) ||
    (seoDesc ? stripProductDescriptionClaims(seoDesc, { judgmentBasis }).stripped.length > 0 : false);
  if (!hasClaim) return { ok: true };
  if (hasArticleTestBasis(row)) return { ok: true };
  const basisLabels: Array<[string, string]> = [
    ['test_period', 'test_period'],
    ['test_method', 'test_method'],
    ['reviewer_name', 'reviewer_name'],
    ['reviewer_date', 'reviewer_date'],
    ['verdict', 'verdict'],
  ];
  const missing = basisLabels.filter(([col]) => !String((row as any)[col] || '').trim()).map(([, label]) => label);
  const fieldName = desc ? 'short_description (and the meta description)' : 'seo_description';
  return {
    ok: false,
    error:
      `The ${fieldName} makes an experience claim ("${(desc || seoDesc).slice(0, 80)}") but the product has no testing basis — fill the five review-basis fields before publishing: ${missing.join(', ')}. ` +
      `Or remove the claim from the description. The claim is not published without a basis (UNIT R).`,
  };
}

/**
 * P2c — PUBLISH-TIME gate (primary control; the P9 publish-gate shape):
 * an article whose title or excerpt carries a claim the row cannot support
 * is refused publication, naming the missing basis field. Drafts pass
 * freely. Returns { ok: true } when no claim exists OR the basis is filled.
 */
export function validateArticleClaims(row: {
  title?: string;
  excerpt?: string;
  test_period?: string | null;
  test_method?: string | null;
  reviewer_name?: string | null;
  reviewer_date?: string | null;
  verdict?: string | null;
}): { ok: boolean; error?: string } {
  const hasClaim =
    (row.title ? articleTitleHasClaim(row.title) : false) ||
    (row.excerpt ? EXPERIENTIAL_RE.test(row.excerpt) : false);
  if (!hasClaim) return { ok: true };
  if (hasArticleTestBasis(row)) return { ok: true };
  const basisLabels: Array<[string, string]> = [
    ['test_period', 'test period'],
    ['test_method', 'test method'],
    ['reviewer_name', 'reviewer name'],
    ['reviewer_date', 'reviewer date'],
    ['verdict', 'verdict'],
  ];
  const missing = basisLabels.filter(([col]) => !String((row as any)[col] || '').trim()).map(([col]) => col);
  return {
    ok: false,
    error:
      `This article makes an experience claim ("${(row.title || row.excerpt || '').slice(0, 80)}") but has no testing basis — fill the five review-basis fields before publishing: ${missing.join(', ')}. ` +
      `Or remove the claim from the title/excerpt. The claim is not published without a basis (UNIT P2).`,
  };
}
