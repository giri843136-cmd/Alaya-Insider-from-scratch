/**
 * GUARD — the upload is judged by its BYTES, not its extension.
 *
 * Owner report, 2026-11-29: "yesterday i have imported one product and its
 * sucessed. but today i cant able to import products." The panel answered:
 *
 *   File refused before parsing: missing required column(s) "name", "category"
 *   — detected columns: pkxxxx[x][content_types].xml ... fqux ...
 *
 * `PK\x03\x04` and `[Content_Types].xml` are the signature and manifest of a
 * ZIP archive — an Excel workbook (.xlsx) that had been named `.csv`. Nothing
 * was wrong with his columns. The importer decoded compressed binary as UTF-8,
 * split the mojibake on commas, called the pieces "columns", and printed them
 * back. Three defects, all pinned here:
 *
 *   1. the format was never detected from the bytes;
 *   2. the refusal named the wrong cause (columns) and buried the real one;
 *   3. raw binary reached the screen.
 */
import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import jwt from 'jsonwebtoken';
import { detectFileFormat, shapeRefusal, printableCell } from '@/lib/import-file-shape';
import { columnReport } from '@/lib/product-import';
import { describeImportFailure } from '@/lib/import-diagnostics';
import { xlsxToCsv, XlsxError } from '@/lib/xlsx-to-csv';
import { makeXlsx, makeZip } from '~/testing/xlsx-writer';

const SECRET = 'test-secret-value-0123456789abcdef';

/** A real .xlsx skeleton: ZIP magic, then the archive's own entry names. */
function xlsxBytes(): Uint8Array {
  const head = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00]);
  const body = Buffer.from('[Content_Types].xml', 'latin1');
  const sheet = Buffer.from('xl/workbook.xml', 'latin1');
  // Compressed-looking tail, including bytes a CSV can never contain.
  const tail = Buffer.from([0x00, 0x01, 0x02, 0x9c, 0x0f, 0x0d, 0x0c, 0x00, 0x07]);
  return new Uint8Array(Buffer.concat([head, body, sheet, tail]));
}

function xlsBytes(): Uint8Array {
  return new Uint8Array(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00]));
}

describe('file shape is decided by the first bytes', () => {
  it('names an Excel workbook as xlsx, not as CSV columns', () => {
    expect(detectFileFormat(xlsxBytes())).toBe('xlsx');

    // Callers that cannot read a workbook still get the old explanation…
    const refusal = shapeRefusal(xlsxBytes());
    expect(refusal).not.toBeNull();
    expect(refusal!.code).toBe('EXCEL_NOT_CSV');
    // Says what it IS, and what to DO.
    expect(refusal!.error).toMatch(/Excel workbook/i);
    expect(refusal!.error).toMatch(/\.xlsx/);
    expect(refusal!.howTo).toMatch(/Save As/i);
    expect(refusal!.howTo).toMatch(/CSV UTF-8/i);
    // …and never repeats the old mistake of blaming the column names.
    expect(refusal!.error).not.toMatch(/missing required column/i);
  });

  it('names a legacy .xls, a zip, a pdf and gzip with their own remedies', () => {
    expect(shapeRefusal(xlsBytes())!.code).toBe('EXCEL_97_NOT_CSV');

    const zip = new Uint8Array(Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('readme.txt')]));
    expect(shapeRefusal(zip)!.code).toBe('ZIP_NOT_CSV');
    expect(shapeRefusal(zip)!.howTo).toMatch(/Extract/i);

    const pdf = new Uint8Array(Buffer.from('%PDF-1.7\n', 'latin1'));
    expect(shapeRefusal(pdf)!.code).toBe('PDF_NOT_CSV');

    const gz = new Uint8Array(Buffer.from([0x1f, 0x8b, 0x08, 0x00]));
    expect(shapeRefusal(gz)!.code).toBe('GZIP_NOT_CSV');
  });

  it('refuses binary that is not a container we recognise', () => {
    const bin = new Uint8Array(64).map((_, i) => (i % 3 === 0 ? 0x00 : 0x91));
    expect(shapeRefusal(bin)!.code).toBe('BINARY_NOT_CSV');
  });

  it('never refuses real CSV — BOM, CRLF, quotes, accents, emoji', () => {
    const samples = [
      'name,category,brand\nMuji Diffuser,Home & Décor,Muji\n',
      '\uFEFFname,category,brand\r\n"Jarro, 500ml",Kitchen,Generic\r\n',
      'name,category\nCafé crème mug ☕,Kitchen\n',
      'name,category\n\n\n', // blank lines are a text file
    ];
    for (const s of samples) {
      expect(shapeRefusal(new Uint8Array(Buffer.from(s, 'utf8')))).toBeNull();
    }
  });
});

