import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('history', Path(__file__).resolve().parents[1] / 'scripts/compare-historical-baseline.py')
h = importlib.util.module_from_spec(spec)
spec.loader.exec_module(h)

COLUMNS = ['slug', 'name', 'status', 'brand_name', 'category_path', 'primary_image']

class HistoryTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.csv = Path(self.tmp.name) / 'products.csv'
        self.history = {'capturedAt': '2026-11-27', 'servedSha': 'abc',
                        'slugs': ['kenhao', 'away'],
                        'genuineProduct': {'slug': 'kenhao', 'name': 'KENHAO Charger', 'brand': 'KENHAO',
                                           'category': 'Electronics > GPS', 'primaryImage': '/images/a.jpg'}}

    def write(self, rows):
        lines = [','.join(COLUMNS)] + [','.join(r) for r in rows]
        self.csv.write_text('\n'.join(lines) + '\n')

    def test_identical_baseline_passes_and_counts_unverified(self):
        self.write([['kenhao', 'KENHAO Charger', 'published', 'KENHAO', 'Electronics > GPS', '/images/a.jpg'],
                    ['away', 'Away Bag', 'published', 'Away', 'Fashion', '/images/b.jpg'],
                    ['other', 'Other', 'draft', 'X', 'Y', '/images/c.jpg']])
        report = h.compare(self.csv, self.history)
        self.assertEqual(report['verdict'], 'pass')
        self.assertEqual(report['unverified_count'], 1)

    def test_missing_unpublished_and_changed_fail(self):
        self.write([['away', 'Away Bag', 'draft', 'Away', 'Fashion', '/images/b.jpg']])
        report = h.compare(self.csv, self.history)
        self.assertEqual(report['missing'], ['kenhao'])
        self.assertEqual(report['unpublished'][0]['slug'], 'away')
        self.assertEqual(report['verdict'], 'fail')

    def test_changed_fields_detected(self):
        self.write([['kenhao', 'KENHAO Charger', 'published', 'KENHAO', 'Electronics > GPS', '/images/z.jpg'],
                    ['away', 'Away Bag', 'published', 'Away', 'Fashion', '/images/b.jpg']])
        report = h.compare(self.csv, self.history)
        self.assertEqual(report['changed'][0]['slug'], 'kenhao')
        self.assertIn('primary_image', report['changed'][0]['fields'])

    def test_missing_columns_is_an_error(self):
        self.csv.write_text('slug,name\nkenhao,KENHAO\n')
        with self.assertRaises(ValueError): h.compare(self.csv, self.history)

if __name__ == '__main__': unittest.main()
