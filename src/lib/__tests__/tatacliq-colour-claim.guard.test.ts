import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolvePython3 } from '../../../testing/find-python';

/**
 * GUARD — the words printed about a product must match the product's OWN data.
 *
 * Measured on the live catalogue, 2026-12-11: the Parx trousers page said
 *
 *   "At a glance … 02 Colour Green"
 *   "What to know — The feed gives no colour for this product"
 *
 * Both, on one page. `cons()` in scripts/complete-for-publish.py looked for a
 * `color` COLUMN; this feed has no such column — it states the colour inside
 * `specifications` ("Brand: Libas|Colour: Green|…"). So **46,875 of 56,769**
 * products were published with a false statement about the supplier's own data,
 * and 9,894 genuinely colourless ones looked identical to them.
 *
 * The two generators now share ONE reader, so they cannot disagree again.
 */
const SCRIPT = path.resolve(__dirname, '../../../scripts/complete-for-publish.py');
const PYTHON = resolvePython3();

function runCons(rows: Array<Record<string, string>>): string[] {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'colour-')), 'rows.json');
  fs.writeFileSync(file, JSON.stringify(rows));

  const probe = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("cfp", ${JSON.stringify(SCRIPT)})
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
rows = json.load(open(${JSON.stringify(file)}))
print(json.dumps([m.cons(r) for r in rows]))
`;
  const out = execFileSync(PYTHON, ['-c', probe], { encoding: 'utf8' });
  return JSON.parse(out);
}

describe('the "no colour" claim matches the row it is printed on', () => {
  it('does NOT claim a colourless product when the colour is in specifications', () => {
    const [cons] = runCons([
      { brand: 'Parx', specifications: "Brand: Parx|Colour: Green|Category: Men's Wardrobe" },
    ]);
    expect(cons).not.toMatch(/no colour/i);
  });

  it('accepts the American spelling too, case-insensitively', () => {
    const [cons] = runCons([{ brand: 'X', specifications: 'Brand: X|COLOR: Navy' }]);
    expect(cons).not.toMatch(/no colour/i);
  });

  it('still says so when the row genuinely has no colour', () => {
    const [cons] = runCons([{ brand: 'X', specifications: 'Brand: X|Category: Home' }]);
    expect(cons).toMatch(/no colour/i);
  });

  it('reads a real `colour` column when a feed has one', () => {
    const [cons] = runCons([{ brand: 'X', colour: 'Grey', specifications: 'Brand: X' }]);
    expect(cons).not.toMatch(/no colour/i);
  });

  it('the reason text and the cons text agree about colour', () => {
    // The defect was two generators reading the row differently. One reader
    // means the sentence "in green at ₹1,422" and the cons list cannot
    // contradict each other.
    const src = fs.readFileSync(SCRIPT, 'utf8');
    const helpers = src.match(/colour_of\(row\)/g) ?? [];
    expect(helpers.length).toBeGreaterThanOrEqual(2);
    // No generator may reach for a bare `color` column again.
    expect(src).not.toMatch(/row\.get\("color"\)\s*or\s*""/);
  });
});
