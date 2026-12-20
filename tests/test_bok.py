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

    def test_ruta_overst_pa_sidan_hor_till_avsnittet_fore(self):
        """Kort karta-b1x/03: 2.1 slutar mitt på en sida, Sats 2.2 står överst på nästa och 2.2 börjar längre ner."""
        r = {(x['typ'], x['nr']): x for x in self.u['rutor']}
        self.assertEqual(r[('Sats', '2.2')]['sida'], r[('Definition', '2.3')]['sida'], 'samma sida')
        self.assertEqual(r[('Sats', '2.2')]['avsnitt'], '2.1', 'ovanför avsnittets början: avsnittet före')
        self.assertEqual(r[('Definition', '2.3')]['avsnitt'], '2.2', 'under avsnittets början: det nya avsnittet')
        self.assertEqual(r[('Definition', '1.1')]['avsnitt'], '1.1', 'kapitlets första avsnitt: aldrig förra kapitlet')

    def test_kurstext_vid_avsnittsgrans(self):
        t = self.u['kurstext']
        self.assertIn('Entydighet', t['2.1'], 'texten överst på sidan hör till avsnittet före')
        self.assertNotIn('Entydighet', t['2.2'])
        self.assertIn('Text om rang', t['2.2'])
        self.assertNotIn('Text om rang', t['2.1'])
        self.assertIn('[s. 8]', t['2.1'])

    def test_reservlage_utan_position_pa_sidan(self):
        """En delad bok (extra["bokmarken"], inga positioner): hela sidan hör till avsnittet som börjar där, som förut."""
        import pypdf
        r = pypdf.PdfReader(PDF)
        bm = [list(b) for b in bok._bokmarken(r)]
        u = bok.las_bok(PDF, extra={'bokmarken': bm})
        rutor = {(x['typ'], x['nr']): x for x in u['rutor']}
        self.assertEqual(rutor[('Sats', '2.2')]['avsnitt'], '2.2')
        self.assertEqual(rutor[('Definition', '2.3')]['avsnitt'], '2.2')
        self.assertIn('Entydighet', u['kurstext']['2.2'], 'texten följer sidan som förut')

    def test_delad_bok_med_toppar(self):
        """En delad bok med toppar ur uppstarten (pdfstruktur.js): samma avsnitt som en hel bok."""
        import pypdf
        r = pypdf.PdfReader(PDF)
        bm = [list(b) for b in bok._bokmarken(r)]
        tp = [[t, i, v] for (t, i), v in bok._toppar(r).items()]
        u = bok.las_bok(PDF, extra={'bokmarken': bm, 'toppar': tp})
        rutor = {(x['typ'], x['nr']): x for x in u['rutor']}
        self.assertEqual(rutor[('Sats', '2.2')]['avsnitt'], '2.1')
        self.assertEqual(rutor[('Definition', '2.3')]['avsnitt'], '2.2')
        av = {a['nr']: a for k in u['kapitel'] for a in k['avsnitt']}
        self.assertEqual(av['2.2']['pos'], {'y': 0.3045}, 'delad bok: avsnittets startposition som för en hel bok')

    def test_topp_syns_inte_i_utkastet(self):
        self.assertFalse(any('topp' in a or 'pdf' in a for k in self.u['kapitel'] for a in k['avsnitt']))

    def test_avsnittets_startposition_i_utkastet(self):
        """Kort karta-b1x/04: var på första sidan avsnittet börjar (pos.y), för bokvisningen. 2.2 börjar mitt på sidan."""
        av = {a['nr']: a for k in self.u['kapitel'] for a in k['avsnitt']}
        self.assertEqual(av['2.2']['pos'], {'y': 0.3045})
        self.assertTrue(all(0 <= a['pos']['y'] <= 1 for a in av.values()))

    def test_ingen_startposition_utan_top(self):
        """En delad bok utan toppar (bokmärken utan /Top): avsnitten saknar pos, som förut."""
        import pypdf
        bm = [list(b) for b in bok._bokmarken(pypdf.PdfReader(PDF))]
        u = bok.las_bok(PDF, extra={'bokmarken': bm})
        self.assertFalse(any('pos' in a for k in u['kapitel'] for a in k['avsnitt']))

    def test_flera_avsnitt_borjar_pa_samma_sida(self):
        a = lambda nr, p, t: {'nr': nr, 'pdf': p, 'topp': t}
        st = {'kapitel': [{'avsnitt': [a('1.1', [0, 4], None), a('1.2', [5, 5], 0.3), a('1.3', [5, 7], 0.6)]}]}
        self.assertEqual([bok._avsnitt_for(st, 5, y) for y in (0.1, 0.4, 0.7)], ['1.1', '1.2', '1.3'])
        self.assertEqual(bok._avsnitt_for(st, 5), '1.2', 'utan y: det första, som förut')
        self.assertEqual(bok._avsnitt_for(st, 6, 0.1), '1.3')
        st['kapitel'][0]['avsnitt'][1]['topp'] = st['kapitel'][0]['avsnitt'][2]['topp'] = None
        self.assertEqual(bok._avsnitt_for(st, 5, 0.7), '1.2', 'utan topp: det första, som förut')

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

    def test_sidbilder_skarpa_och_beskurna_i_sidled(self):
        # skarpt på en högupplöst skärm (LA1 körde 220 dpi beskuret); marginalerna i sidled tas bort,
        # lika för alla sidor, så att texten blir större. Höjden är kvar, så pos (y, h) gäller som förut.
        from PIL import Image
        d = tempfile.mkdtemp()
        try:
            b = bok.rendera(PDF, d, forsta=3, sista=4)
            ims = [Image.open(os.path.join(d, n)) for n in b.values()]
            import pypdf
            mb = pypdf.PdfReader(PDF).pages[2].mediabox
            hel_b, hel_h = float(mb.width) / 72 * 200, float(mb.height) / 72 * 200  # sidan i 200 dpi
            for im in ims:
                self.assertAlmostEqual(im.height, hel_h, delta=hel_h * 0.02)
                self.assertLess(im.width, hel_b * 0.9, 'marginalerna i sidled är borta')
            self.assertEqual(len({im.width for im in ims}), 1, 'samma beskärning på alla sidor')
        finally:
            shutil.rmtree(d)

    def test_beskarning_sparar_innehallet(self):
        from PIL import Image, ImageDraw
        a = Image.new('RGB', (1000, 1400), 'white'); ImageDraw.Draw(a).rectangle((200, 300, 700, 320), fill='black')
        c = Image.new('RGB', (1000, 1400), 'white'); ImageDraw.Draw(c).rectangle((150, 900, 760, 920), fill='black')
        v, h = bok.sidled([a, c])
        self.assertLessEqual(v, 150); self.assertGreaterEqual(h, 760)
        self.assertGreater(v, 100); self.assertLess(h, 820)
        tom = Image.new('RGB', (1000, 1400), 'white')
        self.assertEqual(bok.sidled([tom]), (0, 1000), 'tom sida: ingen beskärning')


