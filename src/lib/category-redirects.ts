/**
 * UNIT AS-1 — THE STATIC FATE TABLE (owner master plan, 2026-10-03),
 * superseding the UNIT Y 301 debt map IN PLACE (the Y mechanism stands:
 * one hand-audited table, permanent 308, every entry resolving in EXACTLY
 * ONE hop to a live plan target; chains forbidden by construction and
 * verified by test; the catch-all consults this map FIRST and NEVER invents
 * a redirect for an unknown slug).
 *
 * THE AS-1 FATE RULES (owner order):
 *   (0) NAMED ROUTES WIN — the44 CSV route claims (current_site_route →
 *       suggested_url_path) ride in as generated data from
 *       src/lib/taxonomy-v1.ts (TAXONOMY_FATES): the owner's master plan
 *       names the exact plan node each legacy route maps to. Rows whose
 *       route equals the suggested path PRESERVE the URL (no key — the page
 *       stays a live 200); the health-wellness row's "Do not merge or
 *       redirect automatically" is honoured: /category/beauty/beauty-wellness
 *       keeps the honest dead-end until the owner's canonical review.
 *   (1) FLAT TWINS — every nested named route gains its flat twin
 *       (/category/<child> → the same target) when the child is NOT a plan
 *       node; a plan node's flat form keeps the resolver's 307 root-walk
 *       (Y law: never a table key).
 *   (2) UNNAMED PARKED SLUGS → their MAPPED L2 HOME (class basis named per
 *       row below): the legacy demo tree, the 190 cohort vibe rows (flat +
 *       their legacy nested /category/<cohort>/<vibe> paths), and the W-era
 *       subtree URLs prod actually served.
 *   (3) DRIFT / RETIRED MAINS map by content to their class home
 *       (luxury-beauty → beauty's home, luggage-bags → travel's home …);
 *       rows that never existed get no key (no guessed redirects).
 *
 * NO PLAN PATH IS EVER A KEY (the URL is a live 200 — keying it would
 * 308 a live page), NO TARGET IS EVER A KEY (no chains), NO SELF-POINTS,
 * unique keys across all three exported sets — all four properties are
 * re-proven by the AS-1 guard suite over the full table.
 *
 * PLAIN DATA, NO DB: importable from anywhere (route handlers, scripts)
 * without pulling the database into the module graph. Dependencies are the
 * two generated/verbatim data modules only (taxonomy-v1, fashion-taxonomy).
 */
import { TAXONOMY_V1, TAXONOMY_FATES } from './taxonomy-v1';
import { FASHION_CHILDREN } from './fashion-taxonomy';

const planSlugs = new Set(TAXONOMY_V1.map((n) => n.slug));

/* ── The class homes (each basis named; all live plan paths) ─────────── */
/** fashion's first L2 by plan sort — the women's-class home. */
const WOMEN_HOME = '/category/fashion/women-s-wardrobe';
const MEN_HOME = '/category/fashion/men-s-wardrobe';
/** the cohort flat fates the CSV itself names (Q2: their plan homes). */
const GIRLS_FATE = '/category/fashion/girls-boys-clothing/girls-clothing';
const BOYS_FATE = '/category/fashion/girls-boys-clothing/boys-clothing';
/** home-kitchen's first L2 — every demo "home" URL lands here (D-pinned). */
const HOME_HOME = '/category/home-kitchen/home-decor';
/** the retired lifestyle class → sports' lifestyle L2. */
const LIFESTYLE_HOME = '/category/sports-fitness-outdoors/sports-lifestyle-fan-gear';
const FITNESS_HOME = '/category/sports-fitness-outdoors/fitness-training';
/** travel's first L2 — the retired luggage-bags class lands here. */
const TRAVEL_HOME = '/category/travel/luggage-suitcases';
const TRAVEL_TECH_HOME = '/category/travel/travel-tech-security';
const TRAVEL_BAGS_HOME = '/category/travel/travel-bags-backpacks';
const FOOTWEAR_HOME = '/category/fashion/footwear';
const JEWELLERY_HOME = '/category/fashion/jewellery-watches';
const HANDBAGS_CHILD = '/category/fashion/handbags-leather-goods/handbags-shoulder-bags';
const SKINCARE_HOME = '/category/beauty/skincare';
const FURNITURE_HOME = '/category/home-kitchen/furniture-by-room';
const FASHION_HOME = '/category/fashion';
const BABY_HOME = '/category/fashion/baby-little-ones';

