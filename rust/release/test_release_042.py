import json
import io
import zipfile
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import release_042 as release


class NativeMetadata(unittest.TestCase):
    def test_native_version_and_identity(self):
        import plistlib
        root = Path(__file__).parent
        version = (root/'VERSION').read_text().strip()
        self.assertRegex(version, r'^\d+\.\d+\.\d+$')
        for role in ('Browser', 'Sources'):
            with self.subTest(role=role):
                self.assertEqual(json.loads((root/'src'/role/'package.json').read_text())['version'], version)
        player = plistlib.loads((root/'player.plist').read_bytes())
        self.assertEqual(player['CFBundleIdentifier'], 'local.tonfeld.r6d.player')
        self.assertEqual(player['CFBundleDisplayName'], 'TONFELD PLAYER')


class Distribution(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        for name in release.expected():
            (self.root/name).touch()
        (self.root/'SHA256SUMS').write_bytes(release.LOCK.read_bytes())

    def test_missing_source(self):
        next(self.root.glob('*native-sources.zip')).unlink()
        with self.assertRaisesRegex(ValueError,'asset set'):
            release.verify(self.root)

    def test_substitute(self):
        with patch.object(release,'gh') as gh:
            with self.assertRaisesRegex(ValueError,'native-sources'):
                release.stage(self.root)
            gh.assert_not_called()

    def test_modified_manifest(self):
        (self.root/'SHA256SUMS').write_text('fake')
        with self.assertRaisesRegex(ValueError,'Checksum list'):
            release.verify(self.root)

    def test_symlink(self):
        p=next(self.root.glob('*.dmg'))
        p.unlink()
        p.symlink_to('SHA256SUMS')
        with self.assertRaisesRegex(ValueError,'Regular files'):
            release.verify(self.root)

    def test_wrong_remote(self):
        good=dict(tag_name=release.TAG,draft=True,prerelease=False,target_commitish='abc',assets=[])
        for change in (dict(tag_name='v0.41.7'),dict(draft=False),dict(target_commitish='def'),
                       dict(prerelease=True),dict(assets=[dict(name='../payload')])):
            with self.subTest(change=change),patch.object(release,'gh',return_value=json.dumps(good|change)) as gh:
                with self.assertRaises(ValueError):
                    release.remote(1,'abc',True)
                gh.assert_called_once()

    def test_manifest_omission(self):
        with zipfile.ZipFile(io.BytesIO(), 'w') as archive:
            archive.writestr('SHA256SUMS', '')
            archive.writestr('unlisted', 'data')
            with self.assertRaisesRegex(ValueError, 'Incomplete source manifest'):
                release.check_sources(archive, {})

    def test_draft_only(self):
        calls=[]
        def fake(*args):
            calls.append(args)
            return iter_results.__next__()
        iter_results=iter(['abc','[]','v0.41.7','', '17'])
        with patch.object(release,'gh',side_effect=fake),patch.object(release,'verify'), \
             patch.object(release.sp,'check_output',side_effect=['abc','']),patch.object(release,'remote') as checked:
            release.stage(self.root)
        self.assertIn('--draft',calls[3])
        self.assertNotIn('--clobber',calls[3])
        checked.assert_called_once_with('17','abc',True)


if __name__ == '__main__':
    unittest.main()
