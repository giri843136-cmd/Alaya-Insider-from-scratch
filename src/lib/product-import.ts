import { splitBullets } from '@/lib/bullets';
import { printableCell } from './import-file-shape';
import { galleryForStorage, splitImageCell, uniqueImages, MAX_PRODUCT_IMAGES } from './product-gallery';
import slugify from 'slugify';
import { normalizeImageSource } from '@/lib/image-provenance';
import { isPermittedSupplierImageLink, LINKED_IMAGE_SOURCE } from './linked-supplier-images';
import { findReplacementCharFieldErrors } from '@/lib/product-write-validation';
import { mpIdFromSlug, mpIdFromUrl } from './mp-id';
import { globalMarketScope,globalScopeErrors,type GlobalMarketScope } from './global-market-scope';

/**
 * Bulk product import from CSV — parsing + validation (pure, no DB).
 *
 * Column spec (header row, case-insensitive; extra columns are ignored with a
 * warning, missing required columns are row errors):
 *
 *   name*            product name (required)
 *   department       EXISTING level-1 department name (optional). When supplied,
 *                    `category` must be one of its children and `subcategory`
 *                    one of the category's — the same three levels, in the same
 *                    order, as the product editor (owner, 2026-12-01)
 *   category*        EXISTING level-2 category name (required) — P4 (owner amendment
 *                    2026-09-22, revised by auto-segregation): unknown
 *                    categories are classified from the supplier category /
 *                    title and created when the feed introduces a new one
 *                    tree and is a thin page)
 *   brand            brand name — unknown brands are auto-created by
 *                    ensureBrand() in apply (the header used to say refused;
 *                    behaviour is auto-create, and this comment now matches)
 *                    chose is a thin page under Amazon policy)
 *   All editable product fields are represented in IMPORT_COLUMNS below:
 *   catalogue identity, internal-only price, merchandising flags, editorial
 *   content, review-basis evidence, global/US/India destinations, SEO and
 *   image metadata. Optional cells preserve existing values on ASIN updates;
 *   a supplied empty cell clears the field.
 *
 * Lists: benefits use semicolons/newlines; pros, cons, tags and gallery_images
 * use pipes; specifications use "Label: Value|Label 2: Value".
 * Product images must be site-local paths (never scraped listing URLs), and
 * image_source must be one of the three recorded lawful provenance values.
 * Affiliate destinations accept absolute http(s) URLs; US Shopping is
 * Amazon.com-only and its ASIN is extracted from the URL automatically.
 * Legacy asin / india_asin / us_asin columns remain supported.
 *
 * Products are imported as drafts unless a valid status is supplied. Optional
 * status values match the product editor: draft, in_review, ready, published,
 * archived, out_of_stock and expired.
 */

export const IMPORT_COLUMNS = [
  // Identity and catalogue placement
  'name', 'slug', 'brand', 'department', 'category', 'subcategory', 'sku',
  // Internal catalogue metrics — current_price is never rendered publicly
  'current_price', 'previous_price', 'currency', 'rating', 'review_count',
  // Merchandising and publication
  'is_featured', 'is_trending', 'is_editors_pick', 'status',
  // Editorial content
  'short_description', 'why_we_recommend', 'best_for', 'benefits', 'specifications',
  'pros', 'cons', 'buying_advice', 'full_description',
  // Review / experience-claim evidence
  'test_period', 'reviewer_name', 'reviewer_date', 'test_method', 'verdict',
  // Destination configuration
  'global_active', 'global_affiliate_url', 'global_affiliate_network', 'global_tracking_id', 'global_cta_label',
  'global_store_label', 'global_market_scope', 'global_market_evidence',
  'us_affiliate_url',
  'india_active', 'india_affiliate_url', 'india_affiliate_network', 'india_tracking_id', 'india_cta_label',
  'india_store_label',
  // SEO
  'seo_title', 'seo_description', 'canonical_url', 'focus_keyword',
  // Images and provenance
  'primary_image', 'image_source', 'gallery_images', 'gallery_image_1', 'gallery_image_2',
  'gallery_image_3', 'gallery_image_4', 'gallery_image_5', 'thumbnail', 'image_alt',
  // Supporting and legacy compatibility fields
  'tags', 'affiliate_url', 'marketplace', 'affiliate_network', 'tracking_id', 'cta_text',
  'india_asin', 'us_asin', 'asin',
  /**
   * The supplier's own category path, carried by a converted feed so a later
   * editorial pass can recognise the label the supplier types again at the end
   * of its description. Accepted — not written anywhere, not rendered.
   */
  'supplier_category',
  /**
   * MARKETPLACE SYNC (owner, 2026-12-10): the marketplace slug the row is
   * tracked against ('ajio'). The hourly sync only touches rows that name a
   * source, so an import can never be rewritten by a feed it has nothing to do
   * with — the empty default keeps every existing row out of the sync's reach.
   */
  'sync_source',
] as const;

const REQUIRED = ['name', 'category'] as const;

export const ASIN_RE = /^[A-Z0-9]{10}$/;

/**
 * INCIDENT UNIT 2: the normalized TITLE KEY — case-, whitespace- and
 * punctuation-insensitive — is the duplicate guard when a CSV row carries
 * no ASIN. ASIN remains the stable update key; an affiliate URL can satisfy the
 * buy-link requirement without an ASIN, but does not replace catalogue identity.
 */
