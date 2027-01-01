import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const db = new Database(':memory:');
jest.mock('next/headers', () => ({ headers: async () => new Headers() }));
jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('@/lib/db', () => ({ __esModule: true, default: () => db }));
jest.mock('next/link', () => ({ __esModule: true, default: (props: any) => createElement('a', props, props.children) }));
jest.mock('next/image', () => ({ __esModule: true, default: () => null }));

beforeAll(() => {
  db.exec(`CREATE TABLE collections (id TEXT, slug TEXT, name TEXT, description TEXT, cover_image TEXT, is_active INTEGER, sort_order INTEGER);
    CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, slug TEXT, parent_id TEXT);
    CREATE TABLE brands (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE products (global_market_scope TEXT DEFAULT 'worldwide',id TEXT, primary_image TEXT, gallery_images TEXT, global_store_label TEXT, status TEXT, deleted_at TEXT,
      name TEXT, slug TEXT, image_alt TEXT, brand_id TEXT, category_id TEXT, availability TEXT,
      global_active INTEGER, india_active INTEGER, us_affiliate_url TEXT, india_affiliate_url TEXT,
      global_affiliate_url TEXT, published_at TEXT);
    CREATE TABLE collection_products (collection_id TEXT, product_id TEXT, sort_order INTEGER);
    INSERT INTO collections VALUES ('c','edit','An edit','','',1,1), ('d','disabled','Disabled','','',0,2);
    INSERT INTO products (id,primary_image,status,deleted_at) VALUES ('a','','draft',NULL),('b','','published','2020-01-01'),('c','','published',NULL);
    INSERT INTO collection_products VALUES ('c','a',0),('c','b',1);`);
});
afterAll(() => db.close());

test('only published, nondeleted products make a collection indexable and count towards its public card', async () => {
  const { generateMetadata } = await import('@/app/(public)/collections/[slug]/page');
  const { default: Index } = await import('@/app/(public)/collections/(index)/page');
  const params = Promise.resolve({ slug: 'edit' });
  const empty = await generateMetadata({ params });
  expect(empty.robots).toEqual({ index: false, follow: true });
  expect(renderToStaticMarkup(await Index())).not.toContain('href="/collections/edit"');
  db.prepare('INSERT INTO collection_products VALUES (?, ?, ?)').run('c','c',2);
  const full = await generateMetadata({ params });
  expect(full.robots).toBeUndefined();
  expect(renderToStaticMarkup(await Index())).toContain('1 product');
  db.prepare("UPDATE products SET status = 'draft' WHERE id = 'c'").run();
  expect((await generateMetadata({ params })).robots).toEqual({ index: false, follow: true });
  expect(renderToStaticMarkup(await Index())).not.toContain('href="/collections/edit"');
  expect((await generateMetadata({ params: Promise.resolve({ slug: 'disabled' }) })).title).toBe('Collection Not Found');
});
