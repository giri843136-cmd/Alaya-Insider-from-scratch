/**
 * Bulk product import from CSV — parsing + validation (pure, no DB).
 *
 * Column spec (header row, case-insensitive; extra columns are ignored with a
 * warning, missing required columns are row errors):
 *
 *   name*            product name (required)
 *   category*        EXISTING category name (required) — P4 (owner amendment
 *                    2026-09-22): unknown categories are REFUSED, never
 *                    auto-created (a zero-product category rewrites the nav
 *                    tree and is a thin page)
 *   brand            EXISTING brand name — P4: unknown brands are REFUSED,
 *                    never auto-created (a page anchored on a name nobody
 *                    chose is a thin page under Amazon policy)
 *   short_description, why_we_recommend, best_for, buying_advice
 *   pros, cons, tags — pipe (|) separated lists
 *   primary_image    image path/URL — P4: a local path that does not exist
 *                    in public/, or an unverifiable external URL, produces
 *                    a per-row WARNING on the outcome
 *   india_asin       amazon.in ASIN (10 chars) — builds the amazon.in link
 *   us_asin          amazon.com ASIN (10 chars) — builds the amazon.com link
 *   current_price    P4: a non-numeric price is a ROW ERROR — refused rather
 *                    than imported as NULL
 *   currency, rating, review_count, status (draft|published)
 *   seo_title, seo_description
 *
 * Products are imported as drafts unless status=published. Every imported row
 * gets draft-safe defaults so nothing appears live before review.
 */

export const IMPORT_COLUMNS = [
  'name', 'category', 'brand', 'short_description', 'why_we_recommend',
  'best_for', 'pros', 'cons', 'tags', 'buying_advice', 'primary_image',
  'india_asin', 'us_asin', 'current_price', 'currency', 'rating',
  'review_count', 'status', 'seo_title', 'seo_description',
] as const;

const REQUIRED = ['name', 'category'] as const;

export const ASIN_RE = /^[A-Z0-9]{10}$/;

/**
 * The sample CSV generated for the admin picker — ONE source of truth with
 * the parser (this file), so the sample cannot drift from the import
 * contract. UNIT 1: the header is IMPORT_COLUMNS verbatim; the single
 * example row is VISIBLY FAKE and the importer REFUSES sample rows rather
 * than trusting a name.
 */
const SAMPLE_VALUES: Record<(typeof IMPORT_COLUMNS)[number], string> = {
  name: 'Sample Product — Delete Me',
  category: 'Sample Category',
  brand: 'Sample Brand',
  short_description: 'Sample short description — replace every cell before importing',
  why_we_recommend: 'Sample reason — replace every cell before importing',
  best_for: 'Sample best-for — replace every cell',
  pros: 'Sample pro|Sample pro two',
  cons: 'Sample con|Sample con two',
  tags: 'sample|never-import',
  buying_advice: 'Sample buying advice — replace every cell',
  primary_image: 'https://example.com/sample.jpg',
  india_asin: 'B0SAMPLE01',
  us_asin: 'B0SAMPLE02',
  current_price: '999',
  currency: 'INR',
  rating: '4.2',
  review_count: '17',
  status: 'draft',
  seo_title: 'Sample SEO title — never import this',
  seo_description: 'Sample SEO description — never import this',
};
export const SAMPLE_CSV: string =
  IMPORT_COLUMNS.join(',') + '\n' +
  IMPORT_COLUMNS.map((c) => SAMPLE_VALUES[c]).join(',') + '\n';


export interface ImportRow {
  line: number;
  name: string;
  category: string;
  brand: string;
  short_description: string;
  why_we_recommend: string;
  best_for: string;
  pros: string[];
  cons: string[];
  tags: string[];
  buying_advice: string;
  primary_image: string;
  india_asin: string | null;
  us_asin: string | null;
  current_price: number | null;
  currency: string | null; // UNIT 1: null when the column is absent — never an invented default
  rating: number | null;
  review_count: number | null;
  status: 'draft' | 'published';
  seo_title: string;
  seo_description: string;
  errors: string[];
  warnings: string[];
}

export interface ImportResult {
  rows: ImportRow[];
  unknownColumns: string[];
}

/** Minimal RFC-4180-ish line splitter that respects quoted fields. */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQ = false;
      } else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

function splitList(v: string): string[] {
  return v.split('|').map(s => s.trim()).filter(Boolean);
}

