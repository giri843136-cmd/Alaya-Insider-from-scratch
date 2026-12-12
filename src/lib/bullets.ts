/**
 * Bullet cells — one rule for a cell that holds a list.
 *
 * Owner, 2026-11-30: the published pyjama page showed "Key benefits" as ONE
 * run-on bullet —
 *
 *   "Button-down top with notch collar and chest pocket, hip length with short
 *    sleeves|Shorts with a chiffon drawstring elastic waist|XS to 3XL across 41
 *    prints…|Machine washable and cut generously through the body"
 *
 * The sheet separated them with a pipe; the importer only split on newlines and
 * semicolons, so the whole cell became one benefit. Pipe is now a separator too
 * (and `\|`, which is how a pipe survives a CSV/Sheets round-trip).
 *
 * Browser-safe: used by the importer AND by the product page, so rows already in
 * the database render as a list without needing a rewrite of the row.
 */

const SEPARATORS = /\r?\n|;|\|/;

/** Split one cell into bullets. Blank fragments drop out. */
export function splitBullets(value: string | null | undefined): string[] {
  if (!value) return [];
  return String(value)
    .replace(/\\\|/g, '|')
    .split(SEPARATORS)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .map((part) => part.replace(/^[•·\-–—*]\s*/, '').trim())
    .filter(Boolean);
}

/**
 * Coerce a stored value into bullets: an array of cells, or one string that may
 * itself carry separators. Each element is split, so a row imported before the
 * pipe rule is fixed and an array of clean sentences is left alone.
 */
export function toBulletList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => splitBullets(typeof item === 'string' ? item : String(item ?? '')));
  }
  if (typeof value === 'string') return splitBullets(value);
  return [];
}
