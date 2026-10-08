/**
 * UNIT AC1 — HERO CTA REPOINT, TARGET-ONLY (owner ruling, 2026-09-28).
 *
 * THE RULING: HOME EDIT CTA -> /category/home-kitchen, TRAVEL EDIT CTA ->
 * /category/luggage-bags. Headline and copy UNCHANGED. The O2 gate remains
 * the single authority — no slide may state a target the gate would refuse,
 * and the gate auto-reverses (the slide re-hides if the target main loses
 * its last live product).
 *
 * THE PROBLEM THIS SOLVES: the SEED was corrected (fresh hosts start
 * correct), but prod's hero rows predate the repoint — INSERT OR IGNORE
 * never updates an existing row. This module is the boot-path refresh,
 * following the seedPages() template-refresh precedent: update ONLY while
 * the row still carries the EXACT legacy target (eyebrow + old URL match).
 * An owner-edited CTA (anything else) is NEVER touched. Idempotent: after
 * one refresh the condition no longer matches. TARGET-ONLY: the update
 * statement names ONLY primary_cta_url — headline/description/labels are
 * not in the statement at all, so they cannot drift.
 */
export const HERO_SLIDE_CTA_REPOINTS: Array<{ eyebrow: string; from: string; to: string }> = [
  { eyebrow: 'HOME EDIT', from: '/category/home', to: '/category/home-kitchen' },
  // UNIT AS-1 supersession BY NAME (owner master plan): the AC1 target
  // /category/luggage-bags is drift — never resurrected. Its URL answers
  // 308 → /category/travel/luggage-suitcases, and the O2 gate refuses the
  // luggage-bags target outright (slide hidden). The travel home under the
  // plan is the Luggage & Travel DEPT — prod's already-repointed rows move
  // one more hop, target-only, same value-guarded mechanism.
  { eyebrow: 'TRAVEL EDIT', from: '/category/luggage-bags', to: '/category/travel' },
];

/**
 * Refresh legacy hero-slide CTAs to the ruled targets. Value-guarded per
 * row (eyebrow AND exact legacy URL must both match). Safe on every boot;
 * a no-op once applied. Returns the count of rows actually moved.
 */
export function refreshHeroSlideCtas(db: any): number {
  const update = db.prepare('UPDATE hero_slides SET primary_cta_url = ? WHERE eyebrow = ? AND primary_cta_url = ?');
  let moved = 0;
  for (const r of HERO_SLIDE_CTA_REPOINTS) {
    const res = update.run(r.to, r.eyebrow, r.from);
    moved += res.changes;
  }
  return moved;
}
