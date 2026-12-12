/**
 * Query-string integers must never reach SQL as NaN or a negative number.
 *
 * Found in the 2026-12-09 audit, in three routes at once:
 *
 *   - `/api/articles?limit=abc` → `parseInt` yields NaN → `LIMIT NaN` → SQLite
 *     returns ONE row, so a typo in a caller's URL looked like an empty blog.
 *   - `/api/articles?limit=-5` → `LIMIT -5`, which SQLite reads as NO limit,
 *     i.e. the opposite of what was asked.
 *   - `/api/products?limit=-5` → NaN-free but clamped to 1 by the data layer,
 *     so the caller quietly got one product instead of an error or a default.
 *
 * `clampInt` is deliberately boring: accept digits and an optional sign, reject
 * anything else, then clamp into a documented range. Callers pass their own
 * range, because "how many products" and "which page" have different sane
 * bounds.
 */
export function clampInt(raw: string | null | undefined, fallback: number, min: number, max: number): number {
  if (raw === null || raw === undefined || String(raw).trim() === '') return fallback;
  // A bare parseInt turns "1e999" into 1 and "12px" into 12 — both of which
  // look like a deliberate request. A parameter this function accepts must be
  // entirely digits, so "1e999" is a typo, not a quantity.
  const text = String(raw).trim();
  if (!/^[+-]?\d+$/.test(text)) return fallback;
  const n = Number(text);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
