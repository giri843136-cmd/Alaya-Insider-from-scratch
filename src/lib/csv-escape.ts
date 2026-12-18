/**
 * Neutralize spreadsheet CSV formula injection (=, +, -, @, tab, CR) and
 * apply standard RFC-4180 quoting when fields contain commas, quotes, or newlines.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
