/**
 * IS THIS PRODUCT IN THE DEPARTMENT ITS OWN NAME SAYS?
 *
 * Owner (2026-12-11): "some products are placed in wrong department".
 *
 * He is right, and the supplier feed is why. `vcommission-feed-to-import.py`
 * already documents the worst of it — 2,068 adult garments filed under
 * "Girls' & Boys' Clothing" and 2,385 children's garments filed under
 * Women's/Men's Wardrobe — and its `correct_age()` fixes that DURING import.
 * Everything imported before that pass still sits where the feed put it, and
 * nothing in the admin ever shows him which rows those are.
 *
 * This module is the rule the whole app can share: it reads a product's NAME
 * (the only field that honestly states age and gender) and answers whether the
 * row is filed under the branch that name implies. Detection and correction use
 * the same function, so the audit and the "fix" can never disagree about what
 * counts as misplaced.
 *
 * WHAT IT WILL NOT DO
 *
 *   - It never invents a product's gender from nothing. No "Women's"/"Men's"/
 *     "Kids" in the name means NO OPINION, not a guess. A unisex "Marshall
 *     Willen Portable Bluetooth Speaker" is left exactly where it is.
 *   - It only judges APPAREL branches. A "Junior Towel", a "Baby Spoon" and a
 *     "Kids Cushion Cover" mention a child but are not garments; moving them
 *     into a clothing branch would be a new bug, not a fix. The feed's own
 *     correct_age() documents this exact trap, and this module keeps the guard.
 *   - It never creates a category. If the right branch does not exist in the
 *     owner's taxonomy, it says so and changes nothing.
 */

import type { TaxonomyNode } from './admin-product-taxonomy';
import { PARKED_SLUG } from './admin-product-taxonomy';

