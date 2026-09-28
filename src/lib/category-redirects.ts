/**
 * UNIT Y - THE 301 DEBT MAP (owner rulings, 2026-09-28).
 *
 * ONE hand-audited redirect table for the legacy category URLs the public
 * web has seen. Permanent (308). Each entry resolves in EXACTLY ONE hop to
 * a live target - chains are forbidden by construction and verified by test
 * (unit-y-redirects.guard.test.ts: no target is itself a map key or an
 * ex-main flat URL). The catch-all consults this map BEFORE the flat-307
 * canonical rule and NEVER invents a redirect for an unknown slug - a URL
 * not in this map gets the standard dead-end behavior.
 *
 * ENUMERATION (Y1): a URL is mapped ONLY if the old tree emitted it as a
 * working page AND it dies when the W tree deploys:
 *   (a1) two-segment URLs under a demoted main (home/*, travel/*, fashion/*,
 *        lifestyle/*) - the old sitemap carried four of these;
 *   (a2) beauty/skincare - its child re-parented to luxury-beauty;
 *   (b)  grandchild FLAT URLs - they 307 into the dead set today;
 *   (c)  the four demoted flat mains - 307 today, permanent 308 under Y.
 * NEVER mapped: beauty/* and electronics/* two-segment URLs (parents stayed
 * mains - those URLs do not change), flat subs whose direct parent survives
 * (makeup, haircare, body-care, fragrance, beauty-tools, beauty-wellness,
 * skincare, bags, travel-tech, fitness, shoes, furniture - their 307 lands
 * on a live target), and unknown slugs (no guessed redirects).
 *
 * TARGETS: the W-tree canonical path of the same category - for promoted
 * rows (furniture, shoes) and re-parented rows (bags) the target is the
 * SHORTER new main path; every target exists in the post-W tree and renders
 * (populated pages or the honest empty state - both are live 200s).
 *
 * PLAIN DATA, NO DEPENDENCIES: importable from anywhere (route handlers,
 * middleware, scripts) without pulling the DB into the module graph.
 */
