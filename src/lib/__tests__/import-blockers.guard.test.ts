/**
 * GUARD — a blocked file must say WHY once per cause, not once per row.
 *
 * Owner report, 2026-11-29: a 51-row workbook was refused on five rules at
 * once and the panel listed all 51 rows. Every row repeated the same sentences,
 * so the actual instruction ("change these three things") was invisible. These
 * tests pin the grouping, the file-vs-row distinction, and that a column-level
 * conflict is resolved ONCE rather than failing every row that carries it.
 */
import { summarizeImportBlockers } from '@/lib/import-blockers';
import { parseImportCsv } from '@/lib/product-import';

const failed = (error: string) => ({ ok: false, error });

describe('grouping refusals by cause', () => {
  it('collapses 51 identical refusals into one line with a count', () => {
    const rows = Array.from({ length: 51 }, () =>
      failed('primary_image "https://drive.google.com/uc?export=view&id=X" is an external absolute URL — refused; upload the image or use a site-local /… path'),
    );
    const b = summarizeImportBlockers(rows);
    expect(b).toHaveLength(1);
    expect(b[0].count).toBe(51);
    expect(b[0].title).toMatch(/Image links point outside the site/i);
    expect(b[0].fix).toMatch(/Admin → Media/);
  });

  it('separates the five causes in one file and orders file-wide causes first', () => {
    const rows = [
      ...Array.from({ length: 10 }, () => failed('both "asin" and "india_asin" are present — use asin alone')),
      ...Array.from({ length: 30 }, () => failed('current_price exceeds its 12-character limit (18 characters)')),
      ...Array.from({ length: 2 }, () => failed('us_affiliate_url must be an Amazon.com URL')),
      { ok: true },
    ];
    const b = summarizeImportBlockers(rows);
    expect(b[0].title).toMatch(/both an "asin" and an "india_asin"/i);
    expect(b[0].scope).toBe('file');
    expect(b[0].count).toBe(10);
    // A text-in-a-number-column is named as such, not as a mysterious length.
    const price = b.find((x) => /current_price/i.test(x.title))!;
    expect(price.title).toMatch(/text, not a bare number/i);
    expect(price.fix).toMatch(/Keep only the number/);
    expect(b.reduce((n, x) => n + x.count, 0)).toBe(42); // every refusal accounted for
  });

  it('never counts a row that imported', () => {
    const b = summarizeImportBlockers([{ ok: true }, { ok: true }]);
    expect(b).toEqual([]);
  });

  it('keeps an unrecognised refusal visible instead of dropping it', () => {
    const b = summarizeImportBlockers([failed('something new the classifier has never seen')]);
    expect(b).toHaveLength(1);
    expect(b[0].count).toBe(1);
    expect(b[0].fix).toMatch(/Download failures/);
  });

  it('reads the field name from the message so the fix names it', () => {
    const b = summarizeImportBlockers([failed('why_we_recommend exceeds its 1000-character limit (1897 characters)')]);
    expect(b[0].title).toContain('why_we_recommend');
    expect(b[0].title).toMatch(/longer than its column allows/i);
  });
});

describe('a column conflict is resolved once, not once per row', () => {
  const HEAD = 'name,category,brand,asin,india_asin,current_price\n';
  const row = (n: string) => `${n},Shape Home,Shape Brand,B07K2SWBB6,B07K2SWBB6,34\n`;

  it('both columns present: asin wins, one file-level warning, zero row refusals', () => {
    const r = parseImportCsv(HEAD + row('Lamp One') + row('Lamp Two'));
    expect(r.fileWarnings?.join(' ')).toMatch(/both "asin" and "india_asin"/);
    expect(r.fileWarnings?.join(' ')).toMatch(/ignored for every row/);
    for (const parsed of r.rows) {
      expect(parsed.errors.join(' ')).not.toMatch(/india_asin/);
    }
    expect(r.rows).toHaveLength(2);
  });

  it('india_asin alone is still honoured as the legacy alias', () => {
    const r = parseImportCsv('name,category,brand,india_asin,current_price\nLamp,Shape Home,Shape Brand,B07K2SWBB6,34\n');
    expect(r.fileWarnings ?? []).toHaveLength(0);
    expect(r.rows[0].errors.join(' ')).not.toMatch(/asin/i);
  });

  it('a file WITHOUT the conflict is untouched', () => {
    const r = parseImportCsv('name,category,brand,asin,current_price\nLamp,Shape Home,Shape Brand,B07K2SWBB6,34\n');
    expect(r.fileWarnings ?? []).toHaveLength(0);
  });
});
