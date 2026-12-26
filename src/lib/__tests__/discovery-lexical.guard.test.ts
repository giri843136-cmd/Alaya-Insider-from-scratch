/**
 * SIMILAR PRODUCTS MUST ACTUALLY BE SIMILAR (audit 2026-12-09).
 *
 * The owner's report: "image search engine is not working properly". Measured
 * on production, a white ceramic vase's similar list was:
 *
 *     window curtains · a cushion cover · a Red Tape sweatshirt · a co-ord set
 *
 * and the engine block admitted it: `indexed: 262, published: 5000` against a
 * 56,954-product catalogue, note "matched on words, not meaning". Two defects,
 * one symptom: the ranker saw 0.46% of the catalogue, and the space it ranked
 * in (a 256-bucket signed bag of words) put curtains next to vases even when it
 * did see them.
 *
 * These tests drive the real SQLite schema, the real triggers and the real
 * ranking, because every one of those was part of the bug.
 */
import Database from 'better-sqlite3';

process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('@/lib/revalidate', () => ({ invalidateContent: () => {} }));

const db = new Database(':memory:');
jest.mock('@/lib/db', () => ({ __esModule: true, default: () => db }));


const { initializeDatabase } = require('../schema') as { initializeDatabase: () => unknown };
const { lexicalSearch, lexicalSimilar, matchExpression } = require('../discovery/lexical') as {
  lexicalSearch: (t: string, l?: number) => { id: string; score: number }[];
  lexicalSimilar: (seed: { id: string }, l?: number) => { id: string; score: number }[];
  matchExpression: (t: string) => string;
};


/** A miniature catalogue with the shape of the real one: same supplier, same
 *  house style, several subcategories, and one deliberately confusing pair. */
const CATALOGUE: Array<[string, string, string, string]> = [
  // name, brand, category, subcategory
  ['Tayhaa White Ceramic Vase', 'Tayhaa', 'Décor & Styling', 'Décor & Styling'],
  ['Tayhaa White Ceramic Feather Vase', 'Tayhaa', 'Décor & Styling', 'Décor & Styling'],
  ['Tayhaa Grey Ceramic Vase', 'Tayhaa', 'Décor & Styling', 'Décor & Styling'],
  ['Whispering Homes White Monolith Ceramic Vase', 'Whispering Homes', 'Décor & Styling', 'Décor & Styling'],
  ['White Cotton Window Curtains', 'Spaces', 'Décor & Styling', 'Window Furnishings'],
  ['Cushion Cover White Cotton', 'Spaces', 'Décor & Styling', 'Cushions'],
  ['Red Tape Men White Sweatshirt', 'Red Tape', 'Fashion', 'Knitwear'],
  ['Sony WH-1000XM5 Wireless Noise Cancelling Headphones', 'Sony', 'Electronics', 'Headphones'],
  ['Bose QuietComfort Noise Cancelling Headphones', 'Bose', 'Electronics', 'Headphones'],
  ['Bergner Cast Iron Fry Pan', 'Bergner', 'Kitchen', 'Kitchen Tools'],
  ['Cumin Co Cast Iron Kadai', 'Cumin Co', 'Kitchen', 'Kitchen Tools'],
  ['Aqualogica Sunscreen SPF 50', 'Aqualogica', 'Beauty', 'Sun Care'],
  ['Dr. Sheth Sunscreen SPF 50', "Dr. Sheth's", 'Beauty', 'Sun Care'],
];

const idOf = (name: string) =>
  (db.prepare('SELECT id FROM products WHERE name = ?').get(name) as { id: string }).id;

beforeAll(() => {
  initializeDatabase();
  // ids are TEXT in this schema (schema.ts), so they are minted here rather than
  // taken from an autoincrement counter.
  const brand = db.prepare('INSERT INTO brands (id, name, slug) VALUES (?, ?, ?)');
  const cat = db.prepare('INSERT INTO categories (id, name, slug) VALUES (?, ?, ?)');
  const brandIds = new Map<string, string>();
  const catIds = new Map<string, string>();
  for (const [, b, , s] of CATALOGUE) {
    const bId = `brand-${b.toLowerCase().replace(/\W+/g, '-')}`;
    const cId = `cat-${s.toLowerCase().replace(/\W+/g, '-')}`;
    if (!brandIds.has(b)) { brand.run(bId, b, bId); brandIds.set(b, bId); }
    if (!catIds.has(s)) { cat.run(cId, s, cId); catIds.set(s, cId); }
  }
  const insert = db.prepare(`
    INSERT INTO products (id, name, slug, brand_id, category_id, subcategory_id, short_description, status, deleted_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'published', NULL)
  `);
  let n = 0;
  for (const [name, b, , s] of CATALOGUE) {
    const pid = `p-${++n}`;
    insert.run(pid, name, pid, brandIds.get(b), catIds.get(s), catIds.get(s),
      `${name} from ${b}. A well made ${s.toLowerCase()} piece supplied by ${b}.`);
  }
});

const nameOf = (id: number | string) => (db.prepare('SELECT name FROM products WHERE id = ?').get(id) as { name: string }).name;
const subOf = (id: number | string) =>
  (db.prepare(`SELECT c.name AS n FROM products p LEFT JOIN categories c ON c.id = p.subcategory_id WHERE p.id = ?`).get(id) as { n: string }).n;

