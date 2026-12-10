/**
 * GUARD — a supplier bucket is not a category.
 *
 * The incident this pins (2026-12-10, Ajio/vCommission campaign 10364): the
 * first conversion of the real 92-row feed was run with ONE fallback category
 * ("Fashion > Dresses") for every row. It converted 89 rows without a single
 * error. A quarter of those rows were lipsticks, sunscreens and a hairbrush, and
 * they were all filed as dresses.
 *
 * That is the same failure shape as the unpayoutable-link bug: nothing throws,
 * the counts look right, and the catalogue is quietly wrong. So the mapping is
 * data (scripts/vcommission-maps/ajio-10364.json) and these tests read that file
 * the way the converter does:
 *
 *   1. every target it names is a REAL node in seeds/alaya-taxonomy-v1.csv —
 *      the importer refuses unknown categories, so an invented path would fail
 *      all 89 rows at import time;
 *   2. no target is a department or a category name standing in for a leaf
 *      (a path must be three levels, spelled the way the site spells it);
 *   3. a bucket whose goods genuinely differ carries title rules, and the
 *      rules land the goods where the site would (sunscreen under SPF, a face
 *      wash under cleansers, a deodorant pack under deodorant);
 *   4. a row the map does not cover is REFUSED, never defaulted.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { convertFeed, parseFeed, placeByRule, type PlacementRule } from '../admitad-feed';

const ROOT = join(__dirname, '../../..');
const MAP = JSON.parse(
  readFileSync(join(ROOT, 'scripts/vcommission-maps/ajio-10364.json'), 'utf8'),
) as Record<string, string | PlacementRule[]>;

/** The plan's own paths, read the way the boot loader reads the seed. */
function planPaths(): string[] {
  const text = readFileSync(join(ROOT, 'seeds/alaya-taxonomy-v1.csv'), 'utf8');
  const records: string[][] = [];
  let record: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted;
    } else if (c === ',' && !quoted) { record.push(cell); cell = ''; }
    else if ((c === '\n' || c === '\r') && !quoted) {
      if (cell || record.length) { record.push(cell); records.push(record); record = []; cell = ''; }
    } else cell += c;
  }
  if (cell || record.length) { record.push(cell); records.push(record); }
  const at = records[0].indexOf('full_path');
  return records.slice(1).map((r) => (r[at] || '').trim()).filter(Boolean);
}

const TAXONOMY = planPaths();

const buckets = Object.entries(MAP).filter(([k]) => !k.startsWith('_'));

function targets(value: string | PlacementRule[]): string[] {
  return typeof value === 'string' ? [value] : value.map((r) => r.to);
}

function normalise(path: string) {
  return path.split('>').map((s) => s.trim().toLowerCase()).join('>');
}

const PLAN = new Set([...TAXONOMY].map(normalise));

describe('the campaign map names real taxonomy nodes', () => {
  it('reads a plan with a few hundred nodes (the file it checks against is real)', () => {
    expect(TAXONOMY.length).toBeGreaterThan(300);
  });

  it.each(buckets)('%s → every target exists on the site', (_bucket, value) => {
    for (const to of targets(value)) {
      expect(PLAN.has(normalise(to))).toBe(true);
    }
  });

  it('every target is three levels deep, so nothing is filed at department level', () => {
    for (const [, value] of buckets) {
      for (const to of targets(value)) {
        expect(to.split('>').map((s) => s.trim()).filter(Boolean)).toHaveLength(3);
      }
    }
  });

  it('the map covers the whole Ajio tree this feed uses — no silent fallback bucket', () => {
    // Every bucket the real feed carries, listed explicitly. A new bucket in a
    // future export fails here until someone decides where it belongs.
    const FEED_BUCKETS = [
      'Women > Western Wear > Dresses',
      'Women > Western Wear > Jumpsuits &Playsuits',
      'Women > Western Wear > Tops',
      'Women > Ethnic Wear > Kurtas',
      'Women > Ethnic Wear > Kurta Suit Sets',
      'Men > Western Wear > Tshirts',
      'Women > Makeup > Lips',
      'Women > Makeup > Eyes',
      'Women > Makeup > Face & Body',
      'Women > Makeup > Nails',
      'Women > Makeup > Makeup Accessories',
      'Women > Makeup > Makeup Sets & Kits',
      'Women > Personal Care > Face Care',
      'Men > Personal Care > Face Care',
      'Women > Personal Care > Skin Care',
      'Men > Personal Care > Skin Care',
      'Women > Hair Care > Oils & Spa',
      'Men > Hair Care > Oils & Spa',
      'Women > Hair Care > Shampoos & Conditioner',
      'Women > Hair Care > Hair Care Accessories',
      'Women > Fragrances & Deodorants > Perfumes & Colognes',
      'Men > Fragrances & Deodorants > Perfumes & Colognes',
      'Men > Fragrances & Deodorants > Fragrance Sets',
      'Men > Fragrances & Deodorants > Deodorants & Body Sprays',
      'Men > Shaving & Grooming > Shaving Tools',
      'Home & Kitchen > Decor & Gifting > Wall & Table Decor',
    ];
    const missing = FEED_BUCKETS.filter((b) => !(b in MAP));
    expect(missing).toEqual([]);
  });
});

