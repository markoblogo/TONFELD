import json
import tempfile
import unittest
import zipfile
from pathlib import Path

import public048 as gate
import versions


class Distribution(unittest.TestCase):
    def test_identity(self):
        versions.check()
        version = (gate.HERE / 'VERSION').read_text().strip()
        self.assertTrue(version.startswith('0.48.'))
        self.assertTrue((gate.HERE.parents[1] / 'docs/releases' / f'v{version}.md').is_file())

    def probe(self, extra=b'ok', omit=None, build=None):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'runtime.zip'
            meta = {k: (gate.HERE / k.upper()).read_text().strip() for k in ('build', 'version')}
            if build:
                meta['build'] = build
            with zipfile.ZipFile(path, 'w') as z:
                z.writestr(gate.ROOT + 'build.json', json.dumps(meta))
                z.writestr(gate.ROOT + 'MCP/bridge', extra)
                for name in list(gate.NOTICES) + [g + '/LICENSE' for g in gate.GROUPS]:
                    if name != omit:
                        z.writestr(gate.ROOT + 'licenses/' + name, 'test')
            return list(gate.problems(path))

    def test_control(self):
        self.assertEqual(self.probe(), [])

    def test_rejections(self):
        self.assertIn('Wrong build', self.probe(build='626'))
        self.assertIn('Missing notice CPython.txt', self.probe(omit='CPython.txt'))
        self.assertIn('Missing notice group rust', self.probe(omit='rust/LICENSE'))
        self.assertTrue(self.probe(extra=b'/Users/example/Library/cache'))


if __name__ == '__main__':
    unittest.main()