describe('lexical index: coverage', () => {
  it('indexes every product through the schema trigger, not a sample', () => {
    const indexed = (db.prepare('SELECT COUNT(*) n FROM product_search').get() as { n: number }).n;
    const products = (db.prepare('SELECT COUNT(*) n FROM products').get() as { n: number }).n;
    expect(indexed).toBe(products);
    expect(products).toBe(CATALOGUE.length);
  });

  it('keeps a new product searchable immediately — no rebuild step to forget', () => {
    db.prepare(`INSERT INTO products (id, name, slug, short_description, status) VALUES (?, ?, ?, ?, 'published')`)
      .run('p-new', 'Nestasia Black Ceramic Striped Vase', 'nestasia-black-ceramic-striped-vase', 'A striped ceramic vase.');
    const hits = lexicalSearch('striped ceramic vase');
    expect(nameOf(hits[0].id)).toBe('Nestasia Black Ceramic Striped Vase');
  });

  it('drops a product the moment it is unpublished or deleted', () => {
    const id = idOf('Sony WH-1000XM5 Wireless Noise Cancelling Headphones');
    db.prepare("UPDATE products SET status = 'draft' WHERE id = ?").run(id);
    expect(lexicalSearch('sony xm5').map((h) => h.id)).not.toContain(id);
    db.prepare("UPDATE products SET status = 'published', deleted_at = datetime('now') WHERE id = ?").run(id);
    expect(lexicalSearch('sony xm5').map((h) => h.id)).not.toContain(id);
    db.prepare('UPDATE products SET deleted_at = NULL WHERE id = ?').run(id);
    expect(lexicalSearch('sony xm5').map((h) => h.id)).toContain(id);
  });
});

describe('similar products: the vase case', () => {
  it('returns vases, never curtains or knitwear', () => {
    const seed = { id: idOf('Tayhaa White Ceramic Vase') };
    const names = lexicalSimilar(seed, 4).map((h) => nameOf(h.id));
    expect(names.length).toBeGreaterThanOrEqual(3);
    for (const n of names) expect(n).toMatch(/vase|ceramic/i);
    expect(names.join(' ')).not.toMatch(/curtain|sweatshirt|cushion/i);
  });

  it('never offers the product itself as its own alternative', () => {
    const seedId = idOf('Tayhaa White Ceramic Vase');
    expect(lexicalSimilar({ id: seedId }, 12).map((h) => h.id)).not.toContain(seedId);
  });

  it('stays inside the product\'s own shelf', () => {
    const seedId = idOf('Aqualogica Sunscreen SPF 50');
    const hits = lexicalSimilar({ id: seedId }, 4);
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(subOf(h.id)).toBe(subOf(seedId));
  });

  it('answers a described query with the right shelf', () => {
    const names = lexicalSearch('noise cancelling headphones', 4).map((h) => nameOf(h.id));
    expect(names.length).toBe(2);
    for (const n of names) expect(n).toMatch(/headphones/i);
  });

  it('clamps an absurd limit and survives a nonsense one', () => {
    expect(lexicalSearch('vase', 100000).length).toBeLessThanOrEqual(48);
    expect(lexicalSearch('vase', 0)).toHaveLength(0);
  });
});

describe('MATCH expression safety', () => {
  it('quotes every token, so FTS5 operators in a shopper\'s words are data', () => {
    // Unquoted, each of these is FTS5 syntax (NOT / prefix / phrase / column).
    expect(matchExpression('vase -white')).toBe('"vase" OR "white"');
    expect(matchExpression('NEAR(vase)')).toBe('"near" OR "vase"');
    expect(matchExpression('brand:vase')).toBe('"brand" OR "vase"');
    expect(matchExpression('say "cheese"')).toBe('"say" OR "cheese"');
  });

  it('never throws on a query full of punctuation', () => {
    for (const q of ['"', '***', '--', "levi's", 'a', '', '   ', '™®', "b&o"]) {
      expect(() => lexicalSearch(q)).not.toThrow();
      expect(() => matchExpression(q)).not.toThrow();
    }
  });

  it("keeps an apostrophe inside a word, so levi's is one token", () => {
    expect(matchExpression("levi's 501")).toBe(`"levi's" OR "501"`);
  });
});

test('incomplete remote coverage keeps keyword-only products and respects the shared cooldown',async()=>{
  const provider=require('../discovery/provider');
  const vectors=require('../discovery/vector-index');
  const jobs=require('../bulk-jobs');
  const {discoverByText,discoverSimilar}=require('../discovery/search');
  const request=jest.spyOn(provider,'embedText').mockResolvedValue({
    remote:true,ok:true,provider:'remote',model:'example',vector:[1,0],note:'test'
  });
  const partial=jest.spyOn(vectors,'getIndex').mockReturnValue({
    provider:'remote',model:'example',total:13,skipped:12,truncated:false,
    products:[{id:'p-9',slug:'p-9',name:CATALOGUE[8][0],vector:new Float32Array([1,0])}]
  });
  try{
    const response=await discoverByText('Sony WH-1000XM5 headphones',{limit:2});
    expect(response.products.map((p:{slug:string})=>p.slug)).toEqual(['p-8','p-9']);
    expect(response.engine.indexed).toBe(1);
    jobs.saveJob('text-index',{state:{resumeAfter:Date.now()+120000}});
    expect((await discoverByText('Sony headphones')).engine.provider).toBe('sqlite');
    expect((await discoverSimilar('p-8')).engine.provider).toBe('sqlite');
    expect(request).toHaveBeenCalledTimes(1);
  }finally{
    jobs.saveJob('text-index',{state:{resumeAfter:0}});
    request.mockRestore();partial.mockRestore();
  }
});
