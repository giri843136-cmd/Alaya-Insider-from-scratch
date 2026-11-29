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

  it('an .xlsx named .csv is refused with the Excel explanation, not column noise', async () => {
    const { status, body } = await upload('products.csv', xlsxBytes());
    expect(status).toBe(422);
    expect(body.code).toBe('EXCEL_NOT_CSV');
    expect(body.howTo).toMatch(/CSV UTF-8/);
    // The message the owner actually saw must be impossible now.
    expect(JSON.stringify(body)).not.toMatch(/content_types/i);
    expect(JSON.stringify(body)).not.toMatch(/pk\u0003/);
    expect(JSON.stringify(body)).not.toMatch(/missing required column/i);
    // The remedy is inside `error` too, because the toast and the copy button
    // render only that field.
    expect(body.error).toMatch(/Save As/);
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
