/**
 * SEARCH BEHAVIOUR — the queries a shopper actually types, pinned.
 *
 * The brief lists the cases that must work: typos, spacing, hyphens,
 * apostrophes, aliases, partial typing, model numbers, and a silent-but-honest
 * no-result. This file states them as a table so a future change to the matcher
 * has to keep every one of them true — and so a regression is a failing test
 * instead of a shopper who cannot find a product.
 *
 * Two real defects came out of this audit and are pinned below:
 *
 *   1. `b&o` returned NOTHING. Folding produced the single-letter tokens
 *      ["b","o"], which are noise, leaving no meaningful word to search —
 *      exactly the shorthand people use for Bang & Olufsen.
 *
 *   2. `levi's` returned Le Creuset Stoneware Mug. The query word "levi" (4
 *      letters, 2-edit budget) matched the candidate word "Le" by deleting half
 *      the word: a truncation scored as a typo. Now a candidate must keep at
 *      least two thirds of the query's letters, and be 3+ letters long.
 */
import fs from 'fs';
import path from 'path';
import { foldQueryWords, matchScore, rankByFuzzy, wordMatches } from '@/lib/fuzzy-match';
import { expandSearchAliases, searchAliasTable } from '@/lib/search-aliases';
import { normalizeSearchInput } from '@/lib/search-input';

type Row = { id: string; name: string; brand_name: string; tags: string; short_description: string };
const row = (id: string, name: string, brand: string): Row => ({
  id,
  name,
  brand_name: brand,
  tags: '',
  short_description: '',
});
const CATALOGUE: Row[] = [
  row('p1', 'Away Carry-On', 'Away'),
  row('p2', "Levi's 501 Original Jeans", "Levi's"),
  row('p3', 'Bang & Olufsen Beosound A1', 'Bang & Olufsen'),
  row('p4', 'Le Creuset Stoneware Mug', 'Le Creuset'),
  row('p5', 'Muji Stainless Steel Tumbler', 'Muji'),
  row('p6', 'Ninja 4-in-1 Blender', 'Ninja'),
  row('p7', 'Aesop Resurrection Hand Wash', 'Aesop'),
  row('p8', 'Muji Aroma Diffuser 200ml', 'Muji'),
];
const searchable = (r: Row) => `${r.name} ${r.brand_name} ${r.tags} ${r.short_description}`;

/** What /api/search does: normalize → expand aliases → exact pass → fuzzy fallback. */
function search(raw: string) {
  const normalized = normalizeSearchInput(raw).query;
  const q = expandSearchAliases(normalized);
  const hits = rankByFuzzy(q, CATALOGUE, searchable, 8);
  return { query: q, names: hits.map((h) => h.item.name), score: (n: string) => hits.find((h) => h.item.name === n)?.score ?? 0 };
}

describe('search: the cases in the brief', () => {
  it('finds a product when the shopper adds or collapses spaces', () => {
    for (const q of ['le creuset', '  le   creuset  ', 'le\tcreuset']) {
      expect(`${q} → ${search(q).names[0]}`).toBe(`${q} → Le Creuset Stoneware Mug`);
    }
  });

  it('treats a hyphen, a space and no separator as the same word', () => {
    for (const q of ['carry on', 'carry-on', 'carryon']) {
      expect(`${q} → ${search(q).names[0]}`).toBe(`${q} → Away Carry-On`);
    }
  });

  it('ignores the apostrophe, whatever keyboard produced it', () => {
    for (const q of ['levis', "levi's", 'levi’s']) {
      expect(`${q} → ${search(q).names[0]}`).toBe(`${q} → Levi's 501 Original Jeans`);
    }
  });

  it('matches a missing ampersand on a brand', () => {
    expect(search('bang olufsen').names[0]).toBe('Bang & Olufsen Beosound A1');
    expect(search('bang & olufsen').names[0]).toBe('Bang & Olufsen Beosound A1');
  });

  it('expands shorthand aliases to the words the catalogue holds', () => {
    for (const shorthand of ['b&o', 'B&O', 'b and o', ' B &  O ']) {
      expect(`${shorthand} → ${search(shorthand).query}`).toBe(`${shorthand} → bang & olufsen`);
      expect(search(shorthand).names).toContain('Bang & Olufsen Beosound A1');
    }
  });

  it('tolerates the typos a phone keyboard produces', () => {
    const cases: [string, string][] = [
      ['creusett', 'Le Creuset Stoneware Mug'],
      ['tumblerr', 'Muji Stainless Steel Tumbler'],
      ['blendr', 'Ninja 4-in-1 Blender'],
      ['aaaesop', 'Aesop Resurrection Hand Wash'],
    ];
    for (const [q, expected] of cases) {
      expect(`${q} → ${search(q).names[0]}`).toBe(`${q} → ${expected}`);
    }
  });

  it('matches on partial typing, from the third character', () => {
    expect(search('tumb').names).toContain('Muji Stainless Steel Tumbler');
    expect(search('blen').names).toContain('Ninja 4-in-1 Blender');
    expect(search('carry').names).toContain('Away Carry-On');
  });

  it('matches model numbers and joined digits', () => {
    expect(search('501').names[0]).toBe("Levi's 501 Original Jeans");
    expect(search('beosound a1').names[0]).toBe('Bang & Olufsen Beosound A1');
    expect(search('ninja 4 in 1').names[0]).toBe('Ninja 4-in-1 Blender');
  });

  it('does not let a pack size hide a product', () => {
    expect(search('muji aroma diffuser 200ml').names[0]).toBe('Muji Aroma Diffuser 200ml');
  });

  it('says nothing rather than something wrong', () => {
    for (const q of ['zzzzqqq', 'xyzzy', 'qwertyuiop']) {
      expect(`${q} → ${search(q).names.length}`).toBe(`${q} → 0`);
    }
  });
});

