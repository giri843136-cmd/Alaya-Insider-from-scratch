/**
 * GUARD — the refusal must point at the thing it is refusing, and the remedy
 * must be one click.
 *
 * Owner, 2026-11-30, publishing an Ekouaer pyjama set. The gate said:
 *
 *   ❌ The short_description (and the meta description) makes an experience
 *      claim ("A two-piece sleep set with a short-sleeve button-down top and
 *      boxer shorts in a ") …
 *
 * Three things were wrong with that sentence, and none of them was the owner's
 * data: the short description was clean (the claim was in the META description),
 * the quote was the first 80 characters rather than the offending sentence, and
 * the only remedy offered was to fill five review-basis fields — i.e. invent a
 * review. His meta description was:
 *
 *   "Ekouaer short-sleeve button-down pyjama set review: 95% rayon, XS to 3XL,
 *    9,586 ratings at 4.6, sizing and washing notes."
 *
 * which DOES claim a review. The honest fix is to stop the word claiming one —
 * "review:" is a section label, so it becomes "details:", and the useful
 * sentence survives.
 *
 * The claim gate itself is unchanged: an experience claim with no basis still
 * refuses publication. Only the message and the remedy moved.
 */
import { validateProductClaims } from '@/lib/seo';
import { removeClaimsFromText } from '@/lib/seo-claims';

const CLEAN_SHORT =
  'A two-piece sleep set with a short-sleeve button-down top and boxer shorts in a drapey rayon blend, cut for warm nights and hospital bags.';
const META_WITH_CLAIM =
  'Ekouaer short-sleeve button-down pyjama set review: 95% rayon, XS to 3XL, 9,586 ratings at 4.6, sizing and washing notes.';

describe('the refusal names the right field and the right words', () => {
  it('blames the meta description, not the clean short description, and quotes the sentence', () => {
    const result = validateProductClaims({
      name: 'Ekouaer',
      short_description: CLEAN_SHORT,
      seo_description: META_WITH_CLAIM,
    });
    expect(result.ok).toBe(false);
    const error = result.error || '';
    expect(error).toContain('seo_description');
    expect(error).not.toContain('short_description');
    expect(error).toContain('the word "review"');
    expect(error).toContain('9,586 ratings at 4.6');
    // The old message quoted the first 80 characters of the WRONG field.
    expect(error).not.toMatch(/button-down top and boxer shorts in a "/);
  });

  it('still refuses — the claim is not published without a basis', () => {
    const result = validateProductClaims({ name: 'Ekouaer', seo_description: META_WITH_CLAIM });
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/UNIT R/);
    expect(result.error).toContain('test_period');
    expect(result.error).toContain('reviewer_date');
  });

  it('a genuinely based row still publishes', () => {
    const result = validateProductClaims({
      name: 'Ekouaer',
      short_description: CLEAN_SHORT,
      seo_description: META_WITH_CLAIM,
      test_period: 'Four weeks',
      test_method: 'Worn nightly; compared against the Nimsruc two-piece set.',
      reviewer_name: 'Alaya Insider',
      reviewer_date: '2026-11-30',
      verdict: 'Holds its shape, creases easily.',
    });
    expect(result.ok).toBe(true);
  });
});

describe('removing the claim keeps the copy', () => {
  it('turns the label "review:" into "details:" and keeps every fact', () => {
    const { text, removed } = removeClaimsFromText(META_WITH_CLAIM);
    expect(removed).toEqual(['review:']);
    expect(text).toContain('details:');
    expect(text).toContain('95% rayon');
    expect(text).toContain('9,586 ratings at 4.6');
    expect(text).not.toMatch(/\breview\b/i);
  });

  it('the cleaned meta description publishes with no basis at all', () => {
    const clean = removeClaimsFromText(META_WITH_CLAIM).text;
    const result = validateProductClaims({
      name: 'Ekouaer',
      short_description: CLEAN_SHORT,
      seo_description: clean,
    });
    expect(result.ok).toBe(true);
  });

  it('drops a whole sentence that claims our experience, keeping the rest', () => {
    const { text, removed } = removeClaimsFromText(
      'A drapey rayon set for warm nights. We tested it for two weeks in Mumbai.',
    );
    expect(removed).toHaveLength(1);
    expect(text).toBe('A drapey rayon set for warm nights.');
  });

  it('says so when the field IS the claim, rather than leaving an empty field', () => {
    const { text, removed } = removeClaimsFromText('Our honest review of the best pyjama set.');
    expect(removed).toHaveLength(1);
    expect(text.trim()).toBe('');
  });

  it('leaves clean copy untouched', () => {
    const result = removeClaimsFromText(CLEAN_SHORT);
    expect(result.removed).toEqual([]);
    expect(result.text).toBe(CLEAN_SHORT);
  });
});
