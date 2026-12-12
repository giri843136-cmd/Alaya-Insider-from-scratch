/**
 * DEFENSIVE JSON FOR PUBLIC PAGES — added by the 2026-11-26 audit.
 *
 * Three public surfaces read JSON out of a text column: comparison member ids,
 * a comparison member's pros/cons/benefits, and the homepage content of each
 * section. All three used a bare `JSON.parse`, so a single malformed row took
 * the page down with a 500 — one bad homepage_sections.content blanked the
 * entire storefront. These helpers never throw: an unreadable value is an empty
 * value, which every caller already knows how to render.
 */

/** Ids stored as a JSON array (or already an array). De-duplicated and capped. */
export function parseIdList(raw: unknown, max = 8): string[] {
  return parseStringList(raw)
    .map((id) => id.trim())
    .filter((id) => id.length > 0)
    .filter((id, i, all) => all.indexOf(id) === i)
    .slice(0, Math.max(0, max));
}

/** String items stored as a JSON array (or already an array). */
export function parseStringList(raw: unknown): string[] {
  let value: unknown = raw;
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text) return [];
    try {
      value = JSON.parse(text);
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

/** A JSON object stored in a text column; anything else becomes `{}`. */
export function parseContentObject<T extends Record<string, unknown> = Record<string, unknown>>(raw: unknown): T {
  if (typeof raw !== 'string') {
    return (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as T;
  }
  const text = raw.trim();
  if (!text) return {} as T;
  try {
    const value = JSON.parse(text);
    return (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as T;
  } catch {
    return {} as T;
  }
}
