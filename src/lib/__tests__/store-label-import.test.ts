/**
 * THE SHOP NAME IS AN IMPORTED FIELD (owner, 2026-12-02).
 *
 * He was approved for AliExpress WW in Admitad, whose buy links live on the
 * network's own deeplink host. The buy panel names the shop from the URL's
 * host unless an admin override wins — so without an importable "Store name",
 * every AliExpress product would read:
 *
 *   Shop at ad.admitad.com
 *
 * which is the shape of the link, not the shop (the same defect the owner
 * fixed by hand for Amazon short links on 2026-11-30). These guards pin that
 * the CSV can name the shop, that an absent column keeps the stored value on
 * an update, and that the label actually wins in the buy panel's resolver.
 */
import { parseImportCsv, SAMPLE_CSV, IMPORT_COLUMNS } from '@/lib/product-import';
import { resolveStore, storeRegionLabel } from '@/lib/store-labels';
import fs from 'node:fs';
import path from 'node:path';

const read = (f: string) => fs.readFileSync(path.join(process.cwd(), f), 'utf8');

const HEADER = 'name,category,global_affiliate_url,global_affiliate_network,global_store_label,india_store_label';

function parse(csv: string) {
  return parseImportCsv(csv);
}

describe('store label — import contract', () => {
  test('both slots are documented CSV columns, and the sample carries them', () => {
    expect(IMPORT_COLUMNS).toContain('global_store_label');
    expect(IMPORT_COLUMNS).toContain('india_store_label');
    expect(SAMPLE_CSV.split('\n')[0]).toContain('global_store_label');
    expect(SAMPLE_CSV.split('\n')[0]).toContain('india_store_label');
  });

  test('a supplier row can name its shop, and the value is parsed', () => {
    const out = parse(
      `${HEADER}\nAliExpress Test Lamp,Home & Kitchen,https://ad.admitad.com/g/abc123/?ulp=x,Admitad,AliExpress,`,
    );
    const row = out.rows[0];
    expect(row.errors).toEqual([]);
    expect(row.global_store_label).toBe('AliExpress');
    expect(row.india_store_label).toBe('');
  });

  test('an over-long shop name is dropped with a warning, not refused', () => {
    const longLabel = 'A'.repeat(120);
    const out = parse(
      `name,category,global_store_label,global_affiliate_url\nAliExpress Test Lamp,Home & Kitchen,${longLabel},https://ad.admitad.com/g/abc123/?ulp=x`,
    );
    // The product still imports; the field is named, never truncated.
    const row = out.rows[0];
    expect(row.errors).toEqual([]);
    expect(row.global_store_label).toBe('');
    expect(JSON.stringify(row.warnings ?? [])).toContain('global_store_label');
  });
});

describe('store label — what the shopper reads', () => {
  test('a deeplink host is named as the shop when the label is set', () => {
    const identity = resolveStore('ad.admitad.com', 'global', 'AliExpress');
    expect(identity.store).toBe('AliExpress');
    expect(identity.isAmazon).toBe(false);
    // Never "Retailer", and the region is the one the column stands for.
    expect(storeRegionLabel(identity, 'global')).toBe('Worldwide');
  });

  test('without a label the deeplink host is what the shopper sees — the defect', () => {
    expect(resolveStore('ad.admitad.com', 'global', '').store).toBe('ad.admitad.com');
    expect(resolveStore('ad.admitad.com', 'global', null).store).toBe('ad.admitad.com');
  });

  test('Amazon labelling is unchanged by the new field', () => {
    expect(resolveStore('amazon.co.uk', 'global', '').store).toBe('amazon.co.uk');
    expect(resolveStore('link.amazon', 'india', '').store).toBe('amazon.in');
  });
});

describe('store label — persisted by the importer', () => {
  const apply = read('src/lib/import-apply.ts');

  test('the update path keeps the stored label when the column is absent', () => {
    expect(apply).toContain("['global_store_label', keep(sup.global_store_label, row.global_store_label, existing.global_store_label ?? '')]");
    expect(apply).toContain("['india_store_label', keep(sup.india_store_label, row.india_store_label, existing.india_store_label ?? '')]");
  });

  test('the insert path writes both labels', () => {
    expect(apply).toContain("['global_store_label', row.global_store_label || '']");
    expect(apply).toContain("['india_store_label', row.india_store_label || '']");
  });
});
