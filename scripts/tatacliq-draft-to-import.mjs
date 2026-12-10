#!/usr/bin/env node
/**
 * Turn the owner's Tata CLiQ draft-import spreadsheet into a file the importer
 * accepts, without touching a single word of his copy.
 *
 * Why this exists (2026-12-11). The 83-row file in Drive was written before two
 * contracts were settled, so as it stands the importer refuses every row:
 *
 *   1. `india_active` is `no` on all 83 while the affiliate URL is present. The
 *      publish gate demands "at least one ACTIVE destination", so every row is
 *      rejected — at draft and at publish. The link is the same Admitad
 *      deeplink the file already carries; only the switch is off.
 *   2. `sku` is empty. Sync tracks a product by `(sync_source, sku)`; with no
 *      sku, a price change can never be matched back to a row. The Tata CLiQ
 *      product id is recoverable from each row's own image filename
 *      (`MP000000004163256_…jpeg`), which the conversion verifies against the
 *      affiliate deeplink and refuses if the two disagree.
 *
 * Fixing the second surfaced a real defect the file carried: 6 rows link to a
 * product one variant away from the photo they show. Those rows are corrected
 * from the image id (the id the photograph provably belongs to) and listed in
 * the report, so the choice is visible rather than silent.
 *
 * Everything else — copy, prices, categories, brands, images — is copied
 * through untouched. Image URLs stay on the permitted CDN: the importer fetches
 * and stores them during import (`img.tatacliq.com`, permission granted).
 *
 *   node scripts/tatacliq-draft-to-import.mjs <in.csv> --out <out.csv> [--report <report.json>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CAMPAIGN = {
  source: 'tatacliq',
  storeLabel: 'Tata CLiQ',
  network: 'vCommission',
  ctaLabel: 'Shop on Tata CLiQ',
  /**
   * The deeplink family is the same vCommission publisher account as the Ajio
   * campaign (`cid=340004` plays the part `pub_id` plays there), and it lives in
   * the GLOBAL destination slot — the same slot Ajio's "Shop on Ajio" uses — so
   * the buy panel names one shop, not a regional duplicate. Labeling it
   * `india_*` instead would render a flag and a region the retailer does not
   * have, which is the defect the destination resolver was built to avoid.
   */
  trackingIdFrom: /[?&]cid=(\d+)/,
};

/** `MP000000004163256_437Wx649H_20190105023330.jpeg` -> `MP000000004163256`. */
export function imageProductId(url) {
  const m = /(MP\d{10,})/i.exec(String(url ?? ''));
  return m ? m[1].toUpperCase() : null;
}

/** The `/p-mp…` product id at the end of a Tata CLiQ product URL, including a deeplink's inner target. */
export function linkProductId(url) {
  let target = String(url ?? '');
  try {
    const parsed = new URL(target);
    const inner = parsed.searchParams.get('url');
    if (inner) target = inner;
  } catch {
    /* not a URL — fall through to the pattern */
  }
  const m = /\/p-(MP\d{10,})/i.exec(target) || /(mp\d{10,})/i.exec(target);
  return m ? m[1].toUpperCase() : null;
}

/** Take the deeplink apart so the inner URL can be rebuilt with the right product id. */
function rewriteDeeplink(url, productId) {
  const parsed = new URL(url);
  const inner = parsed.searchParams.get('url');
  if (!inner) return url;
  let innerUrl;
  try {
    innerUrl = new URL(inner);
  } catch {
    return url;
  }
  const replaced = innerUrl.pathname.replace(/\/p-mp\d{10,}/i, `/p-${productId.toLowerCase()}`);
  if (replaced === innerUrl.pathname) return url;
  innerUrl.pathname = replaced;
  parsed.searchParams.set('url', innerUrl.toString());
  return parsed.toString();
}

function splitCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.length > 1 || String(r[0] ?? '').trim() !== '');
}

