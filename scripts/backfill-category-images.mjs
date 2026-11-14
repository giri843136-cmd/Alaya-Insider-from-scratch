import fs from 'fs';
import path from 'path';
import { parse } from 'csv-parse/sync';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import Database from 'better-sqlite3';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DB_PATH = process.env.DATABASE_PATH || path.join(ROOT, 'data', 'alaya.db');
const db = new Database(DB_PATH);

const WAVE_FILES = [
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave01-electronics.zip', label: 'wave01', dept: 'electronics' },
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave02-home-appliances.zip', label: 'wave02', dept: 'home-appliances' },
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave03-fashion.zip', label: 'wave03', dept: 'fashion' },
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave04-beauty.zip', label: 'wave04', dept: 'beauty' },
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave05-health.zip', label: 'wave05', dept: 'health' },
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave06-home.zip', label: 'wave06', dept: 'home' },
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave07-toys.zip', label: 'wave07', dept: 'toys' },
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave08-sports.zip', label: 'wave08', dept: 'sports' },
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave09-auto.zip', label: 'wave09', dept: 'auto' },
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave10-crafts.zip', label: 'wave10', dept: 'crafts' },
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave11-tools.zip', label: 'wave11', dept: 'tools' },
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave12-garden.zip', label: 'wave12', dept: 'garden' },
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave13-travel.zip', label: 'wave13', dept: 'travel' },
];

function unzipMember(zipPath, member) {
  return execFileSync('unzip', ['-o', '-j', '-p', zipPath, member], { encoding: 'utf8' });
}

function csvMember(zipPath) {
  const listing = execFileSync('unzip', ['-l', zipPath], { encoding: 'utf8' });
  const hit = listing.split('\n').find((l) => l.trim() && l.includes('docs/') && l.includes('.csv'));
  if (!hit) throw new Error('no csv member in zip');
  return hit.trim().split(/\s+/).pop();
}

function readLicenseLog(zipPath, member) {
  const csv = unzipMember(zipPath, member).replace(/^\uFEFF/, '');
  const firstLine = csv.split(/\r?\n/, 1)[0];
  const hasHeader = firstLine.split(',').some((f) => f.trim().toLowerCase() === 'slug');
  if (hasHeader) return parse(csv, { columns: true, skip_empty_lines: true });
  // waves 07-10 ship headerless logs, and their column order differs between waves;
  // infer each field from its shape (wave07: slug,filename_base,pexels_id,...;
  // wave08-10: pexels_id,slug,filename_base,...).
  return parse(csv, { skip_empty_lines: true }).map((fields) => {
    const row = {};
    for (const raw of fields) {
      const v = String(raw).trim();
      if (/^https?:\/\//i.test(v)) row.source_url = v;
      else if (v.startsWith('alaya-insider-category-')) row.filename_base = v;
      else if (/^\d+$/.test(v)) row.pexels_id = v;
      else if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v) && !row.slug) row.slug = v;
      else if (/license/i.test(v)) row.license = v;
    }
    return row;
  });
}

// wave headers are inconsistent across waves (`slug`/`Slug`, `filename`/`Filename_base`)
function field(row, name) {
  const key = Object.keys(row).find((k) => k.trim().toLowerCase() === name);
  return key ? String(row[key]).trim() : '';
}

function main() {
  for (const wave of WAVE_FILES) {
    const rows = readLicenseLog(wave.zip, csvMember(wave.zip));
    const updated = [];
    const repaired = [];
    const already = [];
    const ownerKept = [];
    const notFound = [];
    for (const r of rows) {
      // waves 02/03 log a `filename` jpg; 04/05 log `filename_base`; wave11 title-cases both;
      // wave01 logs no filename at all — its tiles follow images/main/alaya-insider-category-<dept>-<slug>
      const l3 = field(r, 'slug');
      const stem = field(r, 'filename_base') || field(r, 'filename')
        || 'alaya-insider-category-' + wave.dept + '-' + l3;
      const basename = path.basename(stem, '.jpg').replace('.webp', '');
      const image = '/images/categories/' + basename + '.webp';
      const existing = db.prepare('SELECT id FROM categories WHERE slug = ?').get(l3);
      if (!existing) { notFound.push(l3); continue; }
      const cur = db.prepare('SELECT image, image_source FROM categories WHERE slug = ?').get(l3);
      const prev = cur && cur.image ? cur.image.trim() : '';
      if (prev === image) { already.push(l3); continue; }
      // owner-generated heroes outrank stock renders by default. Five home nodes
      // (decor-styling, little-rooms, the-cleaning-cupboard, fabric-care, floor-care)
      // were deliberately flipped to their Pexels tiles by owner decision: their
      // image_source is now '' so this backfill leaves those tiles in place.
      if (prev !== '' && cur.image_source === 'owner-generated') { ownerKept.push(l3); continue; }
      db.prepare('UPDATE categories SET image = ? WHERE slug = ?').run(image, l3);
      // a non-empty but wrong value is a repair (e.g. the extension-less paths waves 02/03 wrote)
      (prev === '' ? updated : repaired).push(l3);
    }
    console.log('[' + wave.label + '] updated=' + updated.length + ' repaired=' + repaired.length
      + ' already-set=' + already.length + ' owner-kept=' + ownerKept.length
      + ' not-found=' + notFound.length);
    if (notFound.length) process.exit(1);
  }
}

main();
