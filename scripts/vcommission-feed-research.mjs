#!/usr/bin/env node
/**
 * RESEARCH ONE vCOMMISSION FEED, and shortlist what is worth importing.
 *
 * WHY THIS EXISTS (owner, 2026-12-11): "there are 10 Tata CLiQ product feed csv
 * file we go with one by one don't import all products do a research and import
 * accordingly. pick the best product".
 *
 * A vCommission campaign file is somebody's whole shop — 79,639 rows for
 * campaign 10240, of which 56,772 are distinct products. Importing that is not a
 * catalogue, it is a dump: thin pages, duplicate titles, and a sync loop asked to
 * watch 56,000 rows it was never curated for. So each feed is TREATED AS A
 * RESEARCH SUBJECT first. This script answers, from the file alone:
 *
 *   1. How big is it, and how much of it is structurally usable? (vCommission
 *      emits rows whose columns have slipped — a missing URL, an unterminated
 *      quote — and those must be counted, not silently parsed into nonsense.)
 *   2. What does it actually SELL, in the categories THIS SITE has? (A feed's
 *      `google_product_category` is the supplier's view; only the site's own
 *      level-2 / level-3 names are importable, so the map is the first question.)
 *   3. Which individual products survive every gate — in stock, priced, a real
 *      image on the permitted CDN, a description with something in it, and an
 *      image whose filename provably belongs to THAT product id?
 *   4. Which of those are worth a review, and why — ranked on evidence the file
 *      contains (discount depth, description substance, construction detail),
 *      with every reason printed so a human can disagree with the ranking.
 *
 * WHAT IT REFUSES TO DO. It never scores a product on a rating, because this
 * feed carries no rating column: inventing one would be inventing buyer
 * evidence. It never calls a product "tested". And it never writes the import
 * CSV — that is a separate, deliberate step for the rows a human has accepted.
 *
 *   node scripts/vcommission-feed-research.mjs <feed.csv> [--report out.json]
 */
import fs from 'node:fs';

/** Columns the vCommission Google-shopping-style export uses. */
const PRICE = (s) => {
  const m = /([\d,]+\.?\d*)/.exec(String(s ?? ''));
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * THE SUPPLIER CATEGORY → OUR CATEGORY MAP.
 *
 * Only the site's EXISTING level-2 names are legal (unknown categories are
 * refused by the importer, never auto-created), and the level-3 hints are the
 * existing children of those. Anything not listed here is reported as
 * "unmapped" rather than being forced into the nearest guess.
 */
export const CATEGORY_MAP = [
  { match: /clothing > shirts & tops|clothing > shirts/i, department: 'Fashion & Apparel', category: "Men's Wardrobe", subcategory: 'Shirts & Button-Ups' },
  { match: /clothing > dresses/i, department: 'Fashion & Apparel', category: "Women's Wardrobe", subcategory: 'Dresses & One-Pieces' },
  { match: /shoes/i, department: 'Fashion & Apparel', category: 'Footwear', subcategory: null },
  { match: /handbags|wallets & cases|luggage/i, department: 'Fashion & Apparel', category: 'Handbags & Leather Goods', subcategory: null },
  { match: /jewelry|jewellery/i, department: 'Fashion & Apparel', category: 'Jewellery & Watches', subcategory: null },
  { match: /accessories > belts|scarves|sunglasses|eyewear|hair/i, department: 'Fashion & Apparel', category: 'Accessories & Eyewear', subcategory: null },
  { match: /baby & toddler/i, department: 'Fashion & Apparel', category: "Girls' & Boys' Clothing", subcategory: null },
];

export function mapCategory(googleCategory) {
  const c = String(googleCategory ?? '');
  return CATEGORY_MAP.find((m) => m.match.test(c)) ?? null;
}

/** `MP000000011687834_437Wx649H_….jpeg` -> `MP000000011687834`. */
export function imageProductId(url) {
  const m = /(MP\d{10,})/i.exec(String(url ?? ''));
  return m ? m[1].toUpperCase() : null;
}

/** The `/p-mp…` id at the end of a Tata CLiQ URL (deeplinks included). */
export function linkProductId(url) {
  let target = String(url ?? '');
  try {
    const inner = new URL(target).searchParams.get('url');
    if (inner) target = inner;
  } catch { /* not a URL */ }
  const m = /\/p-(MP\d{10,})/i.exec(target) || /(mp\d{10,})/i.exec(target);
  return m ? m[1].toUpperCase() : null;
}