describe('the panel headline names the real cause', () => {
  it('a file-shape code replaces "refused on its column shape"', () => {
    const d = describeImportFailure(422, 'This file is an Excel workbook (.xlsx), not a CSV.', {
      code: 'EXCEL_NOT_CSV',
      howTo: 'In Excel: File → Save As → CSV UTF-8.',
    });
    expect(d.title).toMatch(/not a CSV/i);
    expect(d.title).not.toMatch(/column shape/i);
    expect(d.hint).toMatch(/Save As/);
    // The server's own words are never reworded.
    expect(d.detail).toContain('Excel workbook');
  });

  it('an ordinary 422 still says column shape (nothing else changed)', () => {
    const d = describeImportFailure(422, 'missing required column(s) "name"');
    expect(d.title).toMatch(/column shape/i);
    expect(d.hint).toMatch(/Download sample/i);
  });
});

describe('the refusal message can no longer print binary', () => {
  it('columnReport keeps only printable, short cells', () => {
    const report = columnReport(['pk\u0003\u0004\u0014', '[content_types].xml', 'name']);
    const detected: string[] = (report as any).detected;
    for (const cell of detected) {
      expect(cell).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/);
    }
    // Control characters are stripped; the readable remainder survives, so the
    // operator can still see where the junk came from.
    expect(detected).toEqual(['pk', '[content_types].xml', 'name']);
  });

  it('caps a hostile header cell instead of pasting it whole', () => {
    const long = 'x'.repeat(500);
    expect(printableCell(long).length).toBeLessThanOrEqual(40);
    expect(printableCell(long)).toMatch(/…$/);
    expect(printableCell('a\u0000b\u0007c')).toBe('abc');
  });
});

describe('the importer reads an Excel workbook itself', () => {
  const grid = [
    ['name', 'category', 'brand', 'current_price', 'short_description'],
    ['Muji Aroma Diffuser', 'Beauty & Personal Care', 'Muji', 42.5, 'Quiet, minimal'],
    ['Jarro 500ml, glass', 'Kitchen', 'Generic', 19, 'Brews clean'],
  ];

  it('turns the first sheet into the CSV the rest of the pipeline understands', () => {
    const r = xlsxToCsv(new Uint8Array(makeXlsx({ sheetName: 'Products', rows: grid })));
    expect(r.sheetName).toBe('Products');
    expect(r.rows).toBe(3);
    expect(r.columns).toBe(5);
    const lines = r.csv.split('\n');
    expect(lines[0]).toBe('name,category,brand,current_price,short_description');
    // A comma inside a value is quoted, not split — the CSV contract holds.
    expect(lines[2]).toBe('"Jarro 500ml, glass",Kitchen,Generic,19,Brews clean');
  });

  it('is the same output whether Excel used shared strings, inline strings or no compression', () => {
    const a = xlsxToCsv(new Uint8Array(makeXlsx({ rows: grid }))).csv;
    const b = xlsxToCsv(new Uint8Array(makeXlsx({ rows: grid, inlineStrings: true }))).csv;
    const c = xlsxToCsv(new Uint8Array(makeXlsx({ rows: grid, stored: true }))).csv;
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  it('keeps what a spreadsheet can hold: accents, quotes, ampersands, blank cells', () => {
    const rows = [
      ['name', 'category', 'brand', 'notes'],
      ['Café crème mug', 'Kitchen', 'Ünïcode & Co', 'says "hi" & <ok>'],
      ['', '', '', ''], // a blank line inside the sheet
      ['Second', 'Kitchen', 'Ünïcode & Co', ''],
    ];
    const r = xlsxToCsv(new Uint8Array(makeXlsx({ rows })));
    const lines = r.csv.split('\n').filter(Boolean);
    expect(lines[1]).toBe('Café crème mug,Kitchen,Ünïcode & Co,"says ""hi"" & <ok>"');
    expect(lines[2]).toBe('Second,Kitchen,Ünïcode & Co');
  });

  it('refuses junk with a code and a sentence, never a stack trace', () => {
    const notAZip = new Uint8Array(Buffer.from('name,category\nA,B\n'));
    expect(() => xlsxToCsv(notAZip)).toThrow(XlsxError);

    // A real ZIP that is not a workbook.
    const zipNotBook = new Uint8Array(makeZip([{ name: 'readme.txt', data: Buffer.from('hi') }]));
    expect(() => xlsxToCsv(zipNotBook)).toThrow(/ZIP, but not an Excel workbook|no xl\/ parts/i);
  });

  it('refuses an empty first sheet by name instead of importing nothing', () => {
    const blank = new Uint8Array(makeXlsx({ sheetName: 'Empty', rows: [] }));
    expect(() => xlsxToCsv(blank)).toThrow(/empty/i);
  });
});

// ── Through the route, the way the panel calls it ────────────────────────────
const tmpDbPath = path.join(os.tmpdir(), `alaya-shape-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.IMPORT_MEM_BUDGET_MIB = '4096';
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

const holder: { auth: string | null } = { auth: null };
jest.mock('next/headers', () => ({
  headers: jest.fn(async () => ({
    get: (k: string) => (k.toLowerCase() === 'authorization' ? holder.auth : null),
  })),
  cookies: jest.fn(async () => ({ get: () => undefined })),
}));
jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}` }));

