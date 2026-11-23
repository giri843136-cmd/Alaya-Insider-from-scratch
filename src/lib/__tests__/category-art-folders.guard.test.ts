/**
 * ONE FOLDER PER DEPARTMENT (owner request, 2026-11-22).
 *
 * `public/images/categories/` had 902 files in a flat pile with only three
 * departments — electronics, fashion, home-appliances — carrying their own
 * folder. The owner asked for a folder per department so the path itself says
 * which department a picture belongs to, and so an upload cannot land in the
 * wrong heap.
 *
 * The list of departments is NOT hardcoded here: it is read from the taxonomy
 * CSV, the same 451-row file the site is seeded from (`level = 1` rows are
 * departments). Add a department to the plan and this test tells you to add its
 * folder; delete a folder and it fails by name.
 *
 * The `.gitkeep` assertion is not pedantry — git does not store empty
 * directories, so a department folder without a tracked file inside it vanishes
 * on the next clone and nobody notices until an upload goes missing.
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.join(process.cwd(), 'public/images/categories');
const CSV = path.join(process.cwd(), 'seeds/alaya-taxonomy-v1.csv');

/** Minimal CSV reader: the taxonomy quotes fields and contains commas inside them. */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

function departmentSlugs(): string[] {
  const text = fs.readFileSync(CSV, 'utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  const header = parseCsvLine(lines[0]);
  const levelCol = header.indexOf('level');
  const slugCol = header.indexOf('slug');
  const typeCol = header.indexOf('node_type');
  expect(levelCol).toBeGreaterThan(-1);
  expect(slugCol).toBeGreaterThan(-1);

  const slugs: string[] = [];
  for (const line of lines.slice(1)) {
    const cells = parseCsvLine(line);
    if (cells[levelCol] !== '1') continue;
    if (typeCol > -1 && cells[typeCol] !== 'Department') continue;
    slugs.push(cells[slugCol]);
  }
  return slugs;
}

describe('public/images/categories — one folder per department', () => {
  const slugs = departmentSlugs();

  test('the taxonomy really has the departments we are making folders for', () => {
    expect(slugs.length).toBe(15);
    expect(slugs).toContain('electronics');
    expect(slugs).toContain('party-seasonal-gifts');
  });

  test.each(departmentSlugs())('%s has a folder', (slug) => {
    const dir = path.join(ROOT, slug);
    expect(fs.existsSync(dir)).toBe(true);
    expect(fs.statSync(dir).isDirectory()).toBe(true);
  });

  test.each(departmentSlugs())('%s keeps a tracked file so the folder survives a clone', (slug) => {
    expect(fs.existsSync(path.join(ROOT, slug, '.gitkeep'))).toBe(true);
  });

  test.each(departmentSlugs())('%s explains what belongs in it', (slug) => {
    const readme = path.join(ROOT, slug, 'README.md');
    expect(fs.existsSync(readme)).toBe(true);
    expect(fs.readFileSync(readme, 'utf8')).toContain(slug);
  });

  test('the parked legacy anchor gets no folder — it is not a department', () => {
    expect(fs.existsSync(path.join(ROOT, '__parked-legacy__'))).toBe(false);
  });

  test('there are no stray department-looking folders outside the plan', () => {
    const dirs = fs.readdirSync(ROOT, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
    const extra = dirs.filter((d) => !slugs.includes(d));
    expect(extra).toEqual([]);
  });

  test('the index README lists every department', () => {
    const index = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    for (const slug of slugs) expect(index).toContain(`\`${slug}/\``);
  });
});
