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

/** The interstitial Drive really serves: a form whose ACTION carries the params. */
const REAL_DRIVE_FORM =
  '<!DOCTYPE html><html><body>Google Drive - Virus scan warning' +
  '<form id="download-form" action="https://drive.usercontent.google.com/download" method="get">' +
  '<input type="hidden" name="id" value="1LbPY4uu-rxXK2tODshj_w7Z0FFbRv3Na">' +
  '<input type="hidden" name="export" value="download">' +
  '<input type="hidden" name="confirm" value="t">' +
  '<input type="hidden" name="uuid" value="5c9b1f2e-8a44-4a1e-9f0d-2b7c6e1a9d33">' +
  '<input type="hidden" name="at" value="1a2b3c4d5e6f7g8h9i0j">' +
  '<input type="submit" value="Download anyway"></form></body></html>';

describe('link import — Drive serves a FORM, not just a token', () => {
  const ok = (body: string | Buffer) =>
    ({ ok: true, status: 200, headers: new Map(), arrayBuffer: async () => Buffer.from(body as never) }) as never;

  it('asks the modern endpoint first, not the deprecated uc URL', async () => {
    // `uc?export=download` answers an HTML viewer/consent page to non-browser
    // clients; `drive.usercontent.google.com/download` is where the interstitial
    // itself posts and it returns the bytes.
    const seen: string[] = [];
    const fetchImpl = (async (u: string) => {
      seen.push(u);
      return ok('name,category\nVase,Home\n');
    }) as unknown as typeof fetch;
    const res = await fetchCsvFromLink(
      'https://drive.google.com/uc?export=download&id=1LbPY4uu-rxXK2tODshj_w7Z0FFbRv3Na',
      { fetchImpl },
    );
    expect(res.csv).toContain('Vase');
    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain('drive.usercontent.google.com/download');
    expect(seen[0]).toContain('id=1LbPY4uu');
  });

  it('submits to the signed action URL with every hidden field', async () => {
    // The regression the owner hit: the old code kept only `confirm` (whose
    // value is literally "t") and re-requested drive.google.com/uc, which answers
    // the interstitial AGAIN — so a file that opens fine in a browser was
    // reported as "a web page".
    const seen: string[] = [];
    const real = 'name,category\nVase,Home\n';
    const fetchImpl = (async (u: string) => {
      seen.push(u);
      // Every id-shaped request answers the interstitial; only the SIGNED form
      // submission gets the file, exactly as Drive behaves.
      return u.includes('uuid=') ? ok(real) : ok(REAL_DRIVE_FORM);
    }) as unknown as typeof fetch;

    const res = await fetchCsvFromLink(
      'https://drive.google.com/uc?export=download&id=1LbPY4uu-rxXK2tODshj_w7Z0FFbRv3Na',
      { fetchImpl },
    );
    expect(res.csv).toContain('Vase');
    const signed = seen.filter((u) => u.includes('uuid='));
    expect(signed.length).toBeGreaterThan(0);
    // Drive's own signature params must survive the hop.
    expect(signed[0]).toContain('drive.usercontent.google.com/download');
    for (const field of ['id=1LbPY4uu', 'export=download', 'uuid=5c9b1f2e', 'at=1a2b3c4d5e6f']) {
      expect(signed[0]).toContain(field);
    }
  });

  it('decodes &amp; so a form action from HTML is a usable URL', async () => {
    const seen: string[] = [];
    const quoted = REAL_DRIVE_FORM.replace('action="https://', 'action="https://');
    const fetchImpl = (async (u: string) => {
      seen.push(u);
      return u.includes('uuid=') ? ok('name\nA\n') : ok(quoted);
    }) as unknown as typeof fetch;
    await fetchCsvFromLink('https://drive.google.com/file/d/1LbPY4uu-rxXK2tODshj_w7Z0FFbRv3Na/view', {
      fetchImpl,
    });
    const signed = seen.filter((u) => u.includes('uuid='));
    expect(signed[0]).toMatch(/^https:\/\/drive\.usercontent\.google\.com\/download\?/);
  });

  it('still reports an unresolvable page as a page, not as products', async () => {
    const fetchImpl = (async () =>
      ok('<!DOCTYPE html><html><body>Sign in to continue</body></html>')) as unknown as typeof fetch;
    await expect(
      fetchCsvFromLink('https://drive.google.com/uc?export=download&id=1LbPY4uu-rxXK2tODshj_w7Z0FFbRv3Na', {
        fetchImpl,
      }),
    ).rejects.toThrow(/web page, not a CSV/);
  });

  it('reads a zip served after the form (the real artefact shape)', async () => {
    // End-to-end shape of the owner's file: interstitial → zip bytes.
    const { readFileSync } = require('fs');
    const zipPath = '/tmp/feed/ALAYA-TATA-CLIQ-ALL-PRODUCTS-56769.zip';
    let zip: Buffer | null = null;
    try {
      zip = readFileSync(zipPath);
    } catch {
      zip = null; // ephemeral sandbox: the unit above still pins the contract
    }
    if (!zip) return;
    let calls = 0;
    const fetchImpl = (async () => (++calls === 1 ? ok(REAL_DRIVE_FORM) : ok(zip))) as unknown as typeof fetch;
    const res = await fetchCsvFromLink(
      'https://drive.google.com/uc?export=download&id=1LbPY4uu-rxXK2tODshj_w7Z0FFbRv3Na',
      { fetchImpl },
    );
    expect(res.fromArchive?.entry).toBe('READY-TO-PUBLISH-FINAL.csv');
    expect(res.bytes).toBe(197169119);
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

/**
 * Two defects found by driving the real panel route against the real 197 MB
 * feed, not by reading the code. Both produced a screen that LIED to the owner.
 */
describe('link import — what the panel tells the owner must be true', () => {
  const ROOT = path.resolve(__dirname, '../../..');
  const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

  it('counts an UPDATED row in the publish tally (re-imports are not "all drafts")', () => {
    // Re-importing a file that is already in the catalogue updates rows instead
    // of creating them. The update path returned no `productId`, so nothing was
    // judged: `publish.requested` stayed 0 and the panel announced "These rows
    // are drafts" over 56,769 PUBLISHED products. Measured before the fix:
    // requested 0, created 0, updated 4000 — and a false amber warning.
    const src = read('src/lib/import-apply.ts');
    const updateReturn = src.match(/ok: true, slug: requestedSlug, warnings, updated: true[^}]*\}/);
    expect(updateReturn).toBeTruthy();
    expect(updateReturn![0]).toMatch(/productId:/);
  });

  it('hands the loop a window, not a pre-cut copy of the file', () => {
    // `lines.slice(0, 30000).join()` on a 197 MB feed builds a ~104 MB string;
    // beside the CSV that is what a server cannot afford. The route passes the
    // whole file plus an offset, and the loop joins one batch at a time.
    const route = read('src/app/api/admin/products/import-link/route.ts');
    // The 50-row PREVIEW sample is fine; a slice on the import path is not.
    expect(route).not.toMatch(/lines\.slice\([^)]*\)\.join[^\n]*\n[^\n]*importCsvInBatches/);
    expect(route).toMatch(/lines\.slice\(0, 50\)/);
    expect(route).toMatch(/importCsvInBatches\(db, csv, \{/);
    expect(route).toMatch(/offset: startAt/);
    expect(route).toMatch(/limit: sliceEnd - startAt/);
  });

  it('resumes by the row the route just reached, and stops at the file size', () => {
    const route = read('src/app/api/admin/products/import-link/route.ts');
    // A windowed run reports rows WITHIN the window, so the route adds its own
    // start. Clamped, so a stray count can never write a resume point past EOF.
    expect(route).toMatch(/const done = Math\.min\(startAt \+ \(result\.processed \|\| 0\), lines\.length\)/);
  });

  it('does not rebuild the identity maps for every batch', () => {
    // `buildIdentityMaps` reads the whole products table. Called per batch it was
    // O(rows × catalogue) and grew the heap ~2 GB over 30,000 rows — the dev
    // server was killed at row 26,000 and the owner's import would have died the
    // same way. It is built once, and applyRowLoop keeps it truthful.
    const src = read('src/lib/feed-import.ts');
    const calls = src.match(/buildIdentityMaps\(db\)/g) ?? [];
    expect(calls).toHaveLength(1);
    const loopAt = src.indexOf('for (let offset = 0; offset < total');
    const buildAt = src.indexOf('buildIdentityMaps(db)');
    expect(buildAt).toBeGreaterThan(-1);
    expect(buildAt).toBeLessThan(loopAt);
  });

  it('retries a failed batch instead of calling the rows refused', () => {
    // A SQLITE_BUSY from a visitor-facing read is not a bad CSV. Before the
    // retry, one locked batch would have been counted as N refusals and the
    // import would have moved on as if it had written them.
    const src = read('src/lib/feed-import.ts');
    expect(src).toMatch(/for \(let attempt = 0; attempt < 3 && !written; attempt\+\+\)/);
    expect(src).toMatch(/result\.lastError = /);
    expect(src).toMatch(/if \(!written\) \{/);
  });

  it('one press finishes the file: the button loops until done', () => {
    // The owner refused a fifteen-press chore. Each request stays bounded; the
    // CALLER is what repeats. A changed link or a zero-progress response stops
    // the loop rather than spinning.
    const src = read('src/components/admin/ImportFromLink.tsx');
    expect(src).toMatch(/for \(let run = 0; run < MAX_RUNS; run\+\+\)/);
    expect(src).toMatch(/if \(data\.done\) break;/);
    expect(src).toMatch(/if \(!data\.processed\) break;/);
    expect(src).toMatch(/if \(url\.trim\(\) !== target\) break;/);
    // ...and if it stops early, the owner is TOLD, not left on a stalled bar.
    expect(src).toMatch(/Press "Continue import" to carry on/);
  });

  it('keeps the slice small enough to survive a small host', () => {
    // Measured ~54 KB of uncollected heap per row on this Node. 10,000 rows peaks
    // near +600 MB; 30,000 reached ~+2 GB and the process was killed.
    const route = read('src/app/api/admin/products/import-link/route.ts');
    const m = route.match(/const SLICE_ROWS = ([\d_]+)/);
    expect(m).toBeTruthy();
    const rows = Number(m![1].replace(/_/g, ''));
    expect(rows).toBeGreaterThan(0);
    expect(rows).toBeLessThanOrEqual(15_000);
  });
});