/**
 * The hand-audited remainder. Basis named per class:
 * - home class: the legacy demo main home/* and its flat twins — home-decor
 *   is home-kitchen's first L2 (the parent-mapped home; D-pinned for
 *   /category/home, /category/home/kitchen and /category/kitchen).
 * - furniture: content — furniture-by-room is the plan node the CSV maps
 *   the legacy /category/furniture route to.
 * - travel class: travel-tech has no CSV route claim (it re-parented in W);
 *   content → travel-tech-security (D-pinned).
 * - luggage-bags class: the W-era URLs prod served (the old Y TARGETS —
 *   retargeted here, one hop, live plan targets).
 * - lifestyle class: the Y-era keys, retargeted — the retired lifestyle
 *   main's children land on its class home; fitness lands on
 *   fitness-training by content (D-pinned).
 * - fashion class leftovers: shoes → footwear, bags → handbags-shoulder-bags
 *   (the old Y targets were retired mains that no longer exist), workwear →
 *   the women's home (content), plus the class flats.
 * - drift mains: luxury-beauty and luggage-bags are never resurrected;
 *   their URLs map by content to their class homes (D-pinned for
 *   /category/luggage-bags).
 * - clothing / baby: the class roots the CSV prose names
 *   ("related legacy root: /category/clothing") and the baby-fold fate
 *   (D-pinned: /category/clothing → /category/fashion,
 *   /category/baby → /category/fashion/baby-little-ones).
 */
