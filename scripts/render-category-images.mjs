#!/usr/bin/env node
/**
 * 902-image package render harness (owner, 2026-11-21).
 *
 * The batch spec lives in data/category-image-prompts/alaya_master_prompts_taxonomy.csv
 * (902 rows, one image per row, render_order/batch_id). This script is the ONLY
 * thing that touches the CSV: it hands out rows in render_order, and it commits
 * a rendered image to `public` + `save_path` at the exact `width` x `height` as
 * WebP. Nothing is edited in the prompts — they ship final.
 *
 * Usage:
 *   node scripts/render-category-images.mjs next --n 6 [--priority P1] [--dept slug]
 *   node scripts/render-category-images.mjs commit <asset_id> <source-image>
 *   node scripts/render-category-images.mjs status
 *
 * `next` prints a JSON array of work items (asset_id, prompt, negative_prompt,
 * width, height, save_path, alt_text). `commit` cover-crops the model output to
 * the spec ratio, resizes to the exact pixel size, writes WebP, and records the
 * row in the state file so no row is ever rendered twice.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(process.cwd());
const csvPath = path.join(root, 'data', 'category-image-prompts', 'alaya_master_prompts_taxonomy.csv');
const statePath = path.join(root, 'data', 'category-image-prompts', 'render-state.json');
const publicDir = path.join(root, 'public');

/** Minimal RFC-4180 parser: the prompts are long, quoted and contain commas. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); field = ''; rows.push(row); row = []; }
    else if (c === '\r') { /* skip */ }
    else field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  const header = rows.shift();
  return rows.filter((r) => r.length > 1).map((r) => {
    const o = {};
    header.forEach((h, i) => { o[h] = r[i] ?? ''; });
    return o;
  });
}

const rows = parseCsv(fs.readFileSync(csvPath, 'utf8')).sort(
  (a, b) => Number(a.render_order) - Number(b.render_order),
);

const readState = () =>
  fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : { rendered: {}, batches: {} };
const writeState = (s) => fs.writeFileSync(statePath, JSON.stringify(s, null, 2) + '\n');

const [cmd, ...rest] = process.argv.slice(2);

if (cmd === 'next') {
  const n = Number(rest[rest.indexOf('--n') + 1] || 6);
  const prio = rest.includes('--priority') ? rest[rest.indexOf('--priority') + 1] : null;
  const dept = rest.includes('--dept') ? rest[rest.indexOf('--dept') + 1] : null;
  const state = readState();
  const pending = rows.filter(
    (r) => !state.rendered[r.asset_id] && (!prio || r.priority === prio) && (!dept || r.department_slug === dept),
  );
  console.log(
    JSON.stringify(
      pending.slice(0, n).map((r) => ({
        asset_id: r.asset_id,
        asset_type: r.asset_type,
        priority: r.priority,
        batch_id: r.batch_id,
        width: Number(r.width),
        height: Number(r.height),
        aspect_ratio: r.aspect_ratio,
        save_path: r.save_path,
        backdrop_hex: r.backdrop_hex,
        accent_hex: r.accent_hex,
        people: r.people,
        includes_child: r.includes_child,
        socks_status: r.socks_status,
        lead_product: r.lead_product,
        alt_text: r.alt_text,
        prompt: r.prompt,
        negative_prompt: r.negative_prompt,
      })),
      null,
      2,
    ),
  );
  console.error(`[render] ${rows.length - Object.keys(state.rendered).length} of ${rows.length} rows pending`);
  process.exit(0);
}

if (cmd === 'commit') {
  const [assetId, src] = rest;
  const row = rows.find((r) => r.asset_id === assetId);
  if (!row) { console.error(`[render] unknown asset_id ${assetId}`); process.exit(2); }
  if (!src || !fs.existsSync(src)) { console.error(`[render] missing source image ${src}`); process.exit(2); }
  const dest = path.join(publicDir, row.save_path.replace(/^\//, ''));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const W = Number(row.width);
  const H = Number(row.height);
  // Cover-crop to the spec ratio, then resize to the EXACT spec pixels, then
  // encode WebP. Done in Python/PIL because it is the encoder this sandbox
  // actually ships with (no cwebp binary).
  execFileSync('python3', ['-c', `
import sys
from PIL import Image
src, dest, W, H = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
im = Image.open(src).convert('RGB')
tw, th = W / H, im.width / im.height
if im.width / im.height > tw:
    nw = round(im.height * tw); left = (im.width - nw) // 2
    im = im.crop((left, 0, left + nw, im.height))
elif im.width / im.height < tw:
    nh = round(im.width / tw); top = (im.height - nh) // 2
    im = im.crop((0, top, im.width, top + nh))
im = im.resize((W, H), Image.LANCZOS)
im.save(dest, 'WEBP', quality=90, method=6)
print(Image.open(dest).size)
`, src, dest, String(W), String(H)], { stdio: 'inherit' });

  const state = readState();
  state.rendered[assetId] = {
    saved: row.save_path,
    rendered_at: new Date().toISOString(),
    source: path.basename(src),
  };
  writeState(state);
  const left = rows.length - Object.keys(state.rendered).length;
  console.error(`[render] ${assetId} → ${row.save_path} (${left} rows left)`);
  process.exit(0);
}

if (cmd === 'status') {
  const state = readState();
  const done = rows.filter((r) => state.rendered[r.asset_id]);
  const byType = {};
  for (const r of rows) {
    byType[r.asset_type] ??= { done: 0, total: 0 };
    byType[r.asset_type].total++;
    if (state.rendered[r.asset_id]) byType[r.asset_type].done++;
  }
  console.log(JSON.stringify({ rows: rows.length, done: done.length, byType }, null, 2));
  process.exit(0);
}

console.error('usage: next|commit|status');
process.exit(1);
