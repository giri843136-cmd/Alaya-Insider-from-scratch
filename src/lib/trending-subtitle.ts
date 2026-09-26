/**
 * THE CONDITIONAL POPULARITY SUBTITLE (owner UNIT M item 2, 2026-09-26).
 *
 * "Make the subtitle CONDITIONAL, not permanent: when promoted rows carry
 * real click counts, a claim the data supports; when they do not, a neutral
 * editorial line. The owner supplies both strings; invent neither."
 *
 * The two strings below are OWNER-TO-PASTE placeholders. The agent has NOT
 * written site copy — the moment the owner pastes their words over these
 * constants (and updates trending-subtitle.guard.test.ts's two assertions to
 * match), the mechanism renders them. Until then:
 *   - the UNBACKED state renders the NEUTRAL fallback (no popularity claim
 *     is made — the D2 finding is that the old copy claimed popularity with
 *     zero evidence);
 *   - the BACKED state renders the placeholder so the wiring is visibly
 *     incomplete rather than silently worded by the agent.
 *
 * EVIDENCE RULE: "backed" means the promoted (Trending) rows carry a real,
 * non-zero click total. Beacon counts carry no bot filtering and are a
 * directional signal, NOT a bill — the claim is therefore capped at what the
 * data supports (a generic evidence line, never a number). Numeric click
 * counts are NEVER rendered publicly (M3).
 */

/** Owner supplies (paste over): the subtitle used when click data backs a popularity claim. */
export const TRENDING_SUBTITLE_EVIDENCE = 'OWNER_EVIDENCE_SUBTITLE_PLACEHOLDER';

/** Owner supplies (paste over): the neutral editorial line for the no-data state. */
export const TRENDING_SUBTITLE_NEUTRAL = 'OWNER_NEUTRAL_SUBTITLE_PLACEHOLDER';

export function trendingSubtitle(totalClicks: number): string {
  return totalClicks > 0 ? TRENDING_SUBTITLE_EVIDENCE : TRENDING_SUBTITLE_NEUTRAL;
}
