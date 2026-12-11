/**
 * GUARD — a curated collection must fill itself honestly.
 *
 * Owner (2026-12-11): his three live collections showed "0 products" because
 * they pointed at the 21 demo rows. They now select from the real catalogue, and
 * this file pins the properties that make that safe:
 *
 *   - "quiet luxury" matches a department and a price FLOOR, so an unbranded
 *     phone case cannot land in it just because it is expensive;
 *   - a rule that matches nothing returns NOTHING — it is never widened to fill
 *     a page;
 *   - a product with no price is not silently treated as free;
 *   - a deleted or unpublished row never joins;
 *   - selection is deterministic, so the same catalogue always yields the same
 *     rail and a rebuild does not reshuffle the front page.
 */
import fs from 'fs';
import path from 'path';
import { selectCollection, judgeCandidate, COLLECTION_SELECTORS, type Candidate } from '@/lib/collection-rules';

const row = (over: Partial<Candidate> = {}): Candidate => ({
  id: 'p1',
  name: 'Some Product',
  slug: 'some-product',
  status: 'published',
  deleted_at: null,
  current_price: 2000,
  brand_name: 'Brand',
  category_name: 'Dinnerware & Drinkware',
  category_path: 'Home, Furniture & Kitchen > The Kitchen Table > Dinnerware & Drinkware',
  ...over,
});

const QUIET = COLLECTION_SELECTORS['quiet-luxury'];
const SMALL = COLLECTION_SELECTORS['small-space-living'];
const WEEKEND = COLLECTION_SELECTORS['weekend-ready'];

describe('quiet luxury: department plus a price floor', () => {
  it('takes a well-made home object above the floor', () => {
    const hit = judgeCandidate(row({ name: 'Stoneware Serving Bowl', current_price: 6400 }), QUIET);
    expect(hit).not.toBeNull();
    expect(hit!.matched).toContain('category');
    expect(hit!.matched).toContain('price ≥');
  });

  it('refuses the same object below the floor', () => {
    expect(judgeCandidate(row({ current_price: 499 }), QUIET)).toBeNull();
    expect(judgeCandidate(row({ current_price: 4999 }), QUIET)).toBeNull();
  });

  it('refuses an expensive accessory that is not a home object', () => {
    const phoneCase = row({
      name: 'Leather Phone Case',
      category_name: 'Mobile Covers',
      category_path: 'Electronics & Computing > Mobile Accessories > Mobile Covers',
      current_price: 4500,
    });
    expect(judgeCandidate(phoneCase, QUIET)).toBeNull();
  });

  it('refuses a home product whose name says it is an accessory, whatever the price', () => {
    expect(judgeCandidate(row({ name: 'Marble Cover for Lamp', current_price: 9000 }), QUIET)).toBeNull();
  });

  it('treats a missing price as missing, not as free', () => {
    expect(judgeCandidate(row({ current_price: null }), QUIET)).toBeNull();
    expect(judgeCandidate(row({ current_price: 0 }), QUIET)).toBeNull();
  });
});

describe('small space living: a use case that may span departments', () => {
  it('takes a compact speaker and a desk lamp from different departments', () => {
    expect(judgeCandidate(row({ category_name: 'Speakers & Soundbars', category_path: 'Electronics & Computing > Audio & Listening > Speakers & Soundbars', current_price: 8000 }), SMALL)).not.toBeNull();
    expect(judgeCandidate(row({ category_name: 'Light & Ventilation', category_path: 'Home, Furniture & Kitchen > Light & Ventilation', current_price: 3000 }), SMALL)).not.toBeNull();
  });

  it('refuses furniture that does not fit the idea', () => {
    expect(judgeCandidate(row({ name: 'Three Seater Sofa', category_name: 'Light & Ventilation', category_path: 'Home, Furniture & Kitchen > Light & Ventilation', current_price: 4000 }), SMALL)).toBeNull();
  });

  it('refuses anything above the band', () => {
    expect(judgeCandidate(row({ category_name: 'Speakers & Soundbars', category_path: 'Electronics & Computing > Audio & Listening > Speakers & Soundbars', current_price: 40000 }), SMALL)).toBeNull();
  });
});

describe('weekend ready', () => {
  it('takes shoes, bags and cookware', () => {
    for (const [category, path] of [
      ['Trainers & Everyday Sneakers', 'Fashion & Apparel > Footwear > Trainers & Everyday Sneakers'],
      ['Handbags & Leather Goods', 'Fashion & Apparel > Handbags & Leather Goods > Backpacks'],
      ['Cookware & Bakeware', 'Home, Furniture & Kitchen > The Kitchen Table > Cookware & Bakeware'],
    ]) {
      expect(judgeCandidate(row({ category_name: category, category_path: path, current_price: 4000 }), WEEKEND)).not.toBeNull();
    }
  });
});

