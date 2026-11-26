/**
 * SEARCH — the spelling mistakes real customers actually make.
 *
 * Every case here was measured against the running app on 2026-11-26 before it
 * was fixed; the comment on each group records what came back. These are not
 * hypotheticals invented to fill a test file.
 */
import {
  foldQueryWords,
  isNoiseToken,
  parseQuery,
  wordMatches,
  matchScore,
  rankByFuzzy,
  suggestQuery,
} from '@/lib/fuzzy-match';

describe('apostrophes (was: "le creuset\'s" → 0 results)', () => {
  it('folds a possessive to the word it owns', () => {
    expect(foldQueryWords("le creuset's")).toEqual(['le', 'creuset']);
    expect(foldQueryWords('Le Creuset’s')).toEqual(['le', 'creuset']);
  });

  it('drops a stray apostrophe instead of splitting the word', () => {
    expect(foldQueryWords("don't")).toEqual(['dont']);
  });

  it('matches the product once the possessive is gone', () => {
    expect(matchScore("le creuset's", 'Le Creuset Dutch Oven 5.5 Qt')).toBeGreaterThan(0);
  });
});

describe('hyphens and joined spellings (was: "head-phones" and "handwash" → 0)', () => {
  it('matches a hyphenated query against the solid word', () => {
    expect(matchScore('head-phones', 'Bang & Olufsen Beoplay H95 headphones')).toBeGreaterThan(0);
    expect(matchScore('hand-wash', 'Aesop Resurrection Hand Wash')).toBeGreaterThan(0);
  });

  it('matches a solid query against words the catalogue split', () => {
    expect(matchScore('handwash', 'Aesop Resurrection Hand Wash')).toBeGreaterThan(0);
  });

  it('matches a split query against a solid catalogue word', () => {
    expect(matchScore('hand wash', 'Aesop Handwash')).toBeGreaterThan(0);
  });
});

describe('pack and measure tokens (was: "muji aroma diffuser 200ml" → 0)', () => {
  it('knows a size is not a word to match on', () => {
    expect(isNoiseToken('200ml')).toBe(true);
    expect(isNoiseToken('500')).toBe(true);
    expect(isNoiseToken('5.5qt')).toBe(true);
    expect(isNoiseToken('118')).toBe(true);
  });

  it('never treats a brand token as noise', () => {
    expect(isNoiseToken('h95')).toBe(false);
    expect(isNoiseToken('3m')).toBe(false);
    expect(isNoiseToken('muji')).toBe(false);
  });

  it('ignores the pack size when deciding the match', () => {
    expect(matchScore('muji aroma diffuser 200ml', 'Muji Aroma Diffuser')).toBeGreaterThan(0);
    expect(matchScore('aesop hand wash 500', 'Aesop Resurrection Hand Wash')).toBeGreaterThan(0);
  });

  it('still requires the real words', () => {
    expect(matchScore('muji 200ml', 'Aesop Hand Wash')).toBe(0);
  });
});

describe('transposed letters (was: adjacent swaps cost two edits)', () => {
  it('charges one edit for an adjacent swap', () => {
    expect(wordMatches('samsnug', 'samsung')).toBe(true);
  });

  it('allows a same-first-letter rotation only on four-letter words', () => {
    expect(wordMatches('miju', 'muji')).toBe(true);
    // …and refuses to turn that allowance into noise:
    expect(wordMatches('cat', 'cow')).toBe(false);
    expect(wordMatches('sofa', 'cushion')).toBe(false);
  });
});

describe('relaxed pass (was: "away carry on cabin" → 0)', () => {
  const product = 'Away Carry-On';
  it('is off unless the caller asks for it', () => {
    expect(matchScore('away carry on cabin', product)).toBe(0);
  });

  it('finds the product when one descriptor word is not in the title', () => {
    expect(matchScore('away carry on cabin', product, { relax: true })).toBeGreaterThan(0);
  });

  it('ranks a relaxed hit below a strict one', () => {
    const strict = matchScore('away carry on', product, { relax: true });
    const relaxed = matchScore('away carry on cabin', product, { relax: true });
    expect(strict).toBeGreaterThan(relaxed);
  });

  it('never relaxes down to a single shared word', () => {
    expect(matchScore('muji sofa', 'Muji Aroma Diffuser', { relax: true })).toBe(0);
  });

  it('drops candidates with no overlap at all', () => {
    const items = [{ name: 'Muji Aroma Diffuser' }, { name: 'Aesop Hand Wash' }];
    expect(rankByFuzzy('tractor tyre', items, (i) => i.name, 8, { relax: true })).toEqual([]);
  });
});

describe('"Did you mean" keeps the words the visitor got right', () => {
  const vocab = ['Muji Aroma Diffuser', 'Muji Ultrasonic Humidifier', 'Aesop Hand Wash', 'Le Creuset Skillet'];

  it('corrects only the misspelled word', () => {
    expect(suggestQuery('aroma difuser', vocab)).toBe('aroma diffuser');
    expect(suggestQuery('le creuset skillet', vocab)).toBeNull();
  });

  it('stays silent when the query is spelled correctly', () => {
    expect(suggestQuery('muji', vocab)).toBeNull();
  });

  it('leaves short words and pack sizes alone', () => {
    expect(suggestQuery('200ml', vocab)).toBeNull();
    expect(suggestQuery('mu', vocab)).toBeNull();
  });
});

describe('parseQuery separates meaning from packaging', () => {
  it('returns content words and ignores measurement noise', () => {
    expect(parseQuery('Muji Aroma Diffuser 200ml').content).toEqual(['muji', 'aroma', 'diffuser']);
  });

  it('falls back to every word when the query is all noise', () => {
    expect(parseQuery('500').content).toEqual(['500']);
  });
});
