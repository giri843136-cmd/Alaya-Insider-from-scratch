/**
 * READING THE OWNER'S CURATION FILE — one parser, used by the delete screen.
 *
 * The curation CSV is written by `src/lib/curation.ts`: a product name can hold
 * a comma ("Dress, Floral"), a reason holds one too, and the whole file may
 * arrive with a byte-order mark from a spreadsheet. A plain `split(',')` shifts
 * every column after the first quoted comma, which on a delete screen would mean
 * deleting the wrong rows. So the fields are parsed with the CSV rules:
 * quoted fields may contain commas and doubled quotes.
 */

/** Split one CSV line into fields, honouring "quoted, fields" and "" escapes. */
export function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      out.push(cell);
      cell = '';
    } else {
      cell += ch;
    }
  }
  out.push(cell);
  return out;
}

export type DropList = { drop: string[]; keep: number; dropRows: number; rows: number; error?: string };

/**
 * The `drop` slugs of a curation CSV. Duplicates are removed, order is kept.
 * A file without `decision` and `slug` columns returns an error rather than an
 * empty list, so the screen can say what is wrong instead of offering a button
 * that deletes nothing.
 */
export function dropSlugsFromCsv(text: string): DropList {
  const clean = text.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) return { drop: [], keep: 0, dropRows: 0, rows: 0, error: 'The file is empty.' };

  const head = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const decisionAt = head.indexOf('decision');
  const slugAt = head.indexOf('slug');
  if (decisionAt < 0 || slugAt < 0) {
    return {
      drop: [],
      keep: 0,
      dropRows: 0,
      rows: lines.length - 1,
      error: 'This is not a curation file: it needs the "decision" and "slug" columns.',
    };
  }

  const seen = new Set<string>();
  const drop: string[] = [];
  let keep = 0;
  let dropRows = 0;
  for (const line of lines.slice(1)) {
    const cells = parseCsvLine(line);
    const decision = (cells[decisionAt] || '').trim().toLowerCase();
    if (decision === 'keep') keep += 1;
    if (decision !== 'drop') continue;
    dropRows += 1;
    const slug = (cells[slugAt] || '').trim();
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    drop.push(slug);
  }
  return { drop, keep, dropRows, rows: lines.length - 1 };
}
