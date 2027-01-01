/**
 * WAVE 0.5 — validation for admin product writes.
 *
 * Every failure returns a per-field message (field_errors, keyed by the exact
 * form field name) plus a flat errors array, so the editor can point the
 * operator at the input that needs fixing instead of a generic "Failed to
 * create product".
 *
 * Commercial fields (current_price, previous_price, rating, review_count,
 * currency) are EXPLICITLY allowed to be absent (null): the admin must be
 * able to save without inventing prices or ratings (TASK 4 / WAVE 0.5 step 8).
 * An explicit 0 is stored as 0. Fabricated defaults are never applied here.
 * There is no `in_stock` column in the products schema — stock state is
 * expressed via the `status` CHECK values, so nothing is accepted or written
 * for it.
 *
 * UNIT R adds the claim gate to publish-time validation: validateProductClaims
 * + assertProductFirstPerson (src/lib/seo.ts) run inside
 * validateProductPublish, so both admin product routes refuse a claim-bearing
 * description with no basis — the same 422-blockers contract as before.
 */
import { validateProductClaims, assertProductFirstPerson } from '@/lib/seo';
import { globalMarketScope,globalScopeErrors } from './global-market-scope';

export const PRODUCT_STATUSES = [
  'draft',
  'in_review',
  'ready',
  'published',
  'archived',
  'out_of_stock',
  'expired',
] as const;

export interface ProductValidationResult {
  field_errors: Record<string, string>;
  errors: string[];
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CURRENCY_RE = /^[A-Za-z]{3}$/;
export const REPLACEMENT_CHAR = '\uFFFD';

export const PRODUCT_TEXT_FIELDS = [
  'name',
  'slug',
  'brand',
  'category',
  'subcategory',
  'department',
  'short_description',
  'full_description',
  'why_we_recommend',
  'best_for',
  'buying_advice',
  'seo_title',
  'seo_description',
  'canonical_url',
  'focus_keyword',
  'image_alt',
  'verdict',
  'test_period',
  'test_method',
  'reviewer_name',
  'reviewer_date',
  'benefits',
  'pros',
  'cons',
  'tags',
  'specifications',
  'additional_retailers',
] as const;

function valueContainsReplacementChar(v: unknown): boolean {
  if (typeof v === 'string') return v.includes(REPLACEMENT_CHAR);
  if (Array.isArray(v)) return v.some(valueContainsReplacementChar);
  if (v && typeof v === 'object') {
    return Object.entries(v).some(([k, val]) => k.includes(REPLACEMENT_CHAR) || valueContainsReplacementChar(val));
  }
  return false;
}

/**
 * Shared ALY-015 safeguard across API create/update and UTF-8 CSV/feed import:
 * detects literal Unicode replacement characters (U+FFFD) inside product text
 * fields so corrupted encoding cannot enter or publish in the catalogue.
 */
export function findReplacementCharFieldErrors(
  data: Record<string, any> | null | undefined,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!data || typeof data !== 'object') return errors;
  for (const field of PRODUCT_TEXT_FIELDS) {
    const val = data[field];
    if (val === undefined || val === null || val === '') continue;
    if (valueContainsReplacementChar(val)) {
      errors[field] = `${field} contains corrupted character encoding (U+FFFD) — repair or re-encode the source text before saving`;
    }
  }
  return errors;
}

