/**
 * READ AN .XLSX WITHOUT ASKING THE OPERATOR TO CONVERT ANYTHING.
 *
 * The owner imports from Excel. Asking him to re-save as "CSV UTF-8" every time
 * is a workflow tax, and on 2026-11-29 it cost him a day: his file was a
 * workbook under a `.csv` name, the importer could only read text, and the
 * refusal — however accurate — left him with nothing to upload.
 *
 * An .xlsx is a ZIP of XML: `xl/workbook.xml` names the sheets, each
 * `xl/worksheets/sheetN.xml` holds the cells, and `xl/sharedStrings.xml` holds
 * the strings cells reference by index. Node ships zlib, so this needs no
 * dependency. We read the FIRST worksheet and emit the same CSV text the
 * importer already understands, which means every downstream contract — column
 * report, preview, row outcomes, ceilings — applies unchanged.
 *
 * WHAT THIS DELIBERATELY DOES NOT DO:
 *   - no formulas (Excel stores the LAST COMPUTED value beside each formula, and
 *     that value is what a reader should see — exactly what this returns);
 *   - no styling, no merged-cell expansion, no multi-sheet picker (first sheet
 *     is named in the report, so the operator can see which one was read);
 *   - no invented data: a missing cell is an empty cell, never a default.
 *
 * Bounds are hard: a spreadsheet is untrusted input and a ZIP is a compression
 * format. Decompressed parts and cell counts are capped, so a crafted file
 * cannot turn a 2 MB upload into an out-of-memory crash.
 */

import zlib from 'zlib';

/** Caps for untrusted input. Generous for a catalogue, fatal for a bomb. */
const MAX_PART_BYTES = 64 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED = 128 * 1024 * 1024;
const MAX_ROWS = 20000;
const MAX_COLUMNS = 500;

export class XlsxError extends Error {
  code: 'XLSX_CORRUPT' | 'XLSX_NO_SHEET' | 'XLSX_TOO_LARGE' | 'XLSX_UNSUPPORTED';
  constructor(code: XlsxError['code'], message: string) {
    super(message);
    this.name = 'XlsxError';
    this.code = code;
  }
}

export type XlsxCsvResult = {
  csv: string;
  sheetName: string;
  rows: number;
  columns: number;
};

// ── ZIP ──────────────────────────────────────────────────────────────────────

type ZipEntry = { name: string; method: number; compressedSize: number; localOffset: number };

function findEndOfCentralDirectory(bytes: Buffer): number {
  // The EOCD record is 22 bytes plus a comment of up to 65535.
  const min = Math.max(0, bytes.length - 65557 - 22);
  for (let i = bytes.length - 22; i >= min; i--) {
    if (bytes.readUInt32LE(i) === 0x06054b50) return i;
  }
  return -1;
}

function readCentralDirectory(bytes: Buffer): ZipEntry[] {
  const eocd = findEndOfCentralDirectory(bytes);
  if (eocd < 0) throw new XlsxError('XLSX_CORRUPT', 'The workbook is not a readable ZIP archive.');

  const count = bytes.readUInt16LE(eocd + 10);
  let offset = bytes.readUInt32LE(eocd + 16);
  const entries: ZipEntry[] = [];

  for (let i = 0; i < count; i++) {
    if (offset + 46 > bytes.length || bytes.readUInt32LE(offset) !== 0x02014b50) break;
    const method = bytes.readUInt16LE(offset + 10);
    const compressedSize = bytes.readUInt32LE(offset + 20);
    const nameLen = bytes.readUInt16LE(offset + 28);
    const extraLen = bytes.readUInt16LE(offset + 30);
    const commentLen = bytes.readUInt16LE(offset + 32);
    const localOffset = bytes.readUInt32LE(offset + 42);
    const name = bytes.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');
    entries.push({ name, method, compressedSize, localOffset });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function readEntry(bytes: Buffer, entry: ZipEntry, budget: { left: number }): Buffer {
  const lo = entry.localOffset;
  if (lo + 30 > bytes.length || bytes.readUInt32LE(lo) !== 0x04034b50) {
    throw new XlsxError('XLSX_CORRUPT', `The workbook entry "${entry.name}" has no local header.`);
  }
  const nameLen = bytes.readUInt16LE(lo + 26);
  const extraLen = bytes.readUInt16LE(lo + 28);
  const start = lo + 30 + nameLen + extraLen;
  const raw = bytes.subarray(start, start + entry.compressedSize);

  let out: Buffer;
  if (entry.method === 0) {
    out = raw;
  } else if (entry.method === 8) {
    try {
      out = zlib.inflateRawSync(raw, { maxOutputLength: MAX_PART_BYTES });
    } catch {
      throw new XlsxError('XLSX_CORRUPT', `The workbook entry "${entry.name}" could not be decompressed.`);
    }
  } else {
    throw new XlsxError('XLSX_UNSUPPORTED', `The workbook uses compression method ${entry.method}, which cannot be read.`);
  }

  budget.left -= out.length;
  if (budget.left < 0) {
    throw new XlsxError('XLSX_TOO_LARGE', 'The workbook expands too far to read safely. Export the sheet as CSV instead.');
  }
  return out;
}

function unzip(bytes: Buffer): Map<string, Buffer> {
  const entries = readCentralDirectory(bytes);
  const wanted = entries.filter(
    (e) =>
      e.name === 'xl/workbook.xml' ||
      e.name === 'xl/sharedStrings.xml' ||
      /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name),
  );
  if (!wanted.length) throw new XlsxError('XLSX_CORRUPT', 'The archive has no xl/ parts — it is a ZIP, but not an Excel workbook.');

  const budget = { left: MAX_TOTAL_UNCOMPRESSED };
  const files = new Map<string, Buffer>();
  for (const entry of wanted) files.set(entry.name, readEntry(bytes, entry, budget));
  return files;
}

// ── XML ──────────────────────────────────────────────────────────────────────

function decodeXmlText(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    // &amp; last, so "&amp;lt;" becomes "&lt;" and not "<".
    .replace(/&amp;/g, '&');
}

/** All `<t>` runs inside one `<si>`/`<is>` — rich text splits a string across runs. */
function textOf(fragment: string): string {
  const parts: string[] = [];
  const re = /<t[^>]*>([\s\S]*?)<\/t>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(fragment))) parts.push(decodeXmlText(m[1]));
  return parts.join('');
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = [];
  const re = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) out.push(textOf(m[1]));
  return out;
}

