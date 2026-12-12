#!/usr/bin/env node
/**
 * Enrich a product-import CSV with the editorial fields the site needs before a
 * product can be published — derived, never invented.
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON \
 *     scripts/enrich-product-copy.mjs \
 *       --in imports/chicme/alaya-chicme-1539-full.csv \
 *       --out imports/chicme/alaya-chicme-1539-enriched.csv \
 *       --parts imports/chicme/alaya-chicme-enriched \
 *       --part-bytes 1000000
 *
 * Why: the publish gate requires Why We Recommend, an SEO title and a meta
 * description (src/lib/product-write-validation.ts). On an imported catalogue
 * those three — plus Best For, Key Benefits, Specifications, Buying Advice,
 * canonical and focus keyword — are empty for every row, so nothing can go
 * live. The rules in src/lib/product-copy.ts lift them out of the supplier's
 * own description text; this file is only files and report.
 *
 * Pro/Con lists are NOT written. A downside is something a person finds by
 * using the product; a supplier's marketing copy cannot supply one.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

// product-copy.ts has no path aliases (so plain Node can load it); the site's
// own CSV reader lives behind '@/lib/…' aliases, so this script carries a
// minimal RFC-4180 reader instead and leaves the real parser to the guard test.
const {
  deriveSupplierCopy, cleanShortDescription, stripSupplierTemplate, stripCategoryEcho,
  describeProduct, labelledOccasion, labelledUsage, labelledCare,
} = await import('../src/lib/product-copy.ts');

function readCsv(text) {
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const records = [];
  let record = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
      continue;
    }
    if (ch === '"') { quoted = true; continue; }
    if (ch === ',') { record.push(cell); cell = ''; continue; }
    if (ch === '\n') { record.push(cell); records.push(record); record = []; cell = ''; continue; }
    cell += ch;
  }
  if (cell !== '' || record.length) { record.push(cell); records.push(record); }
  const header = records.shift() || [];
  return records
    .filter((r) => r.some((v) => String(v).trim() !== ''))
    .map((r) => Object.fromEntries(header.map((h, idx) => [h, r[idx] ?? ''])));
}

const argv = process.argv.slice(2);
const flags = new Map();
for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i];
  if (!arg.startsWith('--')) continue;
  const key = arg.slice(2);
  const next = argv[i + 1];
  if (next === undefined || next.startsWith('--')) { flags.set(key, true); continue; }
  flags.set(key, next);
  i += 1;
}

const input = flags.get('in') || flags.get('input');
const output = flags.get('out') || flags.get('output');
if (!input || !output) {
  console.error('Usage: enrich-product-copy.mjs --in <csv> --out <csv> [--parts <prefix>] [--part-bytes <n>]');
  process.exit(2);
}
const partPrefix = typeof flags.get('parts') === 'string' ? flags.get('parts') : '';
/**
 * The publication status the file should carry. Absent = the converter's
 * 'draft'. When the operator says a batch is ready to publish, the STATUS IS
 * PART OF THE FILE: the importer reads it, the publish gate judges each row on
 * its merged values, and a row that would fail is refused with its reason
 * named. Nothing is published behind the operator's back and nothing is left
 * in a half-state that only an editor can finish.
 */
const statusFlag = typeof flags.get('status') === 'string' ? flags.get('status') : '';
const partBytes = Number(flags.get('part-bytes') || 1_000_000);

const text = readFileSync(input, 'utf8');
const rows = readCsv(text);
if (!rows.length) {
  console.error('No rows parsed from', input);
  process.exit(1);
}

/**
 * EVERY input column survives, in place, then the derived ones are added or
 * rewritten. The first version of this script emitted a fixed 17-column list,
 * so a feed's brand, department, category, tracking id, destination and
 * network were silently dropped and the enriched file stopped being an import
 * file — the exact failure the repo refuses elsewhere ("nothing is silently
 * dropped").
 */
const DERIVED = [
  'short_description', 'full_description', 'specifications',
  'why_we_recommend', 'best_for', 'buying_advice', 'benefits',
  'seo_title', 'seo_description', 'canonical_url', 'focus_keyword',
];
const inputHeader = Object.keys(rows[0] || {});
const COLUMNS = [...inputHeader, ...DERIVED.filter((c) => !inputHeader.includes(c))];

/**
 * Remove a supplier's category label from the END of a sentence only. The label
 * is often a word the product name also contains ("Kurta Suit Sets" in a kurta
 * set's name), so a global replace would mangle the name.
 */
function stripTrailingLabel(text, label) {
  const body = String(text || '');
  const want = String(label || '').trim();
  if (!body || want.length < 3) return body;
  const escaped = want.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`[,\\s]+${escaped}\\s*[.!]?$`, 'i');
  return body.replace(re, (m) => (m.match(/[.!]$/) ? m.slice(-1) : '')).replace(/\s{2,}/g, ' ').trim();
}

