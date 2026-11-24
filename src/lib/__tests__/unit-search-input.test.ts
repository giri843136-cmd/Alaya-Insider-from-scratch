/**
 * SEARCH INPUT NORMALIZATION — unit guard.
 *
 * Measured before the fix (running build, 2026-11-19):
 *   /api/search?q=%20%20muji%20%20  → exact pass found nothing (LIKE '%  muji  %')
 *   /api/search?q=a                 → response had no `fuzzy`/`suggestion` keys
 *   /api/search?q=<300 chars>       → scanned in full
 */
import { normalizeSearchInput, MAX_SEARCH_LENGTH } from '@/lib/search-input';

describe('normalizeSearchInput', () => {
  it('trims leading and trailing spaces', () => {
    expect(normalizeSearchInput('  muji  ').query).toBe('muji');
  });

  it('collapses internal runs of whitespace', () => {
    expect(normalizeSearchInput('le   creuset').query).toBe('le creuset');
  });

  it('treats non-breaking spaces like spaces (phone keyboards/pastes)', () => {
    expect(normalizeSearchInput('muji\u00a0diffuser').query).toBe('muji diffuser');
  });

  it('drops control characters from a pasted block', () => {
    expect(normalizeSearchInput('muji\n\tdiffuser').query).toBe('muji diffuser');
  });

  it('caps the length', () => {
    expect(normalizeSearchInput('a'.repeat(500)).query.length).toBe(MAX_SEARCH_LENGTH);
  });

  it('never rewrites the spelling the visitor typed', () => {
    expect(normalizeSearchInput('  aroma difuser ').query).toBe('aroma difuser');
  });

  it('marks one character as unusable, two as usable', () => {
    expect(normalizeSearchInput('a').usable).toBe(false);
    expect(normalizeSearchInput('ab').usable).toBe(true);
  });

  it('is empty-safe', () => {
    for (const v of ['', '   ', null, undefined]) {
      const r = normalizeSearchInput(v as any);
      expect(r.query).toBe('');
      expect(r.usable).toBe(false);
    }
  });
});
