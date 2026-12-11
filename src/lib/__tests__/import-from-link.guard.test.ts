import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  fetchCsvFromLink,
  toDownloadUrl,
  splitCsvLines,
  importCsvInBatches,
  IMPORT_BATCH_SIZE,
} from '../feed-import';

/**
 * IMPORT FROM A LINK — the path the owner will actually use.
 *
 * The feed is 188 MB and the upload box takes 2 MB, so this is the difference
 * between "load 56,769 products" and "run a command on a server". These tests
 * pin the parts that fail silently if they regress: URL rewriting, CSV line
 * counting, and that a run resumes instead of duplicating.
 */

const csvRow = (i: number) =>
  `Product ${i},slug-${i},Brand,Home,Home & Décor,Vases,sku-${i},999,INR,` +
  `4.5,10,0,0,0,published,Short copy ${i},Why ${i},Everyone,{},good,none,advice,` +
  `Full copy ${i},supplier listing,verdict,1,https://example.test/a,network,id,cta,store,1,` +
  `seo title,seo desc,https://example.test/p,keyword,/images/products/aesop-body-cleanser.jpg,` +
  `owner,tag,marketplace,sync`;

describe('link import — URL handling', () => {
  it('rewrites a Drive share link to a direct download', () => {
    const share = 'https://drive.google.com/file/d/1b7-9BWxLUEF1W6MJRW2tmxQTPAp66wSL/view?usp=sharing';
    const out = toDownloadUrl(share);
    expect(out).toContain('uc?export=download');
    expect(out).toContain('id=1b7-9BWxLUEF1W6MJRW2tmxQTPAp66wSL');
    // The viewer URL serves HTML, not bytes — the whole point of the rewrite.
    expect(out).not.toContain('/view');
  });

  it('keeps a plain https link as it is', () => {
    expect(toDownloadUrl('https://example.test/feed.csv')).toBe('https://example.test/feed.csv');
  });

  it('refuses a folder link with something the owner can act on', () => {
    // A Drive FOLDER link has no file id. Importing "the folder" is not a thing,
    // and a stack trace here would leave him stuck.
    expect(() => toDownloadUrl('https://drive.google.com/drive/folders/abc')).toThrow(/file id/i);
  });

  it('refuses a non-link', () => {
    expect(() => toDownloadUrl('PLEASE IMPORT')).toThrow(/not a link/i);
  });
});

describe('link import — line counting', () => {
  it('counts rows without counting the header or a trailing newline', () => {
    const csv = 'a,b\n1,2\n3,4\n';
    const { header, lines } = splitCsvLines(csv);
    expect(header).toBe('a,b');
    expect(lines).toHaveLength(2);
  });

  it('does not split on commas inside a quoted product name', () => {
    // "Kurta, Green" is ONE cell. A naive comma split cuts it in two and the
    // import then reports a row that was never malformed.
    const csv = 'name,category\n"Kurta, Green",Women\n';
    const { lines } = splitCsvLines(csv);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('Kurta, Green');
  });

  it('strips a BOM so the first column is not named "\\uFEFFname"', () => {
    const { header } = splitCsvLines('\uFEFFname,category\nx,y');
    expect(header).toBe('name,category');
  });
});

describe('link import — download', () => {
  const ok = (body: string, headers: Record<string, string> = {}) =>
    ({ ok: true, status: 200, headers: new Headers(headers), arrayBuffer: async () => Buffer.from(body) }) as unknown as Response;

  it('returns the bytes of a real CSV', async () => {
    const csv = 'name,category\nVase,Home & Décor\n';
    const res = await fetchCsvFromLink('https://example.test/feed.csv', { fetchImpl: (async () => ok(csv)) as typeof fetch });
    expect(res.csv).toContain('Vase');
    expect(res.bytes).toBe(Buffer.byteLength(csv));
  });

  it('refuses an HTML page instead of importing it as products', async () => {
    // Drive's "you need access" page arrives with status 200. Without this check
    // the importer would parse a login page as a CSV and report 0 rows created.
    const html = '<!DOCTYPE html><html><body>Sign in</body></html>';
    await expect(
      fetchCsvFromLink('https://example.test/feed.csv', { fetchImpl: (async () => ok(html)) as typeof fetch }),
    ).rejects.toThrow(/web page, not a CSV/i);
  });

  it('explains a 403 as a sharing problem', async () => {
    const forbidden = { ok: false, status: 403, headers: new Headers(), arrayBuffer: async () => Buffer.from('') } as unknown as Response;
    await expect(
      fetchCsvFromLink('https://example.test/feed.csv', { fetchImpl: (async () => forbidden) as typeof fetch }),
    ).rejects.toThrow(/Anyone with the link/i);
  });

  it('refuses a file over the size cap before reading it', async () => {
    const huge = ok('x', { 'content-length': String(600 * 1024 * 1024) });
    await expect(
      fetchCsvFromLink('https://example.test/feed.csv', { fetchImpl: (async () => huge) as typeof fetch }),
    ).rejects.toThrow(/larger than/i);
  });

  it('follows Drive\'s "download anyway" confirm step for a large file', async () => {
    // Drive answers a big file with an HTML interstitial. Failing here would
    // make the owner think his own link is broken.
    const interstitial =
      '<!DOCTYPE html><html><body><form id="download-form" action="https://drive.usercontent.google.com/download">' +
      '<input name="confirm" value="t3AbC"></form></body></html>';
    const real = 'name,category\nVase,Home\n';
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      return calls === 1 ? ok(interstitial) : ok(real);
    }) as unknown as typeof fetch;
    const res = await fetchCsvFromLink(
      'https://drive.google.com/file/d/1b7-9BWxLUEF1W6MJRW2tmxQTPAp66wSL/view',
      { fetchImpl },
    );
    expect(calls).toBe(2);
    expect(res.csv).toContain('Vase');
  });
});

