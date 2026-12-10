#!/usr/bin/env node
/**
 * attach-sync-ids.mjs — give every converted row the marketplace id the hourly
 * sync needs.
 *
 * THE DEFECT THIS FIXES
 * A converted feed carries the supplier's product link and title, but not the
 * supplier's own PRODUCT ID as a column of its own, and no marketplace slug. So
 * an imported row is written once and then drifts: the price on the page is
 * whatever the feed said on import day, forever, and nothing can match the row
 * to a later feed even in principle. The owner's requirement (2026-12-10) is
 * that every marketplace change reaches the site automatically. That requires
 * two columns and nothing else invents them at sync time:
 *
 *   sku           the campaign's `product_id` (e.g. 466776843_blue)
 *   sync_source   the marketplace slug ('ajio')
 *
 * HOW IT MATCHES
 * Two keys, strongest first, because a title is not an identity:
 *
 *   1. THE PRODUCT PAGE. Every row's tracking link wraps the store URL in its
 *      `url=` parameter (`track.vcommission.com/click?…&url=<store page>`). The
 *      feed carries that same store page in its own `url` column, so the pair is
 *      an exact, supplier-issued identity. Titles drift (a gated survivor of the
 *      publish gate has its whitespace runs collapsed); URLs do not.
 *   2. The product NAME, whitespace-normalised, only when no link matches — and
 *      only when it is unique in the feed.
 *
 * It refuses rather than guesses:
 *
 *   - no match by link or name                   → the row is left untracked
 *   - a name matching MORE THAN ONE feed row     → ambiguous, left untracked
 *   - two links, or a link and a name that disagree → refused, not overwritten
 *   - an existing sku that disagrees with the feed  → refused, not overwritten
 *
 * Every refusal is printed with the row it belongs to. An untracked row is a
 * reported state; a wrongly tracked row would let one product's price overwrite
 * another's, which is worse than no sync at all.
 *
 * USAGE
 *   node scripts/attach-sync-ids.mjs \
 *     --ready data/imports/ajio-10364/READY-TO-PUBLISH.csv \
 *     --feed  data/imports/ajio-10364/source-feed-ajio.csv \
 *     --source ajio \
 *     --out   data/imports/ajio-10364/READY-TO-PUBLISH.csv
 */
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const flags = new Map();
for (let i = 0; i < args.length; i += 1) {
  if (!args[i].startsWith('--')) continue;
  const key = args[i].slice(2);
  const next = args[i + 1];
  if (next === undefined || next.startsWith('--')) flags.set(key, true);
  else { flags.set(key, next); i += 1; }
}

const readyPath = String(flags.get('ready') || '');
const feedPath = String(flags.get('feed') || '');
const source = String(flags.get('source') || '');
const outPath = String(flags.get('out') || readyPath);

if (!readyPath || !feedPath || !source) {
  console.error(`Usage:
  node scripts/attach-sync-ids.mjs --ready <converted.csv> --feed <campaign-feed.csv> --source <slug> [--out <path>]

  --source  the marketplace slug the hourly sync tracks ('ajio')`);
  process.exit(2);
}
if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(source)) {
  console.error(`--source must be a marketplace slug (lower-case letters, digits, hyphens); got "${source}".`);
  process.exit(2);
}

/* ---------------------------------------------------------------- CSV I/O */

/** Split one CSV line, honouring quotes and doubled quotes. */
function splitLine(line, delimiter = ',') {
  const out = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') { field += '"'; i += 1; } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) { out.push(field); field = ''; }
    else field += ch;
  }
  out.push(field);
  return out;
}

/** Records may span lines inside quotes (supplier descriptions do). */
function records(text) {
  const rows = [];
  let cells = [];
  let field = '';
  let quoted = false;
  let line = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { cells.push(field); field = ''; }
    else if (ch === '\n') { cells.push(field); rows.push(cells); cells = []; field = ''; }
    else if (ch !== '\r') field += ch;
  }
  if (field !== '' || cells.length) { cells.push(field); rows.push(cells); }
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ''));
}