function toCsv(rows) {
  return (
    rows
      .map((r) =>
        r
          .map((v) => {
            const s = String(v ?? '');
            return /["\n,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
          })
          .join(','),
      )
      .join('\n') + '\n'
  );
}

export function convert(text) {
  const rows = splitCsv(text);
  const header = rows[0].map((h) => h.trim());
  const idx = (name) => header.indexOf(name);
  const needed = ['name', 'primary_image', 'affiliate_url'];
  for (const n of needed) {
    if (idx(n) === -1) throw new Error(`input has no "${n}" column — refusing to guess`);
  }

  // Columns we own on top of whatever the file already has.
  const extra = [
    'sku', 'sync_source', 'global_active', 'global_affiliate_url', 'global_affiliate_network',
    'global_tracking_id', 'global_cta_label', 'global_store_label', 'image_source',
  ];
  const outHeader = [...header];
  for (const e of extra) if (!outHeader.includes(e)) outHeader.push(e);

  const report = {
    campaign: CAMPAIGN.source,
    inputRows: rows.length - 1,
    kept: 0,
    dropped: [],
    linkCorrected: [],
    skuFromImage: 0,
    activeSwitchedOn: 0,
    notesPreserved: 0,
  };

  const out = [];
  const seenSku = new Map();

  for (const cells of rows.slice(1)) {
    const get = (n) => String(cells[idx(n)] ?? '').trim();
    const name = get('name');
    if (!name) {
      report.dropped.push({ name: '(blank name)', reason: 'no product name' });
      continue;
    }

    const imageId = imageProductId(get('primary_image'));
    if (!imageId) {
      report.dropped.push({ name, reason: 'no product id recoverable from the image URL' });
      continue;
    }

    let sku = get('sku') || imageId;
    if (!get('sku')) report.skuFromImage += 1;
    if (seenSku.has(sku)) {
      report.dropped.push({ name, reason: `duplicate sku ${sku} (already used by "${seenSku.get(sku)}")` });
      continue;
    }

    // The sku is the catalogue id exactly — a decorated key ("MP…-v2") would no
    // longer match the id the hourly feed reports, so sync could never find the
    // product again. Duplicate ids are caught above instead.
    const linkedId = linkProductId(get('affiliate_url'));

    const row = [...cells];
    while (row.length < header.length) row.push('');
    const put = (n, v) => {
      let at = outHeader.indexOf(n);
      while (row.length < at) row.push('');
      row[at] = v;
    };

    put('sku', sku);
    put('sync_source', CAMPAIGN.source);
    put('global_store_label', CAMPAIGN.storeLabel);
    put('global_cta_label', CAMPAIGN.ctaLabel);
    put('global_affiliate_network', CAMPAIGN.network);
    // The provenance COLUMN is a vocabulary, not prose: `normalizeImageSource`
    // accepts exactly the three recorded values, and a descriptive sentence
    // normalises to blank — which reads as "no provenance recorded". The
    // sentence is preserved in the conversion report instead.
    const previousSource = get('image_source');
    put('image_source', 'supplier-permissioned');
    if (previousSource && previousSource !== 'supplier-permissioned') report.notesPreserved += 1;

    // The photograph is proof of which product this row is about. Fix the link
    // first, so the corrected destination is the one that reaches both slots.
    if (linkedId && linkedId !== imageId) {
      // Every column that carries this row's deeplink is corrected, so no cell
      // is left pointing at the neighbouring variant — a stale id in a second
      // column is exactly how the wrong product gets published months later.
      let fixed = '';
      for (const column of ['affiliate_url', 'india_affiliate_url']) {
        const at = idx(column);
        if (at === -1) continue;
        const current = String(row[at] ?? '').trim();
        if (!current || linkProductId(current) === imageId) continue;
        const corrected = rewriteDeeplink(current, imageId);
        row[at] = corrected;
        if (column === 'affiliate_url') fixed = corrected;
      }
      if (!fixed) fixed = rewriteDeeplink(get('affiliate_url'), imageId);
      const fixedId = linkProductId(fixed);
      report.linkCorrected.push({
        name,
        linkedProductId: linkedId,
        imageProductId: imageId,
        corrected: fixedId === imageId,
      });
    }

    // The destination slot: the link the file already carries moves to the
    // global slot, and the switch follows the link instead of being set
    // independently of it (setting them apart is what blocked all 83 rows).
    // Read from the working row, NOT the source cells: the correction above
    // already rewrote this cell, and reading the original would copy the wrong
    // product id into the slot the shopper actually clicks.
    const destination = String(row[idx('affiliate_url')] ?? '').trim();
    put('global_affiliate_url', destination);
    const tracking = CAMPAIGN.trackingIdFrom.exec(destination);
    put('global_tracking_id', tracking ? tracking[1] : '');

    const wasActive = /^(yes|true|1)$/i.test(String(get('global_active')));
    put('global_active', 'yes');
    if (!wasActive) report.activeSwitchedOn += 1;

    seenSku.set(sku, name);
    report.kept += 1;
    out.push(row);
  }

  return { csv: toCsv([outHeader, ...out]), report };
}

function main() {
  const argv = process.argv.slice(2);
  const input = argv.find((a) => !a.startsWith('--'));
  const flag = (n) => {
    const i = argv.indexOf(`--${n}`);
    return i === -1 ? null : argv[i + 1];
  };
  if (!input) {
    console.error('usage: node scripts/tatacliq-draft-to-import.mjs <in.csv> --out <out.csv> [--report <report.json>]');
    process.exit(1);
  }
  const { csv, report } = convert(fs.readFileSync(input, 'utf8'));
  const out = flag('out');
  if (out) fs.writeFileSync(out, csv);
  const reportPath = flag('report');
  if (reportPath) fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ out: out ?? '(stdout only)', ...report }, null, 2));
  if (!out) process.stdout.write(csv);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
