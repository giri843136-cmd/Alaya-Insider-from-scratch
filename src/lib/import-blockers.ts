/**
 * "WHY IS MY FILE BLOCKED?" — one line per reason, not one paragraph per row.
 *
 * Owner report, 2026-11-29. A 51-row workbook was refused on five different
 * rules at once, and the panel showed all 51 rows expanded. The information was
 * complete and unusable: every row repeated the same five sentences, so the
 * actual decision — "change these three things and the whole file imports" —
 * was invisible.
 *
 * This groups the row outcomes by CAUSE and names the one action that clears
 * each group. It never softens a ruling: a group is a summary of refusals that
 * still happened, and the per-row detail stays downloadable.
 */

export type ImportBlocker = {
  /** Rows refused for this reason. */
  count: number;
  /** What the row carries that the importer will not accept. */
  title: string;
  /** The one action that clears this group. */
  fix: string;
  /**
   * `file` — every row fails identically because of a COLUMN, so editing the
   * spreadsheet once fixes all of them. `rows` — individual cells need work.
   */
  scope: 'file' | 'rows';
};

type RowLike = { ok: boolean; error?: string | null };

/** Extract the per-row error text from the shapes the pipeline produces. */
function errorText(row: RowLike): string {
  return String((row as any).error ?? (row as any).errors ?? '').trim();
}

/**
 * Match an error sentence to a cause. Order matters: the first hit wins, and
 * the more specific the pattern the earlier it sits.
 */
function classify(message: string): { title: string; fix: string; scope: 'file' | 'rows' } | null {
  if (/is an external absolute URL/i.test(message)) {
    return {
      title: 'Image links point outside the site',
      fix:
        'Upload the images (Admin → Media) and paste the site-local /… path the upload gives you, or leave the image cells empty and add images in the product editor.',
      scope: 'rows',
    };
  }
  if (/must be an Amazon\.com URL/i.test(message)) {
    return {
      title: 'A US affiliate link is not an Amazon.com URL',
      fix: 'Use the full https://www.amazon.com/dp/<ASIN> link, or leave that cell empty — the ASIN alone is enough.',
      scope: 'rows',
    };
  }
  if (/both "asin" and "india_asin"/i.test(message)) {
    return {
      title: 'The file has both an "asin" and an "india_asin" column',
      fix: 'Delete the "india_asin" column — "asin" is the stable external key.',
      scope: 'file',
    };
  }
  if (/exceeds its (\d+)-character limit/i.test(message)) {
    const m = /^(\w+) exceeds its (\d+)-character limit \((\d+) characters\)/.exec(message);
    const field = m?.[1] ?? 'a field';
    const isNumeric = /price|rating|review_count|count/i.test(field);
    return {
      title: isNumeric
        ? `${field} holds text, not a bare number`
        : `${field} is longer than its column allows`,
      fix: isNumeric
        ? `Keep only the number (e.g. 42.5, not "$42.50" or "4.5 out of 5 stars"), or clear the cell.`
        : 'Shorten that cell, or clear it.',
      scope: 'rows',
    };
  }
  if (/is not a number/i.test(message)) {
    return {
      title: 'A numeric column holds text',
      fix: 'Leave only the number in the cell (currency symbols, commas and words are refused), or clear it.',
      scope: 'rows',
    };
  }
  if (/unknown category/i.test(message)) {
    return {
      title: 'A category name does not exist in the catalogue',
      fix: 'Use a name exactly as it appears in Admin → Categories, or set the optional Default category above.',
      scope: 'rows',
    };
  }
  // No unknown-brand branch: since the 2026-11-29 owner ruling a brand named in
  // the file is CREATED on import (and named in `brandsCreated`), so this
  // message can no longer be produced. The "never auto-create" rule covers
  // CATEGORIES only.
  if (/needs at least one ASIN or affiliate URL/i.test(message)) {
    return {
      title: 'Rows carry no ASIN and no affiliate link',
      fix: 'Fill the asin column (or an affiliate URL) — a product without an external key cannot be matched to a listing.',
      scope: 'rows',
    };
  }
  if (/missing name|missing category/i.test(message)) {
    return {
      title: 'Rows are missing a name or a category',
      fix: 'Fill those two cells for every row.',
      scope: 'rows',
    };
  }
  return null;
}

/**
 * Group the refusals. Rows that imported are ignored; rows with no recognisable
 * cause collapse into one "other" line so the total always reconciles.
 */
export function summarizeImportBlockers(rows: RowLike[]): ImportBlocker[] {
  const groups = new Map<string, ImportBlocker>();

  for (const row of rows) {
    if (row.ok) continue;
    const message = errorText(row);
    const found = classify(message);
    const key = found ? found.title : 'other';
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
      continue;
    }
    groups.set(key, found
      ? { count: 1, ...found }
      : {
          count: 1,
          title: 'Row refused',
          fix: 'Open “Download failures” for the exact sentence the importer returned for that row.',
          scope: 'rows',
        });
  }

  // Worst first, and file-wide causes before per-row ones: those are the ones a
  // single spreadsheet edit clears.
  return [...groups.values()].sort((a, b) => {
    if (a.scope !== b.scope) return a.scope === 'file' ? -1 : 1;
    return b.count - a.count;
  });
}
