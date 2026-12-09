import importlib.util
import json
import sqlite3
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('baseline', Path(__file__).resolve().parents[1] / 'scripts/catalogue-baseline.py')
b = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)

DDL = """
CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, slug TEXT, parent_id TEXT, description TEXT, image TEXT, sort_order INTEGER, is_featured INTEGER, show_in_nav INTEGER, seo_title TEXT, seo_description TEXT, created_at TEXT, updated_at TEXT);
CREATE TABLE brands (id TEXT PRIMARY KEY, name TEXT, slug TEXT, logo TEXT, description TEXT, website_url TEXT, is_featured INTEGER, seo_title TEXT, seo_description TEXT, created_at TEXT, updated_at TEXT);
CREATE TABLE products (id TEXT PRIMARY KEY, name TEXT, slug TEXT, brand_id TEXT, category_id TEXT, subcategory_id TEXT, sku TEXT, status TEXT, current_price REAL, previous_price REAL, currency TEXT, price_updated_at TEXT, primary_image TEXT, thumbnail TEXT, gallery_images TEXT, image_alt TEXT, short_description TEXT, full_description TEXT, specifications TEXT, global_affiliate_url TEXT, global_affiliate_network TEXT, global_store_label TEXT, global_active INTEGER, india_affiliate_url TEXT, india_affiliate_network TEXT, india_store_label TEXT, india_active INTEGER, affiliate_url TEXT, marketplace TEXT, affiliate_network TEXT, additional_retailers TEXT, seo_title TEXT, seo_description TEXT, canonical_url TEXT, focus_keyword TEXT, schema_type TEXT, is_featured INTEGER, is_trending INTEGER, is_editors_pick INTEGER, created_at TEXT, updated_at TEXT, published_at TEXT, deleted_at TEXT);
CREATE TABLE product_images (id TEXT PRIMARY KEY, product_id TEXT, url TEXT, alt_text TEXT, caption TEXT, sort_order INTEGER, created_at TEXT);
CREATE TABLE media (id TEXT PRIMARY KEY, filename TEXT, original_name TEXT, mime_type TEXT, file_size INTEGER, width INTEGER, height INTEGER, alt_text TEXT, url TEXT, thumbnail_url TEXT, created_at TEXT);
CREATE TABLE affiliate_links (id TEXT PRIMARY KEY, product_id TEXT, slug TEXT, destination_url TEXT, destination_type TEXT, marketplace TEXT, affiliate_network TEXT, is_active INTEGER, created_at TEXT, updated_at TEXT);
CREATE TABLE seo_metadata (id TEXT PRIMARY KEY, page_type TEXT, page_id TEXT, seo_title TEXT, meta_description TEXT, canonical_url TEXT, og_title TEXT, og_image TEXT, robots TEXT, schema_type TEXT);
"""


class BaselineTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.db = Path(self.tmp.name) / 'catalogue.db'
        with sqlite3.connect(self.db) as c:
            c.executescript(DDL)
            c.execute("INSERT INTO categories VALUES ('c1','Fashion','fashion',NULL,'','/uploads/images/hero.jpg',0,0,1,'','', '', '')")
            c.execute("INSERT INTO categories VALUES ('c2','Dresses','dresses','c1','','',0,0,1,'','', '', '')")
            c.execute("INSERT INTO brands VALUES ('b1','Brand','brand','','','',0,'','','','')")
            c.execute("""INSERT INTO products (id,name,slug,brand_id,category_id,subcategory_id,status,current_price,previous_price,currency,
                primary_image,gallery_images,specifications,global_affiliate_url,india_affiliate_url,seo_title)
                VALUES ('p1','Dress','dress','b1','c1','c2','published',10.5,12,'USD','/uploads/images/a.jpg',
                '["/uploads/images/b.jpg","https://cdn.test/x.jpg?sig=secret"]','{"fabric":"cotton"}',
                'https://retail.test/p/1?tag=affiliate-secret','https://in.test/p/1?utm=x','Title')""")
            c.execute("INSERT INTO affiliate_links VALUES ('l1','p1','dress','https://retail.test/p/1?tag=affiliate-secret','global','','',1,'','')")

    def test_hierarchy_prices_and_assets(self):
        out = Path(self.tmp.name) / 'baseline'
        asset = Path(self.tmp.name) / 'assets.json'
        asset.write_text(json.dumps({'format': 1, 'file_count': 1, 'files': {'a.jpg': {}}}))
        summary = b.build(self.db, out, asset)
        self.assertEqual(summary['tables']['products']['rows'], 1)
        self.assertEqual(summary['products_by_status'], {'published': 1})
        self.assertEqual(summary['assets']['by_status'], {'missing': 2, 'present': 1, 'remote': 1})
        text = (out / 'products.csv').read_text()
        self.assertIn('Fashion > Dresses', text)
        self.assertIn('10.5', text)
        self.assertNotIn('affiliate-secret', text)
        self.assertNotIn('secret', (out / 'asset-references.csv').read_text())
        self.assertIn('https://retail.test/p/1', text)

    def test_refuses_checkout_output_and_existing_directory(self):
        with self.assertRaises(ValueError): b.build(self.db, b.REPOSITORY / '.tmp' / 'out')
        out = Path(self.tmp.name) / 'baseline'; out.mkdir()
        with self.assertRaises(FileExistsError): b.build(self.db, out)

    def test_api_uploads_prefix_resolves_against_store_root(self):
        with sqlite3.connect(self.db) as c:
            c.execute("UPDATE products SET primary_image='/api/uploads/drive-abc.webp'")
        asset = Path(self.tmp.name) / 'assets.json'
        asset.write_text(json.dumps({'format': 1, 'file_count': 1, 'files': {'drive-abc.webp': {}}}))
        summary = b.build(self.db, Path(self.tmp.name) / 'out', asset)
        self.assertEqual(summary['assets']['by_status'].get('present'), 1)

    def test_missing_table_reported_not_crashed(self):
        with sqlite3.connect(self.db) as c: c.execute('DROP TABLE media')
        summary = b.build(self.db, Path(self.tmp.name) / 'out')
        self.assertTrue(summary['tables']['media']['missing_table'])

if __name__ == '__main__': unittest.main()
