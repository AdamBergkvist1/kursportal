"""Tester för bygg/bygg.py: sidan byggs, bilderna följer med och valfria filer får saknas."""
import json, os, shutil, sys, tempfile, unittest

HAR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HAR, '..', 'bygg'))
import bygg  # noqa: E402

FIXTUR = os.path.join(HAR, 'fixtur', 'kurs')


class Bygg(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.kurs = os.path.join(self.tmp, 'kurs')
        shutil.copytree(FIXTUR, self.kurs)
        self.ut = os.path.join(self.tmp, 'dist')

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def test_hela_fixturen(self):
        p = bygg.bygg(self.kurs, self.ut)
        html = open(p, encoding='utf-8').read()
        for x in ['TITEL', 'KATEX_CSS', 'DATA', 'KATEX_JS', 'MATTE_JS', 'FIGUR3D_JS', 'LOGIK_JS', 'APP_JS']:
            self.assertNotIn('{{%s}}' % x, html)
        self.assertTrue(html.startswith('<meta charset="utf-8">'), 'å, ä och ö rätt även som lokal fil')
        self.assertTrue(os.path.isfile(os.path.join(self.ut, 'sidor', 'sida-005.png')))
        self.assertTrue(os.path.isfile(os.path.join(self.ut, 'tentor', '26-01-15-1.png')), 'tentans bild följer med')
        self.assertTrue(os.path.isfile(os.path.join(self.ut, 'tentor', '26-01-15-1-l.png')))

    def test_kursdata_kan_inte_bryta_skriptet(self):
        # <!--<script> i kursdatan svalde resten av sidans skript (granskningen 2026-12-24)
        html = bygg.sida_html('T', json.dumps({'namn': '<!--<script></script>'}))
        data = html.split('id="kursdata"', 1)[1].split('>', 1)[1].split('</script>', 1)[0]
        self.assertNotIn('<', data)
        self.assertEqual(json.loads(data)['namn'], '<!--<script></script>')

    def test_saknad_bild_stoppar_bygget(self):
        os.remove(os.path.join(self.kurs, 'tentor', '26-01-15-1.png'))
        with self.assertRaises(SystemExit) as e:
            bygg.bygg(self.kurs, self.ut)
        self.assertIn('26-01-15-1.png', str(e.exception))

    def test_bara_de_tre_krav_filerna(self):
        for n in ['tentor', 'karna', 'karta', 'videor', 'kurstext']:
            os.remove(os.path.join(self.kurs, n + '.json'))
        p = bygg.bygg(self.kurs, self.ut)
        self.assertTrue(os.path.isfile(p))


if __name__ == '__main__':
    unittest.main()
