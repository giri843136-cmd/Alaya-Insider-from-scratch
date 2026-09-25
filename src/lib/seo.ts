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
    '\\btested\\b',
    '\\breview\\b',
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
