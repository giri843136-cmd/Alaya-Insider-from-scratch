import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { countLiveComparisonProducts } from '@/lib/comparison-liveness';

const db = new Database(':memory:');
jest.mock('next/headers', () => ({ headers: async () => new Headers() }));
jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('@/lib/db', () => ({ __esModule: true, default: () => db }));
jest.mock('next/link', () => ({ __esModule: true, default: (props: any) => createElement('a', props, props.children) }));
jest.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/compare', useSearchParams: () => new URLSearchParams(), notFound: () => { throw new Error('NOT_FOUND'); } }));

beforeAll(() => db.exec(`CREATE TABLE comparisons (slug TEXT,title TEXT,description TEXT,product_ids TEXT,status TEXT,created_at TEXT);
  CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, slug TEXT, parent_id TEXT);
    CREATE TABLE brands (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE products (global_market_scope TEXT DEFAULT 'worldwide',id TEXT, primary_image TEXT, gallery_images TEXT, global_store_label TEXT, status TEXT, deleted_at TEXT,
      name TEXT, slug TEXT, image_alt TEXT, brand_id TEXT, category_id TEXT, availability TEXT,
      global_active INTEGER, india_active INTEGER, us_affiliate_url TEXT, india_affiliate_url TEXT,
      global_affiliate_url TEXT, published_at TEXT);
  INSERT INTO comparisons VALUES ('x','Comparison','','["one","two"]','published','2020');
  INSERT INTO products (id,primary_image,status,deleted_at) VALUES ('one','','published',NULL),('two','','draft',NULL);`));
afterAll(() => db.close());

test('only unique live capped IDs count', () => {
  expect(countLiveComparisonProducts('["one","one","two"]', () => true)).toBe(2);
  expect(countLiveComparisonProducts('broken', () => true)).toBe(0);
  expect(countLiveComparisonProducts(JSON.stringify(Array.from({length: 9}, (_, i) => String(i))), () => true)).toBe(8);
});

test('metadata and promotion flip with the second live product', async () => {
  const { generateMetadata } = await import('@/app/(public)/compare/[slug]/page');
  const { default: Index } = await import('@/app/(public)/compare/page');
  const params = Promise.resolve({slug:'x'});
  expect((await generateMetadata({params})).robots).toEqual({index:false,follow:true});
  expect(renderToStaticMarkup(await Index())).not.toContain('href="/compare/x"');
  db.prepare("UPDATE products SET status='published' WHERE id='two'").run();
  expect((await generateMetadata({params})).robots).toBeUndefined();
  expect(renderToStaticMarkup(await Index())).toContain('href="/compare/x"');
  db.prepare("UPDATE products SET deleted_at='2020' WHERE id='two'").run();
  expect((await generateMetadata({params})).robots).toEqual({index:false,follow:true});
});
