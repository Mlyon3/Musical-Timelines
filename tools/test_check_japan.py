"""Offline tests for both Apple lookup steps."""
import io
import json
import runpy
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import check_japan as jp


class JapanChecks(unittest.TestCase):
    def test_lookup_rules(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ['tools', 'site']:
                shutil.copytree(jp.ROOT / name, root / name)
            verified = root / 'tools/japan_verified.json'
            with patch.object(jp, 'ROOT', root), patch.object(jp, 'VERIFIED', verified):
                self.exercise_catalog(root)

    def exercise_catalog(self, root):
        def merge():
            with patch.object(sys, 'argv', ['merge', '--refresh']), patch('urllib.request.urlopen') as lookup:
                lookup.side_effect = lambda *a, **kw: io.BytesIO(b'{"results":[]}')
                runpy.run_path(str(root / 'tools/add_symphonies.py'))
                return lookup.call_count

        def check(*flags):
            with patch.object(sys, 'argv', ['check', *flags]):
                return jp.main()

        path = root / 'tools/symphonies.json'
        rows = json.loads(path.read_text())
        row = next(r for r in rows if not r.get('retired'))
        row['story'] = 'Updated wording'
        path.write_text(json.dumps(rows))
        with patch.object(jp, 'playable_in') as apple:
            self.assertEqual(merge(), 0)
            self.assertEqual(check('--record'), 0)
            apple.assert_not_called()
            apple.side_effect = lambda country, ids: set(ids)
            self.assertEqual(check('--force'), 0)
            apple.assert_called_once()
            row['replaces'], row['appleId'] = row['appleId'], 123
            path.write_text(json.dumps(rows))
            self.assertEqual(merge(), 2)
            apple.side_effect = lambda country, ids: set(ids) - {123}
            self.assertEqual(check('--record'), 1)
            self.assertFalse(jp.verified(jp.inventory()))
            apple.side_effect = lambda country, ids: set(ids)
            self.assertEqual(check('--record'), 0)
            self.assertTrue(jp.verified(jp.inventory()))
            self.assertEqual(merge(), 0)


if __name__ == '__main__':
    unittest.main()
