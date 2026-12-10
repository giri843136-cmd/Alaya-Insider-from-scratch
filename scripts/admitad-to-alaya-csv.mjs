#!/usr/bin/env node
/**
 * Admitad feed (CSV or XML) → the site's product-import CSV.
 *
 *   node scripts/admitad-to-alaya-csv.mjs feed.xml \
 *     --department "Fashion" --category "Dresses" \
 *     --deeplink-template "https://rzekl.com/g/gf807z8tar55b15ccae6312b8f391a/" \
 *     --department "Home & Kitchen" --category "Storage & Organisation" \
 *     --out alaya-import.csv --images images-to-review.csv --limit 200
 *
 * Why a script and not an automatic sync: the site's importer refuses unknown
 * categories and refuses images that are not already on the site, and every
 * product it creates must be written up by a human before it can be published.
 * An unattended feed would produce thin, imageless pages. This produces a file
 * a person reviews and imports — the honest half of the pipeline.
 *
 * The conversion rules live in src/lib/admitad-feed.ts (tested there); this
 * file is only arguments, files and the run report.
 */
import { readFileSync, writeFileSync } from 'node:fs';

// The conversion rules are TypeScript (src/lib/admitad-feed.ts) so jest can
// test them directly; Node runs them through its type stripping. That pairing
// makes Node print one MODULE_TYPELESS notice — it says nothing about
// correctness, and `npm run import:admitad` silences exactly that code.
const {
  parseFeed, convertFeed, describeMapping, toSiteCsv, toImageReviewCsv,
  SITE_COLUMNS, SITE_COLUMNS_WITH_IMAGES,
} = await import('../src/lib/admitad-feed.ts');

const argv = process.argv.slice(2);
const flags = new Map();
const positional = [];

for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i];
  if (arg.startsWith('--')) {
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      flags.set(key, true);
    } else {
      flags.set(key, next);
      i += 1;
    }
  } else {
    positional.push(arg);
  }
}

const input = flags.get('in') || positional[0];
if (!input || input === true) {
  console.error(`
Usage: npm run import:admitad -- <feed.csv|feed.xml> [options]

       (or: node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON \
              scripts/admitad-to-alaya-csv.mjs <feed.csv|feed.xml> [options])

  Both formats are read: Admitad's export link ends "&format=xml" or
  "&format=csv", and the file decides — no flag needed.

  --department "Home & Kitchen"     existing level-1 department
  --category "Storage"              existing level-2 category (required)
  --subcategory "Baskets"           existing level-3 subcategory (optional)
  --map categories.json             {"<their category text>": "Dept>Category>Sub"}
  --out alaya-import.csv            default: alaya-import.csv
  --images images-to-review.csv     where the image URLs are listed
  --limit 200                       stop after N rows (a feed is 10k+)
  --deeplink-template <url>         your deeplink base, e.g.
                                    https://rzekl.com/g/gf807z8tar55b15ccae6312b8f391a/
                                    raw store URLs (aliexpress/chicme pages) are
                                    wrapped into it, so every row can pay
  --tracking-id <id>                Admitad tracking id, if you use one
  --store-label "AliExpress"        what the buy button calls the shop
  --cta-label "Shop on AliExpress"
  --network "Admitad"
  --supplier-images                 the supplier has PERMITTED use of its
                                    listing images: emit primary_image +
                                    image_source=supplier-permissioned, and the
                                    site's import copies each file into its own
                                    media library (allowlisted hosts only)
  --sync-source ajio                mark every converted row as tracked by the
                                    hourly marketplace sync for that source, so
                                    price and stock keep updating after import
  --allow-no-link                   keep rows with no affiliate link
  --delimiter ";"                   override delimiter sniffing
`);
  process.exit(2);
}

const categoryFlag = flags.get('category');
const hasMap = flags.get('map') && flags.get('map') !== true;
if ((!categoryFlag || categoryFlag === true) && !hasMap) {
  console.error('Missing --category. Every imported product needs an existing category (the importer never creates one).');
  console.error('Either pass --category, or pass --map with a path for every category the feed uses.');
  process.exit(2);
}
const category = categoryFlag && categoryFlag !== true ? String(categoryFlag) : '';

let deeplinkTemplate = '';
if (flags.get('deeplink-template') && flags.get('deeplink-template') !== true) {
  deeplinkTemplate = String(flags.get('deeplink-template')).trim();
  if (!/^https?:\/\//i.test(deeplinkTemplate)) {
    console.error('--deeplink-template must be an absolute http(s) URL — copy the "affiliate link" from Admitad.');
    process.exit(2);
  }
}