export function normalizeTitleKey(name: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/[\p{P}\p{S}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The ONE slugify used when a CSV omits its slug. A supplied custom slug is
 * validated against the same URL-safe character rule as ProductEditor.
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
  slug: 'sample-product-delete-me',
  brand: 'Sample Brand',
  department: 'Sample Department',
  category: 'Sample Category',
  subcategory: 'Sample Subcategory',
  current_price: '999',
  previous_price: '1299',
  currency: 'INR',
  sku: 'SAMPLE-SKU-001',
  rating: '4.5',
  review_count: '120',
  is_featured: 'yes',
  is_trending: 'no',
  is_editors_pick: 'no',
  status: 'draft',
  short_description: 'Sample short description — replace every cell before importing',
  why_we_recommend: 'Sample reason — replace every cell before importing',
  best_for: 'Sample best-for — replace every cell',
  benefits: 'Sample benefit one; Sample benefit two',
  specifications: 'Material: sample|Warranty: sample',
  pros: 'Sample pro one|Sample pro two',
  cons: 'Sample con one|Sample con two',
  buying_advice: 'Sample buying advice — replace every cell',
  full_description: '<p>Sample long description in HTML — replace every cell.</p>',
  test_period: 'Example: 30 days',
  reviewer_name: 'Example reviewer — replace with the actual reviewer',
  reviewer_date: '2026-01-15',
  test_method: 'Example method — describe what was actually done',
  verdict: 'Example verdict — replace with a supportable conclusion',
  global_active: 'yes',
  global_affiliate_url: 'https://partner.example/global/sample-product',
  global_affiliate_network: 'Example Network',
  global_tracking_id: 'sample-global-tracking-id',
  global_cta_label: 'Shop Globally',
  global_store_label: '',
  global_market_scope: 'worldwide',
  global_market_evidence: '',
  us_affiliate_url: 'https://www.amazon.com/dp/B0SAMPLE02?tag=sample-20',
  india_active: 'yes',
  india_affiliate_url: 'https://www.amazon.in/dp/B0SAMPLE01?tag=sample-21',
  india_affiliate_network: 'Amazon Associates',
  india_tracking_id: 'sample-india-tracking-id',
  india_cta_label: 'Shop in India',
  india_store_label: '',
  seo_title: 'Sample SEO title — never import this',
  seo_description: 'Sample SEO description — never import this',
  canonical_url: 'https://alayainsider.com/product/sample-product-delete-me',
  focus_keyword: 'sample product',
  primary_image: '/images/products/sample-product/main.webp',
  image_source: 'owner-generated',
  gallery_images: '/images/products/sample-product/side.webp|/images/products/sample-product/detail.webp',
  gallery_image_1: '', gallery_image_2: '', gallery_image_3: '', gallery_image_4: '', gallery_image_5: '',
  thumbnail: '/images/products/sample-product/thumbnail.webp',
  image_alt: 'Sample product shown from the front',
  tags: 'sample|never-import',
  affiliate_url: '',
  marketplace: '',
  affiliate_network: '',
  tracking_id: '',
  cta_text: 'Check Price',
  india_asin: '',
  us_asin: '',
  asin: '',
  supplier_category: '',
  sync_source: '',
};
function csvCell(value: string): string {
  return /[\",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}
export const SAMPLE_CSV: string =
  IMPORT_COLUMNS.map(csvCell).join(',') + '\n' +
  IMPORT_COLUMNS.map((c) => csvCell(SAMPLE_VALUES[c])).join(',') + '\n';


export type ImportProductStatus =
  | 'draft'
  | 'in_review'
  | 'ready'
  | 'published'
  | 'archived'
  | 'out_of_stock'
  | 'expired';

export interface ImportRow {
  line: number;
  name: string;
  department: string;
  category: string;
  /** Supplier's own taxonomy string, if the feed carried one (kept for auto-classification). */
  supplier_category: string;
  subcategory: string;
  brand: string;
  sku: string;
  /** Optional custom slug — validated as URL-safe and checked for uniqueness on apply. */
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
  currency: string | null;
  rating: number | null;
  review_count: number | null;
  previous_price: number | null;
  status: ImportProductStatus;
  is_featured: boolean;
  is_trending: boolean;
  is_editors_pick: boolean;
  global_active: boolean;
  global_affiliate_url: string;
  global_affiliate_network: string;
  global_tracking_id: string;
  global_cta_label: string;
  /**
   * The shop the buy button names (schema: global_store_label). NOT cosmetic:
   * an affiliate network's deeplink host (ad.admitad.com, go.redirectingat.com)
   * is the shape of the link, not the shop, so without this an AliExpress
   * product would read "Shop at ad.admitad.com". Empty ⇒ the storefront label
   * rule in src/lib/store-labels.ts decides (owner, 2026-11-30).
   */
  global_store_label: string;
  global_market_scope?: GlobalMarketScope;
  /** Private source proof, never part of the public product projection. */
  global_market_evidence?: string;
  us_affiliate_url: string;
  india_active: boolean;
  india_affiliate_url: string;
  india_affiliate_network: string;
  india_tracking_id: string;
  india_cta_label: string;
  india_store_label: string;
  affiliate_url: string;
  marketplace: string;
  affiliate_network: string;
  tracking_id: string;
  cta_text: string;
  test_period: string;
  test_method: string;
  reviewer_name: string;
  reviewer_date: string;
  verdict: string;
  /**
   * MARKETPLACE SYNC (owner, 2026-12-10): the marketplace this row is tracked
   * against ('ajio'). Written to products.sync_source on create; empty means the
   * hourly sync never touches the row, which is the right default for a feed
   * whose marketplace has no adapter.
   */
  sync_source: string;
  seo_title: string;
  seo_description: string;
  /** pipe-separated in the cell, stored as a JSON array of URLs. */
  gallery_images: string[];
  thumbnail: string;
  image_alt: string;
  /** Absolute http(s) URL or '' — a canonical that cannot be used is refused. */
  canonical_url: string;
  focus_keyword: string;
  errors: string[];
  warnings: string[];
  /** True only when the CSV actually carried a nonblank status cell. */
  statusSupplied: boolean;
  /** Which optional content cells the row ACTUALLY supplied (absent ⇒ updates keep the stored value). */
  supplied?: Record<string, boolean>;
}

export interface ImportResult {
  rows: ImportRow[];
  unknownColumns: string[];
  /**
   * Column-level notes about the FILE (not a row): things the importer resolved
   * once so the operator is not told the same sentence 51 times.
   */
  fileWarnings?: string[];
}

/** Minimal RFC-4180-ish line splitter retained for single-line headers. */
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

export interface CsvRecord {
  cells: string[];
  /** Physical source line on which this CSV record begins (1-based). */
  line: number;
  malformed?: string;
}

/**
 * Parse logical CSV records, not physical lines. Newlines inside a quoted
 * description/HTML cell remain part of that cell; CRLF and LF files both work.
 */
export function splitCsvRecords(text: string): CsvRecord[] {
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let field = '';
  let inQuotes = false;
  let line = 1;
  let recordLine = 1;

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (inQuotes) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
        if (ch === '\n') line += 1;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(field);
      field = '';
    } else if (ch === '\n') {
      cells.push(field);
      records.push({ cells, line: recordLine });
      cells = [];
      field = '';
      line += 1;
      recordLine = line;
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || cells.length > 0 || (source.length > 0 && source[source.length - 1] !== '\n')) {
    cells.push(field);
    records.push({
      cells,
      line: recordLine,
      ...(inQuotes ? { malformed: 'unterminated quoted cell — close the quote before importing' } : {}),
    });
  }
  return records;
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
 * `benefits` cell — one benefit per line, or on one line separated by `;` or `|`.
 *
 * Benefits render as a bulleted list of short claims, so a cell that happens to
 * use any of those conventions should behave the same way. The pipe case was
 * found on the live pyjama page (owner, 2026-11-30): the sheet separated four
 * benefits with `|`, the whole cell became ONE run-on bullet. Blank fragments
 * drop out, as do the dashes people use as list markers.
 */
function splitLines(v: string): string[] {
  return splitBullets(v);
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
 * AFFILIATE DESTINATIONS → validate absolute http(s) URLs, reject credentials
 *   and non-http schemes, and restrict us_affiliate_url to Amazon.com.
 *   Amazon ASIN identity is extracted only from recognized Amazon product
 *   paths; explicit ASIN cells must agree with an ASIN found in the URL.
 *   A non-Amazon affiliate destination is valid without an ASIN.
 * IMAGE CELLS → REFUSE off-site absolute URLs and traversal (named);
 *   local-missing stays a P4 WARNING.
 * FORMULA CELLS → NEUTERED before storage (prefix ') on every field: values
 *   beginning = + - @ TAB CR can never re-enter Excel alive via any export.
 * LENGTH CAPS → REFUSE (named) per field; per-row total capped.
 * PROMPT INJECTION → N/A today: no field reaches any model (the inventory
 *   test is the tripwire — it fails the day one appears, demanding the fence).
 * ──────────────────────────────────────────────────────────────────────── */

/** Per-field length caps — oversized input is a named row error. */
/**
 * WHICH FIELDS MAY BE DROPPED TO SAVE A ROW (owner decision, 2026-11-29).
 *
 * "It should import all products without an error." A 1,897-character
 * `why_we_recommend` is the owner's own copy — the importer has no business
 * deleting half of it, and no business refusing the product either. For the
 * fields below, an over-long cell is LEFT OUT and named: the product imports,
 * nothing is truncated, and the editor still has the full text in the sheet.
 *
 * Identity fields are NOT on this list. A product with no name, no category, no
 * brand or no ASIN is not that product, and no warning makes it one.
 */
export const DROPPABLE_FIELDS = new Set([
  'short_description', 'why_we_recommend', 'best_for', 'buying_advice',
  'specifications', 'full_description', 'benefits', 'pros', 'cons', 'tags',
  'seo_title', 'seo_description', 'canonical_url', 'focus_keyword',
  'gallery_images', 'gallery_image_1', 'gallery_image_2', 'gallery_image_3', 'gallery_image_4', 'gallery_image_5', 'thumbnail', 'image_alt',
  'global_affiliate_network', 'india_affiliate_network', 'affiliate_network',
  'global_tracking_id', 'india_tracking_id', 'tracking_id',
  'global_cta_label', 'india_cta_label', 'cta_text', 'marketplace',
  'global_store_label', 'india_store_label',
  'test_period', 'reviewer_name', 'reviewer_date', 'test_method', 'verdict',
]);

export const FIELD_LENGTH_CAPS: Record<string, number> = {
  name: 200, slug: 220, category: 120, subcategory: 120, brand: 120, sku: 100,
  short_description: 500, why_we_recommend: 1000, best_for: 500,
  buying_advice: 2000, specifications: 2000, full_description: 8000, benefits: 3000,
  pros: 2000, cons: 2000, tags: 1000,
  seo_title: 200, seo_description: 320, canonical_url: 1000, focus_keyword: 200,
  primary_image: 1000, gallery_images: 5000,
  gallery_image_1: 1000, gallery_image_2: 1000, gallery_image_3: 1000, gallery_image_4: 1000, gallery_image_5: 1000,
  thumbnail: 1000, image_alt: 500,
  india_asin: 10, us_asin: 10, asin: 10, status: 20, currency: 8,
  current_price: 12, previous_price: 12, rating: 8, review_count: 9,
  global_affiliate_url: 2000, us_affiliate_url: 2000, india_affiliate_url: 2000, affiliate_url: 2000,
  global_affiliate_network: 120, india_affiliate_network: 120, affiliate_network: 120,
  global_tracking_id: 200, india_tracking_id: 200, tracking_id: 200,
  global_cta_label: 100, india_cta_label: 100, cta_text: 100, marketplace: 100,
  global_store_label: 80, india_store_label: 80, global_market_evidence: 8192,
  test_period: 200, reviewer_name: 160, reviewer_date: 40, test_method: 1000, verdict: 1000,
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

/**
 * NUMERIC COLUMNS WRITTEN THE WAY A HUMAN WRITES THEM (owner decision,
 * 2026-11-29).
 *
 * The sheet's `current_price` said `$1,299.00` and its `rating` said
 * `4.5 out of 5 stars`. Both are unambiguous statements of one number, and both
 * were refused for being longer than the column ("18 characters"). Asking the
 * operator to retype 51 rows is not a fix; reading what he wrote is.
 *
 * WHAT IS NEVER DONE: choosing a number the operator did not write. A price that
 * is a RANGE (`$18.99 - $24.99`) names two prices, so it is refused with a
 * sentence that says exactly that. "About 40" is not a price either.
 *
 * Everything else — currency symbols and codes, thousands separators, the
 * "out of 5 stars" tail, a trailing "USD" — is formatting, and formatting is
 * removed rather than guessed at.
 */
export function normalizeNumericText(raw: string): { kind: 'empty' } | { kind: 'range' } | { kind: 'value'; value: string } {
  const text = String(raw ?? '').replace(/\u00a0/g, ' ').trim();
  if (!text) return { kind: 'empty' };

  // A RANGE names two prices. Two currency marks, or two numbers joined by a
  // range word/dash, is a range whatever else the cell says — and the importer
  // will not pick an end of it.
  const currencyMarks = (text.match(/[$€£₹¥]/g) || []).length;
  if (currencyMarks >= 2) return { kind: 'range' };
  if (/\d[\d.,]*\s*(?:-|–|—|~|\bto\b|\bor\b)\s*[$€£₹¥]?\s*\d/.test(text)) return { kind: 'range' };

  // THE VALUE IS A NUMBER THE CELL CONTAINS — not necessarily the first token.
  // "Rated 4.5 out of 5", "Cost: $1,299.00 (approx.)", "INR 1,299.00" and
  // "Size 10, $49.99" all state one number plainly. The owner's labels are not
  // part of it, so they are not allowed to hide it.
  //   - a number glued to a currency sign or code wins when exactly one is;
  //   - otherwise the first number in the cell is the value;
  //   - a cell with no number at all is left exactly as written.
  const numberRe = /-?\d[\d,]*(?:\.\d+)?/g;
  const found: { value: string; index: number; money: boolean }[] = [];
  let m: RegExpExecArray | null;
  while ((m = numberRe.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 4), m.index);
    // Not a number when it is glued to letters ("B0ABC123" is a SKU, not 0).
    if (/[A-Za-z0-9._]$/.test(before)) continue;
    const money =
      /[$€£₹¥]\s*$/.test(before) || /\b(?:usd|inr|eur|gbp|aud|cad|jpy|rs\.?)\s*$/i.test(before);
    found.push({ value: m[0].replace(/,/g, ''), index: m.index, money });
  }
  if (!found.length) return { kind: 'value', value: text };
  const money = found.filter((f) => f.money);
  const chosen = (money.length === 1 ? money[0] : found[0]).value;
  return { kind: 'value', value: chosen };
}

/**
 * HTML entities, decoded once for every cell (owner report, 2026-11-30).
 *
 * The owner's workbook comes out of a page scraper, so its cells carry the
 * escapement of the page it came from: `Fashion &amp; Apparel &gt; Women's
 * Wardrobe`, and even product names like `Liu &amp; Qu`. Stored as written,
 * every `&amp;` would show on the site and every `&gt;` path would fail to
 * match a category that plainly exists. Decoding is reading the cell, not
 * changing it — no word is added, dropped or reordered.
 *
 * `&amp;` is decoded LAST so a double escape (`&amp;gt;`) becomes the literal
 * text `&gt;` the author wrote, never a bracket they did not.
 */
export function decodeHtmlEntities(v: string): string {
  if (!v || v.indexOf('&') === -1) return v;
  return v
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&rsquo;/gi, '\u2019')
    .replace(/&lsquo;/gi, '\u2018')
    .replace(/&ldquo;/gi, '\u201c')
    .replace(/&rdquo;/gi, '\u201d')
    .replace(/&mdash;/gi, '\u2014')
    .replace(/&ndash;/gi, '\u2013')
    .replace(/&amp;/gi, '&');
}

/** Columns whose cells are read as a single number. */
export const NUMERIC_TEXT_FIELDS = ['current_price', 'previous_price', 'rating', 'review_count'] as const;

function imageCellPolicy(field: string, v: string, allowSupplierLinks = false): string[] {
  const errors: string[] = [];
  if (!v) return errors;
  if (/^https?:\/\//i.test(v) || v.startsWith('//')) {
    // Listing/CDN images are Program Content: product images must be local
    // uploads or site-local files with recorded lawful provenance.
    //
    // THE ONE NARROW EXCEPTION (owner decision, 2026-12-09): a link to a
    // supplier's OWN CDN, on the recorded-permission allowlist, may stand as the
    // image when the caller asked for it. Its permission is not inferred from the
    // URL — the row must also carry image_source=supplier-permissioned, which is
    // checked where the column is read. Every other host still fails here.
    if (!(allowSupplierLinks && isPermittedSupplierImageLink(v))) {
      errors.push(`${field} "${v}" is an external absolute URL — refused; upload the image or use a site-local /… path`);
    }
  }
  if (/(^|\/)%2e%2e(\/|$)/i.test(v) || /(^|\/)\.\.(\/|$)/.test(v) || /[\u0000]/.test(v)) {
    errors.push(`${field} "${v}" contains a path traversal sequence — refused`);
  }
  return errors;
}

function affiliateUrlCell(value: string, field: string, errors: string[]): string {
  const raw = value.trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) {
      errors.push(`${field} must be a valid http(s) affiliate URL`);
      return '';
    }
    return parsed.toString();
  } catch {
    errors.push(`${field} must be a complete http(s) affiliate URL`);
    return '';
  }
}

function asinFromAmazonUrl(value: string, store: 'in' | 'com'): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase();
    const domain = `amazon.${store}`;
    if (host !== domain && !host.endsWith(`.${domain}`)) return null;
    const match = parsed.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:\/|$)/i);
    return match ? match[1].toUpperCase() : null;
  } catch {
    return null;
  }
}

