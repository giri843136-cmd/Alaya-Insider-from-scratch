import fs from 'node:fs';
import path from 'node:path';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('autocomplete query is bounded before SQL enrichment', () => {
  it('normalizes and caps the raw query before the database search call', () => {
    const source = read('src/app/api/search/suggest/route.ts');
    const normalizeAt = source.indexOf("normalizeSearchInput(url.searchParams.get('q'))");
    const sqlAt = source.indexOf('searchSuggestionCandidates(');
    expect(normalizeAt).toBeGreaterThanOrEqual(0);
    expect(sqlAt).toBeGreaterThan(normalizeAt);
    expect(source).toContain('const needle = q;');
    expect(source).not.toContain("const q = url.searchParams.get('q') || ''");
  });

  it('bounds the department scope value and uses the normalized query for fuzzy policy', () => {
    const source = read('src/app/api/search/suggest/route.ts');
    expect(source).toContain("slice(0, 100)");
    expect(source).toContain('fuzzy: q.length >= 4');
    expect(source).not.toContain('fuzzy: q.trim().length >= 4');
  });

  it('uses the shared 100-character input policy', () => {
    const input = read('src/lib/search-input.ts');
    expect(input).toContain('export const MAX_SEARCH_LENGTH = 100');
  });
});