describe('a bucket that holds different goods is split by product name', () => {
  const faceCare = MAP['Women > Personal Care > Face Care'];

  const where = (name: string) => placeByRule(faceCare, name)?.path || null;

  it('files an SPF under Sun Care, not under the bucket', () => {
    expect(where("Dr.sheth's Haldi & Hyaluronic Acid Sunscreen")).toBe('Beauty & Personal Care>Skincare>Sun Care & SPF');
    expect(where('NIVEA Moisturizing Sun Lotion With SPF 50')).toBe('Beauty & Personal Care>Skincare>Sun Care & SPF');
  });

  it('does NOT treat a day cream carrying SPF 15 as sunscreen', () => {
    // "Mancode 24 Hours Day Cream with SPF 15+" is a moisturiser. A naive
    // /spf/ rule sends it to Sun Care, where nobody shopping for a night-free
    // moisturiser will find it.
    expect(where('Mancode 24 Hours Day Cream with SPF 15+')).toBe(
      'Beauty & Personal Care>Skincare>Moisturisers & Skin Comfort',
    );
  });

  it('reads "Facewash" written as one word', () => {
    expect(where('The Man Company Vitamin C Facewash with Turmeric & Moringa')).toBe(
      'Beauty & Personal Care>Skincare>Cleansers & Makeup Removal',
    );
  });

  it('keeps a toner out of cleansers — it is a leave-on', () => {
    expect(where('Tnw The Natural Wash Oil-Controlling Kumkumadi Toner')).toBe(
      'Beauty & Personal Care>Skincare>Serums & Targeted Treatments',
    );
  });

  it('puts an eyeshadow palette under Eye & Brow, not Complexion', () => {
    const kits = MAP['Women > Makeup > Makeup Sets & Kits'];
    expect(placeByRule(kits, 'Profusion Cosmetics Multi Finish 9 Shade Eye Shadow Palette')?.path).toBe(
      'Beauty & Personal Care>Makeup>Eye & Brow Makeup',
    );
  });

  it('puts a sponge and a comb with the tools, not with the make-up or the treatments', () => {
    expect(placeByRule(MAP['Women > Makeup > Makeup Sets & Kits'], 'MAJESTIQUE Blender Beauty Makeup Sponge Set')?.path)
      .toBe('Beauty & Personal Care>Beauty Tools>Makeup Brushes & Applicators');
    expect(placeByRule(MAP['Women > Hair Care > Hair Care Accessories'], 'MAJESTIQUE Royal Wide Hand Comb')?.path)
      .toBe('Beauty & Personal Care>Haircare>Hair Styling Tools');
  });

  it('sends a deodorant multipack to Deodorant, not to Fragrance', () => {
    expect(
      placeByRule(MAP['Men > Fragrances & Deodorants > Fragrance Sets'], 'WILD STONE Code Body Spray Travel Pack Gift Set')?.path,
    ).toBe('Beauty & Personal Care>Body Care & Bath>Deodorant & Freshness');
  });

  it('every bucket that disagrees with itself declares why, in words an operator reads', () => {
    for (const [bucket, value] of buckets) {
      if (typeof value === 'string') continue;
      for (const rule of value) expect(rule.why?.length || 0).toBeGreaterThan(8);
      // at most one fallback, and it must come last
      const fallbacks = value.filter((r) => !r.match);
      expect(fallbacks.length).toBeLessThanOrEqual(1);
      if (fallbacks.length) expect(value[value.length - 1]).toBe(fallbacks[0]);
    }
  });
});

describe('the converter refuses a row it cannot place', () => {
  const HEADER = 'name,tracking_url,product_type,brand,price\n';
  const row = (name: string, bucket: string) =>
    `${name},https://track.vcommission.com/click?campaign_id=10364&pub_id=134252&url=x,${bucket},Brand,100\n`;

  it('names every bucket the map does not cover, instead of filing it silently', () => {
    // The converter keeps the operator default (a feed with no category column
    // legitimately uses one), but an unmapped bucket must never be invisible:
    // that is how 89 lipsticks and sunscreens became "Dresses". The CLI refuses
    // to write the file while this list is non-empty.
    const feed = parseFeed(`${HEADER}${row('Mystery Object', 'Women > Something New > Bucket')}`);
    const result = convertFeed(feed, { category: 'Dresses', categoryMap: { 'Women > Somewhere > Else': 'A>B>C' } });
    expect(result.unmappedBuckets).toEqual([{ bucket: 'Women > Something New > Bucket', rows: 1 }]);
    expect(result.placements[0].why).toBe('operator default');
  });

  it('reports nothing unmapped when the map covers the feed', () => {
    const feed = parseFeed(`${HEADER}${row('FIORRA Dress', 'Women > Western Wear > Dresses')}`);
    const result = convertFeed(feed, { category: '', categoryMap: { 'Women > Western Wear > Dresses': 'Fashion & Apparel>Women\'s Wardrobe>Dresses & One-Pieces' } });
    expect(result.unmappedBuckets).toEqual([]);
  });

  it('reports how each placed row was placed, naming the rule', () => {
    const feed = parseFeed(`${HEADER}${row('Aqualogica Sunscreen SPF 50', 'Women > Personal Care > Face Care')}`);
    const map = { 'Women > Personal Care > Face Care': MAP['Women > Personal Care > Face Care'] };
    const result = convertFeed(feed, { category: '', categoryMap: map });
    expect(result.placements[0].category).toBe('Beauty & Personal Care > Skincare > Sun Care & SPF');
    expect(result.placements[0].why).toMatch(/SPF/i);
  });
});