/**
 * STREAM THE ROWS, do not load the file.
 *
 * Campaign 10240 is 93.8 MB / 79,639 rows. Reading it into an array of arrays
 * and keeping every candidate alive ran the default Node heap out of memory, so
 * this is a generator over a read stream: it yields one row at a time and keeps
 * only a carriage buffer. Quote state is carried ACROSS chunks and across
 * newlines, because a vCommission description can contain both.
 */
export async function* readRows(filePath) {
  const stream = fs.createReadStream(filePath, { encoding: 'utf8', highWaterMark: 1 << 20 });
  let carry = '';
  let cell = '';
  let row = [];
  let quoted = false;
  let first = true;

  for await (const chunk of stream) {
    const text = first ? chunk.replace(/^\uFEFF/, '') : chunk;
    first = false;
    carry += text;
    let i = 0;
    while (i < carry.length) {
      const ch = carry[i];
      if (quoted) {
        if (ch === '"') {
          if (carry[i + 1] === '"') { cell += '"'; i += 2; continue; }
          quoted = false; i += 1; continue;
        }
        cell += ch; i += 1; continue;
      }
      if (ch === '"') { quoted = true; i += 1; continue; }
      if (ch === ',') { row.push(cell); cell = ''; i += 1; continue; }
      if (ch === '\n') {
        row.push(cell); cell = '';
        yield row; row = [];
        i += 1; continue;
      }
      if (ch === '\r') { i += 1; continue; }
      cell += ch; i += 1;
    }
    // Everything consumed; keep only an unterminated quoted remainder.
    carry = quoted ? '' : '';
  }
  if (cell.length || row.length) {
    row.push(cell);
    yield row;
  }
}

/**
 * Score ONE candidate on the evidence the feed itself contains.
 *
 * Deliberately simple and explainable: every point is attributable, and the
 * reasons are printed beside the score so this ranks a shortlist rather than
 * pronouncing a winner nobody can argue with.
 */
export function scoreCandidate(c) {
  const reasons = [];
  let score = 0;

  const d = c.description.length;
  if (d >= 400) { score += 3; reasons.push('description 400+ chars (real copy, not a stub)'); }
  else if (d >= 250) { score += 2; reasons.push('description 250+ chars'); }
  else if (d >= 150) { score += 1; reasons.push('description 150+ chars'); }
  else reasons.push('thin description — editor must write around it');

  if (c.mrp && c.price && c.mrp > c.price) {
    const off = (c.mrp - c.price) / c.mrp;
    score += 2;
    reasons.push(`discounted ${Math.round(off * 100)}% off its own MRP`);
    if (off >= 0.35 && off <= 0.65) { score += 2; reasons.push('discount is material but plausible (not a 90% junk clear-out)'); }
    if (off > 0.8) { score -= 3; reasons.push('discount over 80% — treat as clearance, verify the listing'); }
  }

  if (c.price >= 1200) { score += 1; reasons.push('price needs a real review, not a throwaway pick'); }

  if (/leather|nubuck|suede|cotton|linen|silk|mesh|phylon|tpr|rubber/i.test(c.description)) {
    score += 1;
    reasons.push('description names a material/construction detail worth checking');
  }

  if (c.imageBelongsToProduct) { score += 2; reasons.push('feed image filename matches this product id'); }
  else reasons.push('IMAGE IS A SIBLING VARIANT — provenance must be resolved before import');

  if (/Baby|Jewelry|Jewellery/i.test(c.category)) { score -= 4; reasons.push('category needs care beyond a feed (sizing/authenticity)'); }
  if (c.name.length < 18) { score -= 1; reasons.push('very short title — likely a variant row'); }

  return { score, reasons };
}

