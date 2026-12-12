import gzip
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('verify', Path(__file__).resolve().parents[1] / 'scripts/verify-backup-restore.py')
v = importlib.util.module_from_spec(spec)
spec.loader.exec_module(v)

KENHAO = 'kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a'

SCHEMA = """
CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, slug TEXT, parent_id TEXT, image TEXT);
CREATE TABLE brands (id TEXT PRIMARY KEY, name TEXT, slug TEXT, logo TEXT);
CREATE TABLE products (id TEXT PRIMARY KEY, name TEXT, slug TEXT, brand_id TEXT, category_id TEXT,
  subcategory_id TEXT, status TEXT, current_price REAL, previous_price REAL, currency TEXT,
  primary_image TEXT, thumbnail TEXT, gallery_images TEXT, global_affiliate_url TEXT,
  india_affiliate_url TEXT, affiliate_url TEXT, seo_title TEXT, canonical_url TEXT,
  published_at TEXT, created_at TEXT, updated_at TEXT, archived_at TEXT, deleted_at TEXT);
CREATE TABLE product_images (id TEXT PRIMARY KEY, product_id TEXT, url TEXT, sort_order INTEGER);
CREATE TABLE media (id TEXT PRIMARY KEY, filename TEXT, url TEXT, mime_type TEXT, file_size INTEGER);
CREATE TABLE affiliate_links (id TEXT PRIMARY KEY, product_id TEXT, destination_url TEXT);
CREATE TABLE collection_products (collection_id TEXT, product_id TEXT);
CREATE TABLE supplier_signals (product_id TEXT, rail TEXT, rank INTEGER);
CREATE TABLE purged_products (product_id TEXT PRIMARY KEY, slug TEXT UNIQUE, purged_at TEXT, clicks INTEGER);
CREATE TABLE product_deletions (slug TEXT PRIMARY KEY, deleted_at TEXT, deleted_by TEXT);
"""


def build_db(path, kenhao_status='published', kenhao_deleted=None):
    with sqlite3.connect(path) as db:
        db.executescript(SCHEMA)
        db.execute("INSERT INTO categories VALUES ('c1','Automotive','automotive-mobility',NULL,'/images/categories/automotive-mobility/card.webp')")
        db.execute("INSERT INTO brands VALUES ('b1','KENHAO','kenhao','')")
        db.execute("""INSERT INTO products (id,name,slug,brand_id,category_id,subcategory_id,status,
            current_price,previous_price,currency,primary_image,gallery_images,global_affiliate_url,
            india_affiliate_url,affiliate_url,seo_title,canonical_url,published_at,created_at,updated_at,
            archived_at,deleted_at) VALUES ('p1','KENHAO 67W 3-Port Car Charger',
            ?,'b1','c1','sub1',?,0,0,'USD','/images/products/kenhao/angle.jpg',
            '["/images/products/kenhao/side.jpg","/api/uploads/drive-abc.webp"]',
            'https://www.amazon.com/dp/B0CRY1MG68?tag=alayainsider-20','', '',
            'Review','https://alayainsider.com/product/'||?,'2026-11-26T12:28:20Z',
            '2026-11-26T00:00:00Z','2026-11-27T00:00:00Z',NULL,?)""",
            (KENHAO, kenhao_status, KENHAO, kenhao_deleted))
        db.execute("INSERT INTO products (id,name,slug,status,deleted_at) VALUES ('p2','Live','live-product','published',NULL)")
        db.execute("INSERT INTO media VALUES ('m1','supplier-x.jpg','/api/uploads/supplier-x.jpg','image/jpeg',10)")
        db.execute("INSERT INTO purged_products VALUES ('x','aesop-resurrection-hand-wash','2026-11-27T18:42:00Z',0)")
        db.execute("UPDATE products SET current_price=0")


def write_archive(root, db_path, parts=2):
    root = Path(root)
    (root / 'db/2026-12-08T181510-0c7bd94d').mkdir(parents=True)
    blob = gzip.compress(Path(db_path).read_bytes())
    size = (len(blob) + parts - 1) // parts
    entries = []
    for i in range(parts):
        chunk = blob[i * size:(i + 1) * size]
        name = f'db/2026-12-08T181510-0c7bd94d/catalogue.db.gz.part-{i + 1:02d}'
        target = root / name
        target.write_bytes(chunk)
        entries.append({'name': name, 'bytes': len(chunk), 'sha256': hashlib.sha256(chunk).hexdigest()})
    with sqlite3.connect(db_path) as db:
        counts = v.counts(db)
    manifest = {'format': 1, 'created_at': '2026-12-08T18:15:10.370Z', 'products': counts.get('products'),
                'counts': counts, 'schema_version': 0, 'database_bytes': Path(db_path).stat().st_size,
                'gzip_bytes': len(blob), 'parts': entries, 'restore': 'docs/OFFSITE-BACKUP.md'}
    (root / 'db/2026-12-08T181510-0c7bd94d/manifest.json').write_text(json.dumps(manifest))
    return root, manifest


class VerifyTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name)
        self.db = self.base / 'source.db'
        build_db(self.db)
        self.history = self.base / 'history.json'
        self.history.write_text(json.dumps({'capturedAt': '2026-11-27', 'servedSha': 'abc',
                                            'slugs': [KENHAO, 'aesop-resurrection-hand-wash']}))
        self.assets = self.base / 'assets.json'
        self.assets.write_text(json.dumps({'format': 1, 'file_count': 3, 'files': {
            'products/kenhao/angle.jpg': {}, 'products/kenhao/side.jpg': {}, 'drive-abc.webp': {}}}))

    def run_report(self, root, **kw):
        return v.run(root, root / 'db/2026-12-08T181510-0c7bd94d/manifest.json',
                     self.base / f'out-{len(list(self.base.glob("out-*")))}',
                     asset_manifest=str(self.assets), history_path=str(self.history), **kw)

    def test_full_pass_reports_kenhao_detail_and_strips_tracking(self):
        root, _ = write_archive(self.base / 'archive', self.db)
        report = self.run_report(root)
        self.assertTrue(report['verdict'].startswith('PASS'), report['failures'])
        self.assertEqual(report['checks']['sqlite_integrity'], 'ok')
        self.assertTrue(all(c['match'] for c in report['counts'].values()))
        self.assertTrue(report['historical_summary']['kenhao_present'])
        self.assertTrue(report['historical_summary']['kenhao_published'])
        ken = report['kenhao']
        self.assertEqual(ken['status'], 'published')
        self.assertFalse(ken['soft_deleted'])
        self.assertEqual(ken['destinations']['worldwide']['destination'],
                         'https://www.amazon.com/dp/B0CRY1MG68')
        self.assertFalse(ken['destinations']['india']['present'])
        self.assertEqual(ken['images_missing'], [])
        # the affiliate tag must never appear anywhere in the artefacts
        text = (self.base / 'out-0' / 'report.json').read_text() + (self.base / 'out-0' / 'report.md').read_text()
        self.assertNotIn('alayainsider-20', text)
        # the purged dummy is recognised as a legitimate tombstone, not a loss
        summary = report['historical_summary']
        self.assertEqual(summary['absent_with_tombstone'], 1)
        self.assertEqual(summary['absent_without_tombstone'], [])

    def test_corrupt_part_fails_and_stops_before_restore(self):
        root, manifest = write_archive(self.base / 'archive', self.db)
        part = root / manifest['parts'][0]['name']
        data = bytearray(part.read_bytes()); data[0] ^= 0xFF; part.write_bytes(bytes(data))
        report = self.run_report(root)
        self.assertFalse(report['verdict'].startswith('PASS'))
        self.assertIn('part_hashes', report['checks'])
        self.assertEqual(report['checks']['part_hashes'], 'MISMATCH')
        self.assertNotIn('restore', report)  # never gunzips an unverified archive

    def test_missing_part_is_reported_not_ignored(self):
        root, manifest = write_archive(self.base / 'archive', self.db)
        (root / manifest['parts'][1]['name']).unlink()
        report = self.run_report(root)
        self.assertEqual([p['status'] for p in report['parts'] if 'status' in p], ['ok', 'missing'])

    def test_soft_deleted_kenhao_is_reported_without_invention(self):
        db = self.base / 'soft.db'
        build_db(db, kenhao_status='published', kenhao_deleted='2026-12-01T00:00:00Z')
        root, _ = write_archive(self.base / 'archive2', db)
        report = v.run(root, root / 'db/2026-12-08T181510-0c7bd94d/manifest.json', self.base / 'out-soft',
                       asset_manifest=str(self.assets), history_path=str(self.history))
        self.assertTrue(report['kenhao']['soft_deleted'])
        self.assertEqual(report['kenhao']['verdict'], 'present, soft-deleted')

    def test_manifest_validation_rejects_gaps_and_bad_names(self):
        good = {'format': 1, 'parts': [{'name': 'db/2026-12-08T181510-0c7bd94d/catalogue.db.gz.part-01',
                                        'bytes': 10, 'sha256': 'a' * 64}]}
        path = self.base / 'm.json'; path.write_text(json.dumps(good))
        self.assertEqual(v.load_manifest(path)['_prefix'], 'db/2026-12-08T181510-0c7bd94d')
        bad = {'format': 1, 'parts': [dict(good['parts'][0], name='db/x/catalogue.db.gz.part-01')]}
        path.write_text(json.dumps(bad))
        with self.assertRaises(v.Failure): v.load_manifest(path)
        skip = {'format': 1, 'parts': [dict(good['parts'][0], name='db/2026-12-08T181510-0c7bd94d/catalogue.db.gz.part-02')]}
        path.write_text(json.dumps(skip))
        with self.assertRaises(v.Failure): v.load_manifest(path)

    def test_output_inside_checkout_is_refused(self):
        root, _ = write_archive(self.base / 'archive3', self.db)
        with self.assertRaises(v.Failure):
            v.run(root, root / 'db/2026-12-08T181510-0c7bd94d/manifest.json', v.REPOSITORY / '.tmp' / 'out')

    def test_public_comparison_flags_published_but_not_public(self):
        root, _ = write_archive(self.base / 'archive4', self.db)
        observation = self.base / 'observation.json'
        observation.write_text(json.dumps({'captured_at': '2026-12-09', 'products': [{'slug': 'live-product'}]}))
        report = v.run(root, root / 'db/2026-12-08T181510-0c7bd94d/manifest.json', self.base / 'out-pub',
                       asset_manifest=str(self.assets), history_path=str(self.history),
                       observation=str(observation))
        comparison = report['public_comparison']
        self.assertFalse(comparison['agree'])
        self.assertIn(KENHAO, comparison['published_but_not_public'])


if __name__ == '__main__':
    unittest.main()
