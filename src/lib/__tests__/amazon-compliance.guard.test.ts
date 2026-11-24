/**
 * AMAZON COMPLIANCE GUARD (owner, 2026-11-19: "follow all Amazon rules — I don't
 * want any headache").
 *
 * The Operating Agreement is specific about what an associate may store, cache and
 * display. Three of those rules are mechanical, so they get a tripwire rather than
 * a paragraph in a document nobody re-reads:
 *
 *   1. PRICES come from the API and may not be stored beyond the refresh window.
 *      A CSV of prices captured while researching is a policy breach the moment it
 *      is imported — this repo had exactly that (`current_price` in every batch).
 *   2. RATINGS / REVIEW COUNTS are Amazon content. They are displayed from the
 *      API, never scraped into the catalogue.
 *   3. IMAGES may only be the ones the API hands over. An Amazon CDN URL pasted
 *      into `primary_image` is refused by the importer anyway (off-site URL) — this
 *      guard makes the reason explicit so nobody "fixes" it by allowing the host.
 *
 * The publish files therefore carry only what is ours to keep: the ASIN (an
 * identifier), the category, the brand and our own copy. Anything captured while
 * verifying a listing lives in `product-research/internal/` and is marked
 * NOT FOR PUBLICATION.
 */
import fs from 'fs';
import path from 'path';
import { ASIN_RE, splitCsvLine } from '@/lib/product-import';

const ROOT = path.resolve(process.cwd(), 'product-research');
const PUBLISH_DIR = path.join(ROOT, 'publish');
const INTERNAL_DIR = path.join(ROOT, 'internal');

/** Columns that must never appear in a file destined for the importer. */
const AMAZON_OWNED_COLUMNS = ['current_price', 'currency', 'rating', 'review_count', 'primary_image'];

function csvFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.csv'))
    .map((f) => path.join(dir, f));
}

function header(line: string): string[] {
  return line.split(',').map((h) => h.trim().replace(/^"|"$/g, '').toLowerCase());
}

describe('Amazon compliance guard', () => {
  const publishFiles = csvFiles(PUBLISH_DIR);

  it('has publish files to check', () => {
    expect(publishFiles.length).toBeGreaterThan(0);
  });

  it('publish files carry no Amazon-owned columns', () => {
    const offenders: string[] = [];
    for (const file of publishFiles) {
      const head = header(fs.readFileSync(file, 'utf8').split('\n')[0]);
      for (const col of AMAZON_OWNED_COLUMNS) {
        if (head.includes(col)) offenders.push(`${path.basename(file)}: ${col}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('publish files contain no Amazon-hosted media URLs', () => {
    const offenders: string[] = [];
    for (const file of publishFiles) {
      const body = fs.readFileSync(file, 'utf8');
      if (/m\.media-amazon\.com|images-[a-z]+\.ssl-images-amazon\.com|media-amazon\.com/i.test(body)) {
        offenders.push(path.basename(file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('every publish row has a valid ASIN and a category', () => {
    for (const file of publishFiles) {
      const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
      const head = header(lines[0]);
      const asinIdx = head.indexOf('india_asin');
      const catIdx = head.indexOf('category');
      expect(asinIdx).toBeGreaterThan(-1);
      expect(catIdx).toBeGreaterThan(-1);
      for (const line of lines.slice(1)) {
        // Quote-aware: the name column itself contains commas.
        const cells = splitCsvLine(line);
        expect(ASIN_RE.test(cells[asinIdx])).toBe(true);
        expect((cells[catIdx] || '').trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('internal verification data is marked not-for-publication', () => {
    const file = path.join(INTERNAL_DIR, 'verification.csv');
    expect(fs.existsSync(file)).toBe(true);
    const head = header(fs.readFileSync(file, 'utf8').split('\n')[0]);
    expect(head).toContain('not_for_publication');
  });

  it('the app keeps a price refresh window inside Amazon’s 24-hour rule', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/amazon-price.ts'), 'utf8');
    const match = src.match(/CACHE_TTL_OK_MS\s*=\s*([0-9*\s]+);/);
    expect(match).not.toBeNull();
    const ms = Function(`return (${match![1]});`)() as number;
    expect(ms).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
    expect(ms).toBeGreaterThan(0);
  });

  it('a customer-facing Associate disclosure exists in more than one surface', () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.next') continue;
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(p);
        else if (entry.name.endsWith('.tsx') && /As an Amazon Associate/i.test(fs.readFileSync(p, 'utf8'))) hits.push(p);
      }
    };
    walk(path.resolve(process.cwd(), 'src'));
    expect(hits.length).toBeGreaterThanOrEqual(2);
  });
});
