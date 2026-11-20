#!/usr/bin/env node
/**
 * Image-fit report — does every delivered image match the frame it lands in?
 *
 * The storefront's frames are fixed by design (owner-locked UI): a product card
 * is square, a department banner is 3:1, a category tile is 4:3. An image whose
 * own ratio differs from its frame is painted with `object-fit: cover`, which
 * silently deletes the difference. This script is the early-warning system: it
 * reads each file's header (no decode, no dependency), compares it with the
 * frame ratio of the slot the row actually renders into, and prints a table.
 *
 * Severity:
 *   FAIL  — the two surfaces the owner reported: product cards and department
 *           banners. A FAIL exits 1, so CI refuses the next wrong upload.
 *   WARN  — category tiles and leaf thumbnails. Printed, never fatal: those
 *           images are mixed by delivery (1:1 thumbs land in 4:3 tiles).
 *
 * Usage:
 *   node scripts/image-fit-report.mjs            # table + exit code
 *   node scripts/image-fit-report.mjs --json     # machine-readable
 *   node scripts/image-fit-report.mjs --all      # include WARN rows in the table
 *
 * Slot map is the single source of truth for this check; keep it in step with
 * the components. Ratios are expressed as width/height.
 */

import { existsSync, readFileSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import Database from 'better-sqlite3';

const ROOT = process.cwd();
const DB_PATH = path.join(ROOT, 'data', 'alaya.db');
const args = new Set(process.argv.slice(2));
const AS_JSON = args.has('--json');
const SHOW_ALL = args.has('--all');

/** Frame ratio each surface renders at, with the tolerance the eye can forgive. */
const SLOTS = {
  productCard: { target: 1, tolerance: 0.05, severity: 'FAIL', export: '1600x1600 (1:1)' },
  departmentBanner: { target: 3, tolerance: 0.1, severity: 'FAIL', export: '2880x1200 (2.4:1) desktop + 1600x900 mobile' },
  categoryTile: { target: 4 / 3, tolerance: 0.08, severity: 'WARN', export: '1200x900 (4:3)' },
  leafTile: { target: 4 / 3, tolerance: 0.08, severity: 'WARN', export: '1200x900 (4:3)' },
};

/* ── header readers ───────────────────────────────────────────────────── */

function webpSize(b) {
  const chunk = b.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  if (chunk === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  if (chunk === 'VP8L') {
    const v = b.readUInt32LE(21);
    return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 };
  }
  return null;
}

function jpegSize(b) {
  let o = 2;
  while (o + 9 < b.length) {
    if (b[o] !== 0xff) { o += 1; continue; }
    const m = b[o + 1];
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { o += 2; continue; }
    const len = b.readUInt16BE(o + 2);
    const isSof = m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;
    if (isSof) return { w: b.readUInt16BE(o + 7), h: b.readUInt16BE(o + 5) };
    if (len < 2) return null;
    o += 2 + len;
  }
  return null;
}

/** Intrinsic pixel size of a local file, or null when unreadable/unsupported. */
export function imageSize(file) {
  try {
    if (!existsSync(file) || statSync(file).size === 0) return null;
    const buf = Buffer.alloc(Math.min(statSync(file).size, 65536));
    const fd = openSync(file, 'r');
    try { readSync(fd, buf, 0, buf.length, 0); } finally { closeSync(fd); }

    if (buf.length > 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
      return webpSize(buf);
    }
    if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) {
      return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    }
    if (buf.length > 10 && buf.toString('ascii', 0, 3) === 'GIF') {
      return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
    }
    if (buf[0] === 0xff && buf[1] === 0xd8) return jpegSize(buf);
    const ispe = buf.indexOf('ispe');
    if (ispe > 0 && ispe + 16 <= buf.length) {
      return { w: buf.readUInt32BE(ispe + 8), h: buf.readUInt32BE(ispe + 12) };
    }
    return null;
  } catch {
    return null;
  }
}

/* ── checks ───────────────────────────────────────────────────────────── */