afterAll(() => {
  try {
    fs.unlinkSync(tmpDbPath);
  } catch {
    /* already gone */
  }
});

describe('POST /api/admin/products/import with a real upload', () => {
  let route: any;

  const upload = async (name: string, bytes: Uint8Array) => {
    const form = new FormData();
    form.set('file', new File([bytes as unknown as BlobPart], name, { type: 'text/csv' }));
    const req = new Request('http://localhost/api/admin/products/import', { method: 'POST', body: form });
    const res = await route.POST(req as any);
    return { status: res.status, body: await res.json() };
  };

  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();
    const db = new Database(tmpDbPath);
    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
    db.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-sh','Shape Brand','shape-brand')").run();
    db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('c-sh','Shape Home','shape-home',NULL)").run();
    db.close();
    holder.auth = `Bearer ${jwt.sign({ id: adminUser.id, email: adminUser.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' })}`;
    route = await import('@/app/api/products/import/route');
  });

  it('an .xlsx is now READ — no conversion, no refusal', async () => {
    const book = makeXlsx({
      sheetName: 'My Products',
      rows: [
        ['name', 'category', 'brand', 'current_price', 'india_asin'],
        // An ASIN is required by the import rulings (no invented commercial
        // keys), so a workbook that imports must carry one like any CSV.
        ['Workbook Lamp', 'Shape Home', 'Shape Brand', 34, 'B07K2SWBB6'],
      ],
    });
    const { status, body } = await upload('my-products.xlsx', new Uint8Array(book));
    expect(status).toBe(200);
    expect(body.workbook).toEqual({ sheetName: 'My Products', rows: 2, columns: 5 });
    expect(body.imported).toBe(1);
  });

  it('a truncated workbook is refused with a code, never a crash', async () => {
    // Cut the central directory off a real workbook: the bytes still LOOK like
    // a ZIP and still name xl/workbook.xml, but nothing can be opened.
    const full = makeXlsx({ rows: [['name', 'category', 'brand', 'india_asin'], ['X', 'Shape Home', 'Shape Brand', 'B07K2SWBB6']] });
    const broken = Buffer.concat([full.subarray(0, 120), Buffer.from('xl/workbook.xml')]);
    const { status, body } = await upload('broken.xlsx', new Uint8Array(broken));
    expect([422]).toContain(status);
    expect(String(body.code)).toMatch(/^XLSX_/);
    expect(body.error).toMatch(/Nothing was parsed or written/i);
    // And it tells him what to do instead of dead-ending.
    expect(body.howTo).toBeTruthy();
  });

  it('a ZIP that is not a workbook is named as a ZIP — never as column noise', async () => {
    const zip = new Uint8Array(makeZip([{ name: 'readme.txt', data: Buffer.from('not a workbook') }]));
    const { status, body } = await upload('products.csv', zip);
    expect(status).toBe(422);
    expect(body.code).toBe('ZIP_NOT_CSV');
    // The message the owner actually saw must be impossible now.
    expect(JSON.stringify(body)).not.toMatch(/content_types/i);
    expect(JSON.stringify(body)).not.toMatch(/missing required column/i);
    expect(body.howTo).toMatch(/Extract/i);
  });

  it('the very same upload as real CSV still parses (the gate is not a wall)', async () => {
    const csv = 'name,category,brand\nShape Lamp,Shape Home,Shape Brand\n';
    const { status, body } = await upload('products.csv', new Uint8Array(Buffer.from(csv, 'utf8')));
    // 200 with a per-row outcome — either created or a named row refusal, but
    // NEVER a file-shape refusal.
    expect(status).toBe(200);
    expect(body.code).toBeUndefined();
  });
});
