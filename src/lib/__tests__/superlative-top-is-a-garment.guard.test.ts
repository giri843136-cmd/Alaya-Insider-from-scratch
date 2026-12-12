/**
 * GUARD — "top" is a garment before it is a claim.
 *
 * Owner, 2026-11-30, trying to publish a pyjama set:
 *
 *   ❌ A description makes a superlative claim ("A two-piece sleep set with a
 *      short-sleeve button-down top and boxer shorts in a …") — opinion prose
 *      cannot back it.
 *
 * There is no superlative in that sentence: the word "top" is the top half of
 * the pyjamas. The pattern matched the bare word, so every garment row — tops,
 * tank tops, crop tops, tops in a two-pack — was refused publication, and the
 * display gate would have deleted the sentence from the page as well as a
 * generated title would have lost the word.
 *
 * The gate is a compliance control and must stay sharp: "the best", "ultimate",
 * "number one", "top-rated", "top pick", "top 10" still REFUSE without a
 * comparative test_method. Only the garment noun stopped pretending to be one.
 */
import { validateProductClaims, stripProductDescriptionClaims, stripTitleClaims } from '@/lib/seo';

/** A real product description, in the owner's own shape. */
const PYJAMA = {
  name: 'Ekouaer Women’s Button-Down Pyjama Set (Pink Leaves, Large)',
  short_description:
    'A two-piece sleep set with a short-sleeve button-down top and boxer shorts in a soft pink leaf print.',
  seo_description: 'A two-piece pyjama set: a button-down top with short sleeves and matching boxer shorts.',
};

describe('publishing a garment that has a top', () => {
  it('publishes the pyjama set — "top" is clothing, not a claim', () => {
    const result = validateProductClaims(PYJAMA);
    expect(result.ok).toBe(true);
    expect(result.error || '').not.toMatch(/superlative/i);
  });

  it('covers the other garment nouns people type: tank top, crop top, tops in a pack', () => {
    for (const text of [
      'A ribbed tank top with a racer back and a straight hem.',
      'A cotton crop top with a square neckline, cut to sit above the waist.',
      'Two everyday tops in a soft jersey, one plain and one striped.',
      'A button-down top, a matching short and a drawstring bag.',
    ]) {
      const result = validateProductClaims({ name: 'Top', short_description: text });
      expect({ text, ok: result.ok }).toEqual({ text, ok: true });
    }
  });

  it('keeps the sentence in the rendered description instead of stripping it', () => {
    const { description, stripped } = stripProductDescriptionClaims(PYJAMA.short_description);
    expect(stripped).toEqual([]);
    expect(description).toContain('button-down top');
  });

  it('does not pull the word out of a generated title', () => {
    const { title } = stripTitleClaims(
      'Ekouaer Women’s Button-Down Top — Pink Leaves',
      { judgmentBasis: false, testBasis: false, comparativeBasis: false, editorialRefresh: false },
    );
    expect(title).toContain('Top');
  });
});

describe('a claim is still a claim', () => {
  it('refuses "the best" without a comparative basis', () => {
    const result = validateProductClaims({
      ...PYJAMA,
      short_description: 'The best pyjama set for warm nights.',
    });
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/superlative/i);
  });

  it('refuses the attributive uses of "top" — top-rated, top pick, top 10', () => {
    for (const text of [
      'A top-rated pyjama set for warm nights.',
      'Our top pick for summer sleeping.',
      'One of the top 10 sleep sets on the market.',
      'A top-tier cotton set with a button-down top.',
      'The top-of-the-line option in the range.',
    ]) {
      const result = validateProductClaims({ ...PYJAMA, short_description: text });
      expect({ text, ok: result.ok }).toEqual({ text, ok: false });
    }
  });

  it('still refuses ultimate and number one', () => {
    for (const text of ['The ultimate sleep set.', 'The number one pyjama set in India.']) {
      expect({ text, ok: validateProductClaims({ ...PYJAMA, short_description: text }).ok }).toEqual({
        text,
        ok: false,
      });
    }
  });

  it('lets a genuinely comparative test_method restore the claim', () => {
    const result = validateProductClaims({
      ...PYJAMA,
      short_description: 'The best pyjama set for warm nights.',
      test_method: 'Compared side by side against the Ekouaer cotton set and the Nimsruc two-piece over four weeks.',
      test_period: 'Four weeks',
      reviewer_name: 'Alaya Insider',
      reviewer_date: '2026-11-30',
    });
    expect(result.ok).toBe(true);
  });
});
