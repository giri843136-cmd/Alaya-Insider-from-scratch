/**
 * TYPO-TOLERANT SEARCH — unit guard.
 *
 * Owner question (2026-11-19): "what if customer enter any spellings wrongly?"
 * These are the behaviours a visitor will actually exercise, pinned so the
 * tolerance cannot silently tighten back to exact match — or loosen into
 * nonsense suggestions.
 */
import {
  foldWords,
  boundedLevenshtein,
  editBudget,
  wordMatches,
  matchScore,
  rankByFuzzy,
  suggestTerm,
} from '@/lib/fuzzy-match';

describe('foldWords', () => {
  it('folds case, punctuation and diacritics', () => {
    expect(foldWords("Bang & Olufsen's Beoplay H95")).toEqual(['bang', 'olufsen', 's', 'beoplay', 'h95']);
    expect(foldWords('Crème Brûlée')).toEqual(['creme', 'brulee']);
  });

  it('is empty-safe', () => {
    expect(foldWords(null)).toEqual([]);
    expect(foldWords('   ')).toEqual([]);
  });
});

describe('boundedLevenshtein', () => {
  it('counts real edits', () => {
    expect(boundedLevenshtein('diffuser', 'difusor', 3)).toBe(2);
    expect(boundedLevenshtein('creuset', 'creusett', 3)).toBe(1);
    expect(boundedLevenshtein('same', 'same', 3)).toBe(0);
  });

  it('abandons early beyond the budget', () => {
    expect(boundedLevenshtein('sofa', 'refrigerator', 1)).toBeGreaterThan(1);
  });
});

describe('wordMatches', () => {
  it('accepts prefixes for real words', () => {
    expect(wordMatches('diff', 'diffuser')).toBe(true);
  });

  it('tolerates typos inside the length-scaled budget', () => {
    expect(wordMatches('difusor', 'diffuser')).toBe(true); // 2 edits, len 7 → budget 2
    expect(wordMatches('creusett', 'creuset')).toBe(true); // 1 edit
    expect(wordMatches('olufsen', 'olufsen')).toBe(true);
  });

  it('does not match unrelated words', () => {
    expect(wordMatches('sofa', 'refrigerator')).toBe(false);
    expect(wordMatches('creuset', 'cushion')).toBe(false);
  });

  it('never fuzzy-matches two-letter fragments', () => {
    expect(wordMatches('dr', 'dryer')).toBe(false); // too short → no prefix rule
    expect(editBudget('dr')).toBe(1);
    expect(wordMatches('dryr', 'dryer')).toBe(true);
  });
});

describe('matchScore', () => {
  it('requires every query word to match', () => {
    expect(matchScore('aesop hand', 'Aesop Resurrection Hand Wash')).toBeGreaterThan(0);
    expect(matchScore('aesop sofa', 'Aesop Resurrection Hand Wash')).toBe(0);
  });

  it('ranks the closer name higher', () => {
    const exact = matchScore('muji diffuser', 'Muji Aroma Diffuser');
    const near = matchScore('muji diffuser', 'Muji Ultrasonic Diffuser — Stone');
    expect(exact).toBeGreaterThan(0);
    expect(near).toBeGreaterThan(0);
    expect(exact).toBeGreaterThanOrEqual(near - 0.001);
  });
});

describe('rankByFuzzy', () => {
  const items = [
    { name: 'Muji Aroma Diffuser' },
    { name: 'Muji Storage Box' },
    { name: 'Aesop Resurrection Hand Wash' },
  ];

  it('finds the product behind a misspelling', () => {
    const hits = rankByFuzzy('muji difusor', items, (i) => i.name);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].item.name).toBe('Muji Aroma Diffuser');
  });

  it('returns nothing when nothing is close', () => {
    expect(rankByFuzzy('tractor tyre', items, (i) => i.name)).toEqual([]);
  });

  it('respects the limit', () => {
    expect(rankByFuzzy('muji', items, (i) => i.name, 1).length).toBe(1);
  });
});

describe('suggestTerm', () => {
  it('names the word the visitor probably meant', () => {
    const vocab = ['diffuser', 'hand wash', 'storage box'];
    expect(suggestTerm('difusor', vocab)).toBe('diffuser');
  });

  it('stays silent when the guess would be a stretch', () => {
    expect(suggestTerm('zxqv', ['diffuser', 'hand wash'])).toBeNull();
  });
});