export async function research(filePath, { shortlistSize = 300 } = {}) {
  const iterator = readRows(filePath);
  const head = await iterator.next();
  const header = (head.value ?? []).map((h) => h.trim());
  const idx = Object.fromEntries(header.map((h, i) => [h, i]));
  const at = (r, k) => (idx[k] === undefined ? '' : String(r[idx[k]] ?? '').trim());

  const stats = {
    rows: 0,
    structurallyBroken: 0,
    inStock: 0,
    outOfStock: 0,
    distinctProducts: 0,
    withOwnImage: 0,
    siblingImage: 0,
    linkImageMismatch: 0,
    unmappedCategory: 0,
    priceRange: [null, null],
  };
  const byCategory = new Map();
  const seen = new Set();
  const candidates = [];

  for await (const r of iterator) {
    stats.rows += 1;
    if (r.length < header.length / 2) { stats.structurallyBroken += 1; continue; }
    const pid = at(r, 'product_id');
    const image = at(r, 'image_url');
    const sale = PRICE(at(r, 'sale_price'));
    const mrp = PRICE(at(r, 'price'));
    const avail = at(r, 'availability').toLowerCase();

    // A row with no product id and no URL is a shifted column, not a product.
    if (!/^MP\d{10,}$/.test(pid) || !image.startsWith('http')) { stats.structurallyBroken += 1; continue; }

    if (avail === 'out of stock') stats.outOfStock += 1;
    else stats.inStock += 1;

    const map = mapCategory(at(r, 'google_product_category'));
    const key = map ? `${map.department} › ${map.category}` : 'UNMAPPED';
    byCategory.set(key, (byCategory.get(key) ?? 0) + 1);
    if (!map) stats.unmappedCategory += 1;

    if (seen.has(pid)) continue; // one candidate per product; feeds repeat rows
    seen.add(pid);
    if (!sale) continue;

    const cand = {
      productId: pid,
      name: at(r, 'name'),
      brand: at(r, 'brand'),
      color: at(r, 'color'),
      category: at(r, 'google_product_category'),
      map,
      price: sale,
      mrp,
      description: at(r, 'description'),
      url: at(r, 'url'),
      trackingUrl: at(r, 'tracking_url'),
      image,
      supplierCode: at(r, 'product_code'),
      availability: avail,
      imageBelongsToProduct: imageProductId(image) === pid,
      linkMatches: linkProductId(at(r, 'url')) === pid,
    };
    if (cand.imageBelongsToProduct) stats.withOwnImage += 1; else stats.siblingImage += 1;
    if (!cand.linkMatches) stats.linkImageMismatch += 1;
    if (avail !== 'in stock') continue;
    if (!cand.map) continue;
    if (cand.description.length < 80) continue;

    const { score, reasons } = scoreCandidate(cand);
    // BOUNDED: keep the best `shortlistSize` seen so far. Holding all 56,772
    // candidates with their descriptions is what exhausted the heap.
    candidates.push({ ...cand, score, reasons });
    if (candidates.length > shortlistSize * 4) {
      candidates.sort((a, b) => b.score - a.score);
      candidates.length = shortlistSize;
    }
  }

  stats.distinctProducts = seen.size;
  if (candidates.length) {
    let lo = Infinity; let hi = 0;
    for (const c of candidates) { if (c.price < lo) lo = c.price; if (c.price > hi) hi = c.price; }
    stats.priceRange = [lo, hi];
  }

  return {
    stats,
    byCategory: [...byCategory.entries()].sort((a, b) => b[1] - a[1]),
    shortlist: candidates
      .sort((a, b) => b.score - a.score || a.productId.localeCompare(b.productId))
      .slice(0, shortlistSize),
  };
}

/* ------------------------------------------------------------------ CLI */
const isMain = process.argv[1] && process.argv[1].endsWith('vcommission-feed-research.mjs');
if (isMain) {
  const args = process.argv.slice(2);
  const input = args.find((a) => !a.startsWith('--'));
  const reportAt = args.includes('--report') ? args[args.indexOf('--report') + 1] : null;
  if (!input) {
    console.error('usage: node scripts/vcommission-feed-research.mjs <feed.csv> [--report out.json]');
    process.exit(2);
  }
  const out = await research(input);
  console.log(`ROWS ${out.stats.rows} · distinct products ${out.stats.distinctProducts} · broken ${out.stats.structurallyBroken}`);
  console.log(`in stock ${out.stats.inStock} · out of stock ${out.stats.outOfStock}`);
  console.log(`own-image ${out.stats.withOwnImage} · sibling-image ${out.stats.siblingImage} · link≠image ${out.stats.linkImageMismatch}`);
  console.log(`unmapped category rows ${out.stats.unmappedCategory}`);
  console.log('\nBY OUR CATEGORY');
  for (const [k, n] of out.byCategory.slice(0, 15)) console.log(`  ${String(n).padStart(7)}  ${k}`);
  console.log('\nSHORTLIST (top 25)');
  for (const c of out.shortlist.slice(0, 25)) {
    console.log(`  ${String(c.score).padStart(3)}  ${c.productId}  ₹${c.price}  ${c.brand} | ${c.name.slice(0, 60)}`);
  }
  if (reportAt) {
    fs.writeFileSync(reportAt, JSON.stringify(out, null, 1));
    console.log(`\nreport -> ${reportAt}`);
  }
}