/** Names that state the product is for a child. Word-bounded on purpose. */
const KID_NAME = /\b(kids?|boys?'?s?|girls?'?s?|baby|babies|infant|toddler|junior|child|children|newborn)\b/i;
/** Names that state the product is for an adult woman. */
const WOMAN_NAME = /\b(women'?s?|womans?|ladies|lady|female|girl's)\b/i;
/** Names that state the product is for an adult man. */
const MAN_NAME = /\b(men'?s?|mens?|male|gents?)\b/i;

/**
 * A noun that is NOT a garment. Age/gender words in front of one of these
 * describe the user of an object, not the cut of a garment, so the apparel
 * branches have no business claiming the row.
 */
const NOT_A_GARMENT =
  /\b(towels?|spoons?|cushions?|covers?|pillows?|pillowcases?|blankets?|bedding|bed ?sheets?|sheets?|quilts?|duvets?|curtains?|mats?|rugs?|bottles?|bib|bibs|toys?|books?|bags?|backpacks?|lunch|baskets?|bows?|clips?|hangers?|beds?|mattress|chair|chairs?|tables?|lamps?|plates?|bowls?|cups?|mugs?|cutlery|utensils?)\b/i;

export type Gender = 'women' | 'men' | 'kids' | null;

export interface NameSignal {
  /** 'kids' when the name states a child; 'women'/'men' for an adult. */
  implied: Gender;
  /** The word(s) that decided it, so the panel can show its evidence. */
  evidence: string;
  /** True when an age/gender word was present but the noun is not a garment. */
  blockedAsNonGarment?: boolean;
}

/**
 * Read the audience a product's name states.
 *
 * Ordered: a child's word wins over a gender word, because "Boys' T-Shirt" is a
 * child's garment even though "boys" reads as male elsewhere.
 */
export function nameSignal(name: string | null | undefined): NameSignal {
  const text = String(name || '');
  if (!text.trim()) return { implied: null, evidence: '' };

  const notGarment = NOT_A_GARMENT.exec(text);
  const kid = KID_NAME.exec(text);
  if (kid) {
    // "Junior Towel" is a towel. Refuse rather than misfile into clothing.
    // Nothing in NOT_A_GARMENT is a garment: a bathrobe was wrongly listed in an
    // earlier version and would have been lost, so it is gone from the list
    // rather than special-cased here.
    if (notGarment) {
      return { implied: null, evidence: kid[0], blockedAsNonGarment: true };
    }
    // A boys' garment is a child's garment; keep the gender for reporting.
    const boyish = /\bboys?'?s?\b/i.test(text);
    const girlish = /\bgirls?'?s?\b/i.test(text);
    return {
      implied: 'kids',
      evidence: boyish ? 'boy' : girlish ? 'girl' : kid[0].toLowerCase(),
    };
  }

  // "for Women", "Women's", "Ladies" — but a "Men's" mention must win when both
  // appear (e.g. "Men's Shirt with Women's fit" is still a men's shirt), so men
  // is tested first only when no women's word precedes it.
  const woman = WOMAN_NAME.exec(text);
  const man = MAN_NAME.exec(text);
  if (woman && (!man || woman.index < man.index)) return { implied: 'women', evidence: woman[0].toLowerCase() };
  if (man) return { implied: 'men', evidence: man[0].toLowerCase() };
  if (woman) return { implied: 'women', evidence: woman[0].toLowerCase() };

  if (notGarment) return { implied: null, evidence: '', blockedAsNonGarment: true };
  return { implied: null, evidence: '' };
}

/**
 * Branch names, matched by the words the owner's taxonomy actually uses. These
 * are matched against LEVEL-2 CATEGORY names, not ids, so a re-seeded taxonomy
 * with the same names keeps working — and a taxonomy that renamed them gives
 * "no opinion" instead of a wrong move.
 */
const WOMEN_BRANCH = /women'?s? (wardrobe|clothing|wear)/i;
const MEN_BRANCH = /\bmen'?s? (wardrobe|clothing|wear)/i;
const KIDS_BRANCH = /\b(girls?'?s?'? ?(&|and)? ?boys?'?|kids|children'?s?)\b.*(clothing|wear)|(girls?|boys?)'? ?(clothing|wear)/i;

export type WardrobeBranch = 'women' | 'men' | 'kids' | null;

/** Which apparel branch a level-2 category name is. Null when it is not one. */
export function branchOfCategoryName(name: string | null | undefined): WardrobeBranch {
  const text = String(name || '');
  if (!text) return null;
  if (KIDS_BRANCH.test(text)) return 'kids';
  if (WOMEN_BRANCH.test(text)) return 'women';
  if (MEN_BRANCH.test(text)) return 'men';
  return null;
}

export interface PlacementVerdict {
  /** Is the row filed somewhere its own name contradicts? */
  misplaced: boolean;
  /** What the name says it is. */
  implied: Gender;
  /** The evidence word from the name. */
  evidence: string;
  /** Which branch it currently sits in (null when not an apparel branch). */
  branchHere: WardrobeBranch;
  /** Human-readable reason, empty when nothing is wrong. */
  reason: string;
  /**
   * The category id to move it to, resolved from the owner's own taxonomy, or
   * null when the correct branch does not exist (nothing is ever created).
   */
  targetCategoryId: string | null;
  /** Same-name subcategory under the target, when one exists; else null. */
  targetSubcategoryId: string | null;
}

const NO_VERDICT: Omit<PlacementVerdict, 'implied' | 'evidence' | 'branchHere' | 'targetCategoryId' | 'targetSubcategoryId'> = {
  misplaced: false,
  reason: '',
};

/**
 * Judge one product against its own name.
 *
 * `categoryId`/`subcategoryId` are the row's stored pair (the two slots the
 * catalogue has always used); `nodes` is the whole taxonomy so the department is
 * derived the same way every other read path derives it.
 */
export function judgePlacement(
  name: string | null | undefined,
  categoryId: string | null | undefined,
  subcategoryId: string | null | undefined,
  nodes: TaxonomyNode[],
): PlacementVerdict {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const signal = nameSignal(name);

  /** The level-2 category node this row effectively sits under. */
  const catNode = categoryId ? byId.get(categoryId) : subcategoryId ? byId.get(subcategoryId) : undefined;
  const departmentNode = catNode?.parent_id ? byId.get(catNode.parent_id) : undefined;

  // The branch a row belongs to is named on its DEPARTMENT or on its level-2
  // CATEGORY, depending on which storage shape the row was written in (both
  // exist in this catalogue — see admin-product-taxonomy.ts).
  const branchHere =
    branchOfCategoryName(catNode?.name) ??
    branchOfCategoryName(departmentNode?.name);

  const base = {
    implied: signal.implied,
    evidence: signal.evidence,
    branchHere,
    targetCategoryId: null as string | null,
    targetSubcategoryId: null as string | null,
  };

  if (!signal.implied) return { ...base, ...NO_VERDICT };
  if (!branchHere) return { ...base, ...NO_VERDICT };

  // A child's garment may also sit in a gendered wardrobe branch (the feed does
  // this constantly), so "kids" against women/men IS misplaced.
  const agrees =
    signal.implied === 'kids'
      ? branchHere === 'kids'
      : branchHere === signal.implied;
  if (agrees) return { ...base, ...NO_VERDICT };

  // Find the branch the name asks for, among the owner's real categories.
  const want = signal.implied;
  const target = nodes.find((n) => branchOfCategoryName(n.name) === want && n.slug !== PARKED_SLUG);
  if (!target) {
    return {
      ...base,
      misplaced: true,
      reason: `name says ${want} but the row is filed under ${branchHere}; no ${want} branch exists in the taxonomy, so nothing was changed`,
    };
  }

  // Preserve detail when the target branch carries a subcategory of the same
  // name ("Denim, Trousers & Shorts" exists under more than one wardrobe). Only
  // a genuinely matching name is reused; nothing is guessed.
  let targetSubcategoryId: string | null = null;
  const currentSub = subcategoryId ? byId.get(subcategoryId) : undefined;
  const currentCat = catNode;
  const wantedName = (currentSub?.name || currentCat?.name || '').trim();
  if (wantedName) {
    const match = nodes.find(
      (n) => n.parent_id === target.id && n.name.trim().toLowerCase() === wantedName.toLowerCase(),
    );
    if (match) targetSubcategoryId = match.id;
  }

  return {
    ...base,
    misplaced: true,
    reason: `name says ${want} ("${signal.evidence}") but the row is filed under ${branchHere}`,
    targetCategoryId: target.id,
    targetSubcategoryId,
  };
}
