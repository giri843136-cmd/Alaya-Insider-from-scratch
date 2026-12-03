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
const { deriveSupplierCopy, cleanShortDescription } = await import('../src/lib/product-copy.ts');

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
const partBytes = Number(flags.get('part-bytes') || 1_000_000);

const text = readFileSync(input, 'utf8');
const rows = readCsv(text);
if (!rows.length) {
  console.error('No rows parsed from', input);
  process.exit(1);
}

const COLUMNS = [
  'name', 'category', 'global_affiliate_url',
  'primary_image', 'image_source', 'image_alt',
  'short_description', 'full_description', 'specifications',
  'why_we_recommend', 'best_for', 'buying_advice', 'benefits',
  'seo_title', 'seo_description', 'canonical_url', 'focus_keyword',
];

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
    colour: specs.Color || specs.Colour,
    sizes: specs.Size || specs.Sizes,
  });

  // A teaser carrying a superlative would refuse the whole row at publish time
  // (the display gate strips the sentence anyway) — drop just that sentence.
  let short = row.short_description || '';
  const cleaned = cleanShortDescription(short);
  if (cleaned !== short) {
    if (cleaned) report.shortDescriptionRewritten += 1;
    short = cleaned;
  }
  // A teaser that was nothing BUT a claim leaves no description at all, and the
  // publish gate needs one. Fall back to the first claim-free sentence of the
  // long description — still the supplier's words, just a different sentence.
  if (!short.trim() && row.full_description) {
    short = cleanShortDescription(String(row.full_description).split(/(?<=[.!?])\s+/).slice(0, 6).join(' '));
    if (short) report.shortDescriptionRecoveredFromFull = (report.shortDescriptionRecoveredFromFull || 0) + 1;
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
    name: row.name,
    category: row.category,
    global_affiliate_url: row.global_affiliate_url,
    primary_image: row.primary_image,
    image_source: row.image_source,
    image_alt: copy_safe(row.image_alt, row.name),
    short_description: short,
    full_description: row.full_description,
    specifications: specCell,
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
  shortDescriptionRecoveredFromFull: report.shortDescriptionRecoveredFromFull || 0,
  rowsWithoutSupplierDescription: report.noDescription.length,
  rowsWithoutSupplierDescriptionNames: report.noDescription.slice(0, 40),
  parts: parts.map((p) => ({ file: p.file, rows: p.rows, bytes: existsSync(p.file) ? readFileSync(p.file).length : 0 })),
}, null, 1));
