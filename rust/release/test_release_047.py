import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import release_047 as release


class Candidate(unittest.TestCase):
    def test_build_paths(self):
        from python_paths import check, relocate
        settings = "build_time_vars = {'prefix': '/Users/example/.local/share/uv/python/cpython-3.11.15-macos-aarch64-none'}"
        with self.assertRaises(ValueError):
            check(settings)
        clean = relocate(settings)
        check(clean)
        self.assertEqual(relocate(clean), clean)
        self.assertIn('_sys.base_prefix', clean)

    def test_inventory(self):
        self.assertEqual(len(release.expected()), 7)
        self.assertEqual('v0.47.0', release.TAG)
        self.assertIn('TONFELD-' + release.TAG[1:] + '-mac.dmg', release.expected())

    def test_local_rejections(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in release.expected():
                (root/name).touch()
            with self.assertRaisesRegex(ValueError, 'asset set'):
                release.verify(root)
            manifest = root/'SHA256SUMS'
            manifest.touch()
            with self.assertRaisesRegex(ValueError, 'manifest'):
                release.verify(root)
            manifest.write_bytes(release.LOCK.read_bytes())
            with self.assertRaisesRegex(ValueError, 'TONFELD'):
                release.verify(root)

    def test_wrong_draft(self):
        data = dict(tag_name=release.TAG, draft=True, prerelease=False, target_commitish='other')
        with patch.object(release, 'gh', return_value=json.dumps(data)):
            with self.assertRaisesRegex(ValueError, 'Wrong target'):
                release.remote(1, 'main-sha', True)


if __name__ == '__main__':
    unittest.main()
