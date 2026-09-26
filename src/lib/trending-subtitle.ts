/**
 * THE CONDITIONAL POPULARITY SUBTITLE (owner UNIT M item 2, 2026-09-26;
 * hardened by UNIT O item 1, 2026-09-26).
 *
 * "Make the subtitle CONDITIONAL, not permanent: when promoted rows carry
 * real click counts, a claim the data supports; when they do not, a neutral
 * editorial line. The owner supplies both strings; invent neither."
 *
 * UNIT O HARDENING (owner, measured on prod): the interim placeholders
 * rendered as REAL ELEMENTS to visitors ("a token shown to visitors is worse
 * than the claim it replaced, because it reads as a broken site"). Rules now
 * enforced by trending-subtitle.guard.test.ts:
 *   1. NO placeholder token exists anywhere in source (git grep guard) and
 *      none can reach rendered HTML from any code path.
 *   2. When the owner copy is unset, the page renders NO subtitle node at
 *      all — not a token, not an empty element, not a hidden node.
 *   3. The owner copy lives in the homepage_sections row (editable in
 *      Admin → Homepage → Trending Picks):
 *        subtitle         = the evidence-backed line (rendered only when
 *                           the promoted rows carry real click totals),
 *        subtitle_neutral = the neutral editorial line (rendered when they
 *                           do not). The admin page prompts for both.
 *   4. Numeric click counts are NEVER rendered publicly (M3) — beacon
 *      counts are a directional signal, not a bill.
 */

export interface TrendingCopy {
  subtitle?: string;
  subtitle_neutral?: string;
}

/**
 * Returns the subtitle string to render, or NULL when nothing may render:
 *  - clicks > 0 and row.subtitle set        → row.subtitle (the owner's
 *    evidence copy; the row also carries the owner's neutral copy for the
 *    other state)
 *  - clicks === 0 and row.subtitle_neutral  → subtitle_neutral
 *  - the copy for the current state is unset → null (no node — UNIT O)
 */
export function trendingSubtitle(totalClicks: number, copy: TrendingCopy = {}): string | null {
  if (totalClicks > 0) return copy.subtitle?.trim() ? copy.subtitle : null;
  return copy.subtitle_neutral?.trim() ? copy.subtitle_neutral : null;
}
