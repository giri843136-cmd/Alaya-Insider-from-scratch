/**
 * GUARD — discovery must never invent a match or a confidence.
 *
 * These tests exist because the failure mode here is not a crash; it is
 * plausible-looking fabrication. A similarity number that "feels" computed, an
 * empty catalogue that still returns products, or an unpublished row leaking
 * into results would all look fine on screen and be wrong. Each assertion
 * below pins one of those.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  localTextVector, localImageVector, l2normalise, tokensOf, subjectId,
} from '../discovery/provider';
import { cosine, rank, MAX_CANDIDATES, DEFAULT_MIN_SIMILARITY } from '../discovery/vector-index';
import { toPublicMatch } from '../discovery/search';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

/**
 * Source with comments removed. The honesty rules are about what the CODE
 * does; a comment explaining why a score is dropped necessarily mentions the
 * word "similarity", and a plain grep would mistake that explanation for a
 * violation. Stripping comments is what makes these assertions mean something.
 */
const code = (p: string) =>
  read(p)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((l) => l.replace(/\/\/.*$/, ''))
    .join('\n');

describe('discovery: no fabricated similarity', () => {
  it('the public projection has no numeric score field — the score is dropped, not rounded', () => {
    // The whole point: toPublicMatch exists to strip `similarity`. If someone
    // later "adds it back for the UI", this fails.
    const src = read('src/lib/discovery/search.ts');
    expect(src).toMatch(/export function toPublicMatch/);
    // A commented-out line documenting the temptation is fine; live code is not.
    const live = src
      .split('\n')
      .filter((l) => !l.trim().startsWith('//'))
      .join('\n');
    expect(live).not.toMatch(/similarity:\s*hit\.similarity/);
    expect(live).not.toMatch(/confidence/i);
    expect(live).not.toMatch(/percent/i);
  });

  it('the public API routes never serialise a similarity', () => {
    for (const route of ['src/app/api/discover/route.ts', 'src/app/api/discover/similar/route.ts']) {
      const src = code(route);
      expect(src).not.toMatch(/similarity/i);
      expect(src).not.toMatch(/confidence/i);
    }
  });

  it('the customer UI never renders a percentage or a score', () => {
    const ui = code('src/app/(public)/discover/DiscoverClient.tsx');
    expect(ui).not.toMatch(/%\s*match/i);
    expect(ui).not.toMatch(/similarity/i);
    // It must disclose a non-AI engine rather than imply understanding. The
    // literal phrase lives in the provider's `note`; the UI prints that note AND
    // its own plain-language sentence, and both are checked here.
    expect(ui).toContain("engine.note");
    expect(ui).toContain('not from an AI model');
    expect(ui).toContain('These results come from matching words and colour');
  });

  it('the local fallback is labelled as non-AI everywhere it can surface', () => {
    const provider = read('src/lib/discovery/provider.ts');
    expect(provider).toContain('NOT AI, and it says so');
    expect(provider).toContain('No AI key configured');
    expect(provider).toContain("provider: 'local'");
  });
});

describe('discovery: correctness of the descriptors', () => {
  it('vectors are L2-normalised, so cosine is a plain dot product bounded in [-1,1]', () => {
    const v = localTextVector('ceramic pour over coffee set matte black');
    const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
    expect(norm).toBeCloseTo(1, 6);
    expect(cosine(v, v)).toBeCloseTo(1, 6);
  });

  it('a zero vector stays zero instead of dividing by zero', () => {
    expect(l2normalise([0, 0, 0])).toEqual([0, 0, 0]);
    const empty = localTextVector('');
    expect(empty.every((x) => x === 0)).toBe(true);
  });

  it('related text scores above unrelated text — the ranking has real signal', () => {
    const a = localTextVector('stainless steel insulated water bottle');
    const b = localTextVector('insulated steel water bottle for hiking');
    const c = localTextVector('silk necktie formal business');
    expect(cosine(a, b)).toBeGreaterThan(cosine(a, c));
  });

  it('folding makes plural and singular agree', () => {
    expect(tokensOf('tumblers')).toEqual(tokensOf('tumbler'));
    expect(tokensOf('batteries')).toEqual(['battery']);
  });

  it('stopwords are dropped so every product is not "similar" via "the" and "and"', () => {
    const t = tokensOf('the best and the brightest');
    expect(t).not.toContain('the');
    expect(t).not.toContain('and');
  });

  // The image descriptor became async when it moved from raw-byte sampling to
  // real pixel decoding (sharp). Undecodable input falls back to a 32-bin
  // histogram, which is why the length is asserted per-path.
  it('image vectors are deterministic and normalised', async () => {
    const bytes = new Uint8Array(4096).map((_, i) => (i * 37) % 256);
    const one = await localImageVector(bytes);
    const two = await localImageVector(bytes);
    expect(one).toEqual(two);
    expect(Math.sqrt(one.reduce((s, x) => s + x * x, 0))).toBeCloseTo(1, 6);
  });

  it('an empty image does not throw', async () => {
    await expect(localImageVector(new Uint8Array(0))).resolves.toBeDefined();
  });
});

