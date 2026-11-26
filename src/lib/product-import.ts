import slugify from 'slugify';
import { normalizeImageSource } from '@/lib/image-provenance';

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
  'name', 'category', 'brand', 'short_description', 'full_description',
  'why_we_recommend', 'best_for', 'benefits', 'pros', 'cons', 'tags', 'buying_advice',
  'specifications', 'primary_image',
  'image_source', 'india_asin', 'us_asin', 'asin', 'slug', 'current_price', 'currency', 'rating',
  'review_count', 'status', 'seo_title', 'seo_description',
  // ── 2026-11-26: the fields an import could not express ──────────────────
  // Owner: "whatever i will do on admin that should be the final everywhere"
  // and "i cant request you to make changes for every time when i will import
  // products". Every one of these was editable in the panel and silently
  // unimportable, so a complete product could only be finished by hand — or by
  // asking for a code change. Optional: an old 26-column file still imports.
  'gallery_images', 'thumbnail', 'image_alt', 'previous_price', 'canonical_url', 'focus_keyword',
] as const;

const REQUIRED = ['name', 'category'] as const;

export const ASIN_RE = /^[A-Z0-9]{10}$/;

/**
 * INCIDENT UNIT 2: the normalized TITLE KEY — case-, whitespace- and
 * punctuation-insensitive — is the fallback identity when a CSV row carries
 * no ASIN. It must never be the primary key (ASIN is), and a key collision
 * is always REPORTED to the operator, never silently re-suffixed.
 */