const outPath = flags.get('out') && flags.get('out') !== true ? String(flags.get('out')) : 'alaya-import.csv';
const imagesPath = flags.get('images') && flags.get('images') !== true ? String(flags.get('images')) : '';

let categoryMap;
if (flags.get('map') && flags.get('map') !== true) {
  categoryMap = JSON.parse(readFileSync(String(flags.get('map')), 'utf8'));
}

const text = readFileSync(String(input), 'utf8');
const feed = parseFeed(text, flags.get('delimiter') && flags.get('delimiter') !== true ? String(flags.get('delimiter')) : undefined);

if (feed.header.length === 0) {
  console.error('The file has no header row — nothing to convert.');
  process.exit(1);
}

const mapping = describeMapping(feed.header);
const missing = ['name', 'url'].filter((f) => !mapping[f]);
if (missing.length > 0) {
  console.error(`No column found for: ${missing.join(', ')}. Header was:\n  ${feed.header.join(', ')}`);
  process.exit(1);
}

const result = convertFeed(feed, {
  department: flags.get('department') && flags.get('department') !== true ? String(flags.get('department')) : '',
  category,
  subcategory: flags.get('subcategory') && flags.get('subcategory') !== true ? String(flags.get('subcategory')) : '',
  categoryMap,
  network: flags.get('network') && flags.get('network') !== true ? String(flags.get('network')) : 'Admitad',
  brand: flags.get('brand') && flags.get('brand') !== true ? String(flags.get('brand')) : '',
  storeLabel: flags.get('store-label') && flags.get('store-label') !== true ? String(flags.get('store-label')) : 'AliExpress',
  ctaLabel: flags.get('cta-label') && flags.get('cta-label') !== true ? String(flags.get('cta-label')) : 'Shop on AliExpress',
  trackingId: flags.get('tracking-id') && flags.get('tracking-id') !== true ? String(flags.get('tracking-id')) : '',
  limit: flags.get('limit') && flags.get('limit') !== true ? Number(flags.get('limit')) : undefined,
  allowNoLink: flags.get('allow-no-link') === true,
  deeplinkTemplate,
  supplierImages: flags.get('supplier-images') === true,
  // Marketplace sync membership: --sync-source ajio makes every converted row
  // eligible for the hourly price/stock sync. Left off, rows are imported once
  // and never updated — the drift the owner ruled out on 2026-12-10.
  syncSource: flags.get('sync-source') && flags.get('sync-source') !== true ? String(flags.get('sync-source')) : '',
});

// A supplier bucket with no mapping entry converts under the default category —
// which is how 89 lipsticks and sunscreens were once filed as "Dresses". With a
// map supplied, an uncovered bucket means the map is incomplete: say so and write
// nothing, so a plausible-looking file never reaches the importer.
if (categoryMap && result.unmappedBuckets.length > 0) {
  console.error('\n  REFUSED — the map does not cover every category in this feed:\n');
  for (const { bucket, rows } of result.unmappedBuckets) {
    console.error(`    ${String(rows).padStart(5)} row(s)  ${bucket}`);
  }
  console.error(`\n  Nothing was written. Add these to ${flags.get('map')} as "Supplier bucket": "Department>Category>Subcategory",`);
  console.error('  or as an ordered rule list when the bucket holds different kinds of product.');
  console.error('  Run with --dump-categories to get the list as a JSON skeleton.');
  process.exit(1);
}

const columns = flags.get('supplier-images') === true ? SITE_COLUMNS_WITH_IMAGES : SITE_COLUMNS;
writeFileSync(outPath, toSiteCsv(result.rows, columns), 'utf8');
if (imagesPath) writeFileSync(imagesPath, toImageReviewCsv(result.imagesToReview), 'utf8');

const line = (label, value) => console.log(`  ${label.padEnd(22)} ${value}`);
console.log('\nAdmitad → Alaya import\n');
console.log(`  feed format             ${feed.delimiter === '\t' ? 'tab-separated' : feed.delimiter === 'xml' ? 'xml' : `${feed.delimiter === ';' ? 'semicolon' : 'comma'}-separated`}`);
console.log('  columns used');
for (const [field, column] of Object.entries(mapping)) {
  line(field, column || '— (not in feed)');
}
const rowCategories = new Map();
for (const row of feed.rows) {
  const name = row.category || row.categoryid || '— none —';
  rowCategories.set(name, (rowCategories.get(name) || 0) + 1);
}
if (rowCategories.size > 0) {
  console.log('\n  categories in this feed (their name → rows)');
  const sorted = [...rowCategories.entries()].sort((a, b) => b[1] - a[1]);
  for (const [name, count] of sorted.slice(0, 15)) {
    console.log(`    ${String(count).padStart(5)}  ${name}`);
  }
  if (sorted.length > 15) console.log(`    …and ${sorted.length - 15} more`);
}