export const CATEGORY_REDIRECTS: Array<[string, string]> = [
  // (a1) home/*
  ['/category/home/kitchen', '/category/home-kitchen/home/kitchen'],
  ['/category/home/bedroom', '/category/home-kitchen/home/bedroom'],
  ['/category/home/decor', '/category/home-kitchen/home/decor'],
  ['/category/home/lighting', '/category/home-kitchen/home/lighting'],
  ['/category/home/living-room', '/category/home-kitchen/home/living-room'],
  ['/category/home/organization', '/category/home-kitchen/home/organization'],
  ['/category/home/furniture', '/category/furniture'],
  // (a1) travel/*
  ['/category/travel/luggage', '/category/luggage-bags/travel/luggage'],
  ['/category/travel/carry-on', '/category/luggage-bags/travel/carry-on'],
  ['/category/travel/travel-bags', '/category/luggage-bags/travel/travel-bags'],
  ['/category/travel/travel-accessories', '/category/luggage-bags/travel/travel-accessories'],
  ['/category/travel/packing', '/category/luggage-bags/travel/packing'],
  // travel-tech was re-parented DIRECTLY under luggage-bags by W (like fitness
  // under sports-fitness-outdoors) - its canonical path is TWO segments:
  ['/category/travel/travel-tech', '/category/luggage-bags/travel-tech'],
  ['/category/travel/weekend-essentials', '/category/luggage-bags/travel/weekend-essentials'],
  // (a1) fashion/* - shoes promoted to a main, bags re-parented under handbags.
  // DEFECT #1 (owner veto, 2026-09-28): fashion belongs under CLOTHING, not
  // home-kitchen — every fashion-class target below retargets to the
  // clothing path (supersedes the Y-era home-kitchen/fashion/* targets).
  ['/category/fashion/dresses', '/category/clothing/fashion/dresses'],
  ['/category/fashion/tops', '/category/clothing/fashion/tops'],
  ['/category/fashion/co-ords', '/category/clothing/fashion/co-ords'],
  ['/category/fashion/workwear', '/category/clothing/fashion/workwear'],
  ['/category/fashion/shoes', '/category/shoes'],
  ['/category/fashion/bags', '/category/handbags/bags'],
  ['/category/fashion/accessories', '/category/clothing/fashion/accessories'],
  // (a2) beauty/skincare - the ONE beauty child that re-parented
  ['/category/beauty/skincare', '/category/luxury-beauty/skincare'],
  // (a1) lifestyle/* - fitness re-parented directly under the replacement
  ['/category/lifestyle/lifestyle-wellness', '/category/sports-fitness-outdoors/lifestyle/lifestyle-wellness'],
  ['/category/lifestyle/fitness', '/category/sports-fitness-outdoors/fitness'],
  ['/category/lifestyle/everyday-essentials', '/category/sports-fitness-outdoors/lifestyle/everyday-essentials'],
  ['/category/lifestyle/desk-office', '/category/sports-fitness-outdoors/lifestyle/desk-office'],
  ['/category/lifestyle/gifts', '/category/sports-fitness-outdoors/lifestyle/gifts'],
  ['/category/lifestyle/self-care', '/category/sports-fitness-outdoors/lifestyle/self-care'],
  ['/category/lifestyle/outdoor-living', '/category/sports-fitness-outdoors/lifestyle/outdoor-living'],
  // (b) grandchild flat URLs - 307 into the dead set today
  ['/category/kitchen', '/category/home-kitchen/home/kitchen'],
  ['/category/bedroom', '/category/home-kitchen/home/bedroom'],
  ['/category/decor', '/category/home-kitchen/home/decor'],
  ['/category/lighting', '/category/home-kitchen/home/lighting'],
  ['/category/living-room', '/category/home-kitchen/home/living-room'],
  ['/category/organization', '/category/home-kitchen/home/organization'],
  ['/category/dresses', '/category/clothing/fashion/dresses'],
  ['/category/tops', '/category/clothing/fashion/tops'],
  ['/category/co-ords', '/category/clothing/fashion/co-ords'],
  ['/category/workwear', '/category/clothing/fashion/workwear'],
  ['/category/accessories', '/category/clothing/fashion/accessories'],
  ['/category/luggage', '/category/luggage-bags/travel/luggage'],
  ['/category/carry-on', '/category/luggage-bags/travel/carry-on'],
  ['/category/travel-bags', '/category/luggage-bags/travel/travel-bags'],
  ['/category/travel-accessories', '/category/luggage-bags/travel/travel-accessories'],
  ['/category/packing', '/category/luggage-bags/travel/packing'],
  ['/category/weekend-essentials', '/category/luggage-bags/travel/weekend-essentials'],
  ['/category/travel-tech', '/category/luggage-bags/travel-tech'],
  ['/category/lifestyle-wellness', '/category/sports-fitness-outdoors/lifestyle/lifestyle-wellness'],
  ['/category/fitness', '/category/sports-fitness-outdoors/fitness'],
  ['/category/everyday-essentials', '/category/sports-fitness-outdoors/lifestyle/everyday-essentials'],
  ['/category/desk-office', '/category/sports-fitness-outdoors/lifestyle/desk-office'],
  ['/category/gifts', '/category/sports-fitness-outdoors/lifestyle/gifts'],
  ['/category/self-care', '/category/sports-fitness-outdoors/lifestyle/self-care'],
  ['/category/outdoor-living', '/category/sports-fitness-outdoors/lifestyle/outdoor-living'],
  // (c) the four demoted flat mains (307 today, permanent 308 under Y).
  // DEFECT #1: fashion's canonical path followed its re-parenting.
  ['/category/home', '/category/home-kitchen/home'],
  ['/category/fashion', '/category/clothing/fashion'],
  ['/category/travel', '/category/luggage-bags/travel'],
  ['/category/lifestyle', '/category/sports-fitness-outdoors/lifestyle'],
];

/**
 * DEFECT #1 — RELOCATION 308s (owner veto, 2026-09-28). The W demotion put
 * fashion under home-kitchen and the defect-era URL class
 * /category/home-kitchen/fashion(/sub) rendered 200 on prod — the owner
 * MEASURED /category/home-kitchen/fashion live at 37b20e5. After the
 * re-parenting that class would die without entries of its own, so the
 * relocation set is appended to the one audited table: the URLs the web has
 * actually seen answer 308 in EXACTLY ONE hop to the corrected clothing
 * paths. Same rules as the main table: plain data, 308, live 200 targets,
 * no chains — re-proven by test on the combined set.
 */
export const RELOCATION_308S: Array<[string, string]> = [
  ['/category/home-kitchen/fashion', '/category/clothing/fashion'],
  ['/category/home-kitchen/fashion/dresses', '/category/clothing/fashion/dresses'],
  ['/category/home-kitchen/fashion/tops', '/category/clothing/fashion/tops'],
  ['/category/home-kitchen/fashion/co-ords', '/category/clothing/fashion/co-ords'],
  ['/category/home-kitchen/fashion/workwear', '/category/clothing/fashion/workwear'],
  ['/category/home-kitchen/fashion/accessories', '/category/clothing/fashion/accessories'],
];

/** ONE lookup over the combined table (main map + relocation set). */
export function lookupCategoryRedirect(pathname: string): string | undefined {
  for (const [from, to] of CATEGORY_REDIRECTS) {
    if (from === pathname) return to;
  }
  for (const [from, to] of RELOCATION_308S) {
    if (from === pathname) return to;
  }
  return undefined;
}