function check(rows, slotName) {
  const slot = SLOTS[slotName];
  const out = [];
  for (const row of rows) {
    const src = String(row.image || '').trim();
    if (!src) continue;
    const file = path.join(ROOT, 'public', src.split('?')[0]);
    const size = imageSize(file);
    if (!size) {
      out.push({ ...slot, slot: slotName, row: row.slug, src, size: null, ratio: null, delta: null, verdict: 'UNREADABLE' });
      continue;
    }
    const ratio = size.w / size.h;
    const delta = Math.abs(ratio - slot.target) / slot.target;
    // ...slot first: its `target` must never overwrite the measured `ratio`
    // (it did in the first cut, and every row printed the target as its own).
    out.push({
      ...slot,
      slot: slotName,
      row: row.slug,
      src,
      size: `${size.w}x${size.h}`,
      ratio: Number(ratio.toFixed(3)),
      delta: Number(delta.toFixed(3)),
      verdict: delta <= slot.tolerance ? 'ok' : slot.severity === 'FAIL' ? 'FAIL' : 'WARN',
    });
  }
  return out;
}

function main() {
  if (!existsSync(DB_PATH)) {
    console.error(`[image-fit] no database at ${DB_PATH}.`);
    console.error('[image-fit] build once, boot the server (it seeds), then re-run:');
    console.error('           npm run build && AUTH_SECRET=devsecret npx next start -p 3200 -H 0.0.0.0');
    process.exit(2);
  }

  const db = new Database(DB_PATH, { readonly: true });
  const departments = db.prepare(
    "SELECT slug, image FROM categories WHERE parent_id IS NULL AND image IS NOT NULL AND image <> ''",
  ).all();
  const second = db.prepare(
    `SELECT c.slug, c.image FROM categories c
     JOIN categories p ON c.parent_id = p.id
     WHERE p.parent_id IS NULL AND c.image IS NOT NULL AND c.image <> ''`,
  ).all();
  const leaves = db.prepare(
    `SELECT c.slug, c.image FROM categories c
     JOIN categories p ON c.parent_id = p.id
     JOIN categories gp ON p.parent_id = gp.id
     WHERE gp.parent_id IS NULL AND c.image IS NOT NULL AND c.image <> ''`,
  ).all();
  const products = db.prepare(
    "SELECT slug, primary_image AS image FROM products WHERE primary_image IS NOT NULL AND primary_image <> '' AND deleted_at IS NULL",
  ).all();

  const results = [
    ...check(products, 'productCard'),
    ...check(departments, 'departmentBanner'),
    ...check(second, 'categoryTile'),
    ...check(leaves, 'leafTile'),
  ];

  const fails = results.filter((r) => r.verdict === 'FAIL' || r.verdict === 'UNREADABLE');
  const warns = results.filter((r) => r.verdict === 'WARN');

  if (AS_JSON) {
    console.log(JSON.stringify({ total: results.length, fails: fails.length, warns: warns.length, rows: results }, null, 2));
  } else {
    const width = (s, n) => String(s).padEnd(n).slice(0, n);
    console.log('\nimage-fit report — frames are fixed by design; images must match them\n');
    console.log(width('SLOT', 18) + width('ROW', 36) + width('FILE', 10) + width('RATIO', 8) + width('TARGET', 8) + width('MISS', 7) + 'VERDICT');
    console.log('-'.repeat(100));
    const shown = SHOW_ALL ? results : fails;
    for (const r of shown) {
      console.log(
        width(r.slot, 18) +
        width(r.row, 36) +
        width(r.size ?? '—', 10) +
        width(r.ratio ?? '—', 8) +
        width(r.target.toFixed(2), 8) +
        width(r.delta === null ? '—' : `${Math.round(r.delta * 100)}%`, 7) +
        r.verdict,
      );
    }
    console.log('-'.repeat(100));
    console.log(`${results.length} images checked · ${fails.length} FAIL · ${warns.length} WARN` + (SHOW_ALL ? '' : '  (use --all to see WARN rows)'));
    if (fails.length) {
      const bySlot = fails.reduce((a, r) => ((a[r.slot] = (a[r.slot] || 0) + 1), a), {});
      for (const [slot, n] of Object.entries(bySlot)) {
        console.log(`  ${slot}: ${n} — re-export at ${SLOTS[slot].export}`);
      }
    }
    console.log('');
  }

  db.close();
  process.exit(fails.length ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
