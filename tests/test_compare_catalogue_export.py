import importlib.util, json, sqlite3
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('exportcmp', Path(__file__).resolve().parents[1] / 'scripts/compare-catalogue-export.py')
c = importlib.util.module_from_spec(spec)
spec.loader.exec_module(c)

KENHAO = 'kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a'


class ExportCompareTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name)
        self.export = self.base / 'export.json'
        self.export.write_text(json.dumps({'generated_at': '2026-12-01', 'source': 'admin-panel',
            'products': [{'slug': KENHAO, 'name': 'KENHAO Charger', 'status': 'published', 'currency': 'USD',
                          'primary_image': '/images/a.jpg', 'global_affiliate_url': 'https://www.amazon.com/dp/X?tag=secret',
                          'india_affiliate_url': '', 'seo_title': 'Review', 'category_slug': 'auto', 'brand_slug': 'kenhao'}]}))
        self.db = self.base / 'db.sqlite'
        with sqlite3.connect(self.db) as db:
            db.execute('''CREATE TABLE products (slug TEXT PRIMARY KEY, name TEXT, status TEXT, currency TEXT,
                primary_image TEXT, global_affiliate_url TEXT, india_affiliate_url TEXT, seo_title TEXT,
                category_slug TEXT, brand_slug TEXT)''')
            db.execute('CREATE TABLE purged_products (slug TEXT)')
            db.execute('CREATE TABLE product_deletions (slug TEXT)')

    def run_compare(self):
        export, history = c.load_export(self.export)
        current, tombstones = c.restored_rows(self.db)
        return c.compare(history, current, tombstones, KENHAO)

    def test_identical_row_passes_and_never_prints_query_string(self):
        with sqlite3.connect(self.db) as db:
            db.execute('INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?)', (KENHAO, 'KENHAO Charger', 'published', 'USD',
                '/images/a.jpg', 'https://www.amazon.com/dp/X?tag=secret', '', 'Review', 'auto', 'kenhao'))
        report = self.run_compare()
        self.assertEqual(report['verdict'], 'pass')
        self.assertNotIn('secret', json.dumps(report))

    def test_purged_is_tombstoned_not_missing(self):
        with sqlite3.connect(self.db) as db: db.execute('INSERT INTO purged_products VALUES (?)', (KENHAO,))
        report = self.run_compare()
        self.assertEqual(report['tombstoned'][0]['slug'], KENHAO)
        self.assertEqual(report['verdict'], 'pass')

    def test_absent_without_tombstone_flags_kenhao(self):
        report = self.run_compare()
        self.assertEqual(report['missing'], [KENHAO])
        self.assertTrue(report['kenhao_missing_without_tombstone'])
        self.assertEqual(report['verdict'], 'fail')

    def test_changed_status_or_destination_is_reported(self):
        with sqlite3.connect(self.db) as db:
            db.execute('INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?)', (KENHAO, 'KENHAO Charger', 'draft', 'USD',
                '/images/a.jpg', 'https://other.example/dp/X?tag=secret', '', 'Review', 'auto', 'kenhao'))
        report = self.run_compare()
        fields = report['changed'][0]['fields']
        self.assertIn('status', fields)
        self.assertIn('global_affiliate_url', fields)
        self.assertEqual(report['verdict'], 'fail')


if __name__ == '__main__': unittest.main()
