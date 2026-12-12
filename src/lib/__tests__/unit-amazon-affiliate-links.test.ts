/**
 * AFFILIATE LINKS — the commission path, pinned.
 *
 * Owner, 2026-11-19: "where is the affiliate link … without it how will the
 * customer redirect and how do I earn commission."
 *
 * Two separate things are being tested, because they failed in different ways:
 *
 *   1. The SITE must render every outbound Amazon link with the Associates tag.
 *      That is what earns commission for a visitor who clicks a product page —
 *      it has nothing to do with the CSV.
 *   2. The CSV must carry the same tagged links so the owner can check, paste or
 *      bulk-upload them without guessing a tag.
 *
 * A link without `tag=alayainsider-2x` still works for the customer and earns
 * nothing. That is the failure this file exists to prevent.
 */
import fs from 'fs';
import path from 'path';
import { amazonUrl, splitCsvLine } from '@/lib/product-import';
import { inUrl, usUrl, IN_TAG, US_TAG } from '@/lib/amazon-link-fixes';

const ASIN = 'B0D2R2MXXJ';

describe('affiliate links', () => {
  it('builds amazon.in links with the India tag', () => {
    expect(amazonUrl('in', ASIN)).toBe(`https://www.amazon.in/dp/${ASIN}?tag=${IN_TAG}`);
    expect(inUrl(ASIN)).toBe(`https://www.amazon.in/dp/${ASIN}?tag=${IN_TAG}`);
  });

  it('builds amazon.com links with the US tag', () => {
    expect(amazonUrl('com', ASIN)).toBe(`https://www.amazon.com/dp/${ASIN}?tag=${US_TAG}`);
    expect(usUrl(ASIN)).toBe(`https://www.amazon.com/dp/${ASIN}?tag=${US_TAG}`);
  });

  it('uses the owner’s two tags, not placeholders', () => {
    expect(IN_TAG).toMatch(/^alayainsider-2\d$/);
    expect(US_TAG).toMatch(/^alayainsider-2\d$/);
    expect(IN_TAG).not.toBe(US_TAG);
  });

  it('every publish row carries both tagged links, with a tag', () => {
    const dir = path.resolve(process.cwd(), 'product-research/publish');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.csv'));
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const lines = fs.readFileSync(path.join(dir, file), 'utf8').trim().split('\n');
      const head = splitCsvLine(lines[0]).map((h) => h.trim());
      const inIdx = head.indexOf('affiliate_url_in');
      const comIdx = head.indexOf('affiliate_url_com');
      expect(inIdx).toBeGreaterThan(-1);
      expect(comIdx).toBeGreaterThan(-1);

      for (const line of lines.slice(1)) {
        const row = splitCsvLine(line);
        const inLink = row[inIdx] ?? '';
        const comLink = row[comIdx] ?? '';
        expect(inLink).toMatch(/^https:\/\/www\.amazon\.in\/(dp\/[A-Z0-9]{10}|s)\?/);
        expect(inLink).toContain(`tag=${IN_TAG}`);
        expect(comLink).toMatch(/^https:\/\/www\.amazon\.com\/(dp\/[A-Z0-9]{10}|s)\?/);
        expect(comLink).toContain(`tag=${US_TAG}`);
      }
    }
  });
});