describe('discovery: ranking envelope', () => {
  const mk = (id: number, v: number[]) => ({
    id, slug: `p${id}`, name: `P${id}`, vector: Float32Array.from(v),
  });

  it('respects the limit and sorts descending', () => {
    const idx = {
      products: [mk(1, [1, 0]), mk(2, [0.9, 0.1]), mk(3, [0, 1])],
      truncated: false, total: 3, provider: 'local', model: 'm', builtAt: 0,
    };
    const hits = rank([1, 0], idx, { limit: 2 });
    expect(hits).toHaveLength(2);
    expect(hits[0].product.id).toBe(1);
    expect(hits[0].similarity).toBeGreaterThanOrEqual(hits[1].similarity);
  });

  it('excludes the product itself — never offer a thing as its own alternative', () => {
    const idx = {
      products: [mk(1, [1, 0]), mk(2, [0.5, 0.5])],
      truncated: false, total: 2, provider: 'local', model: 'm', builtAt: 0,
    };
    const hits = rank([1, 0], idx, { excludeIds: [1] });
    expect(hits.map((h) => h.product.id)).toEqual([2]);
  });

  it('the similarity floor suppresses unrelated rows rather than padding the list', () => {
    const idx = {
      products: [mk(1, [1, 0]), mk(2, [0, 1])],
      truncated: false, total: 2, provider: 'local', model: 'm', builtAt: 0,
    };
    expect(rank([1, 0], idx, { minSimilarity: 0.5 })).toHaveLength(1);
  });

  it('the cost ceiling covers the whole catalogue, and truncation is still disclosed', () => {
    /**
     * The ceiling is a memory bound, not a coverage policy. At 20,000 it was
     * below the live catalogue (56,954 published on 2026-12-09), so the index
     * was silently a slice of the catalogue chosen by `ORDER BY id` — the bug
     * that made "similar products" return curtains for a ceramic vase. A
     * ceiling that cannot hold the catalogue it indexes is a defect, so this
     * asserts coverage first and boundedness second.
     */
    expect(MAX_CANDIDATES).toBeGreaterThanOrEqual(56954);
    expect(MAX_CANDIDATES).toBeLessThanOrEqual(250000);
    const src = read('src/lib/discovery/vector-index.ts');
    expect(src).toContain('truncated');
  });

  it('the vector index reports its shortfall instead of hiding it', () => {
    /**
     * 2026-12-09 audit: getIndex() used `continue` for any row without a cached
     * vector and reported nothing, so the live site "indexed" 262 of 56,954
     * while presenting that 262 as the whole catalogue. The shortfall is now a
     * number in the response (`skipped`), and the visitor is served by the
     * lexical ranker instead — see discovery-lexical.guard.test.ts.
     */
    const src = read('src/lib/discovery/vector-index.ts');
    expect(src).toMatch(/skipped \+= 1/);
    expect(src).toContain('skipped,');
    const search = read('src/lib/discovery/search.ts');
    expect(search).toContain('prefersLexical');
    expect(search).toContain('lexicalSearch(');
  });

  it('the similarity floor is high enough that unrelated products fail it', () => {
    /**
     * 0.12 was measured to admit curtains for a ceramic vase. The local
     * `local-hash-256` space gives unrelated-but-english product copy cosine
     * scores around 0.2, so a floor under that is not a filter at all.
     */
    expect(DEFAULT_MIN_SIMILARITY).toBeGreaterThanOrEqual(0.3);
    expect(DEFAULT_MIN_SIMILARITY).toBeLessThan(0.6);
  });
});

describe('discovery: published rows only', () => {
  it('the index query filters status and deleted_at', () => {
    const src = read('src/lib/discovery/vector-index.ts');
    expect(src).toMatch(/status = 'published' AND p\.deleted_at IS NULL/);
  });

  it('hydration re-checks publication, so a stale cache cannot leak an unpublished row', () => {
    const src = read('src/lib/discovery/search.ts');
    expect(src).toMatch(/p\.slug = \?|p\.id = \?/);
    expect(src).toMatch(/p\.status = 'published' AND p\.deleted_at IS NULL/);
  });
});

describe('discovery: provider degradation is a mode, not a crash', () => {
  it('every provider returns a structured result rather than throwing', () => {
    const src = read('src/lib/discovery/provider.ts');
    expect(src).toContain('ok: true');
    expect(src).toMatch(/catch \(e\)/);
    // A missing key must be reported, never thrown.
    expect(src).toContain('No AI key configured');
  });

  it('the cache key includes the model, so switching providers self-invalidates', () => {
    const src = read('src/lib/discovery/provider.ts');
    expect(src).toMatch(/UNIQUE \(kind, subject, provider, model\)|provider = \? AND model = \?/);
    expect(read('src/lib/schema.ts')).toMatch(/UNIQUE \(kind, subject, provider, model\)/);
  });

  it('cache subjects are hashed, so raw visitor queries are never stored', () => {
    expect(subjectId('a private search phrase')).toMatch(/^[0-9a-f]{32}$/);
    expect(subjectId('a private search phrase')).not.toContain('private');
    expect(subjectId('same')).toBe(subjectId('same'));
    expect(subjectId('a')).not.toBe(subjectId('b'));
  });
});

describe('discovery: the schema change is additive', () => {
  const schema = read('src/lib/schema.ts');

  it('creates its own tables only — no ALTER, no UPDATE, no DROP of existing data', () => {
    const fn = schema.slice(schema.indexOf('function applyDiscoverySchema'));
    // Bound the slice at the end of the function: the next top-level `\n}` or EOF.
    const end = fn.indexOf('\n}\n', fn.indexOf('{'));
    const block = end > 0 ? fn.slice(0, end + 2) : fn;
    expect(block.length).toBeGreaterThan(200);
    expect(block.length).toBeLessThan(4000);
    expect(block).toContain('CREATE TABLE IF NOT EXISTS discovery_cache');
    expect(block).toContain('CREATE TABLE IF NOT EXISTS discovery_events');
    expect(block).not.toMatch(/ALTER TABLE/i);
    expect(block).not.toMatch(/DROP TABLE/i);
    expect(block).not.toMatch(/DELETE FROM/i);
    // Reversible: dropping these two tables restores the prior schema exactly.
    expect(block).toContain('CREATE INDEX IF NOT EXISTS');
  });
});
