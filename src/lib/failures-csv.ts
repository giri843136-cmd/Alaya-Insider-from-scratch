/**
 * UNIT 1 + UNIT 2 (owner ruling 2026-09-23 run): the failures download.
 *
 * The file goes straight back into Excel, so it is FORMULA-SAFE: any cell
 * beginning = + - @ TAB or CR is neutered (prefix '). The same helper serves
 * the import-failures download and every other export path Unit 2 names.
 *
 * The download is built CLIENT-SIDE from the refused rows the import result
 * already carries — a pure formatting step of data already on the page, so
 * it needs no server round-trip and stays inside the P2 writeAdmin choke
 * point (no raw write-method fetch in any admin surface).
 */
export const FORMULA_SAFE = (v: unknown): string => {
  const s = String(v ?? '');
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
};

export const csvCell = (v: unknown): string => {
  const s = FORMULA_SAFE(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export interface FailureRow {
  line: number;
  name: string;
  error?: string; // optional: the page's RowResult carries error only on refused rows
  warnings?: string[];
  slug?: string;
}

export function buildFailuresCsv(rows: FailureRow[]): string {
  const lines = ['line,name,error,warnings,stored_slug'];
  for (const r of rows) {
    lines.push([
      csvCell(r.line),
      csvCell(r.name),
      csvCell(r.error),
      csvCell((r.warnings || []).join(' | ')),
      csvCell(r.slug || ''),
    ].join(','));
  }
  return '\ufeff' + lines.join('\r\n') + '\r\n';
}
