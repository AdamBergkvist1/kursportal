"""Tester för bygg/bok.py mot en påhittad testbok (tests/fixtur/bok/testbok.tex)."""
import os, shutil, sys, tempfile, unittest

HAR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HAR, '..', 'bygg'))
import bok  # noqa: E402

PDF = os.path.join(HAR, 'fixtur', 'bok', 'testbok.pdf')


class Bok(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.u = bok.las_bok(PDF)

    def test_kapitel_och_avsnitt_ur_innehallsforteckningen(self):
        k = self.u['kapitel']
        self.assertEqual([(x['nr'], x['titel']) for x in k], [('1', 'Vektorer'), ('2', 'System')], 'Lösningar och svar är inget kapitel')
        self.assertEqual([(a['nr'], a['titel']) for a in k[0]['avsnitt']], [('1.1', 'Vektorer i planet'), ('1.2', 'Skalärprodukt')], 'Uppgifter är inget avsnitt')
        self.assertEqual(k[0]['avsnitt'][0]['sidor'], [3, 3])
        self.assertEqual(k[0]['avsnitt'][1]['sidor'], [4, 4], 'avsnittet slutar där uppgifterna börjar')
        self.assertEqual(self.u['saknas'], [])

    def test_rutor_med_sida_och_position(self):
        r = {(x['typ'], x['nr']): x for x in self.u['rutor']}
        self.assertIn(('Definition', '1.1'), r)
        self.assertEqual(r[('Definition', '1.1')]['namn'], 'Vektor')
        self.assertEqual(r[('Sats', '1.2')]['sida'], 4)
        self.assertEqual(r[('Sats', '1.2')]['avsnitt'], '1.2')
        self.assertEqual(r[('Metod', '2.1')]['avsnitt'], '2.1')
        self.assertIn(('Exempel', '1.1.1'), r)
        for x in r.values():
            self.assertTrue(0 <= x['pos']['y'] < 1)

    def test_uppgifter_per_avsnitt_med_facit(self):
        u = self.u['uppgifter']
        self.assertEqual(sorted(u), ['1.1', '1.2', '1.3', '2.1'])
        self.assertEqual(u['1.2']['avsnitt'], '1.1')
        self.assertEqual(u['1.3']['avsnitt'], '1.2')
        self.assertIn('vinkeln', u['1.3']['text'])
        self.assertEqual(u['1.3']['facit']['sida'], 9)
        self.assertIn('π/4', u['1.3']['facit']['text'])
        self.assertLess(u['1.1']['pos']['y'], u['1.2']['pos']['y'])
        self.assertTrue(0.03 <= u['1.1']['pos']['h'] <= 0.34)

    def test_bokens_text_per_avsnitt_med_sidmarkering(self):
        self.assertIn('[s. 4]', self.u['kurstext']['1.2'])
        self.assertIn('Vinkel', self.u['kurstext']['1.2'])
        self.assertNotIn('Beräkna (1, 2)', self.u['kurstext']['1.2'], 'uppgifterna hör inte till avsnittets text')

    def test_sidbilder(self):
        d = tempfile.mkdtemp()
        try:
            b = bok.rendera(PDF, d, dpi=40, forsta=3, sista=4)
            self.assertEqual(b, {'3': 'sida-003.webp', '4': 'sida-004.webp'})
            self.assertTrue(os.path.getsize(os.path.join(d, 'sida-003.webp')) > 500)
        finally:
            shutil.rmtree(d)



class Utklipp(unittest.TestCase):
    def test_utklipp_av_en_uppgift(self):
        from PIL import Image
        u = bok.las_bok(PDF)['uppgifter']['1.3']
        d = tempfile.mkdtemp()
        try:
            p = bok.utklipp(PDF, u['sida'] - 1, u['pos']['y'], u['pos']['h'], os.path.join(d, 'u.png'), dpi=60)
            im = Image.open(p)
            self.assertLess(im.height, 0.5 * im.width * 1.5)
        finally:
            shutil.rmtree(d)


if __name__ == '__main__':
    unittest.main()