describe('link import — batching', () => {
  it('batches under the image ceiling', () => {
    expect(IMPORT_BATCH_SIZE).toBeLessThanOrEqual(400);
  });

  it('honours `limit` and reports what is left', async () => {
    const header = 'name';
    const csv = `${header}\n` + Array.from({ length: 10 }, (_, i) => csvRow(i)).join('\n') + '\n';
    // A caller that does not touch the database: this test is about sequencing,
    // and a fake db proves the loop's own arithmetic rather than SQLite's.
    const db = {
      prepare: () => ({ all: () => [], get: () => undefined, run: () => ({ changes: 0 }) }),
      transaction: (fn: () => void) => () => fn(),
    } as never;
    const res = await importCsvInBatches(db, csv, { userId: 'u1', limit: 4, batchSize: 2, noImages: true });
    expect(res.processed).toBe(4);
    expect(res.total).toBe(4);
    expect(res.remaining).toBe(6);
    expect(res.incomplete).toBe(true);
  });

  it('stops cleanly when the time budget is gone, leaving the rest', async () => {
    const csv = 'name\n' + Array.from({ length: 10 }, (_, i) => csvRow(i)).join('\n') + '\n';
    const db = {
      prepare: () => ({ all: () => [], get: () => undefined, run: () => ({ changes: 0 }) }),
      transaction: (fn: () => void) => () => fn(),
    } as never;
    const res = await importCsvInBatches(db, csv, { userId: 'u1', batchSize: 1, noImages: true, timeBudgetMs: 0 });
    expect(res.incomplete).toBe(true);
    expect(res.processed).toBe(0);
  });
});

describe('link import — route wiring', () => {
  const ROOT = path.resolve(__dirname, '../../..');
  const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

  it('gates the endpoint on an authenticated admin', () => {
    const src = read('src/app/api/admin/products/import-link/route.ts');
    expect(src).toMatch(/getAuthUser/);
    expect(src).toMatch(/status: 401/);
  });

  it('preview writes nothing', () => {
    const src = read('src/app/api/admin/products/import-link/route.ts');
    // The preview branch must return before the import call.
    const previewAt = src.indexOf("mode === 'preview'");
    const importAt = src.indexOf('importCsvInBatches(db');
    expect(previewAt).toBeGreaterThan(-1);
    expect(importAt).toBeGreaterThan(previewAt);
  });

  it('is mounted on the import page, above the upload box', () => {
    const page = read('src/app/admin/import/page.tsx');
    expect(page).toMatch(/ImportFromLink/);
    // The owner must meet the path that works before the one that caps at 2 MB.
    // Compare against the actual file picker, not the ceiling constant (which
    // is declared in the component body, long before any JSX renders).
    const linkAt = page.indexOf('<ImportFromLink />');
    const pickerAt = page.indexOf('type="file"');
    expect(linkAt).toBeGreaterThan(-1);
    expect(pickerAt).toBeGreaterThan(-1);
    expect(linkAt).toBeLessThan(pickerAt);
  });

  it('keys the resume journal on the CONTENT, not just the URL', () => {
    // He reuses Drive links. If the key were the URL alone, a regenerated feed at
    // the same address would "resume" past every row of the NEW file and report
    // success over an untouched catalogue.
    const src = read('src/app/api/admin/products/import-link/route.ts');
    expect(src).toMatch(/contentDigest/);
    const key = src.match(/function journalKey\(([^)]+)\)/);
    expect(key).toBeTruthy();
    expect(key![1]).toMatch(/digest/);
  });

  it('refuses to resume a replaced file at the same URL', () => {
    const src = read('src/app/api/admin/products/import-link/route.ts');
    // The digest must be computed from the bytes actually downloaded...
    expect(src).toMatch(/const digest = contentDigest\(csv\)/);
    // ...and used by BOTH the read and the write, or one half goes stale.
    expect(src).toMatch(/readJournal\(body\.url, lines\.length, digest\)/);
    expect(src).toMatch(/writeJournal\(body\.url, lines\.length, digest, done\)/);
  });

  it('shares one import loop with the CLI', () => {
    // The whole point: a fix in one door reaches the other.
    expect(read('scripts/import-feed.mjs')).toMatch(/from '\.\.\/src\/lib\/feed-import\.ts'/);
    expect(read('src/app/api/admin/products/import-link/route.ts')).toMatch(/from '@\/lib\/feed-import'/);
  });
});