function parseBooleanCell(value: string, field: string, fallback: boolean, errors: string[]): boolean {
  const v = value.trim().toLowerCase();
  if (!v) return fallback;
  if (['1', 'true', 'yes', 'y', 'on', 'active', 'enabled'].includes(v)) return true;
  if (['0', 'false', 'no', 'n', 'off', 'inactive', 'disabled'].includes(v)) return false;
  errors.push(`${field} must be yes/no, true/false, or 1/0`);
  return fallback;
}


/**
 * MARKETPLACE SYNC: the `sync_source` cell, validated rather than trusted.
 *
 * The value decides which feed may rewrite a row's price and stock, so it is an
 * identifier, not free text: lower-case letters, digits and hyphens, at most 32
 * characters. Anything else is dropped with a named warning — a typo must
 * produce an untracked row, never a row that a different marketplace's feed can
 * silently edit.
 */
export const SYNC_SOURCE_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
export function normalizedSyncSource(raw: string, warnings: string[]): string {
  const value = String(raw ?? '').trim().toLowerCase();
  if (!value) return '';
  if (!SYNC_SOURCE_RE.test(value)) {
    warnings.push(`sync_source "${raw}" is not a marketplace slug (lower-case letters, digits, hyphens) — this row will not be tracked by any sync`);
    return '';
  }
  return value;
}

