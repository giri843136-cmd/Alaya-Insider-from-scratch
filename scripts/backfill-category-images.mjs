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
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave02-home-appliances.zip', label: 'wave02', dept: 'home-appliances' },
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave03-fashion.zip', label: 'wave03', dept: 'fashion' },
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave04-beauty.zip', label: 'wave04', dept: 'beauty' },
  { zip: '/c/Users/Admin/Downloads/alaya-insider-L3-wave05-health.zip', label: 'wave05', dept: 'health' },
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

function main() {
  for (const wave of WAVE_FILES) {
    const rows = readLicenseLog(wave.zip, csvMember(wave.zip));
    const updated = [];
    const already = [];
    const notFound = [];
    for (const r of rows) {
      // waves 02/03 log a `filename` jpg; wave04 logs `filename_base` without extension
      const stem = r.filename_base || r.filename || '';
      const basename = path.basename(stem, '.jpg');
      const l3 = r.slug || basename.replace('alaya-insider-category-' + wave.dept + '-', '').replace('.webp', '');
      const image = '/images/categories/' + path.basename(stem, '.jpg') + '.webp';
      const existing = db.prepare('SELECT id FROM categories WHERE slug = ?').get(l3);
      if (!existing) { notFound.push(l3); continue; }
      const cur = db.prepare('SELECT image FROM categories WHERE slug = ?').get(l3);
      if (cur && cur.image && cur.image.trim() !== '') { already.push(l3); continue; }
      db.prepare('UPDATE categories SET image = ? WHERE slug = ?').run(image, l3);
      updated.push(l3);
    }
    console.log('[' + wave.label + '] updated=' + updated.length + ' already-set=' + already.length + ' not-found=' + notFound.length);
    if (notFound.length) process.exit(1);
  }
}

main();