function cell(value) {
  const v = String(value ?? '');
  return /[\",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

const report = {
  rows: rows.length,
  why: 0, bestFor: 0, benefits: 0, specifications: 0,
  seoTitle: 0, seoDescription: 0, canonical: 0, focusKeyword: 0,
  shortDescriptionRewritten: 0,
  noDescription: [],
};

const lines = [COLUMNS.join(',')];
for (const row of rows) {
  // The specifications cell is "Colour: X|Size: S,M|Material: …".
  const specs = Object.fromEntries(
    String(row.specifications || '')
      .split('|')
      .map((pair) => pair.split(/\s*:\s*(.+)/))
      .filter((pair) => pair.length >= 2 && pair[0].trim())
      .map(([k, v]) => [k.trim(), v]),
  );
  const copy = deriveSupplierCopy({
    name: row.name,
    slug: row.slug,
    description: row.full_description,
    colour: specs.Color || specs.Colour || row.color,
    sizes: specs.Size || specs.Sizes || row.size,
    // The feed states these in its own columns; they are facts it wrote, so
    // they can be quoted. A blank cell leaves the field out.
    audience: row.gender,
    care: specs.Care,
    usage: labelledUsage(row.full_description),
  });

  // A teaser carrying a superlative would refuse the whole row at publish time
  // (the display gate strips the sentence anyway) — drop just that sentence.
  // The supplier's template clauses ("perfect for Casual occasion.",
  // "Suggested care is to …") and the category label typed again at the end of
  // the description are scaffolding, not description. Removed before anything
  // else reads the text; every fact they carried survives in the fields below.
  let short = stripSupplierTemplate(row.short_description || '');
  /**
   * The supplier's category path, segment by segment
   * ("Women > Makeup > Makeup Accessories"): its descriptions end with one or
   * more of those labels, sometimes with a filler adjective in front
   * ("… Chrome Feminine Makeup", "… Gold Rush8 Classic"). Each label and each
   * filler is removed from the END only, so a word that is part of the product
   * name is never touched.
   */
  const supplierSegments = String(row.supplier_category || '')
    .split('>')
    .map((seg) => seg.trim())
    .filter((seg) => seg.length >= 3);
  const supplierLabel = supplierSegments[supplierSegments.length - 1] || '';
  short = stripCategoryEcho(short, supplierLabel);
  for (const segment of supplierSegments.slice().reverse()) short = stripTrailingLabel(short, segment);
  short = short.replace(/(?:[,\s]+(?:classic|feminine|masculine|universal))+\s*[.!]?$/i, '').trim();
  if (short && !/[.!?]$/.test(short)) short = `${short}.`;
  const cleaned = cleanShortDescription(short);
  if (cleaned !== short) {
    if (cleaned) report.shortDescriptionRewritten += 1;
    short = cleaned;
  }
  // A teaser that was nothing BUT a claim leaves no description at all, and the
  // publish gate needs one. Fall back to the first claim-free sentence of the
  // long description — still the supplier's words, just a different sentence.
  if (!short.trim() && row.full_description) {
    short = cleanShortDescription(stripSupplierTemplate(String(row.full_description)).split(/(?<=[.!?])\s+/).slice(0, 6).join(' '));
    if (short) report.shortDescriptionRecoveredFromFull = (report.shortDescriptionRecoveredFromFull || 0) + 1;
  }

  /**
   * A TEASER THAT IS JUST THE TITLE AGAIN is a thin page. Once the supplier's
   * template and its repeated category are gone, that is exactly what this
   * feed leaves behind ("Yellow, Women Floral Print Straight Kurta & Palazzos
   * Set."). The facts the row states are written out instead — see
   * describeProduct, which invents nothing.
   */
  const nameKey = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const echoesTitle = nameKey(short).length > 0 && nameKey(row.name).includes(nameKey(short).replace(/ (in|available) .*$/, ''));
  const described = describeProduct({
    name: row.name,
    colour: specs.Color || specs.Colour || row.color,
    sizes: specs.Size || specs.Sizes || row.size,
    audience: row.gender,
    // Only an occasion a shopper recognises (see labelledOccasion): "Universal"
    // is a Google age bucket and "Occasion occasion" is the feed colliding with
    // itself, so neither is repeated into the page.
    occasion: labelledOccasion(row.full_description),
    careText: specs.Care || labelledCare(row.full_description),
    supplierText: short,
  });
  if (echoesTitle || short.trim().length < 40) {
    short = described.short;
    report.shortDescriptionRewritten = (report.shortDescriptionRewritten || 0) + 1;
  }
  /**
   * The LONG description is repaired the same way, and for the same reason: the
   * product page renders it under "Product details", so the supplier's template
   * would be printed to shoppers ("… perfect for Occasion occasion. Suggested
   * care is to Machine wash."). Scaffolding goes; the facts it carried stay.
   * When nothing but the product's own name is left, the composed description
   * takes over.
   */
  let cleanedFull = stripCategoryEcho(stripSupplierTemplate(row.full_description || ''), supplierLabel);
  for (const segment of supplierSegments.slice().reverse()) cleanedFull = stripTrailingLabel(cleanedFull, segment);
  cleanedFull = cleanedFull.replace(/(?:[,\s]+(?:classic|feminine|masculine|universal))+\s*[.!]?$/i, '').trim();
  if (cleanedFull && !/[.!?]$/.test(cleanedFull)) cleanedFull = `${cleanedFull}.`;
  let fullDescription = row.full_description;
  if (nameKey(cleanedFull).length > nameKey(row.name).length + 25) {
    fullDescription = cleanedFull;
    report.fullDescriptionRepaired = (report.fullDescriptionRepaired || 0) + 1;
  } else if (row.full_description) {
    fullDescription = described.full;
    report.fullDescriptionComposed = (report.fullDescriptionComposed || 0) + 1;
  }

  const specCell = Object.entries(copy.specifications)
    .filter(([, v]) => String(v).trim())
    .map(([k, v]) => `${k}: ${v}`)
    .join('|');

  if (copy.why_we_recommend) report.why += 1; else report.noDescription.push(row.name);
  if (copy.best_for) report.bestFor += 1;
  if (copy.benefits.length) report.benefits += 1;
  if (specCell) report.specifications += 1;
  if (copy.seo_title) report.seoTitle += 1;
  if (copy.seo_description) report.seoDescription += 1;
  if (copy.canonical_url) report.canonical += 1;
  if (copy.focus_keyword) report.focusKeyword += 1;

  const out = {
    ...row,
    image_alt: copy_safe(row.image_alt, row.name),
    ...(statusFlag ? { status: statusFlag } : {}),
    short_description: short,
    full_description: fullDescription,
    specifications: specCell || row.specifications,
    why_we_recommend: copy.why_we_recommend,
    best_for: copy.best_for,
    buying_advice: copy.buying_advice,
    benefits: copy.benefits.join('; '),
    seo_title: copy.seo_title,
    seo_description: copy.seo_description,
    canonical_url: copy.canonical_url,
    focus_keyword: copy.focus_keyword,
  };
  lines.push(COLUMNS.map((c) => cell(out[c])).join(','));
}

function copy_safe(a, b) { return (a && String(a).trim()) || String(b || '').trim(); }

mkdirSync(dirname(output) || '.', { recursive: true });
const body = `${lines.join('\n')}\n`;
writeFileSync(output, body, 'utf8');

let parts = [];
if (partPrefix) {
  // Split on whole lines so no part ever ends mid-row; each part carries the
  // header, so any part is a complete import on its own (the admin panel caps a
  // single submission).
  const header = lines[0];
  let chunk = [];
  let bytes = header.length + 1;
  const flush = () => {
    if (!chunk.length) return;
    const file = `${partPrefix}-part-${parts.length + 1}.csv`;
    writeFileSync(file, `${[header, ...chunk].join('\n')}\n`, 'utf8');
    parts.push({ file, rows: chunk.length });
    chunk = [];
    bytes = header.length + 1;
  };
  for (const line of lines.slice(1)) {
    if (bytes + line.length + 1 > partBytes && chunk.length) flush();
    chunk.push(line);
    bytes += line.length + 1;
  }
  flush();
}

console.log(JSON.stringify({
  input, output, bytes: Buffer.byteLength(body), rows: report.rows,
  filled: {
    why_we_recommend: report.why,
    best_for: report.bestFor,
    benefits: report.benefits,
    specifications: report.specifications,
    seo_title: report.seoTitle,
    seo_description: report.seoDescription,
    canonical_url: report.canonical,
    focus_keyword: report.focusKeyword,
  },
  shortDescriptionRewritten: report.shortDescriptionRewritten,
  fullDescriptionRepaired: report.fullDescriptionRepaired || 0,
  fullDescriptionComposed: report.fullDescriptionComposed || 0,
  shortDescriptionRecoveredFromFull: report.shortDescriptionRecoveredFromFull || 0,
  rowsWithoutSupplierDescription: report.noDescription.length,
  rowsWithoutSupplierDescriptionNames: report.noDescription.slice(0, 40),
  parts: parts.map((p) => ({ file: p.file, rows: p.rows, bytes: existsSync(p.file) ? readFileSync(p.file).length : 0 })),
}, null, 1));