const cellOut = (value) => (/[",\r\n]/.test(value) ? `"${String(value).replace(/"/g, '""')}"` : String(value));

/* ---------------------------------------------------------------- matching */

/** Titles differ only in whitespace runs after the publish gate; names keep case. */
const nameKey = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/**
 * A store URL reduced to what identifies the product: host + path, no query, no
 * trailing slash, lower-case host. Tracking parameters, campaign ids and
 * `?utm_*` tails differ per channel; the page does not.
 */
function pageKey(raw) {
  const text = String(raw || '').trim();
  if (!text) return '';
  try {
    const u = new URL(text, 'https://example.invalid');
    if (u.origin === 'https://example.invalid') return '';
    return `${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return '';
  }
}

const feedRows = records(readFileSync(feedPath, 'utf8'));
const feedHeader = feedRows[0].map((h) => h.trim().toLowerCase());
const idIdx = feedHeader.indexOf('product_id');
const nameIdx = feedHeader.indexOf('name');
const urlIdx = feedHeader.indexOf('url');
if (idIdx < 0 || nameIdx < 0) {
  console.error(`The feed needs "product_id" and "name" columns. Header: ${feedRows[0].join(', ')}`);
  process.exit(1);
}

const push = (map, key, id) => {
  if (!key || !id) return;
  const list = map.get(key) || [];
  if (!list.includes(id)) list.push(id);
  map.set(key, list);
};

const byName = new Map();
const byUrl = new Map();
for (const row of feedRows.slice(1)) {
  const id = String(row[idIdx] || '').trim();
  push(byName, nameKey(row[nameIdx]), id);
  if (urlIdx >= 0) push(byUrl, pageKey(row[urlIdx]), id);
}

/** The store page inside a tracking link, so a wrapped row matches the feed's own URL. */
function pageFromTracking(link) {
  try {
    return pageKey(new URL(link).searchParams.get('url') || '');
  } catch {
    return '';
  }
}

const readyRows = records(readFileSync(readyPath, 'utf8'));
const header = readyRows[0].map((h) => h.trim());
const nameCol = header.findIndex((h) => h.toLowerCase() === 'name');
const skuCol = header.findIndex((h) => h.toLowerCase() === 'sku');
const syncCol = header.findIndex((h) => h.toLowerCase() === 'sync_source');
// The tracking link the converted row already carries (see SITE_COLUMNS).
const linkCol = header.findIndex((h) => /^(global_affiliate_url|affiliate_url)$/i.test(h));
if (nameCol < 0) {
  console.error('The converted file has no "name" column.');
  process.exit(1);
}

// Columns are appended in a stable order, before nothing in particular — the
// importer addresses columns by name, so position carries no meaning.
if (skuCol < 0) header.push('sku');
if (syncCol < 0) header.push('sync_source');
const skuAt = header.findIndex((h) => h.toLowerCase() === 'sku');
const syncAt = header.findIndex((h) => h.toLowerCase() === 'sync_source');

const unmatched = [];
const ambiguous = [];
const conflicts = [];
let attached = 0;
let alreadyOk = 0;
let viaLink = 0;

const out = [header];
for (const row of readyRows.slice(1)) {
  while (row.length < header.length) row.push('');
  const key = nameKey(row[nameCol]);
  const linkIds = byUrl.get(pageFromTracking(row[linkCol] || '')) || [];
  const nameIds = byName.get(key) || [];

  // The supplier's own page link is the identity; the title is only a fallback.
  const ids = linkIds.length ? linkIds : nameIds;
  const how = linkIds.length ? 'link' : 'name';
  const existingSku = String(row[skuAt] || '').trim();
  const existingSync = String(row[syncAt] || '').trim();

  // A link and a name that point at different products is a data question —
  // never resolved by preferring one silently.
  if (linkIds.length && nameIds.length && !nameIds.some((id) => linkIds.includes(id))) {
    conflicts.push(`${key}: the tracking link says ${linkIds.join(', ')}, the title says ${nameIds.join(', ')}`);
    out.push(row);
    continue;
  }

  if (ids.length === 0) {
    unmatched.push(key);
  } else if (ids.length > 1) {
    ambiguous.push(`${key} (${how}) → ${ids.join(', ')}`);
  } else if (existingSku && existingSku !== ids[0]) {
    conflicts.push(`${key}: file says "${existingSku}", feed says "${ids[0]}"`);
  } else if (existingSku === ids[0] && existingSync === source) {
    alreadyOk += 1;
  } else {
    row[skuAt] = ids[0];
    row[syncAt] = source;
    attached += 1;
    if (how === 'link') viaLink += 1;
  }
  out.push(row);
}

writeFileSync(outPath, out.map((r) => r.map(cellOut).join(',')).join('\n') + '\n');

const total = out.length - 1;
console.log(`\n  ${source}: ${total} row(s) in ${readyPath}`);
console.log(`    ${attached} newly tracked · ${alreadyOk} already correct · ${viaLink} of the new ones matched by product link`);
console.log(`    ${unmatched.length + ambiguous.length + conflicts.length} left untracked`);
for (const u of unmatched) console.log(`      no match in feed:  ${u}`);
for (const a of ambiguous) console.log(`      AMBIGUOUS:         ${a}`);
for (const c of conflicts) console.log(`      CONFLICT:          ${c}`);
console.log(`\n  Written to ${outPath}\n`);

if (conflicts.length > 0) process.exit(1); // a conflict is a data question, not a warning