/** Absent (undefined / null / '') -> null. Otherwise a finite number. */
export function optionalNumber(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Absent -> null; otherwise a finite integer. */
export function optionalInteger(v: unknown): number | null {
  const n = optionalNumber(v);
  if (n === null) return null;
  return Number.isInteger(n) ? n : null;
}

/**
 * Draft-safety validation: only what an INSERT/UPDATE literally cannot
 * survive without, plus type/range checks on the fields the form does send.
 * Nothing here demands prices or ratings.
 *
 * `requireName` is for CREATE (POST): the name must be present. On UPDATE
 * (PUT) fields are merged over the existing row, so an ABSENT name is legal
 * (e.g. the editor's status-only "Archive" PUT) — only an explicitly empty
 * one is an error.
 */
export function validateProductDraft(
  data: any,
  opts: { requireName?: boolean } = {},
): ProductValidationResult {
  const field_errors: Record<string, string> = {};
  if(data?.global_market_scope!==undefined && !globalMarketScope(data.global_market_scope))field_errors.global_market_scope='Invalid market scope.';
  if(opts.requireName){const scope=globalScopeErrors(data??{});if(scope.length)field_errors.global_market_scope=scope.join(' ');}

  const name = typeof data?.name === 'string' ? data.name.trim() : '';
  if (!name && (opts.requireName === true || data?.name !== undefined)) {
    field_errors['name'] = 'Product name is required';
  }

  if (data?.slug !== undefined && data.slug !== null && data.slug !== '' && !SLUG_RE.test(String(data.slug))) {
    field_errors['slug'] = 'Slug may only contain lowercase letters, numbers and hyphens';
  }

  if (data?.status !== undefined && data.status !== null && data.status !== '' && !PRODUCT_STATUSES.includes(data.status)) {
    field_errors['status'] = `Status must be one of: ${PRODUCT_STATUSES.join(', ')}`;
  }

  const price = optionalNumber(data?.current_price);
  if (data?.current_price !== undefined && data?.current_price !== null && data?.current_price !== '' && price === null) {
    field_errors['current_price'] = 'Current price must be a number (leave it empty or 0 if unknown — it is never rendered publicly)';
  } else if (price !== null && price < 0) {
    field_errors['current_price'] = 'Current price cannot be negative';
  }

  const prev = optionalNumber(data?.previous_price);
  if (data?.previous_price !== undefined && data?.previous_price !== null && data?.previous_price !== '' && prev === null) {
    field_errors['previous_price'] = 'Previous price must be a number or empty';
  } else if (prev !== null && prev < 0) {
    field_errors['previous_price'] = 'Previous price cannot be negative';
  }

  const rating = optionalNumber(data?.rating);
  if (data?.rating !== undefined && data?.rating !== null && data?.rating !== '' && rating === null) {
    field_errors['rating'] = 'Rating must be a number between 0 and 5';
  } else if (rating !== null && (rating < 0 || rating > 5)) {
    field_errors['rating'] = 'Rating must be between 0 and 5';
  }

  const reviews = optionalInteger(data?.review_count);
  if (data?.review_count !== undefined && data?.review_count !== null && data?.review_count !== '' && reviews === null) {
    field_errors['review_count'] = 'Review count must be a whole number of 0 or more';
  } else if (reviews !== null && reviews < 0) {
    field_errors['review_count'] = 'Review count cannot be negative';
  }

  if (data?.currency !== undefined && data?.currency !== null && data?.currency !== '' && !CURRENCY_RE.test(String(data.currency))) {
    field_errors['currency'] = 'Currency must be a 3-letter code like USD or INR';
  }

  const mojibakeErrors = findReplacementCharFieldErrors(data);
  for (const [field, msg] of Object.entries(mojibakeErrors)) {
    if (!field_errors[field]) field_errors[field] = msg;
  }

  return { field_errors, errors: Object.values(field_errors) };
}

/**
 * Publish validation — our own stricter standard, enforced server-side.
 * Messages are identical to the editor's publish modal so the operator sees
 * the same list before and after the request.
 *
 * UNIT R (owner ruling, 2026-09-26): claim governance extends to product
 * descriptions — the publish gate composes the SHARED claim check
 * (validateProductClaims + the first-person tier assertProductFirstPerson,
 * both in src/lib/seo.ts — one implementation with the article gate). A
 * description carrying an experience/judgment claim with an empty five-field
 * basis REFUSES publication naming the missing basis fields, exactly as the
 * article publish gate does (UNIT P2c).
 */
export function validateProductPublish(data: any, existing: any): string[] {
  const val = (k: string) => {
    const v = data?.[k];
    return v === undefined || v === null ? existing?.[k] : v;
  };
  const errors: string[] = [...globalScopeErrors({...existing,...data,status:'published'})];

  const name = String(val('name') ?? '').trim();
  const img = val('primary_image');
  const cat = val('category_id');
  const brand = val('brand_id');
  const desc = val('short_description');
  const why = val('why_we_recommend');
  const seoT = val('seo_title');
  const seoD = val('seo_description');
  const gUrl = val('global_affiliate_url');
  const iUrl = val('india_affiliate_url');
  const gActive = data?.global_active !== undefined ? data.global_active : existing?.global_active;
  const iActive = data?.india_active !== undefined ? data.india_active : existing?.india_active;

  if (!name) errors.push('Product name is required');
  if (!img) errors.push('Primary image is required');
  if (!cat) errors.push('Category is required');
  if (!brand) errors.push('Brand is required');
  if (!desc) errors.push('Description is required');
  if (!why) errors.push('Why We Recommend It is required');
  if (!seoT) errors.push('SEO title is required');
  if (!seoD) errors.push('Meta description is required');
  if (!(gActive && gUrl) && !(iActive && iUrl)) errors.push('At least one affiliate destination is required');

  // UNIT R: the claim gate (same five basis fields, same refusal shape as the
  // article gate). Runs on the MERGED row so a partial PUT is judged on what
  // would actually publish.
  const merged = {
    name,
    short_description: desc,
    full_description: val('full_description'),
    seo_title: seoT,
    seo_description: seoD,
    why_we_recommend: why,
    buying_advice: val('buying_advice'),
    best_for: val('best_for'),
    benefits: val('benefits'),
    pros: val('pros'),
    cons: val('cons'),
    specifications: val('specifications'),
    test_period: val('test_period'),
    test_method: val('test_method'),
    reviewer_name: val('reviewer_name'),
    reviewer_date: val('reviewer_date'),
    verdict: val('verdict'),
    image_alt: val('image_alt'),
  };
  for (const msg of Object.values(findReplacementCharFieldErrors(merged))) {
    errors.push(msg);
  }
  const claimCheck = validateProductClaims(merged);
  if (!claimCheck.ok && claimCheck.error) errors.push(claimCheck.error);
  const firstPerson = assertProductFirstPerson(merged);
  if (!firstPerson.ok && firstPerson.error) errors.push(firstPerson.error);

  return errors;
}

/**
 * Foreign-key existence checks with operator-readable messages — a stale or
 * hand-edited select value must fail with "pick one from the list", not a
 * FOREIGN KEY constraint error (500).
 */
export function validateReferences(
  db: { prepare: (sql: string) => { get: (...a: any[]) => any } },
  data: any,
): Record<string, string> {
  const field_errors: Record<string, string> = {};
  const checks: Array<[string, string, string]> = [
    ['brand_id', 'brands', 'Selected brand does not exist — choose a brand from the list'],
    ['category_id', 'categories', 'Selected category does not exist — choose a category from the list'],
    ['subcategory_id', 'categories', 'Selected subcategory does not exist — choose a subcategory from the list'],
  ];
  for (const [field, table, message] of checks) {
    const v = data?.[field];
    if (v === undefined || v === null || v === '') continue;
    const row = db.prepare(`SELECT id FROM ${table} WHERE id = ?`).get(v);
    if (!row) field_errors[field] = message;
  }
  return field_errors;
}