const HAND_FATES: Array<[string, string]> = [
  // home class (legacy demo tree + W-era home-kitchen/home/* targets)
  ['/category/home/kitchen', HOME_HOME],
  ['/category/home/bedroom', HOME_HOME],
  ['/category/home/decor', HOME_HOME],
  ['/category/home/lighting', HOME_HOME],
  ['/category/home/living-room', HOME_HOME],
  ['/category/home/organization', HOME_HOME],
  ['/category/home/furniture', FURNITURE_HOME],
  ['/category/home-kitchen/home/kitchen', HOME_HOME],
  ['/category/home-kitchen/home/bedroom', HOME_HOME],
  ['/category/home-kitchen/home/decor', HOME_HOME],
  ['/category/home-kitchen/home/lighting', HOME_HOME],
  ['/category/home-kitchen/home/living-room', HOME_HOME],
  ['/category/home-kitchen/home/organization', HOME_HOME],
  ['/category/home-kitchen/home/furniture', FURNITURE_HOME],
  ['/category/kitchen', HOME_HOME],
  ['/category/bedroom', HOME_HOME],
  ['/category/decor', HOME_HOME],
  ['/category/lighting', HOME_HOME],
  ['/category/living-room', HOME_HOME],
  ['/category/organization', HOME_HOME],
  ['/category/furniture', FURNITURE_HOME], // flat twin of the CSV claim, kept here with its siblings
  // travel class (travel-tech has no CSV route claim)
  ['/category/travel/travel-tech', TRAVEL_TECH_HOME],
  ['/category/travel-tech', TRAVEL_TECH_HOME],
  // the retired luggage-bags class (W-era URLs prod served) + its flat
  ['/category/luggage-bags', TRAVEL_HOME],
  ['/category/luggage-bags/travel', TRAVEL_HOME],
  ['/category/luggage-bags/travel/luggage', TRAVEL_HOME],
  ['/category/luggage-bags/travel/carry-on', '/category/travel/luggage-suitcases/carry-on-personal-item-bags'],
  ['/category/luggage-bags/travel/travel-bags', TRAVEL_BAGS_HOME],
  ['/category/luggage-bags/travel/travel-accessories', '/category/travel/travel-accessories-comfort'],
  ['/category/luggage-bags/travel/packing', '/category/travel/packing-organisation'],
  ['/category/luggage-bags/travel/travel-tech', TRAVEL_TECH_HOME],
  ['/category/luggage-bags/travel/weekend-essentials', '/category/travel/weekend-work-trips'],
  // the retired lifestyle class (Y keys retargeted in place)
  ['/category/lifestyle', LIFESTYLE_HOME],
  ['/category/lifestyle/lifestyle-wellness', LIFESTYLE_HOME],
  ['/category/lifestyle/everyday-essentials', LIFESTYLE_HOME],
  ['/category/lifestyle/desk-office', LIFESTYLE_HOME],
  ['/category/lifestyle/gifts', LIFESTYLE_HOME],
  ['/category/lifestyle/self-care', LIFESTYLE_HOME],
  ['/category/lifestyle/outdoor-living', LIFESTYLE_HOME],
  ['/category/lifestyle/fitness', FITNESS_HOME],
  ['/category/lifestyle-wellness', LIFESTYLE_HOME],
  ['/category/everyday-essentials', LIFESTYLE_HOME],
  ['/category/desk-office', LIFESTYLE_HOME],
  ['/category/gifts', LIFESTYLE_HOME],
  ['/category/self-care', LIFESTYLE_HOME],
  ['/category/outdoor-living', LIFESTYLE_HOME],
  ['/category/fitness', FITNESS_HOME],
  // the W-era sports/lifestyle subtree targets (old Y targets, retargeted)
  ['/category/sports-fitness-outdoors/lifestyle/lifestyle-wellness', LIFESTYLE_HOME],
  ['/category/sports-fitness-outdoors/lifestyle/everyday-essentials', LIFESTYLE_HOME],
  ['/category/sports-fitness-outdoors/lifestyle/desk-office', LIFESTYLE_HOME],
  ['/category/sports-fitness-outdoors/lifestyle/gifts', LIFESTYLE_HOME],
  ['/category/sports-fitness-outdoors/lifestyle/self-care', LIFESTYLE_HOME],
  ['/category/sports-fitness-outdoors/lifestyle/outdoor-living', LIFESTYLE_HOME],
  // fashion class leftovers (old Y targets retired the promoted mains)
  ['/category/fashion/shoes', FOOTWEAR_HOME],
  ['/category/fashion/bags', HANDBAGS_CHILD],
  ['/category/fashion/workwear', WOMEN_HOME],
  ['/category/workwear', WOMEN_HOME],
  ['/category/shoes', FOOTWEAR_HOME],
  ['/category/bags', HANDBAGS_CHILD],
  ['/category/jewelry', JEWELLERY_HOME],
  ['/category/watches', JEWELLERY_HOME],
  // class roots (the CSV prose + the baby-fold)
  ['/category/clothing', FASHION_HOME],
  ['/category/baby', BABY_HOME],
  // drift mains: never resurrected, mapped by content to their class homes
  ['/category/luxury-beauty', SKINCARE_HOME],
  ['/category/luxury-beauty/skincare', SKINCARE_HOME],
];

/**
 * FLAT TWINS (fate rule 1): every nested CSV route claim gains its flat
 * twin — unless the child is a plan node (its flat form is live and keeps
 * the resolver's 307 root-walk; a plan node's path may never be a key).
 */
const FLAT_TWINS: Array<[string, string]> = TAXONOMY_FATES.flatMap(([key, target]) => {
  const segs = key.split('/');
  if (segs.length !== 4) return []; // only /category/<parent>/<child>
  const child = segs[3];
  if (planSlugs.has(child)) return []; // live node: flat form 307s canonically
  return [['/category/' + child, target]];
});

/**
 * COHORT VIBE FATES (fate rule 2): the190 AP-1 cohort children that are NOT
 * plan nodes park with their cohorts — their flat AND legacy nested
 * (/category/<cohort>/<vibe>) URLs answer one hop to the cohort's plan L2
 * home (D-pinned for /category/women/night-out-dresses and its flat twin).
 * The three plan slugs among them (shirts-button-ups, jackets-coats,
 * wallets-card-cases) are skipped: their URLs are live plan paths' flat
 * forms and keep the 307 root-walk.
 */
const COHORT_HOME: Record<string, string> = { men: MEN_HOME, women: WOMEN_HOME, girls: GIRLS_FATE, boys: BOYS_FATE };
const VIBE_FATES: Array<[string, string]> = FASHION_CHILDREN.filter((c) => !planSlugs.has(c.slug) && COHORT_HOME[c.parent]).flatMap((c) => [
  [`/category/${c.slug}`, COHORT_HOME[c.parent]],
  [`/category/${c.parent}/${c.slug}`, COHORT_HOME[c.parent]],
] as Array<[string, string]>);

