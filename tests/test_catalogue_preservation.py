import importlib.util
import sqlite3
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('preservation', Path(__file__).resolve().parents[1] / 'scripts/catalogue-preservation.py')
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)


class PreservationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.source = Path(self.tmp.name) / 'source.db'
        with sqlite3.connect(self.source) as db:
            for table in p.TABLES:
                db.execute(f'CREATE TABLE {table} (id TEXT PRIMARY KEY, status TEXT, image TEXT, affiliate TEXT)')
                db.execute(f'INSERT INTO {table} VALUES (?, ?, ?, ?)', ('one', 'published', '/image.jpg', 'https://example.test/?secret=1'))

    def test_backup_and_identical_manifest(self):
        dest = Path(self.tmp.name) / 'backup.db'
        p.backup(self.source, dest)
        self.assertEqual(p.manifest(self.source), p.manifest(dest))
        self.assertNotIn('secret=1', str(p.manifest(dest)))
        with self.assertRaises(ValueError): p.backup(self.source, dest)

    def test_detects_modified_and_removed_records(self):
        before = p.manifest(self.source)
        with sqlite3.connect(self.source) as db:
            db.execute("UPDATE products SET affiliate='other' WHERE id='one'")
            db.execute('DELETE FROM categories')
        result = p.compare(before, p.manifest(self.source))
        self.assertEqual(result['products']['changed'], ['one'])
        self.assertEqual(result['categories']['removed'], ['one'])

    def test_missing_table_is_not_a_pass(self):
        before = p.manifest(self.source)
        with sqlite3.connect(self.source) as db: db.execute('DROP TABLE brands')
        self.assertTrue(p.compare(before, p.manifest(self.source))['brands']['current_missing'])

    def test_missing_source_is_not_created(self):
        with self.assertRaises(FileNotFoundError): p.manifest(Path(self.tmp.name) / 'absent.db')

    def test_backup_destination_cannot_be_in_checkout(self):
        with self.assertRaises(ValueError): p.backup(self.source, p.REPOSITORY / '.tmp' / 'backup.db')

if __name__ == '__main__': unittest.main()