const dumpPath = flags.get('dump-categories') && flags.get('dump-categories') !== true
  ? String(flags.get('dump-categories'))
  : '';
if (dumpPath) {
  const starter = {};
  for (const name of [...rowCategories.keys()].sort()) starter[name] = '';
  writeFileSync(dumpPath, `${JSON.stringify(starter, null, 2)}\n`, 'utf8');
  console.log(`\n  wrote ${dumpPath} — fill each value with "Department>Category>Subcategory"`);
  console.log('  (an existing path on the site), then re-run with --map ' + dumpPath);
}

if (result.placements.length > 0) {
  const byCategory = new Map();
  for (const p of result.placements) byCategory.set(p.category, (byCategory.get(p.category) || 0) + 1);
  console.log('\n  where each row lands');
  for (const [category, count] of [...byCategory.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${String(count).padStart(5)}  ${category}`);
  }
  const byRule = new Map();
  for (const p of result.placements) byRule.set(p.why, (byRule.get(p.why) || 0) + 1);
  const specific = [...byRule.entries()].filter(([why]) => why !== 'bucket' && why !== 'operator default');
  if (specific.length > 0) {
    console.log('\n  rows placed by a title rule (the rest follow their supplier category)');
    for (const [why, count] of specific.sort((a, b) => b[1] - a[1])) {
      console.log(`    ${String(count).padStart(5)}  ${why}`);
    }
  }
}

console.log('\n  result');
line('rows read', result.stats.read);
line('rows written', result.stats.written);
line('rows skipped', result.stats.skipped);
line('images to review', result.imagesToReview.length);
line('links that earn nothing', result.linkWarnings.length);
if (deeplinkTemplate) line('deeplink base', deeplinkTemplate);
console.log(`\n  wrote ${outPath}${imagesPath ? ` and ${imagesPath}` : ''}`);

if (result.linkWarnings.length > 0) {
  console.log('\n  These rows carry a link that is not a recognised affiliate redirect —');
  console.log('  as written they would earn nothing:');
  for (const w of result.linkWarnings.slice(0, 5)) console.log(`    line ${w.line}: ${w.name} → ${w.url}`);
  if (result.linkWarnings.length > 5) console.log(`    …and ${result.linkWarnings.length - 5} more`);
}

if (result.skipped.length > 0) {
  const byReason = new Map();
  for (const s of result.skipped) byReason.set(s.reason, (byReason.get(s.reason) || 0) + 1);
  console.log('\n  Skipped, by reason:');
  for (const [reason, count] of byReason) console.log(`    ${count.toString().padStart(5)}  ${reason}`);
}

if (result.renamedTitles.length > 0) {
  console.log(`\n  ${result.renamedTitles.length} title(s) collided and now carry their colour:`);
  for (const r of result.renamedTitles.slice(0, 5)) console.log(`    line ${r.line}: ${r.from}\n              → ${r.to}`);
  if (result.renamedTitles.length > 5) console.log(`    …and ${result.renamedTitles.length - 5} more`);
}

if (result.brands.length > 0) {
  console.log('\n  Brands named by this feed. A brand the site does not have is created');
  console.log('  from your own file and reported back — a CATEGORY never is:');
  for (const b of result.brands.slice(0, 12)) console.log(`    ${b}`);
  if (result.brands.length > 12) console.log(`    …and ${result.brands.length - 12} more`);
}

if (flags.get('supplier-images') === true && result.imagesToReview.length > 0) {
  console.log(`
  IMAGES INCLUDED, on the brand's permission: ${result.imagesToReview.length} rows carry
  primary_image = the supplier URL and image_source=supplier-permissioned.
  The site's import downloads each file ONCE into its own media library and
  stores the local path, so nothing stays hot-linked. It does at most 400 images
  per run and reuses what is already stored, so this file takes a few runs to
  finish; do not pass ?fetchImages=0.
`);
} else if (result.imagesToReview.length > 0) {
  console.log(`
  Next, and not optional: ${result.imagesToReview.length} products came with supplier image URLs.
  A listing image is Program Content and must not be stored, so none of them was
  imported. With the supplier's permission: download, upload to the media library,
  and fill primary_image + image_source=supplier-permissioned. Without it, leave
  the image empty or make your own.
`);
}

console.log(`  Then: Admin → Import → upload ${outPath} → review the dry run → import as drafts.\n`);