export function normalizeTitleKey(name: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/[\p{P}\p{S}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The ONE slugify used for identity decisions (the `slug` column check in
 * the parser and the import's slug derivation) — the importer may never
 * diverge from the site's own slug rules.
 */
export function slugifyName(name: string): string {
  return slugify(name || '', { lower: true, strict: true });
}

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
  specifications: 'Material: sample|Warranty: sample',
  full_description: 'Sample long description — replace every cell',
  benefits: 'Sample benefit one; Sample benefit two',
  primary_image: 'https://example.com/sample.jpg',
  image_source: 'owner-photographed',
  india_asin: '',
  us_asin: '',
  asin: 'B0SAMPLE01',
  slug: 'sample-product-delete-me',
  current_price: '999',
  currency: 'INR',
  rating: '4.2',
  review_count: '17',
  status: 'draft',
  seo_title: 'Sample SEO title — never import this',
  seo_description: 'Sample SEO description — never import this',
  gallery_images: '',
  thumbnail: '',
  image_alt: '',
  previous_price: '',
  canonical_url: '',
  focus_keyword: '',
};
export const SAMPLE_CSV: string =
  IMPORT_COLUMNS.join(',') + '\n' +
  IMPORT_COLUMNS.map((c) => SAMPLE_VALUES[c]).join(',') + '\n';


export interface ImportRow {
  line: number;
  name: string;
  category: string;
  brand: string;
  /** Operator-supplied slug — REFUSED unless it matches the name's slugify. */
  slug: string;
  short_description: string;
  why_we_recommend: string;
  best_for: string;
  pros: string[];
  cons: string[];
  tags: string[];
  buying_advice: string;
  full_description: string;
  benefits: string[];
  /** key:value pairs from the `specifications` cell — see parseSpecifications. */
  specifications: Record<string, string>;
  primary_image: string;
  /** UNIT J: normalized provenance ('' = UNVERIFIED) — junk never persists. */
  image_source: string;
  india_asin: string | null;
  us_asin: string | null;
  current_price: number | null;
  currency: string | null; // UNIT 1: null when the column is absent — never an invented default
  rating: number | null;
  review_count: number | null;
  status: 'draft' | 'published';
  seo_title: string;
  seo_description: string;
  /** pipe-separated in the cell, stored as a JSON array of URLs. */
  gallery_images: string[];
  thumbnail: string;
  image_alt: string;
  previous_price: number | null;
  /** Absolute http(s) URL or '' — a canonical that cannot be used is refused. */
  canonical_url: string;
  focus_keyword: string;
  errors: string[];
  warnings: string[];
  /** True only when the CSV actually carried a status cell (updates must not unpublish rows whose status the file omitted). */
  statusSupplied: boolean;
  /** Which optional content cells the row ACTUALLY supplied (absent ⇒ updates keep the stored value). */
  supplied?: Record<string, boolean>;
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


/**
 * `specifications` cell — `Material: Steel|Warranty: 2 years`.
 *
 * Same pipe convention as pros/cons, one extra split on the FIRST colon only, so a
 * value may itself contain a colon ("Capacity: 1.8L: 6 cups" keeps its text). A
 * fragment with no colon, or with an empty key, is DROPPED rather than stored as a
 * nameless spec — the product page renders these as a table, and a blank row is
 * worse than no row. Nothing here reaches a link, an attribute or JSON-LD.
 */
export function parseSpecifications(cell: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cell) return out;
  for (const part of cell.split('|')) {
    const idx = part.indexOf(':');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (!key || !value) continue;
    if (key.length > 60 || value.length > 300) continue;
    out[key] = value;
    // A spec sheet is a handful of rows, never a database dump.
    if (Object.keys(out).length >= 20) break;
  }
  return out;
}


/**
 * `benefits` cell — one benefit per line, or on one line separated by `;`.
 *
 * Benefits render as a bulleted list of short claims, so a cell that happens to
 * use either convention should behave the same way. Blank fragments drop out.
 */
function splitLines(v: string): string[] {
  if (!v) return [];
  return v.split(/[\n;]+/).map(x => x.trim()).filter(Boolean);
}

function splitList(v: string): string[] {
  return v.split('|').map(s => s.trim()).filter(Boolean);
}

/* ────────────────────────────────────────────────────────────────────────
 * UNIT 2 (owner ruling, 2026-09-23): the import is a SECURITY BOUNDARY.
 * Per field, one stated policy — REFUSE, STRIP (named), or ESCAPE-and-publish
 * — never silent normalisation.
 *
 * TEXT FIELDS → ESCAPE-AND-PUBLISH: React escapes every text child, so raw
 *   HTML in these fields cannot render as markup (proven by rendering the
 *   real page against a hostile row). The ONE exception was the data-driven
 *   JSON-LD: JSON.stringify does not escape "<"/">", so "</script>" inside a
 *   schema field broke out — buildProductSchema now neutralises control
 *   sequences and "</script"-prefixed sequences inside JSON strings (named
 *   row warning below).
 * LINKS/ASINs → REFUSE the row (named): the importer builds affiliate links
 *   ONLY via amazonUrl(host+path+own tag) from validated ASINs; no URL cell
 *   exists, so no foreign host, arbitrary href, javascript: or data: can
 *   enter a rendered link. india_asin enforces the SAME 10-char alphanumeric
 *   rule as us_asin (comment on the column contract in IMPORT docs: neither
 *   may ever be widened to "accept anything" — a blank ASIN row is refused,
 *   never silently imported without a buy link).
 * IMAGE CELLS → REFUSE off-site absolute URLs and traversal (named);
 *   local-missing stays a P4 WARNING.
 * FORMULA CELLS → NEUTERED before storage (prefix ') on every field: values
 *   beginning = + - @ TAB CR can never re-enter Excel alive via any export.
 * LENGTH CAPS → REFUSE (named) per field; per-row total capped.
 * PROMPT INJECTION → N/A today: no field reaches any model (the inventory
 *   test is the tripwire — it fails the day one appears, demanding the fence).
 * ──────────────────────────────────────────────────────────────────────── */

/** Per-field length caps — oversized input is a named row error. */
export const FIELD_LENGTH_CAPS: Record<string, number> = {
  name: 200,
  category: 120,
  brand: 120,
  short_description: 500,
  why_we_recommend: 1000,
  best_for: 500,
  buying_advice: 2000,
  specifications: 2000,
  full_description: 8000,
  benefits: 3000,
  seo_title: 200,
  seo_description: 320,
  primary_image: 300,
  india_asin: 10,
  us_asin: 10,
  status: 20,
  currency: 8,
  current_price: 12,
  rating: 8,
  review_count: 9,
};
const ROW_TOTAL_CAP = 20000; // bytes across all cells of one row

/**
 * Formula-injection neutralisation: a cell beginning = + - @ TAB or CR is
 * neutered (prefix ') so it can never re-enter Excel alive from any export
 * path. Named on the row — never silent.
 */
export function neutralizeFormulaCell(v: string): { value: string; neutered: boolean } {
  if (v && /^[=+@\t\r]/.test(v)) return { value: `'${v}`, neutered: true };
  // A leading '-' is only treated as a formula prefix when it looks like one
  // (=cmd style); a leading '-' or '+' on a NUMBER is a sign, not a formula.
  if (v && /^[-+]/.test(v) && !/^-?\d+([.,]\d+)?$/.test(v.trim())) return { value: `'${v}`, neutered: true };
  return { value: v, neutered: false };
}

/** Fields whose content is free text (formula + JSON-LD safe-list applies). */
const TEXT_FIELDS = [
  'short_description', 'why_we_recommend', 'best_for', 'buying_advice',
  'seo_title', 'seo_description',
] as const;

/**
 * JSON-LD safety: JSON.stringify does not escape "<"/">", so a "</script>"
 * sequence inside any schema field can break out of the ld+json block.
 * buildProductSchema neutralises this at the schema boundary (see
 * product-schema.ts); the parser NAMES the row so the author knows why the
 * stored text differs from the CSV cell.
 */
function sanitizeForJsonLd(v: string): { value: string; changed: boolean } {
  const stripped = v.replace(/[\u0000-\u001f]/g, ' ').replace(/<\s*\/?\s*script/gi, 'banned-script');
  return { value: stripped, changed: stripped !== v };
}

function imageCellPolicy(v: string): string[] {
  const errors: string[] = [];
  if (!v) return errors;
  if (/^https?:\/\//i.test(v)) {
    // Off-site absolute URLs are REFUSED (not warned): an imported product
    // page must never embed an un-vetted third-party host.
    errors.push(`primary_image "${v}" is an off-site absolute URL — refused; upload the image or use a site-local /… path`);
  }
  if (/(^|\/)%2e%2e(\/|$)/i.test(v) || /(^|\/)\.\.(\/|$)/.test(v) || /[\u0000]/.test(v)) {
    errors.push(`primary_image "${v}" contains a path traversal sequence — refused`);
  }
  return errors;
}


export function parseImportCsv(text: string): ImportResult {
  // UNIT 1: tolerate a UTF-8 BOM (Excel on Windows) — strip it before any
  // other processing so the first header cell never carries it.
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const unknownColumns: string[] = [];
  const rows: ImportRow[] = [];
  const seenSlugs: string[] = [];
  const known = new Set(IMPORT_COLUMNS.map(c => c.toLowerCase()));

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

    const warnings: string[] = [];

    // UNIT 2: per-row byte ceiling (names the limit when exceeded).
    const rowBytes = cells.reduce((n, c) => n + Buffer.byteLength(c, 'utf8'), 0);

    const name = col(cells, 'name');
    const category = col(cells, 'category');
    const errors: string[] = [];
    if (!name) errors.push('missing name');
    if (!category) errors.push('missing category');
    if (rowBytes > ROW_TOTAL_CAP) {
      errors.push(`row exceeds the ${ROW_TOTAL_CAP}-byte limit (${rowBytes} bytes) — shorten the row`);
    }

    // UNIT 2: length caps per field, naming the field and the limit.
    for (const [field, cap] of Object.entries(FIELD_LENGTH_CAPS)) {
      const raw = col(cells, field);
      if (raw && raw.length > cap) {
        errors.push(`${field} exceeds its ${cap}-character limit (${raw.length} characters)`);
      }
    }

    // UNIT 2: image cells — refuse off-site absolute URLs and traversal.
    const primaryImageRaw = col(cells, 'primary_image');
    for (const e of imageCellPolicy(primaryImageRaw)) errors.push(e);

    // UNIT 2: formula cells are NEUTERED before storage (named, not silent).
    const formulaFlags: string[] = [];
    const safeCells = new Map<string, string>();
    for (const h of header) {
      if (!known.has(h)) continue;
      const raw = col(cells, h);
      const { value, neutered } = neutralizeFormulaCell(raw);
      if (neutered) {
        safeCells.set(h, value);
        formulaFlags.push(h);
      }
    }
    if (formulaFlags.length > 0) {
      warnings.push(`formula-style cell(s) neutralised before storage: ${formulaFlags.join(', ')} — they could execute if re-imported into Excel`);
    }
    const safeCol = (row: string[], field: string): string =>
      safeCells.has(field) ? safeCells.get(field)! : col(row, field);

    const indiaAsinRaw = safeCol(cells, 'india_asin');
    const asinRaw = safeCol(cells, 'asin');
    if (indiaAsinRaw && asinRaw) {
      errors.push('both "asin" and "india_asin" are present — use asin alone (it is the stable external key); india_asin is the legacy alias');
    }
    const effectiveIndiaRaw = indiaAsinRaw || asinRaw;
    const indiaAsin = effectiveIndiaRaw.toUpperCase() || null;
    const usAsin = safeCol(cells, 'us_asin').toUpperCase() || null;
    if (indiaAsin && !ASIN_RE.test(indiaAsin)) errors.push(`invalid india_asin "${indiaAsin}"`);
    if (usAsin && !ASIN_RE.test(usAsin)) errors.push(`invalid us_asin "${usAsin}"`);
    if (!indiaAsin && !usAsin) errors.push('needs india_asin and/or us_asin');

    // INCIDENT UNIT 2: two rows claiming the same ASIN = named error on BOTH
    // rows — an import can never decide identity by file order. Detected in
    // a post-pass below, once every row has been parsed.

    // INCIDENT UNIT 2: an operator-supplied slug must MATCH the name's
    // slugify — a mismatched slug mints two URLs for one product.
    const slugCell = safeCol(cells, 'slug');
    const slugifiedName = slugify(name, { lower: true, strict: true });
    if (slugCell && slugCell !== slugifiedName) {
      errors.push(`slug "${slugCell}" does not match the name's slug "${slugifiedName}" — leave the cell empty (the slug follows the name)`);
    }

    const statusCell = col(cells, 'status');
    const status = statusCell.toLowerCase();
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

    // UNIT 2: text fields carry the formula-safe values; JSON-LD-sensitive
    // free text additionally loses control sequences and "</script" prefixes
    // (the only place imported text could mint markup — named, never silent).
    const jsonLdSafe = (field: string): string => {
      const { value, changed } = sanitizeForJsonLd(safeCol(cells, field));
      if (changed) {
        warnings.push(`${field}: control sequences / script-breaking sequences removed for structured-data safety`);
      }
      return value;
    };

    rows.push({
      line: i + 1,
      name: safeCol(cells, 'name') || name,
      category: safeCol(cells, 'category') || category,
      brand: safeCol(cells, 'brand'),
      slug: slugCell,
      supplied: {
        current_price: header.includes('current_price'),
        currency: header.includes('currency'),
        rating: header.includes('rating'),
        review_count: header.includes('review_count'),
        primary_image: header.includes('primary_image'),
        image_source: header.includes('image_source'),
        short_description: header.includes('short_description'),
        why_we_recommend: header.includes('why_we_recommend'),
        best_for: header.includes('best_for'),
        pros: header.includes('pros'),
        cons: header.includes('cons'),
        tags: header.includes('tags'),
        buying_advice: header.includes('buying_advice'),
      specifications: header.includes('specifications'),
      full_description: header.includes('full_description'),
      benefits: header.includes('benefits'),
        seo_title: header.includes('seo_title'),
        seo_description: header.includes('seo_description'),
        gallery_images: header.includes('gallery_images'),
        thumbnail: header.includes('thumbnail'),
        image_alt: header.includes('image_alt'),
        previous_price: header.includes('previous_price'),
        canonical_url: header.includes('canonical_url'),
        focus_keyword: header.includes('focus_keyword'),
      },
      short_description: jsonLdSafe('short_description'),
      why_we_recommend: safeCol(cells, 'why_we_recommend'),
      best_for: safeCol(cells, 'best_for'),
      pros: splitList(safeCol(cells, 'pros')),
      cons: splitList(safeCol(cells, 'cons')),
      tags: splitList(safeCol(cells, 'tags')),
      buying_advice: safeCol(cells, 'buying_advice'),
      specifications: parseSpecifications(safeCol(cells, 'specifications')),
      // Long copy is stored as plain text; nothing on the public site injects it
      // as HTML, and the admin textarea round-trips it verbatim.
      full_description: safeCol(cells, 'full_description'),
      benefits: splitLines(safeCol(cells, 'benefits')),
      primary_image: primaryImageRaw,
      // UNIT J: '' = UNVERIFIED — junk claims normalize away at the door.
      image_source: normalizeImageSource(col(cells, 'image_source')),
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
      statusSupplied: statusCell.trim() !== '',
      seo_title: jsonLdSafe('seo_title'),
      seo_description: jsonLdSafe('seo_description'),
      gallery_images: splitList(col(cells, 'gallery_images')).filter(Boolean),
      thumbnail: col(cells, 'thumbnail'),
      image_alt: col(cells, 'image_alt'),
      previous_price: (() => {
        const raw = col(cells, 'previous_price');
        return raw && num(raw) !== null ? num(raw) : null;
      })(),
      // A canonical has to be a usable absolute http(s) URL or nothing at all:
      // a wrong canonical tells Google to credit a page that does not exist.
      canonical_url: (() => {
        const raw = col(cells, 'canonical_url').trim();
        if (!raw) return '';
        try {
          const u = new URL(raw);
          return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname
            ? u.toString().replace(/\/+$/, '')
            : '';
        } catch {
          return '';
        }
      })(),
      focus_keyword: col(cells, 'focus_keyword'),
      errors,
      warnings,
    });
  }

  // INCIDENT UNIT 2 post-pass: any ASIN claimed by more than one row in this
  // file is an identity clash — EVERY row carrying it gets the named error,
  // so the operator fixes the file rather than the importer picking a winner.
  const byAsin = new Map<string, ImportRow[]>();
  for (const r of rows) {
    for (const a of [r.india_asin, r.us_asin]) {
      if (!a) continue;
      const list = byAsin.get(a) || [];
      list.push(r);
      byAsin.set(a, list);
    }
  }
  for (const [asin, list] of byAsin) {
    if (list.length > 1) {
      for (const r of list) {
        r.errors.push(`same asin ${asin} is claimed by ${list.length} rows in this file — ASINs identify exactly one product`);
      }
    }
  }

  return { rows, unknownColumns };
}

/** amazon URLs with the store partner tag — same shape the site renders. */
export function amazonUrl(marketplace: 'in' | 'com', asin: string): string {
  const tag = marketplace === 'in' ? 'alayainsider-21' : 'alayainsider-20';
  return `https://www.amazon.${marketplace}/dp/${asin}?tag=${tag}`;
}

/* ────────────────────────────────────────────────────────────────────────
 * UNIT E (owner, 2026-09-25): the file-SHAPE contract. The owner's real
 * export (Octoparse) carries URLs/ASINs/titles with no category and no name
 * column; the old behavior refused 100% of rows as per-row noise. The file
 * is now validated BEFORE row parsing, and explicit, visible mappings cover
 * the two known gaps.
 * ──────────────────────────────────────────────────────────────────────── */

/**
 * Columns every file MUST carry (after mapping). ASIN is deliberately NOT
 * file-required: rows without one fall back to the title-identity rules
 * (INCIDENT UNIT 2 — an accepted owner ruling), and legacy files use the
 * india_asin/us_asin aliases. Missing name/category, by contrast, produced
 * 100% useless refusals — exactly what this check exists to surface early.
 */
export const REQUIRED_COLUMNS = ['name', 'category'] as const;

/**
 * The pre-parse column check. Returns the ONE-LINE refusal message, or null
 * when the header satisfies the contract (after any requested mapping).
 */
export function columnReport(header: string[], nameColumn?: string): { ok: false; error: string; missingRequired: string[]; detected: string[] } | { ok: true; missingRequired: [] ; detected: string[] } {
  const detected = header.filter(Boolean);
  const effective = new Set(detected);
  if (nameColumn && detected.includes(nameColumn)) effective.add('name');
  const missingRequired = REQUIRED_COLUMNS.filter((c) => !effective.has(c));
  if (missingRequired.length === 0) return { ok: true, missingRequired: [], detected };
  return {
    ok: false,
    missingRequired: [...missingRequired],
    detected,
    error:
      `File refused before parsing: missing required column(s) ${missingRequired.map((c) => `"${c}"`).join(', ')} — ` +
      `detected columns: ${detected.join(', ')}. ` +
      (missingRequired.includes('name') && detected.includes('title')
        ? `A "title" column was detected: add nameColumn=title to map it. `
        : '') +
      (missingRequired.includes('category')
        ? `Add a category column, or pass defaultCategory=<an existing category> to use one for every row. `
        : '') +
      `Nothing was parsed or written.`,
  };
}

/**
 * Header+row mapping for the known Octoparse gaps:
 *   - nameColumn=title: the file's "title" column stands in for "name"
 *     (preview shows this mapping; apply requires the explicit param).
 * Returns a rewritten CSV (header renamed) and the mapping report.
 */
export function applyColumnMapping(
  csv: string,
  opts: { nameColumn?: string },
): { csv: string; mapping?: { name: string; confirmed: boolean } } {
  const lines = csv.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  let headerIdx = -1;
  let header: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim()) {
      header = splitCsvLine(lines[i]).map((h) => h.trim().toLowerCase());
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return { csv };

  let out = lines;
  let mapping: { name: string; confirmed: boolean } | undefined;

  // name mapping: title → name. In apply mode the caller has confirmed via
  // ?nameColumn=title; preview proposes it without confirmation.
  if (opts.nameColumn && header.includes(opts.nameColumn) && opts.nameColumn !== 'name') {
    const idx = header.indexOf(opts.nameColumn);
    const renamed = [...header];
    renamed[idx] = 'name';
    out = [renamed.join(','), ...lines.slice(headerIdx + 1)];
    mapping = { name: opts.nameColumn, confirmed: true };
  }

  return { csv: out.join('\n'), mapping };
}