export function parseImportCsv(text: string): ImportResult {
  // UNIT 1: tolerate a UTF-8 BOM (Excel on Windows) — strip it before any
  // other processing so the first header cell never carries it.
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const unknownColumns: string[] = [];
  const rows: ImportRow[] = [];
  const seenSlugs: string[] = [];

  // Find the header (first non-empty line).
  let headerIdx = -1;
  let header: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim()) {
      header = splitCsvLine(lines[i]).map(h => h.trim().toLowerCase());
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1 || !header.length) {
    return { rows, unknownColumns };
  }

  const known = new Set(IMPORT_COLUMNS.map(c => c.toLowerCase()));
  for (const h of header) {
    if (!known.has(h)) unknownColumns.push(h);
  }
  const col = (row: string[], name: string): string => {
    const idx = header.indexOf(name);
    return idx >= 0 ? (row[idx] ?? '').trim() : '';
  };

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw) continue;
    const cells = splitCsvLine(raw);
    if (cells.length === 1 && cells[0] === '') continue;

    const name = col(cells, 'name');
    const category = col(cells, 'category');
    const errors: string[] = [];
    if (!name) errors.push('missing name');
    if (!category) errors.push('missing category');

    const indiaAsin = col(cells, 'india_asin').toUpperCase() || null;
    const usAsin = col(cells, 'us_asin').toUpperCase() || null;
    if (indiaAsin && !ASIN_RE.test(indiaAsin)) errors.push(`invalid india_asin "${indiaAsin}"`);
    if (usAsin && !ASIN_RE.test(usAsin)) errors.push(`invalid us_asin "${usAsin}"`);
    if (!indiaAsin && !usAsin) errors.push('needs india_asin and/or us_asin');

    const status = col(cells, 'status').toLowerCase();
    if (status && status !== 'draft' && status !== 'published') {
      errors.push(`invalid status "${status}"`);
    }
    const num = (v: string): number | null => {
      const n = parseFloat(v);
      return Number.isFinite(n) ? n : null;
    };
    const price = col(cells, 'current_price');
    const rating = col(cells, 'rating');
    const reviews = col(cells, 'review_count');
    const warnings: string[] = [];
    // P4 (owner ruling): refuse non-numeric prices rather than importing
    // NULL — the row the user wrote must not silently become a different
    // row on disk.
    if (price && num(price) === null) {
      errors.push(`current_price "${price}" is not a number — fix it or leave the cell empty`);
    }
    if (rating && num(rating) === null) warnings.push('rating not numeric');
    if (reviews && num(reviews) === null) warnings.push('review_count not numeric');

    // UNIT 1: unknown columns are a NAMED warning on every row that has
    // them — never an error, never a silent drop.
    for (const h of header) {
      if (!known.has(h)) warnings.push(`unknown column "${h}" — its value was not imported`);
    }

    // UNIT 1: the sample row the picker offers for download must NEVER
    // import — the importer refuses it rather than trusting a name.
    if (/^sample product/i.test(name) || /sample category/i.test(category)) {
      errors.push('SAMPLE ROW REFUSED — this is the downloadable example. Replace every cell with real product data.');
    }

    // UNIT 1: duplicate slugs within the file (slug is derived from name)
    // are reported on the row — the importer still imports them under the
    // catalogue-rename rule, but says so. Cross-catalogue collisions are
    // reported at insert time (uniqueSlug) where the real counter lives.
    const dupKey = name.toLowerCase();
    if (dupKey && seenSlugs.includes(dupKey)) {
      warnings.push(`duplicate within file: a previous row with the same name (slug "${dupKey}") appears earlier in this CSV`);
    } else if (dupKey) {
      seenSlugs.push(dupKey);
    }

    rows.push({
      line: i + 1,
      name,
      category,
      brand: col(cells, 'brand'),
      short_description: col(cells, 'short_description'),
      why_we_recommend: col(cells, 'why_we_recommend'),
      best_for: col(cells, 'best_for'),
      pros: splitList(col(cells, 'pros')),
      cons: splitList(col(cells, 'cons')),
      tags: splitList(col(cells, 'tags')),
      buying_advice: col(cells, 'buying_advice'),
      primary_image: col(cells, 'primary_image'),
      india_asin: indiaAsin,
      us_asin: usAsin,
      // UNIT 1: absent column means absent field — never an invented
      // default (the pre-fix importer silently chose a currency from the
      // ASIN; that was a value the user never wrote).
      current_price: price && num(price) !== null ? num(price) : null,
      currency: col(cells, 'currency') || null,
      rating: rating && num(rating) !== null ? num(rating) : null,
      review_count: reviews && num(reviews) !== null ? num(reviews) : null,
      status: status === 'published' ? 'published' : 'draft',
      seo_title: col(cells, 'seo_title'),
      seo_description: col(cells, 'seo_description'),
      errors,
      warnings,
    });
  }

  return { rows, unknownColumns };
}

/** amazon URLs with the store partner tag — same shape the site renders. */
export function amazonUrl(marketplace: 'in' | 'com', asin: string): string {
  const tag = marketplace === 'in' ? 'alayainsider-21' : 'alayainsider-20';
  return `https://www.amazon.${marketplace}/dp/${asin}?tag=${tag}`;
}
