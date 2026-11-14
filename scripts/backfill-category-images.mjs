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
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave11-tools.zip', label: 'wave11', dept: 'tools' },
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
  return parse(unzipMember(zipPath, member), { columns: true, skip_empty_lines: true });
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
      const cur = db.prepare('SELECT image FROM categories WHERE slug = ?').get(l3);
      const prev = cur && cur.image ? cur.image.trim() : '';
      if (prev === image) { already.push(l3); continue; }
      db.prepare('UPDATE categories SET image = ? WHERE slug = ?').run(image, l3);
      // a non-empty but wrong value is a repair (e.g. the extension-less paths waves 02/03 wrote)
      (prev === '' ? updated : repaired).push(l3);
    }
    console.log('[' + wave.label + '] updated=' + updated.length + ' repaired=' + repaired.length
      + ' already-set=' + already.length + ' not-found=' + notFound.length);
    if (notFound.length) process.exit(1);
  }
}

main();
