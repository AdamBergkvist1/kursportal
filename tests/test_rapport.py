import json, os, sys, tempfile, unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'bygg'))
import bygg  # noqa: E402


class Version(unittest.TestCase):
    def med(self, manifest):
        with tempfile.TemporaryDirectory() as m:
            if manifest is not None:
                with open(os.path.join(m, 'manifest.json'), 'w', encoding='utf-8') as f:
                    f.write(manifest)
            with mock.patch.object(bygg, 'ROT', m):
                return bygg.version()

    def test_manifestet_i_motorn(self):
        self.assertEqual(self.med(json.dumps({'version': 'abc1234'})), 'abc1234')

    def test_utan_manifest_och_git(self):
        self.assertEqual(self.med(None), 'okänd')

    def test_konstig_version_blir_okand(self):
        for v in ('"</script>', "x'+alert(1)+'", '', None, 5):
            self.assertEqual(self.med(json.dumps({'version': v})), 'okänd')

    def test_ifylld_i_bada_sidorna(self):
        self.assertNotIn('@VERSION@', bygg.sida_html('K', 'null'))
        self.assertNotIn('{{RAPPORT_JS}}', bygg.sida_html('K', 'null'))


if __name__ == '__main__':
    unittest.main()
