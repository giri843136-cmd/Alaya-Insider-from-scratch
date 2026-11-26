/**
 * PART 6 (comparison) + storefront resilience — 2026-11-26 audit.
 *
 * A sweep of seven pathological comparison rows against the running build found
 * exactly one that did not degrade: `product_ids` holding `{"not": "an array"}`
 * returned **500**. The cause was a bare `JSON.parse` on a public page. The same
 * pattern sat on the homepage (`homepage_sections.content`), where one bad row
 * would blank the entire storefront.
 */
import { parseIdList, parseStringList, parseContentObject } from '@/lib/json-lists';

describe('parseIdList', () => {
  it('reads a well-formed id list', () => {
    expect(parseIdList('["a","b"]')).toEqual(['a', 'b']);
  });

  it('returns [] instead of throwing on the row that used to 500', () => {
    expect(parseIdList('{"not": "an array"')).toEqual([]);
    expect(parseIdList('{"not": "an array"}')).toEqual([]);
    expect(parseIdList('not json at all')).toEqual([]);
    expect(parseIdList('')).toEqual([]);
    expect(parseIdList(null)).toEqual([]);
    expect(parseIdList(undefined)).toEqual([]);
    expect(parseIdList(42)).toEqual([]);
  });

  it('drops junk entries, blanks and duplicates', () => {
    expect(parseIdList('["a", null, 7, "  ", "a", "b"]')).toEqual(['a', 'b']);
  });

  it('caps the member list so an absurd row cannot build a 100-column table', () => {
    const many = JSON.stringify(Array.from({ length: 50 }, (_, i) => `id-${i}`));
    expect(parseIdList(many, 8)).toHaveLength(8);
    expect(parseIdList(many)).toHaveLength(8); // default cap
  });

  it('accepts an already-parsed array (postgres/jsonb style rows)', () => {
    expect(parseIdList(['a', 'b'] as unknown)).toEqual(['a', 'b']);
  });
});

describe('parseStringList', () => {
  it('reads pros/cons arrays and survives corruption', () => {
    expect(parseStringList('["quiet","portable"]')).toEqual(['quiet', 'portable']);
    expect(parseStringList('["quiet", 3, null]')).toEqual(['quiet']);
    expect(parseStringList('{broken')).toEqual([]);
    expect(parseStringList('{"a":1}')).toEqual([]);
  });
});

describe('parseContentObject', () => {
  it('reads a homepage section payload', () => {
    expect(parseContentObject('{"subtitle":"Hi"}')).toEqual({ subtitle: 'Hi' });
  });

  it('treats a corrupt section as empty instead of taking the page down', () => {
    expect(parseContentObject('{broken json')).toEqual({});
    expect(parseContentObject('[]')).toEqual({});
    expect(parseContentObject('"a string"')).toEqual({});
    expect(parseContentObject('')).toEqual({});
    expect(parseContentObject(null)).toEqual({});
  });
});

describe('the public pages use the guarded parsers', () => {
  const fs = require('fs');
  const path = require('path');
  const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

  it('comparison page: ids and member lists go through json-lists', () => {
    const page = read('src/app/(public)/compare/[slug]/page.tsx');
    expect(page).toContain("from '@/lib/json-lists'");
    expect(page).toContain('parseIdList(comparison.product_ids');
    expect(page).toContain('parseStringList(p.pros)');
    expect(page).not.toContain("JSON.parse(comparison.product_ids");
  });

  it('homepage: section content goes through json-lists', () => {
    const page = read('src/app/(public)/page.tsx');
    expect(page).toContain('parseContentObject(s.content)');
    expect(page).not.toMatch(/JSON\.parse\(s\.content/);
  });
});