class Numrerade(unittest.TestCase):
    def rad(self, y, t):
        return {'text': t, 'y': y, 'nedre': y + 0.015}

    def test_sista_uppgiften_gar_till_sidans_slut_och_fortsatter(self):
        # LA2 1.4: en lång uppgift kapades vid en tredjedel av sidan; 1.10: facit fortsatte på nästa sida
        sidor = [[self.rad(0.05, 'Avsnitt 1.1'), self.rad(0.1, '1.1) Kort.'), self.rad(0.2, '1.2) Lång uppgift'),
                  self.rad(0.6, 'D ='), self.rad(0.85, 'E =')],
                 [self.rad(0.05, 'och fortsättningen'), self.rad(0.12, 'slut.'), self.rad(0.2, '1.3) Nästa.')],
                 [self.rad(0.1, '1.4) Sist.')]]
        u = bok._numrerade(sidor, [0, 1, 2], {0: 1, 1: 2, 2: 3})
        self.assertGreater(u['1.2']['pos']['y'] + u['1.2']['pos']['h'], 0.86, 'ingen gräns vid en tredjedel av sidan')
        self.assertAlmostEqual(u['1.2']['fortsatter'], 0.2 - 0.01, places=3)
        self.assertIsNone(u['1.1']['fortsatter'])
        self.assertIsNone(u['1.3']['fortsatter'], 'nästa sida börjar med en ny uppgift')
        self.assertIsNone(u['1.4']['fortsatter'], 'sista sidan')


class Utklipp(unittest.TestCase):
    def test_utklipp_fortsatter_pa_nasta_sida(self):
        from PIL import Image
        d = tempfile.mkdtemp()
        try:
            en = bok.utklipp(PDF, 2, 0.8, 0.15, os.path.join(d, 'a.png'), dpi=60)
            tva = bok.utklipp(PDF, 2, 0.8, 0.15, os.path.join(d, 'b.png'), dpi=60, fortsattning=0.3)
            import pypdf
            sidh = float(pypdf.PdfReader(PDF).pages[3].mediabox.height) / 72 * 60
            self.assertGreater(Image.open(tva).height, Image.open(en).height + 0.28 * sidh)
        finally:
            shutil.rmtree(d)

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
