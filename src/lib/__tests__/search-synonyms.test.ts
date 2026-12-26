/**
 * SEARCH SYNONYMS — one garment, two words.
 *
 * The audit defect (2026-12-25, owner): "jeans pant" searched the exact pass
 * for the literal substring "jeans pant" (no product is named that) and the
 * fuzzy fallback needs every content word to match — no jeans product contains
 * "pant". The result was night-pants / kurtas / sarees or an empty list, for a
 * query that means jeans.
 *
 * The collapse keeps only the most specific word of the family and nothing
 * else: lone words, mixed-family queries and numeric noise are untouched.
 */
import { collapseSynonymousWords } from '@/lib/search-synonyms';

describe('collapseSynonymousWords', () => {
  it('collapses a same-family query to the most specific word', () => {
    expect(collapseSynonymousWords('jeans pant')).toBe('jeans');
    expect(collapseSynonymousWords('denim pants')).toBe('denim jeans');
    expect(collapseSynonymousWords('pants jeans')).toBe('jeans');
    expect(collapseSynonymousWords('trouser pant')).toBe('trouser');
    expect(collapseSynonymousWords('jeans pant pant')).toBe('jeans');
  });

  it('leaves a lone word alone', () => {
    expect(collapseSynonymousWords('jeans')).toBe('jeans');
    expect(collapseSynonymousWords('pant')).toBe('pant');
    expect(collapseSynonymousWords('pants')).toBe('pants');
  });

  it('leaves mixed-family queries untouched', () => {
    expect(collapseSynonymousWords('white pant')).toBe('white pant');
    expect(collapseSynonymousWords('jeans brand')).toBe('jeans brand');
    expect(collapseSynonymousWords('kurta pant')).toBe('kurta pant');
    expect(collapseSynonymousWords('black jeans pants')).toBe('black jeans');
    expect(collapseSynonymousWords('Levi’s black jeans pant')).toBe('Levi’s black jeans');
    expect(collapseSynonymousWords('denim pants black')).toBe('denim jeans black');
  });

  it('ignores noise tokens rather than matching on them', () => {
    expect(collapseSynonymousWords('jeans 200ml')).toBe('jeans 200ml');
    expect(collapseSynonymousWords('jeans pant 500')).toBe('jeans');
  });

  it('is idempotent', () => {
    expect(collapseSynonymousWords(collapseSynonymousWords('jeans pant'))).toBe('jeans');
    expect(collapseSynonymousWords(collapseSynonymousWords('denim pants'))).toBe('denim jeans');
  });
});