export type ParseOptions = {
  /**
   * Give the site-local path for an external image URL, or null when there is
   * none. Called for the EXACT text being validated, on every image cell, so a
   * link whose file is already on the site can never be refused because some
   * earlier step failed to rewrite it. One place decides; the rule is unchanged.
   */
  resolveImageUrl?: (url: string) => string | null;
  /** The same CSV before intake/archive URL rewriting erased supplier IDs. */
  originalCsv?: string;
  /**
   * Let a PERMITTED supplier CDN link stand as the image, without a stored copy.
   *
   * Off by default, so nothing that was refused before becomes allowed by
   * accident. A caller turns it on for one import, and even then only a host in
   * `SUPPLIER_PERMISSIONS` passes — every other external URL is still refused
   * exactly as it was. The row must also carry
   * `image_source=supplier-permissioned`, or it is refused: a photograph must
   * record the permission it relies on, and a linked one is no exception.
   *
   * See `linked-supplier-images.ts` for why this exists and what it costs.
   */
  allowSupplierImageLinks?: boolean;
};

export function parseImportCsv(text: string, options: ParseOptions = {}): ImportResult {
  const records = splitCsvRecords(text);
  const originalRecords = options.originalCsv && options.originalCsv !== text ? splitCsvRecords(options.originalCsv) : null;
  const unknownColumns: string[] = [];
  const rows: ImportRow[] = [];
  const seenSlugs: string[] = [];
  const known = new Set(IMPORT_COLUMNS.map(c => c.toLowerCase()));

  // Find the first logical non-empty record. Quoted multiline values in all
  // later records are retained as one cell instead of becoming fake rows.
  const headerIdx = records.findIndex((record) => record.cells.some((cell) => cell.trim() !== ''));
  if (headerIdx === -1) return { rows, unknownColumns, fileWarnings: [] };
  const header = records[headerIdx].cells.map((h) => h.trim().toLowerCase());
  const fileWarnings: string[] = [];

  // ── ONE COLUMN CONFLICT, ONE MESSAGE (owner report, 2026-11-29) ──────────
  // A spreadsheet carrying BOTH "asin" and "india_asin" columns used to refuse
  // every single row with the same sentence: the rule is about the file's
  // shape, but it was being reported per row, so a 51-row file produced 51
  // identical failures and nothing could be imported. The remedy the sentence
  // itself names ("use asin alone") is exactly what happens here, once, loudly.
  let indiaAsinIgnored = false;
  if (header.includes('asin') && header.includes('india_asin')) {
    indiaAsinIgnored = true;
    fileWarnings.push(
      'This file has both "asin" and "india_asin" columns. "asin" is the stable external key, so the "india_asin" column is being ignored for every row — delete it from the spreadsheet when convenient. Nothing was dropped silently.',
    );
  }

  for (const h of header) {
    if (!known.has(h)) unknownColumns.push(h);
  }
  const col = (row: string[], name: string): string => {
    if (indiaAsinIgnored && name === 'india_asin') return '';
    const idx = header.indexOf(name);
    return idx >= 0 ? (row[idx] ?? '').trim() : '';
  };

  for (let i = headerIdx + 1; i < records.length; i++) {
    const record = records[i];
    // A local copy: numeric cells are normalised in place (see below) and the
    // original record is never mutated. HTML entities are decoded first, so a
    // path out of a scraped page (`Fashion &amp; Apparel &gt; Women's Wardrobe`)
    // is read as the catalogue names it.
    const cells = record.cells.map(decodeHtmlEntities);
    if (cells.length === 1 && cells[0].trim() === '') continue;

    const warnings: string[] = [];

    // UNIT 2: per-row byte ceiling (names the limit when exceeded).
    const rowBytes = cells.reduce((n, c) => n + Buffer.byteLength(c, 'utf8'), 0);

    const name = col(cells, 'name');
    const category = col(cells, 'category');
    const errors: string[] = [];

    // Read the numeric columns the way they were written (see
    // normalizeNumericText): a currency symbol and an "out of 5 stars" tail are
    // formatting, a RANGE is two prices and stays refused.
    for (const field of NUMERIC_TEXT_FIELDS) {
      const idx = header.indexOf(field);
      if (idx < 0) continue;
      const rawCell = (cells[idx] ?? '').trim();
      if (!rawCell) continue;
      const parsed = normalizeNumericText(rawCell);
      if (parsed.kind === 'range') {
        // Two prices are two prices. Choosing one would be inventing a price,
        // so this one stays a refusal (owner ruling, 2026-11-29).
        errors.push(
          `${field} "${rawCell}" is a range — the importer will not pick one end of it; put a single number in the cell`,
        );
        // The refusal already names the exact text. Emptying the cell keeps the
        // same cell from also reporting "is not a number" — one cause, one line.
        cells[idx] = '';
      } else if (parsed.kind === 'value' && /^-?\d+(?:\.\d+)?$/.test(parsed.value)) {
        // A NUMBER THAT IS THE WHOLE CELL: `parsed.value === rawCell`, so there
        // is nothing to rewrite — but a spreadsheet that stored full float
        // precision ("4.5000000000000000", "1299.000000000000") is still the
        // number it says. Compaction below is arithmetic on that number, never
        // a guess; if it cannot fit, the cell is left out and named.
        let value = parsed.value;
        const cap = FIELD_LENGTH_CAPS[field];
        if (cap && value.length > cap) {
          const compact = String(Number(value));
          if (compact !== value && /^-?\d+(?:\.\d+)?$/.test(compact) && compact.length <= cap) {
            cells[idx] = compact;
            warnings.push(`${field} read as ${compact} (from "${rawCell}")`);
            continue;
          }
          cells[idx] = '';
          warnings.push(
            `${field} "${rawCell}" is a number too long for the column (limit ${cap}) — it was left out so the product could still import; put a single number in the cell`,
          );
          continue;
        }
        if (value !== rawCell) {
          cells[idx] = value;
          warnings.push(`${field} read as ${value} (from "${rawCell}")`);
        }
      } else if (parsed.kind === 'value') {
        // Text where a number belongs, with no number in it. The product is
        // worth more than the cell: leave the cell out and name it, rather than
        // refusing the row (owner: "import all products").
        cells[idx] = '';
        warnings.push(
          `${field} "${rawCell}" holds text, not a number — it was left out so the product could still import; put a single number in the cell`,
        );
      }
    }
    if (!name) errors.push('missing name');
    // A missing category no longer refuses the row: apply auto-classifies
    // from supplier_category/title (see product-classifier.ts).
    if (record.malformed) errors.push(record.malformed);
    if (rowBytes > ROW_TOTAL_CAP) {
      errors.push(`row exceeds the ${ROW_TOTAL_CAP}-byte limit (${rowBytes} bytes) — shorten the row`);
    }

    // UNIT 2: length caps per field, naming the field and the limit. An
    // over-long EDITABLE field is dropped with a warning rather than taking the
    // whole product down with it (see DROPPABLE_FIELDS); an over-long identity
    // field is still a refusal.
    for (const [field, cap] of Object.entries(FIELD_LENGTH_CAPS)) {
      const raw = col(cells, field);
      if (!raw || raw.length <= cap) continue;
      // A NUMBER IS NEVER AN IDENTITY FIELD. Whatever shape the cell arrived in
      // (a range above, a value the rewrite above could not compact), it can
      // only make the PRODUCT less right — it can never make it another
      // product — so it is left out and named instead of refusing the row.
      if ((NUMERIC_TEXT_FIELDS as readonly string[]).includes(field)) {
        const idx = header.indexOf(field);
        if (idx >= 0) cells[idx] = '';
        warnings.push(
          `${field} is ${raw.length} characters (limit ${cap}) — it was left out so the product could still import; put a single number in the cell`,
        );
        continue;
      }
      if (DROPPABLE_FIELDS.has(field)) {
        const idx = header.indexOf(field);
        if (idx >= 0) cells[idx] = '';
        warnings.push(
          `${field} is ${raw.length} characters (limit ${cap}) — it was left out so the product could still import; shorten it in the spreadsheet and re-import that row`,
        );
        continue;
      }
      errors.push(`${field} exceeds its ${cap}-character limit (${raw.length} characters)`);
    }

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

    // Images are site-local only. Listing/CDN URLs are Program Content and
    // cannot be stored; provenance is separately normalized to the three
    // allowed owner/supplier sources.
    // An external image link is resolved to the file on this site BEFORE the
    // policy runs, so "the image is already stored" and "the image is refused"
    // can never disagree. Unresolvable links keep their refusal, with the URL.
    // A link wrapped across two lines inside one cell (spreadsheets do this)
    // is still one link: rejoin the query string before splitting or judging.
    const joinWrappedLink = (v: string): string => v.replace(/[ \t]*\r?\n[ \t]*(?=[&?#])/g, '');
    const siteLocal = (v: string): string => {
      if (!v || !options.resolveImageUrl) return v;
      if (!/^https?:\/\//i.test(v) && !v.startsWith('//')) return v;
      return options.resolveImageUrl(v) || v;
    };
    const primaryImageRaw = siteLocal(joinWrappedLink(safeCol(cells, 'primary_image')));
    // A gallery cell is a LIST, and the separator is the spreadsheet's
    // business: pipe, comma, semicolon, newline — all of them are read. The
    // product keeps at most six images in total (owner ruling 2026-11-30), so
    // the gallery holds at most five beside the primary image.
    const galleryFields = ['gallery_images', 'gallery_image_1', 'gallery_image_2', 'gallery_image_3', 'gallery_image_4', 'gallery_image_5'];
    // Many owner sheets list some images in gallery_images and the rest in
    // numbered columns. Read both, keeping order and removing repetitions.
    const galleryImagesRaw = uniqueImages(galleryFields.flatMap((field) =>
      splitImageCell(joinWrappedLink(safeCol(cells, field))).map(siteLocal).filter(Boolean),
    ));
    const galleryImages = galleryForStorage(primaryImageRaw, galleryImagesRaw);
    if (galleryImagesRaw.length + 1 > MAX_PRODUCT_IMAGES) {
      warnings.push(
        `gallery_images names ${galleryImagesRaw.length} images — a product shows at most ${MAX_PRODUCT_IMAGES} (primary + ${MAX_PRODUCT_IMAGES - 1} gallery); the extra ones were left out`,
      );
    }
    const thumbnailRaw = siteLocal(joinWrappedLink(safeCol(cells, 'thumbnail')));
    const allowSupplierLinks = options.allowSupplierImageLinks === true;
    for (const e of imageCellPolicy('primary_image', primaryImageRaw, allowSupplierLinks)) errors.push(e);
    for (const image of galleryImages) {
      for (const e of imageCellPolicy('gallery_images', image, allowSupplierLinks)) errors.push(e);
    }
    for (const e of imageCellPolicy('thumbnail', thumbnailRaw, allowSupplierLinks)) errors.push(e);

    // A LINKED photograph must record the permission it relies on. The URL alone
    // is indistinguishable in the database from any other address, so without
    // this the site could be displaying a shop's picture with no recorded basis.
    if (allowSupplierLinks) {
      const carriesSupplierLink = [primaryImageRaw, thumbnailRaw, ...galleryImages]
        .some((v) => Boolean(v) && isPermittedSupplierImageLink(v));
      const recordedSource = normalizeImageSource(safeCol(cells, 'image_source'));
      if (carriesSupplierLink && recordedSource !== LINKED_IMAGE_SOURCE) {
        errors.push(
          `image_source must be "${LINKED_IMAGE_SOURCE}" when an image cell is a supplier CDN link — a linked photograph has to record the permission it relies on`,
        );
      }
    }

    // Affiliate destinations accept only absolute http(s) URLs. The US field
    // is deliberately Amazon.com-only; its ASIN is derived from the URL so
    // the operator does not need a second ASIN column.
    const globalAffiliateUrl = affiliateUrlCell(safeCol(cells, 'global_affiliate_url'), 'global_affiliate_url', errors);
    const indiaAffiliateUrl = affiliateUrlCell(safeCol(cells, 'india_affiliate_url'), 'india_affiliate_url', errors);
    const usAffiliateUrl = affiliateUrlCell(safeCol(cells, 'us_affiliate_url'), 'us_affiliate_url', errors);
    // The US destination must be Amazon.com — that rule stands. But one wrong
    // cell is not a reason to lose the product: the field is left out and named,
    // and the row imports on its ASIN and its other links.
    let usAffiliateKept = usAffiliateUrl;
    if (usAffiliateUrl) {
      const parsedUs = new URL(usAffiliateUrl);
      const host = parsedUs.hostname.toLowerCase();
      if (host !== 'amazon.com' && !host.endsWith('.amazon.com')) {
        usAffiliateKept = '';
        const guess =
          /amazon\.(in|co\.uk|de|fr|ca|ae|com\.au|co\.jp|it|es|com\.mx|com\.br|sg|nl|se|pl|sa|eg|com\.tr)$/.test(
            host.replace(/^www\./, ''),
          )
            ? ` — it looks like an Amazon ${host.split('.').pop()?.toUpperCase()} link; put it in india_affiliate_url or global_affiliate_url if that is what it is`
            : ' — put the Amazon.com link there, or leave the cell empty and let the ASIN stand alone';
        warnings.push(`us_affiliate_url "${usAffiliateUrl}" is not an Amazon.com URL, so it was left out${guess}`);
      }
    }

    const indiaAsinRaw = safeCol(cells, 'india_asin');
    const asinRaw = safeCol(cells, 'asin');
    if (indiaAsinRaw && asinRaw) {
      errors.push('both "asin" and "india_asin" are present — use asin alone (it is the stable external key); india_asin is the legacy alias');
    }
    const explicitIndiaAsin = (indiaAsinRaw || asinRaw).toUpperCase() || null;
    const explicitUsAsin = safeCol(cells, 'us_asin').toUpperCase() || null;
    const extractedIndiaAsin = asinFromAmazonUrl(indiaAffiliateUrl, 'in') || asinFromAmazonUrl(globalAffiliateUrl, 'in');
    const extractedUsAsin = asinFromAmazonUrl(usAffiliateKept, 'com') || asinFromAmazonUrl(globalAffiliateUrl, 'com');
    if (explicitIndiaAsin && extractedIndiaAsin && explicitIndiaAsin !== extractedIndiaAsin) {
      errors.push('india_asin does not match the ASIN in india_affiliate_url');
    }
    if (explicitUsAsin && extractedUsAsin && explicitUsAsin !== extractedUsAsin) {
      errors.push('us_asin does not match the ASIN in us_affiliate_url');
    }
    const indiaAsin = explicitIndiaAsin || extractedIndiaAsin;
    const usAsin = explicitUsAsin || extractedUsAsin;
    if (indiaAsin && !ASIN_RE.test(indiaAsin)) errors.push(`invalid india_asin "${indiaAsin}"`);
    if (usAsin && !ASIN_RE.test(usAsin)) errors.push(`invalid us_asin "${usAsin}"`);
    if (!indiaAsin && !usAsin && !globalAffiliateUrl && !indiaAffiliateUrl && !usAffiliateKept) {
      errors.push('needs at least one ASIN or affiliate URL (Global, India, or US)');
    }

    // Match ProductEditor: custom slugs are allowed, but they must be a
    // lowercase URL-safe path segment. The apply step checks catalogue
    // uniqueness; blank slugs derive from the product name on create.
    const slugCell = safeCol(cells, 'slug');
    if (slugCell && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slugCell)) {
      errors.push('slug must use lowercase letters, numbers and single hyphens only');
    }

    // Validate before the source URL is forgotten by image intake. A sibling
    // variant's file remains another product's photograph when downloaded or
    // extracted from an archive; a local hash must never erase that evidence.
    const expectedMp = mpIdFromSlug(slugCell || slugifyName(name)) || mpIdFromSlug(safeCol(cells, 'sku'));
    if (expectedMp) {
      const original = originalRecords?.[i]?.cells.map(decodeHtmlEntities);
      if (originalRecords && (!original || col(original, 'name') !== name || col(original, 'slug') !== col(cells, 'slug'))) {
        errors.push('Original image provenance could not be aligned to this row; review the source CSV.');
      } else {
        const photoFields = ['primary_image', 'thumbnail', ...galleryFields];
        const conflicts = new Set<string>();
        for (const sourceCells of [cells, ...(original ? [original] : [])]) {
          for (const field of photoFields) {
            for (const image of splitImageCell(joinWrappedLink(col(sourceCells, field)))) {
              const actual = mpIdFromUrl(image);
              if (actual && actual !== expectedMp) conflicts.add(`${field}: MP${actual}`);
            }
          }
        }
        if (conflicts.size) errors.push(`Marketplace photo ID mismatch: listing MP${expectedMp}, ${[...conflicts].join('; ')}. Supply matching photos or leave those image cells empty.`);
      }
    }

    const statusCell = safeCol(cells, 'status');
    const status = statusCell.toLowerCase();
    const allowedStatuses: readonly ImportProductStatus[] = [
      'draft', 'in_review', 'ready', 'published', 'archived', 'out_of_stock', 'expired',
    ];
    if (status && !allowedStatuses.includes(status as ImportProductStatus)) {
      errors.push(`invalid status "${status}" — use one of: ${allowedStatuses.join(', ')}`);
    }
    const num = (v: string): number | null => {
      const n = Number(v);
      return v.trim() !== '' && Number.isFinite(n) ? n : null;
    };
    const price = safeCol(cells, 'current_price');
    const previousPrice = safeCol(cells, 'previous_price');
    const rating = safeCol(cells, 'rating');
    const reviews = safeCol(cells, 'review_count');
    if (price && num(price) === null) errors.push(`current_price "${price}" is not a number — fix it or leave the cell empty`);
    if (num(price) !== null && Number(num(price)) < 0) errors.push('current_price cannot be negative');
    if (previousPrice && num(previousPrice) === null) errors.push(`previous_price "${previousPrice}" is not a number — fix it or leave the cell empty`);
    if (num(previousPrice) !== null && Number(num(previousPrice)) < 0) errors.push('previous_price cannot be negative');
    if (rating && num(rating) === null) warnings.push('rating not numeric');
    if (num(rating) !== null && (Number(num(rating)) < 0 || Number(num(rating)) > 5)) errors.push('rating must be between 0 and 5');
    if (reviews && num(reviews) === null) warnings.push('review_count not numeric');
    if (num(reviews) !== null && (!Number.isInteger(Number(num(reviews))) || Number(num(reviews)) < 0)) errors.push('review_count must be a whole number of 0 or more');

    const isFeatured = parseBooleanCell(safeCol(cells, 'is_featured'), 'is_featured', false, errors);
    const isTrending = parseBooleanCell(safeCol(cells, 'is_trending'), 'is_trending', false, errors);
    const isEditorsPick = parseBooleanCell(safeCol(cells, 'is_editors_pick'), 'is_editors_pick', false, errors);
    const globalActive = parseBooleanCell(safeCol(cells, 'global_active'), 'global_active', true, errors);
    const indiaActive = parseBooleanCell(safeCol(cells, 'india_active'), 'india_active', true, errors);
    const currency = safeCol(cells, 'currency');
    const globalScope=globalMarketScope(safeCol(cells, 'global_market_scope'));
    if(!globalScope)errors.push('Invalid global_market_scope: use worldwide or us_only.');
    if(globalScope!=='us_only'&&/^CJ-7889430-/i.test(safeCol(cells,'sku')))errors.push('Reviewed CJ programme SKU requires explicit US-only market scope.');
    if(globalScope==='us_only'){
      if(status!=='draft')errors.push('US-only scope requires explicit draft status.');
      errors.push(...globalScopeErrors({global_market_scope:globalScope,status,global_active:globalActive,india_active:indiaActive,
        global_affiliate_url:globalAffiliateUrl,global_store_label:safeCol(cells,'global_store_label'),global_affiliate_network:safeCol(cells,'global_affiliate_network'),india_affiliate_url:indiaAffiliateUrl,
        india_asin:indiaAsin,us_asin:usAsin,us_affiliate_url:usAffiliateUrl,affiliate_url:safeCol(cells,'affiliate_url'),canonical_url:safeCol(cells,'canonical_url'),sync_source:safeCol(cells,'sync_source'),currency}));
    }
    if (currency && !/^[A-Za-z]{3}$/.test(currency)) errors.push('currency must be a three-letter code such as INR or USD');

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

    const canonicalRaw = safeCol(cells, 'canonical_url').trim();
    let canonicalUrl = '';
    if (canonicalRaw) {
      try {
        const u = new URL(canonicalRaw);
        if ((u.protocol === 'http:' || u.protocol === 'https:') && u.hostname) {
          canonicalUrl = u.toString().replace(/\/+$/, '');
        } else {
          errors.push('canonical_url must be a complete http(s) URL');
        }
      } catch {
        errors.push('canonical_url must be a complete http(s) URL');
      }
    }

    const parsedRow: ImportRow = {
      line: record.line,
      name: safeCol(cells, 'name') || name,
      department: safeCol(cells, 'department'),
      category: safeCol(cells, 'category') || category,
      supplier_category: safeCol(cells, 'supplier_category'),
      subcategory: safeCol(cells, 'subcategory'),
      brand: safeCol(cells, 'brand'),
      sku: safeCol(cells, 'sku'),
      slug: safeCol(cells, 'slug'),
      supplied: {
        ...Object.fromEntries(IMPORT_COLUMNS.map((field) => [field, header.includes(field)])),
        global_market_scope: header.includes('global_market_scope') && Boolean(safeCol(cells,'global_market_scope').trim()),
        gallery_images: galleryFields.some((field) => header.includes(field)),
      },
      short_description: jsonLdSafe('short_description'),
      why_we_recommend: jsonLdSafe('why_we_recommend'),
      best_for: jsonLdSafe('best_for'),
      pros: splitList(safeCol(cells, 'pros')),
      cons: splitList(safeCol(cells, 'cons')),
      tags: splitList(safeCol(cells, 'tags')),
      buying_advice: jsonLdSafe('buying_advice'),
      specifications: parseSpecifications(safeCol(cells, 'specifications')),
      full_description: safeCol(cells, 'full_description'),
      benefits: splitLines(safeCol(cells, 'benefits')),
      primary_image: primaryImageRaw,
      image_source: normalizeImageSource(safeCol(cells, 'image_source')),
      gallery_images: galleryImages,
      thumbnail: thumbnailRaw,
      image_alt: safeCol(cells, 'image_alt'),
      india_asin: indiaAsin,
      us_asin: usAsin,
      current_price: price && num(price) !== null ? num(price) : null,
      previous_price: previousPrice && num(previousPrice) !== null ? num(previousPrice) : null,
      currency: currency || null,
      rating: rating && num(rating) !== null ? num(rating) : null,
      review_count: reviews && num(reviews) !== null ? num(reviews) : null,
      status: status ? (status as ImportProductStatus) : 'draft',
      statusSupplied: header.includes('status') && statusCell.trim() !== '',
      is_featured: isFeatured,
      is_trending: isTrending,
      is_editors_pick: isEditorsPick,
      global_active: globalActive,
      global_affiliate_url: globalAffiliateUrl,
      global_affiliate_network: safeCol(cells, 'global_affiliate_network'),
      global_tracking_id: safeCol(cells, 'global_tracking_id'),
      global_cta_label: safeCol(cells, 'global_cta_label'),
      global_store_label: safeCol(cells, 'global_store_label'),
      global_market_scope: globalScope ?? 'worldwide',
      global_market_evidence: safeCol(cells, 'global_market_evidence'),
      us_affiliate_url: usAffiliateKept,
      india_active: indiaActive,
      india_affiliate_url: indiaAffiliateUrl,
      india_affiliate_network: safeCol(cells, 'india_affiliate_network'),
      india_tracking_id: safeCol(cells, 'india_tracking_id'),
      india_cta_label: safeCol(cells, 'india_cta_label'),
      india_store_label: safeCol(cells, 'india_store_label'),
      affiliate_url: affiliateUrlCell(safeCol(cells, 'affiliate_url'), 'affiliate_url', errors),
      marketplace: safeCol(cells, 'marketplace'),
      affiliate_network: safeCol(cells, 'affiliate_network'),
      tracking_id: safeCol(cells, 'tracking_id'),
      cta_text: safeCol(cells, 'cta_text'),
      test_period: safeCol(cells, 'test_period'),
      test_method: safeCol(cells, 'test_method'),
      reviewer_name: safeCol(cells, 'reviewer_name'),
      reviewer_date: safeCol(cells, 'reviewer_date'),
      verdict: jsonLdSafe('verdict'),
      sync_source: normalizedSyncSource(safeCol(cells, 'sync_source'), warnings),
      seo_title: jsonLdSafe('seo_title'),
      seo_description: jsonLdSafe('seo_description'),
      canonical_url: canonicalUrl,
      focus_keyword: safeCol(cells, 'focus_keyword'),
      errors,
      warnings,
    };

    const mojibakeErrors = Object.values(findReplacementCharFieldErrors(parsedRow));
    if (mojibakeErrors.length > 0) {
      for (const msg of mojibakeErrors) errors.push(msg);
    }

    rows.push(parsedRow);
  }

  // INCIDENT UNIT 2 post-pass: any ASIN claimed by more than one row in this
  // file is an identity clash — EVERY row carrying it gets the named error,
  // so the operator fixes the file rather than the importer picking a winner.
  const byAsin = new Map<string, ImportRow[]>();
  for (const r of rows) {
    for (const a of new Set([r.india_asin, r.us_asin])) {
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

  return { rows, unknownColumns, fileWarnings };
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
// `category` is no longer file-required: rows without one are auto-classified
// from supplier_category/title at apply time. Only `name` gates the file.
export const REQUIRED_COLUMNS = ['name'] as const;

/**
 * The pre-parse column check. Returns the ONE-LINE refusal message, or null
 * when the header satisfies the contract (after any requested mapping).
 */
export function columnReport(header: string[], nameColumn?: string, opts?: { requireCategory?: boolean }): { ok: false; error: string; missingRequired: string[]; detected: string[] } | { ok: true; missingRequired: [] ; detected: string[] } {
  // Printable first: this list is printed straight onto the refusal the
  // operator reads. A binary upload used to reach this line (see
  // src/lib/import-file-shape.ts for the gate that now stops it earlier), and
  // the message painted raw ZIP bytes on screen. Defence in depth: whatever
  // arrives here, what leaves is short and printable.
  const detected = header.filter(Boolean).map((c) => printableCell(c)).filter(Boolean);
  const effective = new Set(detected);
  if (nameColumn && detected.includes(nameColumn)) effective.add('name');
  const required = opts?.requireCategory ? [...REQUIRED_COLUMNS, 'category'] : [...REQUIRED_COLUMNS];
  const missingRequired = required.filter((c) => !effective.has(c));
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