/**
 * The baby-fold's legacy nested URLs (fate rule 2): /category/baby/<child>
 * was a live depth-2 page while baby was a main (AP-1 era); the fold kills
 * it, so each answers one hop to the extension node. The children's FLAT
 * forms keep the resolver's 307 root-walk (their chain ends at fashion —
 * never parked, never a key).
 */
const BABY_FATES: Array<[string, string]> = FASHION_CHILDREN.filter((c) => c.parent === 'baby' && !planSlugs.has(c.slug)).map((c) => [
  `/category/baby/${c.slug}`,
  BABY_HOME,
]);

/** First occurrence wins: the CSV's named routes precede every derived class. */
const dedupe = (...groups: Array<Array<[string, string]>>): Array<[string, string]> => {
  const seen = new Set<string>();
  const out: Array<[string, string]> = [];
  for (const group of groups) {
    for (const pair of group) {
      if (seen.has(pair[0])) continue;
      seen.add(pair[0]);
      out.push(pair);
    }
  }
  return out;
};

export const CATEGORY_REDIRECTS: Array<[string, string]> = dedupe(
  TAXONOMY_FATES,
  FLAT_TWINS,
  HAND_FATES,
  BABY_FATES,
  VIBE_FATES,
);

/**
 * DEFECT #1 — RELOCATION 308s (owner veto, 2026-09-28). The W demotion put
 * fashion under home-kitchen and the defect-era URL class
 * /category/home-kitchen/fashion(/sub) rendered 200 on prod — the owner
 * MEASURED /category/home-kitchen/fashion live at 37b20e5. The keys stand;
 * UNIT AS-1 RETARGETS THE FIVE SUB-TARGETS IN PLACE (named): their old
 * targets (/category/fashion/dresses …) are now FATE KEYS themselves (the
 * legacy fashion subs park), so the targets move one hop deeper onto the
 * plan nodes — no chains, live targets, exact same keys.
 */
export const RELOCATION_308S: Array<[string, string]> = [
  ['/category/home-kitchen/fashion', FASHION_HOME],
  ['/category/home-kitchen/fashion/dresses', WOMEN_HOME + '/dresses-one-pieces'],
  ['/category/home-kitchen/fashion/tops', WOMEN_HOME + '/tops-shirts-blouses'],
  ['/category/home-kitchen/fashion/co-ords', WOMEN_HOME + '/co-ords-matching-sets'],
  ['/category/home-kitchen/fashion/workwear', WOMEN_HOME],
  ['/category/home-kitchen/fashion/accessories', '/category/fashion/accessories-eyewear'],
];

/**
 * UNIT AR (owner ruling 2026-10-03, option B) — the legacy fashion-map URLs.
 * The six keys stand for when the AR umbrella merges; UNIT AS-1 retargets
 * the five sub-targets in place for the same chain reason named above
 * (their old targets are fate keys now — the legacy fashion subs park).
 */
export const AR_FASHION_308S: Array<[string, string]> = [
  ['/category/clothing/fashion', FASHION_HOME],
  ['/category/clothing/fashion/dresses', WOMEN_HOME + '/dresses-one-pieces'],
  ['/category/clothing/fashion/tops', WOMEN_HOME + '/tops-shirts-blouses'],
  ['/category/clothing/fashion/co-ords', WOMEN_HOME + '/co-ords-matching-sets'],
  ['/category/clothing/fashion/workwear', WOMEN_HOME],
  ['/category/clothing/fashion/accessories', '/category/fashion/accessories-eyewear'],
];

/** ONE lookup over the combined table (main map + relocation + AR sets). */
export function lookupCategoryRedirect(pathname: string): string | undefined {
  for (const [from, to] of CATEGORY_REDIRECTS) {
    if (from === pathname) return to;
  }
  for (const [from, to] of RELOCATION_308S) {
    if (from === pathname) return to;
  }
  for (const [from, to] of AR_FASHION_308S) {
    if (from === pathname) return to;
  }
  return undefined;
}