describe('the rules never invent and never widen to fill a page', () => {
  it('returns an empty list when nothing qualifies, rather than relaxing the rule', () => {
    const junk = [row({ name: 'USB Cable', category_name: 'Cables', category_path: 'Electronics & Computing > Cables', current_price: 199 })];
    expect(selectCollection(junk, QUIET)).toEqual([]);
  });

  it('never returns a row that is not published and live', () => {
    const drafts = [
      row({ id: 'd', status: 'draft', current_price: 3000 }),
      row({ id: 'x', deleted_at: '2026-01-01', current_price: 3000 }),
    ];
    expect(selectCollection(drafts, QUIET)).toEqual([]);
  });

  it('returns only ids it was given — nothing is synthesised', () => {
    const rows = Array.from({ length: 30 }, (_, i) =>
      row({ id: `p${i}`, slug: `p${i}`, name: `Bowl ${i}`, current_price: 6000 + i }),
    );
    const picked = selectCollection(rows, QUIET, 10);
    expect(picked).toHaveLength(10);
    const given = new Set(rows.map((r) => r.id));
    for (const p of picked) expect(given.has(p.id)).toBe(true);
  });

  it('is deterministic, so a rebuild does not reshuffle the rail', () => {
    const rows = Array.from({ length: 12 }, (_, i) =>
      row({ id: `p${i}`, slug: `p${i}`, name: `Bowl ${i}`, current_price: 6000 + (i % 4) }),
    );
    const a = selectCollection(rows, QUIET, 8).map((p) => p.id);
    const b = selectCollection([...rows].reverse(), QUIET, 8).map((p) => p.id);
    expect(a).toEqual(b);
  });

  it('leads the premium collection with the dearest qualifying item', () => {
    const rows = [
      row({ id: 'cheap', name: 'Bowl A', current_price: 5100 }),
      row({ id: 'dear', name: 'Bowl B', current_price: 9000 }),
      row({ id: 'mid', name: 'Bowl C', current_price: 7000 }),
    ];
    expect(selectCollection(rows, QUIET, 3).map((p) => p.id)).toEqual(['dear', 'mid', 'cheap']);
  });

  it('refuses a selector made only of exclusions', () => {
    expect(judgeCandidate(row(), { excludeNamesAnyOf: ['cheap'] })).toBeNull();
  });

  it('every configured selector is able to select something in a furnished catalogue', () => {
    // A selector that can never match anything is a config bug, not an empty
    // catalogue, so each one is proved to work against a plausible row.
    const plausible: Record<string, Candidate> = {
      'quiet-luxury': row({ category_name: 'Dinnerware & Drinkware', category_path: 'Home, Furniture & Kitchen > The Kitchen Table > Dinnerware & Drinkware', current_price: 6400 }),
      'small-space-living': row({ category_name: 'Speakers & Soundbars', category_path: 'Electronics & Computing > Audio & Listening > Speakers & Soundbars', current_price: 8000 }),
      'weekend-ready': row({ category_name: 'Trainers & Everyday Sneakers', category_path: 'Fashion & Apparel > Footwear > Trainers & Everyday Sneakers', current_price: 4000 }),
    };
    for (const [slug, selector] of Object.entries(COLLECTION_SELECTORS)) {
      expect(judgeCandidate(plausible[slug], selector)).not.toBeNull();
    }
  });
});

/**
 * GUARD — the rules must be written against the taxonomy that REALLY exists.
 *
 * The first draft of these selectors used guessed names ("tableware", "storage")
 * and the real catalogue's leaves are "The Kitchen Table", "Organised Living",
 * "Home & Décor" — accented. A rule keyed on a name that does not exist selects
 * nothing, and a collection then reads "0 products" for a spelling reason. This
 * block reads the importer's own category table and proves every leaf the rules
 * rely on is really there, so the definition of each collection cannot drift from
 * the catalogue it is meant to draw on.
 */
describe('selectors are anchored to the importer’s real taxonomy', () => {
  const importer = fs.readFileSync(path.join(process.cwd(), 'scripts/vcommission-feed-to-import.py'), 'utf8');

  /** Leaf names the importer defines, e.g. ("The Kitchen Table"). */
  const leaves = new Set<string>([...importer.matchAll(/\(\s*(?:FASH|ELEC|HFK|BEAUTY|SPORT|TOYS|PARTY)[^)]*?,\s*"([^"]+)"\s*\)/g)].map((m) => m[1]));

  it('finds the importer’s leaf table at all (otherwise this guard is asleep)', () => {
    expect(leaves.size).toBeGreaterThan(20);
    expect(leaves.has('The Kitchen Table')).toBe(true);
    expect(leaves.has('Home & Décor')).toBe(true);
    expect(leaves.has('Organised Living')).toBe(true);
  });

  it('every category name a selector relies on really exists in the catalogue', () => {
    for (const [slug, selector] of Object.entries(COLLECTION_SELECTORS)) {
      for (const name of selector.categoryNamesAnyOf ?? []) {
        const exists = [...leaves].some((leaf) => {
          const folded = leaf.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
          return folded.includes(name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
        });
        expect({ slug, name, exists }).toEqual({ slug, name, exists: true });
      }
    }
  });
});
