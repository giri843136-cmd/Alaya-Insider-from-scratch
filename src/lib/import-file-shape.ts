/**
 * WHAT DID THE OPERATOR ACTUALLY UPLOAD?
 *
 * The importer reads text: it split the first line on commas and called the
 * pieces "columns". That worked until an Excel workbook arrived named `.csv`.
 * A `.xlsx` is a ZIP archive — `PK\x03\x04`, then `[Content_Types].xml`,
 * `xl/workbook.xml`, compressed sheet XML — so the "header" was a run of binary,
 * and the refusal printed it to the operator verbatim:
 *
 *   detected columns: pkxxxx[x][content_types].xml ... fqux...
 *
 * which is unreadable and, worse, misleading: it blames his column names for a
 * file that has no columns at all in the sense the importer means. The real
 * answer is one sentence long — "this is an Excel workbook, save it as CSV".
 *
 * The name on the file proves nothing; the BYTES do. This module looks at the
 * first bytes and answers before anything is parsed, decoded or echoed.
 */

export type UploadedFileFormat = 'csv' | 'xlsx' | 'xls' | 'zip' | 'pdf' | 'gzip' | 'binary';

export type ShapeRefusal = {
  /**
   * Stable machine code the panel can switch on, so the message can keep
   * improving without the client guessing from prose.
   */
  code: 'EXCEL_NOT_CSV' | 'EXCEL_97_NOT_CSV' | 'ZIP_NOT_CSV' | 'PDF_NOT_CSV' | 'GZIP_NOT_CSV' | 'BINARY_NOT_CSV';
  error: string;
  /** The one action that fixes it, in the operator's terms. */
  howTo: string;
};

/** First-bytes signatures. Lengths vary; compare what is there. */
function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  if (bytes.length < signature.length) return false;
  for (let i = 0; i < signature.length; i++) if (bytes[i] !== signature[i]) return false;
  return true;
}

/** Zip local-file / empty-archive / spanned markers. */
const ZIP_MAGICS = [
  [0x50, 0x4b, 0x03, 0x04],
  [0x50, 0x4b, 0x05, 0x06],
  [0x50, 0x4b, 0x07, 0x08],
];

/**
 * Is this a text file at all? A CSV may carry any UTF-8, BOM, CRLF and quoted
 * newlines; what it may not carry is raw control bytes. NUL is decisive on its
 * own — no text editor, spreadsheet export or CSV writer emits one.
 */
function looksLikeText(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, Math.min(bytes.length, 8192));
  let suspicious = 0;
  for (let i = 0; i < sample.length; i++) {
    const b = sample[i];
    if (b === 0x00) return false;
    // Allow TAB, LF, CR, and everything from space up. 0x7F is DEL.
    if (b < 0x09 || (b > 0x0d && b < 0x20) || b === 0x7f) suspicious++;
  }
  // A stray byte can happen in a hand-edited file; a pattern of them cannot.
  return sample.length === 0 || suspicious / sample.length < 0.02;
}

/**
 * Name the container. `xlsx` is distinguished from a plain `zip` because the
 * remedy differs: one is "save as CSV", the other is "extract the archive".
 */
export function detectFileFormat(bytes: Uint8Array): UploadedFileFormat {
  if (ZIP_MAGICS.some((m) => startsWith(bytes, m))) {
    // Both entries live as plain (uncompressed) names in the archive header.
    const head = Buffer.from(bytes.subarray(0, Math.min(bytes.length, 4096))).toString('latin1');
    if (head.includes('[Content_Types].xml') || head.includes('xl/workbook') || head.includes('xl/worksheets')) {
      return 'xlsx';
    }
    return 'zip';
  }
  // OLE2 compound file = Excel 97-2003 (.xls), Word, PowerPoint.
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return 'xls';
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) return 'pdf'; // %PDF
  if (startsWith(bytes, [0x1f, 0x8b])) return 'gzip';
  return looksLikeText(bytes) ? 'csv' : 'binary';
}

const SAVE_AS_CSV =
  'In Excel: File → Save As → choose "CSV UTF-8 (Comma delimited) (.csv)" — not "Excel Workbook" — then upload that file.';

/**
 * The refusal for a file that is not text, or `null` when the bytes are usable.
 *
 * Every message says three things and nothing else: what the file really is,
 * why it cannot be read, and the one step that fixes it. No byte junk, no
 * column talk.
 */
export function shapeRefusal(bytes: Uint8Array, opts: { xlsxReadable?: boolean } = {}): ShapeRefusal | null {
  const format = detectFileFormat(bytes);
  switch (format) {
    case 'csv':
      return null;
    case 'xlsx':
      // The importer reads .xlsx itself now (src/lib/xlsx-to-csv.ts), so an
      // Excel workbook is normally an ACCEPTED upload. This branch still
      // answers for callers that cannot read one.
      if (opts.xlsxReadable) return null;
      return {
        code: 'EXCEL_NOT_CSV',
        error:
          'This file is an Excel workbook (.xlsx), not a CSV. An .xlsx is a ZIP archive of spreadsheets — ' +
          'renaming it to .csv does not change its contents, so there are no columns to read. Nothing was parsed or written.',
        howTo: SAVE_AS_CSV,
      };
    case 'xls':
      return {
        code: 'EXCEL_97_NOT_CSV',
        error:
          'This file is an Excel 97-2003 workbook (.xls), not a CSV or a modern .xlsx. That binary format cannot be read. ' +
          'Nothing was parsed or written.',
        howTo:
          'Open it in Excel and use File → Save As: either "Excel Workbook (.xlsx)" — which this importer reads directly — or "CSV UTF-8 (Comma delimited) (.csv)".',
      };
    case 'zip':
      return {
        code: 'ZIP_NOT_CSV',
        error: 'This file is a ZIP archive, not a CSV. Nothing was parsed or written.',
        howTo: 'Extract the archive and upload the .csv file inside it.',
      };
    case 'pdf':
      return {
        code: 'PDF_NOT_CSV',
        error: 'This file is a PDF, not a CSV. Nothing was parsed or written.',
        howTo: 'Export the product list from its source as CSV, then upload that.',
      };
    case 'gzip':
      return {
        code: 'GZIP_NOT_CSV',
        error: 'This file is gzip-compressed, not a CSV. The importer does not decompress uploads, and nothing was parsed or written.',
        howTo: 'Decompress it (on Windows: right-click → Extract All, or use 7-Zip) and upload the .csv inside.',
      };
    default:
      return {
        code: 'BINARY_NOT_CSV',
        error:
          'This file is binary, not text, so it has no CSV columns to read. Nothing was parsed or written.',
        howTo: `Open it in a spreadsheet and re-export as CSV. ${SAVE_AS_CSV}`,
      };
  }
}

/**
 * Anything echoed back to the operator is made printable first.
 *
 * Even with the byte gate above, a text file can carry junk in its header row.
 * The refusal message prints "detected columns", and that text lands on screen
 * next to a disabled Import button — it must never be able to paint control
 * characters, break the layout or look like an error log.
 */
export function printableCell(raw: unknown, maxLength = 40): string {
  const text = String(raw ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, '');
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1)}…`;
}