describe('search: precision (the defect this audit found)', () => {
  it('a truncation is not a typo: "levi" never reaches "Le Creuset"', () => {
    for (const q of ['levi', "levi's", 'levis']) {
      expect(`${q} → ${JSON.stringify(search(q).names)}`).not.toMatch(/Le Creuset/);
    }
    expect(matchScore('levi', 'Le Creuset Stoneware Mug')).toBe(0);
    expect(wordMatches('levi', 'le')).toBe(false);
  });

  it('short words still do not collide', () => {
    // Documented owner rule: never show a product because it shares a character.
    expect(wordMatches('cat', 'cast')).toBe(false);
    expect(wordMatches('cat', 'cow')).toBe(false);
    expect(wordMatches('mug', 'mugs')).toBe(true);
    expect(wordMatches('mugs', 'mug')).toBe(true);
  });

  it('the documented near-misses still match', () => {
    // Rotation (two edits) — kept by requiring the same first letter.
    expect(wordMatches('miju', 'muji')).toBe(true);
    // Prefix from three characters up.
    expect(wordMatches('tumb', 'tumbler')).toBe(true);
    // Tail of a joined word, four characters up: "hand wash" → "Handwash".
    expect(wordMatches('wash', 'handwash')).toBe(true);
  });

  it('a two-letter candidate is never a typo of a longer word', () => {
    expect(wordMatches('levi', 'le')).toBe(false);
    expect(wordMatches('ninja', 'in')).toBe(false);
    expect(wordMatches('aesop', 'ae')).toBe(false);
  });
});

describe('search: one meaning across surfaces', () => {
  const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

  it('the API and the autocomplete expand the same aliases', () => {
    for (const route of ['src/app/api/search/route.ts', 'src/app/api/search/suggest/route.ts']) {
      expect(`${route}: ${read(route).includes('expandSearchAliases(')}`).toBe(`${route}: true`);
    }
  });

  it('the search page renders what the visitor typed, not the expansion', () => {
    const page = read('src/app/(public)/search/page.tsx');
    // The page passes the normalized (visitor) string as initialQuery; the alias
    // expansion happens inside the handler both surfaces share.
    expect(page).toContain('initialQuery={query}');
    expect(page).not.toMatch(/initialQuery=\{expandSearchAliases/);
  });

  it('every alias is a phrase nobody types by accident, and none is a bare word', () => {
    for (const [form, expansion] of Object.entries(searchAliasTable())) {
      expect(`${form}: ${form.replace(/[^a-z]/g, '').length >= 2}`).toBe(`${form}: true`);
      expect(`${form}: ${expansion.length > 3}`).toBe(`${form}: true`);
      // A single lexeme (no ampersand, no "and") must not be rewritten.
      expect(`${form}: ${/[&\s]/.test(form)}`).toBe(`${form}: true`);
    }
  });

  it('an unlisted query is returned untouched, trailing punctuation included', () => {
    for (const q of ['muji', 'bang olufsen', 'b&o case', 'bo']) {
      expect(`${q} → ${expandSearchAliases(q)}`).toBe(`${q} → ${q}`);
    }
  });
});

describe('search: input normalisation boundary', () => {
  it('refuses a one-character query but accepts two', () => {
    expect(normalizeSearchInput('a').usable).toBe(false);
    expect(normalizeSearchInput('ab').usable).toBe(true);
  });

  it('caps a pasted document and keeps the words it can search', () => {
    const normalized = normalizeSearchInput('muji '.repeat(200));
    expect(normalized.query.length).toBeLessThanOrEqual(100);
    expect(foldQueryWords(normalized.query)[0]).toBe('muji');
  });
});
