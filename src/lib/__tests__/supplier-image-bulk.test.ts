/**
 * GUARD — pulling supplier photographs must be honest when the supplier says no.
 *
 * The whole reason the image index has been stuck is that 56,769 imported
 * products hold a supplier URL the index cannot read, and nothing could tell the
 * owner that. This module's contract, each part a mistake that would hide the
 * truth again:
 *
 *   1. A refusal is REPORTED with its exact reason, not smoothed over. If the CDN
 *      answers 403, the panel must say 403 and how many rows it hit.
 *   2. A row that fails KEEPS its working supplier URL — the site still renders.
 *      Replacing a working image link with nothing would be worse than not trying.
 *   3. Only allowlisted hosts are ever fetched; an off-list URL is refused before
 *      any network call.
 *   4. Work is marked as done as it goes, so a re-run does not redo it.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'supplier-bulk-'));
process.env.BULK_DB = path.join(tmp, 'alaya.db');
process.env.MEDIA_DIR = path.join(tmp, 'media');

jest.mock('@/lib/db', () => ({
  __esModule: true,
  default: () => require('better-sqlite3')(process.env.BULK_DB as string),
}));

const Database = require('better-sqlite3');
const SUPPLIER_URL = 'https://img.tatacliq.com/images/i7/437Wx649H/MP000000009617804_437Wx649H_202105251837361.jpeg';

beforeAll(() => {
  const db = new Database(process.env.BULK_DB);
  db.exec(`
    CREATE TABLE products (
      id TEXT PRIMARY KEY, slug TEXT, status TEXT, deleted_at TEXT,
      primary_image TEXT DEFAULT '', thumbnail TEXT DEFAULT '', image_source TEXT DEFAULT '',
      updated_at TEXT
    );
    CREATE TABLE media (
      id TEXT PRIMARY KEY, filename TEXT, url TEXT, mime TEXT, bytes INTEGER,
      kind TEXT, created_at TEXT
    );
  `);
  const insert = db.prepare(
    'INSERT INTO products (id, slug, status, primary_image, image_source) VALUES (?,?,?,?,?)',
  );
  insert.run('p1', 'a-supplier-product', 'published', SUPPLIER_URL, 'supplier-permissioned');
  insert.run('p2', 'already-local', 'published', '/api/uploads/supplier-abc.jpg', 'supplier-permissioned-local');
  insert.run('p3', 'off-list-host', 'published', 'https://evil.example.com/x.jpg', 'supplier-permissioned');
  db.close();
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('supplier image bulk pull', () => {
  it('reports the backlog without doing any work', () => {
    const { supplierImageBacklog } = require('@/lib/supplier-image-bulk');
    const backlog = supplierImageBacklog();
    expect(backlog.supplierUrls).toBe(2); // p1 and p3 hold http(s) URLs
    expect(backlog.alreadyLocal).toBe(1);
  });

  it('reports the CDN refusal in the supplier’s own words, and changes nothing', async () => {
    // A 403 is the failure that matters: the permission is to use the photo, not
    // to defeat a hotlink filter. The module must say 403 and leave the row alone.
    const { pullSupplierImages } = require('@/lib/supplier-image-bulk');
    const report = await pullSupplierImages({
      fetchImpl: async () => new Response('nope', { status: 403 }),
      deadlineMs: 20_000,
    });

    // It could not fetch, so it must not claim it did.
    expect(report.downloaded).toBe(0);
    expect(report.failed).toBeGreaterThan(0);
    // Nothing was stored, so it must NOT call the job complete.
    expect(report.complete).toBe(false);
    expect(report.remaining).toBeGreaterThan(0);
    // The reason must name the refusal, not substitute a vague apology.
    expect(report.reasons.map((r: any) => r.reason).join(' ')).toMatch(/403/);

    // The working supplier URL is still on the row: the site still shows a picture.
    const db = new Database(process.env.BULK_DB, { readonly: true });
    const row = db.prepare('SELECT primary_image FROM products WHERE id = ?').get('p1') as { primary_image: string };
    db.close();
    expect(row.primary_image).toBe(SUPPLIER_URL);
  }, 40000);

  it('records a row as stored only when a file really exists', async () => {
    // The previous test parked p1 as unreachable, which is the correct response to
    // a refusal. Put it back in the queue to prove that a later success records.
    const dbReset = new Database(process.env.BULK_DB);
    dbReset.prepare("UPDATE products SET image_source = 'supplier-permissioned', updated_at = NULL WHERE id = 'p1'").run();
    dbReset.close();

    const { pullSupplierImages } = require('@/lib/supplier-image-bulk');
    const png = Buffer.from('89504e470d0a1a0a', 'hex');
    const report = await pullSupplierImages({
      fetchImpl: async () => new Response(png, { status: 200, headers: { 'content-type': 'image/png' } }),
      store: () => ({ path: '/api/uploads/supplier-test.png' }),
      deadlineMs: 20_000,
    });
    expect(report.downloaded).toBeGreaterThan(0);
    const db = new Database(process.env.BULK_DB, { readonly: true });
    const row = db.prepare('SELECT primary_image, image_source FROM products WHERE id = ?').get('p1') as any;
    db.close();
    expect(row.primary_image).toBe('/api/uploads/supplier-test.png');
    expect(row.image_source).toBe('supplier-permissioned-local');
  }, 40000);

  it('does not retry a row it has already stored', async () => {
    let calls = 0;
    const { pullSupplierImages } = require('@/lib/supplier-image-bulk');
    await pullSupplierImages({
      fetchImpl: async () => { calls += 1; return new Response('x', { status: 403 }); },
      deadlineMs: 20_000,
    });
    // p1 is now local, so the only remaining candidate is the off-list row, which
    // must be refused before any request is made.
    expect(calls).toBe(0);
  }, 40000);

  it('refuses an off-allowlist host without even trying', async () => {
    const { isFetchableImageUrl } = require('@/lib/image-intake');
    expect(isFetchableImageUrl('https://evil.example.com/x.jpg')).toBe(false);
    expect(isFetchableImageUrl(SUPPLIER_URL)).toBe(true);
  });

  it('never rewrites a row it has not stored a file for', async () => {
    const db = new Database(process.env.BULK_DB, { readonly: true });
    const rows = db.prepare('SELECT primary_image, image_source FROM products').all() as any[];
    db.close();
    for (const r of rows) {
      // A local path is only allowed once the row is marked local.
      if (String(r.primary_image).startsWith('/api/uploads/')) {
        expect(r.image_source).toBe('supplier-permissioned-local');
      }
    }
  });
});

describe('marketplace photos cannot be relabelled by a download', () => {
  const exact = 'https://img.tatacliq.com/MP000000000100001_01.jpg';
  const other = 'https://img.tatacliq.com/MP000000000100002_01.jpg';
  it('skips identity conflicts, claims each valid row once, and never reports remote links as stored', async () => {
    const db = new Database(process.env.BULK_DB);
    const insert = db.prepare('INSERT INTO products(id,slug,status,primary_image,image_source) VALUES(?,?,?,?,?)');
    insert.run('p4','mismatch-mp000000000100003','published',exact,'supplier-permissioned');
    insert.run('p5','valid-mp000000000100001','published',exact,'supplier-permissioned');
    insert.run('p6','valid-mp000000000100002','published',other,'supplier-permissioned');
    db.close();
    const { pullSupplierImages, supplierImageBacklog } = require('@/lib/supplier-image-bulk');
    expect(supplierImageBacklog().identityConflicts).toBe(1);
    const calls:string[]=[];
    const png=Buffer.from('89504e470d0a1a0a','hex');
    const report=await pullSupplierImages({
      fetchImpl:async (url:string)=>{calls.push(url);return new Response(png,{status:200,headers:{'content-type':'image/png'}});},
      store:(_:Buffer,_mime:string,key:string)=>({path:'/api/uploads/supplier-'+key+'.png'}),
      deadlineMs:20000,
    });
    expect(calls.sort()).toEqual([exact,other].sort());
    expect(report.downloaded).toBe(2);
    expect(report.complete).toBe(false);
    expect(report.moreWork).toBe(false);
    expect(report.remaining).toBe(2); // off-list host still parked, plus wrong ID
    expect(report.message).toContain('mismatched marketplace photo IDs');
    const check=new Database(process.env.BULK_DB,{readonly:true});
    expect(check.prepare("SELECT primary_image,image_source FROM products WHERE id='p4'").get()).toEqual({primary_image:exact,image_source:'supplier-permissioned'});
    check.close();
  });
  it('does not overwrite or mark a photo changed while retrieval was in flight',async()=>{
    const db=new Database(process.env.BULK_DB);
    db.prepare('INSERT INTO products(id,slug,status,primary_image,image_source) VALUES(?,?,?,?,?)').run('p7','recent-mp000000000100001','published',exact,'supplier-permissioned');
    db.close();
    const {pullSupplierImages}=require('@/lib/supplier-image-bulk');
    const report=await pullSupplierImages({
      fetchImpl:async()=>{
        const editor=new Database(process.env.BULK_DB);
        editor.prepare("UPDATE products SET primary_image='/api/uploads/editor.jpg',image_source='owner-photographed' WHERE id='p7'").run();
        editor.close();
        return new Response(Buffer.from('89504e470d0a1a0a','hex'),{status:200,headers:{'content-type':'image/png'}});
      },
      store:()=>({path:'/api/uploads/old.jpg'}),deadlineMs:20000,
    });
    expect(report.downloaded).toBe(0);
    const check=new Database(process.env.BULK_DB,{readonly:true});
    expect(check.prepare("SELECT primary_image,image_source FROM products WHERE id='p7'").get()).toEqual({primary_image:'/api/uploads/editor.jpg',image_source:'owner-photographed'});
    check.close();
  });
});
