#!/usr/bin/env node
/**
 * UNIT AS-1 — taxonomy module generator.
 *
 * The owner's master-plan CSV (seeds/alaya-taxonomy-v1.csv) is the SOLE
 * SOURCE (order step 1). This script converts it into the boot-loadable
 * module src/lib/taxonomy-v1.ts — the AP-1 fashion-taxonomy precedent:
 * verbatim values, nothing invented, counts reconciled BEFORE emit (the
 * order's stop-gate: 451 = 15 L1 + 103 L2 + 333 L3 and the per-department
 * L2 list 8/5/7/7/7/8/6/7/7/7/8/7/6/6/7 — any mismatch exits non-zero
 * WITHOUT rewriting the module).
 *
 * Re-run after a CSV change: node scripts/generate-taxonomy-v1.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parse } from 'csv-parse/sync';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const csvPath = path.join(root, 'seeds', 'alaya-taxonomy-v1.csv');
const outPath = path.join(root, 'src', 'lib', 'taxonomy-v1.ts');

const raw = fs.readFileSync(csvPath);
const sha = crypto.createHash('sha256').update(raw).digest('hex');
const rows = parse(raw.toString('utf8'), { columns: true, skip_empty_lines: true, bom: true });

// ── The order's stop-gate (step 1): reconcile counts before writing rows ──
const l1 = rows.filter((r) => r.level === '1');
const l2 = rows.filter((r) => r.level === '2');
const l3 = rows.filter((r) => r.level === '3');
const EXPECTED_L2 = '8/5/7/7/7/8/6/7/7/7/8/7/6/6/7'.split('/').map(Number);
const deptOrder = l1.map((r) => r.department_name);
const l2ByDept = deptOrder.map((d) => l2.filter((r) => r.department_name === d).length);
const l3ByDept = deptOrder.map((d) => l3.filter((r) => r.department_name === d).length);
const fail = (msg) => {
  console.error(`[generate-taxonomy-v1] STOP: ${msg}`);
  process.exit(1);
};
if (rows.length !== 451) fail(`row count ${rows.length} !== 451`);
if (l1.length !== 15 || l2.length !== 103 || l3.length !== 333)
  fail(`levels ${l1.length}/${l2.length}/${l3.length} !== 15/103/333`);
if (JSON.stringify(l2ByDept) !== JSON.stringify(EXPECTED_L2))
  fail(`per-dept L2 ${l2ByDept.join('/')} !== expected ${EXPECTED_L2.join('/')}`);
if (l3ByDept.reduce((a, b) => a + b, 0) !== 333) fail('L3 sum !== 333');
// every row resolves to its parent chain inside the file (parent-before-child)
const ids = new Set(rows.map((r) => r.node_id));
for (const r of rows) {
  if (r.level === '1') { if (r.parent_id !== 'ROOT') fail(`${r.node_id} L1 parent must be ROOT`); continue; }
  if (!ids.has(r.parent_id)) fail(`${r.node_id} parent ${r.parent_id} not in file`);
}
// OWNER RULING (2026-10-05, AS-1 mid-unit): the CSV carries one duplicate
// slug — collectible-figures-miniatures at ALY00222 (Toys & Games > Soft
// Toys & Collectible Play) and ALY00418 (Collectibles, Art & Handmade >
// Pop Culture & Figures), identical labels, both routes NEW (zero live URL
// either way). Rule: COLLECTIBLES KEEPS THE SLUG; the Toys copy gets a
// suffix. The CSV itself stays byte-verbatim (sha256 law) — the override
// lives HERE, named, and the guard suite reconciles module↔CSV through it.
const OWNER_SLUG_OVERRIDES = { ALY00222: 'collectible-figures-miniatures-play' };
for (const r of rows) {
  if (OWNER_SLUG_OVERRIDES[r.node_id]) {
    r.slug = OWNER_SLUG_OVERRIDES[r.node_id];
    // The suggested path's last segment follows the slug (the route must
    // resolve to the row); the CSV file itself stays byte-verbatim.
    if (r.suggested_url_path.split('/').pop() !== r.slug) {
      r.suggested_url_path = r.suggested_url_path.slice(0, r.suggested_url_path.lastIndexOf('/')) + '/' + r.slug;
    }
  }
}
const slugs = rows.map((r) => r.slug);
if (new Set(slugs).size !== slugs.length) fail('duplicate slug in CSV (after owner overrides)');
// path ↔ slug reconciliation: every suggested path must END in its row's slug
// (the resolver walks slugs segment by segment — a stale path segment would
// 404 the E 200-parity walk).
for (const r of rows) {
  if (r.suggested_url_path.split('/').pop() !== r.slug) {
    // rewrite defensively (only reachable for rows whose path lags a slug override)
    r.suggested_url_path = r.suggested_url_path.slice(0, r.suggested_url_path.lastIndexOf('/')) + '/' + r.slug;
  }
  if (r.suggested_url_path.split('/').pop() !== r.slug)
    fail(`${r.node_id}: suggested_url_path ${r.suggested_url_path} does not end in slug ${r.slug}`);
}

// ── The parked anchor (owner ruling, AS-1): level-0 storage root. Never
//    routed, never rendered; live-tree queries exclude it by this name. ──
const PARKED_ANCHOR = '__parked-legacy__';

// ── Static fates from the CSV's own legacy-route claims (order step: "46
//    rows carry legacy /category/ routes (drives fate table)"): a row whose
//    current_site_route names EXACTLY ONE real /category/ path that differs
//    from its suggested path is a permanent redirect pair. Rows whose route
//    equals the suggested path PRESERVE the URL (no pair); prose cells with
//    multiple paths are hand-audited in src/lib/category-redirects.ts; rows
//    whose route_action forbids an automatic redirect ("Do not merge or
//    redirect automatically") are deliberately EXCLUDED — the owner's CSV says
//    canonical review first, so the URL keeps the honest dead-end. ──
const pathRe = /\/category\/[a-z0-9\/-]+/g;
const planPaths = new Set(rows.map((r) => r.suggested_url_path));
const fates = [];
const fateKeys = new Set();
for (const r of rows) {
  const action = (r.route_action || '').toLowerCase();
  if (action.includes('do not merge or redirect')) continue; // owner: no automatic redirect
  const matches = ((r.current_site_route || '').match(pathRe) || []).map((m) => m.replace(/\/$/, ''));
  if (matches.length !== 1) continue;
  const key = matches[0];
  const target = r.suggested_url_path;
  if (key === target) continue; // preserve: the URL stays live
  if (fateKeys.has(key)) fail(`duplicate fate key ${key}`);
  if (planPaths.has(key)) fail(`fate key ${key} is a live plan path (no plan path may be a key)`);
  if (!planPaths.has(target)) fail(`fate target ${target} is not a plan path`);
  fateKeys.add(key);
  fates.push([key, target]);
}
console.log(`[generate-taxonomy-v1] fate pairs from CSV routes: ${fates.length}`);

console.log(`[generate-taxonomy-v1] counts OK: ${rows.length} = 15 L1 + 103 L2 + 333 L3`);
console.log(`[generate-taxonomy-v1] L2 by dept: ${l2ByDept.join('/')}`);
console.log(`[generate-taxonomy-v1] L3 by dept: ${l3ByDept.join('/')}`);
console.log(`[generate-taxonomy-v1] sha256: ${sha}`);

// ── Emit the module (values verbatim; fields the schema cannot store yet
//    (keywords/examples/research) stay CSV-only = AS-2's SEO surface) ──
const esc = (s) => JSON.stringify(s ?? '');
const lines = [];
lines.push('/**');
lines.push(' * UNIT AS-1 — THE ONE TAXONOMY PLAN, boot-loadable form (owner master plan, 2026-10-03).');
lines.push(' *');
lines.push(' * GENERATED by scripts/generate-taxonomy-v1.mjs from seeds/alaya-taxonomy-v1.csv');
lines.push(` * (sha256 ${sha}). DO NOT HAND-EDIT — regenerate; the guard suite reconciles this`);
lines.push(' * module against the CSV on every run (the AP-1 fashion-taxonomy law).');
lines.push(' *');
lines.push(' * One owner-ruled slug override rides this generator (duplicate slug ruling:');
lines.push(' * ALY00222 → collectible-figures-miniatures-play; Collectibles keeps the base');
lines.push(' * slug; the CSV file itself stays byte-verbatim).');
lines.push(' *');
lines.push(' * Verbatim: id/parent/level/type/dept/name/slug/path/sort/childCount/meta/');
lines.push(' * description/current_site_route come straight from the CSV columns. Nothing');
lines.push(' * invented; nothing reordered. Fields with no schema column yet (seo keywords,');
lines.push(' * product examples, research notes) stay CSV-only — AS-2 owns that surface.');
lines.push(' */');
lines.push('');
lines.push('export interface TaxonomyNode {');
lines.push('  /** CSV node_id (ALY00001…) */ id: string;');
lines.push('  /** parent node_id; ROOT for departments */ parent: string;');
lines.push('  level: 1 | 2 | 3;');
lines.push('  type: \'Department\' | \'Category\' | \'Subcategory\';');
lines.push('  /** department_name of the owning L1 (own name at L1) */ dept: string;');
lines.push('  name: string;');
lines.push('  slug: string;');
lines.push('  /** suggested_url_path — the canonical live path */ path: string;');
lines.push('  sort: number;');
lines.push('  /** CSV direct_child_count — the per-parent child-count guard source */ childCount: number;');
lines.push('  /** meta_title */ seoTitle: string;');
lines.push('  /** meta_description */ seoDescription: string;');
lines.push('  /** editorial_intro — the page/tile description */ description: string;');
lines.push('  /** current_site_route — legacy-route claims driving the fate/301 tables */ route: string;');
lines.push('}');
lines.push('');
lines.push('export const TAXONOMY_CSV_SHA256 = ' + esc(sha) + ';');
lines.push('');
lines.push('/**');
lines.push(' * The parked anchor (owner ruling, AS-1): a level-0 storage root that holds');
lines.push(' * every retired legacy row with its chain intact. Never routed, never');
lines.push(' * rendered, excluded from nav/sitemap/tiles/badge math by this name.');
lines.push(' */');
lines.push('export const PARKED_ANCHOR = ' + esc(PARKED_ANCHOR) + ';');
lines.push('');
lines.push('/**');
lines.push(' * Static fate pairs derived from the CSV legacy-route claims (route →');
lines.push(' * suggested path). Generated here so the byte-verbatim CSV stays the sole');
lines.push(' * source; the hand-audited remainder of the table lives in');
lines.push(' * src/lib/category-redirects.ts (one hop, live plan targets, no chains).');
lines.push(' */');
lines.push('export const TAXONOMY_FATES: Array<[string, string]> = [');
for (const [k, v] of fates) lines.push(`  [${esc(k)}, ${esc(v)}],`);
lines.push('];');
lines.push('');
lines.push('export const TAXONOMY_COUNTS = {');
lines.push(`  rows: ${rows.length}, l1: ${l1.length}, l2: ${l2.length}, l3: ${l3.length},`);
lines.push(`  deptOrder: ${JSON.stringify(deptOrder)},`);
lines.push(`  l2ByDept: ${JSON.stringify(l2ByDept)},`);
lines.push(`  l3ByDept: ${JSON.stringify(l3ByDept)},`);
lines.push('} as const;');
lines.push('');
lines.push('export const TAXONOMY_V1: TaxonomyNode[] = [');
for (const r of rows) {
  lines.push(
    `  { id: ${esc(r.node_id)}, parent: ${esc(r.parent_id)}, level: ${r.level}, type: ${esc(r.node_type)}, dept: ${esc(r.department_name)}, name: ${esc(r.level === '1' ? r.department_name : r.category_name)}, slug: ${esc(r.slug)}, path: ${esc(r.suggested_url_path)}, sort: ${Number(r.sort_order)}, childCount: ${Number(r.direct_child_count)}, seoTitle: ${esc(r.meta_title)}, seoDescription: ${esc(r.meta_description)}, description: ${esc(r.editorial_intro)}, route: ${esc(r.current_site_route)} },`
  );
}
lines.push('];');
lines.push('');

fs.writeFileSync(outPath, lines.join('\n'));
console.log(`[generate-taxonomy-v1] wrote ${path.relative(root, outPath)} (${fs.statSync(outPath).size} bytes)`);
