import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('assets', Path(__file__).resolve().parents[1] / 'scripts/export-assets.py')
a = importlib.util.module_from_spec(spec)
spec.loader.exec_module(a)

class AssetsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name)
        self.source = self.base / 'source'
        self.source.mkdir()
        (self.source / 'nested').mkdir()
        (self.source / 'nested' / 'photo.jpg').write_bytes(b'original image bytes')
        self.destination = self.base / 'backup'

    def test_export_verify_and_detect_tampering(self):
        manifest = a.export_assets(self.source, self.destination)
        self.assertEqual(manifest['file_count'], 1)
        self.assertEqual(a.verify(self.destination), 1)
        (self.destination / 'files/nested/photo.jpg').write_bytes(b'changed')
        with self.assertRaises(ValueError): a.verify(self.destination)

    def test_no_overwrite_and_no_inside_source(self):
        a.export_assets(self.source, self.destination)
        with self.assertRaises(FileExistsError): a.export_assets(self.source, self.destination)
        with self.assertRaises(ValueError): a.export_assets(self.source, self.source / 'copy')

    def test_no_symlinks(self):
        (self.source / 'link').symlink_to(self.source / 'nested')
        with self.assertRaises(ValueError): a.export_assets(self.source, self.destination)
        self.assertFalse((self.destination / 'manifest.json').exists())

    def test_no_destination_in_repository(self):
        with self.assertRaises(ValueError): a.export_assets(self.source, a.REPOSITORY / '.tmp' / 'asset-export')

if __name__ == '__main__': unittest.main()