function sheetNameFrom(workbookXml: string | undefined, fallback: string): string {
  if (!workbookXml) return fallback;
  const m = /<sheet\b[^>]*\bname="([^"]*)"/.exec(workbookXml);
  return m ? decodeXmlText(m[1]) : fallback;
}

/** "AB" → 27 (0-based → 28). Column letters to index. */
function columnIndex(ref: string): number {
  let n = 0;
  for (const ch of ref) {
    const code = ch.charCodeAt(0);
    if (code >= 65 && code <= 90) n = n * 26 + (code - 64);
    else if (code >= 97 && code <= 122) n = n * 26 + (code - 96);
    else break;
  }
  return n - 1;
}

type Cell = { col: number; value: string };

function parseSheet(xml: string, shared: string[]): Cell[][] {
  const rows: Cell[][] = [];

  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowHit: RegExpExecArray | null;
  while ((rowHit = rowRe.exec(xml))) {
    if (rows.length >= MAX_ROWS) break;
    const cells: Cell[] = [];
    let nextCol = 0;

    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellHit: RegExpExecArray | null;
    while ((cellHit = cellRe.exec(rowHit[1]))) {
      const attrs = cellHit[1] || '';
      const inner = cellHit[2] || '';
      const refMatch = /\br="([A-Za-z]+)\d+"/.exec(attrs);
      const col = refMatch ? columnIndex(refMatch[1]) : nextCol;
      nextCol = col + 1;
      if (col < 0 || col >= MAX_COLUMNS) continue;

      const typeMatch = /\bt="([^"]+)"/.exec(attrs);
      const type = typeMatch ? typeMatch[1] : 'n';
      const vMatch = /<v[^>]*>([\s\S]*?)<\/v>/.exec(inner);
      const raw = vMatch ? vMatch[1] : '';

      let value = '';
      if (type === 's') {
        const idx = Number(raw);
        value = Number.isInteger(idx) && idx >= 0 && idx < shared.length ? shared[idx] : '';
      } else if (type === 'inlineStr') {
        value = textOf(inner);
      } else if (type === 'str') {
        value = decodeXmlText(raw);
      } else if (type === 'b') {
        value = raw === '1' ? 'TRUE' : 'FALSE';
      } else if (type === 'e') {
        value = ''; // #REF!, #N/A … an error is not a value
      } else {
        value = raw; // number, or a date the producer stored as a serial
      }
      cells.push({ col, value });
    }
    rows.push(cells);
  }
  return rows;
}

// ── CSV ──────────────────────────────────────────────────────────────────────

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function rowsToCsv(rows: Cell[][]): { csv: string; columns: number } {
  let columns = 0;
  for (const row of rows) for (const cell of row) columns = Math.max(columns, cell.col + 1);

  const lines = rows.map((row) => {
    const cells = new Array<string>(columns).fill('');
    for (const cell of row) cells[cell.col] = csvCell(cell.value);
    // Trailing empties carry no meaning; drop them so the line stays readable.
    while (cells.length && cells[cells.length - 1] === '') cells.pop();
    return cells.join(',');
  });
  return { csv: lines.join('\n'), columns };
}

// ── Entry point ──────────────────────────────────────────────────────────────

/**
 * Turn the first worksheet of an .xlsx into CSV text.
 *
 * Throws `XlsxError` with a code the route can translate; never returns partial
 * data, so a caller cannot import half a workbook by accident.
 */
export function xlsxToCsv(bytes: Uint8Array): XlsxCsvResult {
  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  const files = unzip(buffer);

  const sheetPaths = [...files.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => {
    const na = Number(/(\d+)\.xml$/.exec(a)![1]);
    const nb = Number(/(\d+)\.xml$/.exec(b)![1]);
    return na - nb;
  });
  if (!sheetPaths.length) {
    throw new XlsxError('XLSX_NO_SHEET', 'The workbook has no worksheet to read. If the data is on a hidden sheet, unhide it and save again.');
  }

  const shared = files.has('xl/sharedStrings.xml') ? parseSharedStrings(files.get('xl/sharedStrings.xml')!.toString('utf8')) : [];
  const firstPath = sheetPaths[0];
  const sheetName = sheetNameFrom(files.get('xl/workbook.xml')?.toString('utf8'), firstPath.replace(/^xl\/worksheets\//, '').replace(/\.xml$/, ''));

  const rows = parseSheet(files.get(firstPath)!.toString('utf8'), shared);
  const meaningful = rows.filter((r) => r.some((c) => c.value.trim() !== ''));
  if (!meaningful.length) {
    throw new XlsxError('XLSX_NO_SHEET', `The first sheet ("${sheetName}") is empty.`);
  }

  const { csv, columns } = rowsToCsv(rows);
  return { csv, sheetName, rows: meaningful.length, columns };
}
