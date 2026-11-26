import fs from 'fs';
import path from 'path';
import { parseImportCsv, IMPORT_COLUMNS } from '@/lib/product-import';

// The master CSV is the file the owner uploads. If it does not parse with zero
// row errors under the shipped importer, the upload fails on his screen — not in
// CI. This guard runs the real file through the real parser.

const MASTER = path.join(process.cwd(), 'product-research', 'ALAYA-PRODUCTS-MASTER.csv');

const parsed = parseImportCsv(fs.readFileSync(MASTER, 'utf8'));

describe('the master CSV survives the importer', () => {
  it('parses 86 rows', () => {
    expect(parsed.rows).toHaveLength(86);
  });

  it('produces zero row errors', () => {
    const bad = parsed.rows.filter(r => r.errors.length > 0).map(r => `${r.name}: ${r.errors.join('; ')}`);
    expect(bad).toEqual([]);
  });

  it('uses no column the importer does not know, beyond the documented record-only extras', () => {
    const extras = [
      'product_url_in', 'product_url_com', 'image_url', 'price_inr', 'observed_on',
      'data_source', 'image_status', 'review_basis',
    ];
    expect(parsed.unknownColumns.filter(c => !extras.includes(c))).toEqual([]);
  });

  it('carries the editor-owned columns', () => {
    for (const c of ['specifications', 'full_description', 'benefits']) {
      expect(IMPORT_COLUMNS as readonly string[]).toContain(c);
    }
    // Every shipped row has a spec table; benefits are deliberately blank.
    expect(parsed.rows.filter(r => Object.keys(r.specifications).length > 0)).toHaveLength(86);
    expect(parsed.rows.filter(r => r.full_description.trim() !== '')).toHaveLength(86);
    expect(parsed.rows.every(r => r.benefits.length === 0)).toBe(true);
  });

  it('points every row at generated artwork, never an Amazon image', () => {
    for (const r of parsed.rows) {
      expect(r.primary_image.startsWith('/images/products/tiles/')).toBe(true);
    }
  });
});
