"""Tester för bygg/tentapos.py: var tentauppgifterna står, ur PDF:ens textlager (FORBATTRINGAR 9)."""
import os, shutil, sys, tempfile, unittest

HAR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HAR, '..', 'bygg'))
import tentapos  # noqa: E402

A4 = (595, 842)


def pdf(path, sidor):
    """sidor = [[(x, y_uppifrån, text), …], …]"""
    from reportlab.pdfgen import canvas
    c = canvas.Canvas(path, pagesize=A4)
    for rader in sidor:
        for x, y, t in rader:
            c.drawString(x, A4[1] - y, t)
        c.showPage()
    c.save()
    return path


class Tentapos(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def p(self, namn, sidor):
        return pdf(os.path.join(self.tmp, namn), sidor)

    def nara(self, a, b, tol=0.02):
        self.assertAlmostEqual(a, b, delta=tol)

    def test_vanlig_tenta(self):
        f = self.p('t.pdf', [[(60, 100, 'Tentamen i linjar algebra 2026-01-12'),
                              (60, 300, '1. Berakna skalarprodukten av (1,2) och (3,4).'),
                              (60, 360, '2. Los systemet med totalmatrisen.'),
                              (80, 380, '1 1 | 3'), (80, 395, '1 -1 | 1'),
                              (60, 450, '3. Bestam inversen.'),
                              (60, 520, '4. Berakna det A.'),
                              (290, 800, '1')]])
        p = tentapos.positioner(f)
        self.assertEqual(sorted(p), ['1', '2', '3', '4'])
        self.assertEqual(p['1']['sida'], 1)
        # börjar strax ovanför numret och slutar före nästa uppgift
        for nr, y in [('1', 300), ('2', 360), ('3', 450), ('4', 520)]:
            self.assertLess(p[nr]['pos']['y'], y / 842)
            self.nara(p[nr]['pos']['y'], y / 842, 0.03)
        for a, b in [('1', '2'), ('2', '3'), ('3', '4')]:
            self.assertLessEqual(p[a]['pos']['y'] + p[a]['pos']['h'], p[b]['pos']['y'] + 0.0001, 'överlappar ' + b)
        # matrisraden "1 1 | 3" räknas inte som uppgift 1
        self.assertGreater(p['2']['pos']['h'], 50 / 842)
        # sista uppgiften slutar vid sista textraden, inte vid sidnumret
        self.assertLess(p['4']['pos']['y'] + p['4']['pos']['h'], 700 / 842)

    def test_matris_ovanfor_numret_hor_till_uppgiften(self):
        # en matris i raden står centrerad: översta raden börjar ovanför uppgiftsnumret
        f = self.p('t.pdf', [[(60, 300, '1. Berakna (1,2).'), (60, 318, '(2,1,0).'),
                              (350, 343, '1 1 3'), (60, 352, '2. Los systemet.'), (350, 361, '1 -1 1'),
                              (60, 420, '3. Sista.'),
                              (290, 705, '1')]])
        p = tentapos.positioner(f)
        self.assertLessEqual(p['2']['pos']['y'], 333 / 842, 'matrisens översta rad ska med')
        self.assertLessEqual(p['1']['pos']['y'] + p['1']['pos']['h'], p['2']['pos']['y'] + 0.0001)
        self.assertGreater(p['1']['pos']['y'] + p['1']['pos']['h'], 320 / 842, 'uppgift 1:s sista rad ska med')
        # marginalen ovanför går inte upp i raden ovanför (uppgift 1:s sista rad)
        rad_nedre = (318 + 3) / 842
        self.assertGreaterEqual(p['2']['pos']['y'], rad_nedre - 0.004)
        # sidnumret längre ner hör inte till sista uppgiften
        self.assertLess(p['3']['pos']['y'] + p['3']['pos']['h'], 500 / 842)

    def test_poang_till_hoger_hor_till_raden(self):
        # "(5p)" längst till höger på uppgift 1:s rad får inte dra upp början på uppgift 2
        f = self.p('t.pdf', [[(60, 300, '1. Bestam a.'), (480, 300, '(5p)'),
                              (60, 322, '2. Bestam b.'), (480, 322, '(5p)'), (60, 400, 'slut')]])
        p = tentapos.positioner(f)
        self.assertGreater(p['2']['pos']['y'], 305 / 842)
        self.assertGreater(p['1']['pos']['h'], 0.02)

    def test_marginalen_gar_inte_upp_i_raden_ovanfor(self):
        f = self.p('t.pdf', [[(60, 300, '1. Berakna (1,2).'), (60, 318, 'Svar: 3 och 0'),
                              (350, 330, '1 1 3'), (60, 339, '2. Los systemet.'), (350, 348, '0 -2 -2'),
                              (60, 420, '3. Sista.')]])
        svar = [r for r in tentapos._rader(f)[0] if r['text'].startswith('Svar')][0]
        p = tentapos.positioner(f)
        self.assertGreaterEqual(p['2']['pos']['y'], svar['nedre'] - 0.0001)  # avrundat till fyra decimaler
        self.assertLessEqual(p['2']['pos']['y'], 330 / 842 - 0.005, 'matrisens översta rad ska fortfarande med')
        self.assertGreaterEqual(p['1']['pos']['y'] + p['1']['pos']['h'], svar['nedre'] - 0.0001, 'Svar-raden hör till uppgift 1')

    def test_losningsfil_med_kopia_av_tentan(self):
        # LA2 23-08-15: lösningsfilen börjar med tentan (1., 2., …) och lösningarna kommer sedan
        # under "Lösning till problem N." Lösningarnas positioner ska ha lösningarna, inte kopian.
        f = self.p('l.pdf', [[(60, 200, '1. Lat V vara vektorrummet.'), (60, 300, '2. Lat U vara delrummet.')],
                             [(60, 100, 'Losningar till provet'), (60, 160, 'Lösning till problem 1.'), (60, 180, 'Delrum: bevis.'),
                              (60, 400, 'Lösning till problem 2. Vi anvander koordinater.'), (60, 430, 'och sa vidare.')]])
        p = tentapos.positioner(f, 'losning')
        self.assertEqual([p['1']['sida'], p['2']['sida']], [2, 2])
        self.nara(p['1']['pos']['y'], 160 / 842, 0.03)
        self.nara(p['2']['pos']['y'], 400 / 842, 0.03)
        # för uppgifterna i samma fil gäller kopian (rubrikerna är inte uppgifter)
        self.assertEqual(tentapos.positioner(f)['1']['sida'], 1)

    def test_losningsrubrik_med_isarplockat_o(self):
        import unicodedata
        self.assertEqual(tentapos._nummer(unicodedata.normalize('NFC', unicodedata.normalize('NFD', 'Lösning till problem 3.')), 'losning'), 3)
        self.assertTrue(tentapos._ar_losningsrubrik('Lösning till uppgift 12'))

    def test_losningsfil_utan_rubriker_tar_den_sista_foljden(self):
        f = self.p('l.pdf', [[(60, 200, '1. Lat V vara.'), (60, 300, '2. Lat U vara.')],
                             [(60, 160, '1. Vi visar att V.'), (60, 400, '2. Koordinater ger.')]])
        p = tentapos.positioner(f, 'losning')
        self.assertEqual([p['1']['sida'], p['2']['sida']], [2, 2])

    def test_uppgift_med_ord(self):
        f = self.p('t.pdf', [[(60, 200, 'Uppgift 1 (5p) Bestam a.'), (60, 400, 'Uppgift 2 (5p) Bestam b.')]])
        self.assertEqual(sorted(tentapos.positioner(f)), ['1', '2'])

    def test_problem_och_parentes(self):
        f = self.p('t.pdf', [[(60, 200, '1) Bestam a.'), (60, 400, '2) Bestam b.')]])
        self.assertEqual(sorted(tentapos.positioner(f)), ['1', '2'])

    def test_flera_sidor(self):
        f = self.p('t.pdf', [[(60, 200, '1. A.'), (60, 500, '2. B.')], [(60, 150, '3. C.'), (60, 450, '4. D.')]])
        p = tentapos.positioner(f)
        self.assertEqual([p[n]['sida'] for n in '1234'], [1, 1, 2, 2])
        self.nara(p['3']['pos']['y'], 150 / 842, 0.03)

    def test_tal_mitt_i_raden_och_indragna_raknas_inte(self):
        f = self.p('t.pdf', [[(60, 200, '1. Visa att 2. ar ett tal.'),
                              (140, 260, '3. delsteg i en lista'),
                              (60, 330, '2. Nasta uppgift.'),
                              (60, 430, '3. Sista.')]])
        p = tentapos.positioner(f)
        self.nara(p['3']['pos']['y'], 430 / 842, 0.03)

    def test_tvasprakig_tenta_tar_den_svenska(self):
        f = self.p('t.pdf', [[(60, 150, 'Tentamen / Exam'),
                              (60, 300, '1. Bestam determinanten av A.'),
                              (60, 340, '2. Los ekvationen och berakna x.'),
                              (60, 450, 'In English:'),
                              (60, 500, '1. Determine the determinant of A.'),
                              (60, 540, '2. Solve the equation and compute x.')]])
        p = tentapos.positioner(f)
        self.nara(p['1']['pos']['y'], 300 / 842, 0.03)
        self.nara(p['2']['pos']['y'], 340 / 842, 0.03)
        self.assertLess(p['2']['pos']['y'] + p['2']['pos']['h'], 450 / 842, 'rubriken för den engelska delen hör inte till uppgift 2')

    def test_tvasprakig_engelska_forst(self):
        f = self.p('t.pdf', [[(60, 300, '1. Determine the determinant of A.'),
                              (60, 340, '2. Solve the equation and compute x.'),
                              (60, 500, '1. Bestam determinanten av A.'),
                              (60, 540, '2. Los ekvationen och berakna x.')]])
        p = tentapos.positioner(f)
        self.nara(p['1']['pos']['y'], 500 / 842, 0.03)

    def test_utan_textlager_ger_inget(self):
        from PIL import Image
        f = os.path.join(self.tmp, 's.pdf')
        Image.new('RGB', (600, 800), 'white').save(f)
        self.assertEqual(tentapos.positioner(f), {})

    def test_bild_ger_inget(self):
        from PIL import Image
        f = os.path.join(self.tmp, 's.png')
        Image.new('RGB', (600, 800), 'white').save(f)
        self.assertEqual(tentapos.positioner(f), {})

    def test_osaker_ger_inget(self):
        # bara en uppgift hittad, eller nummer som inte börjar på 1: hellre AI:ns uppskattning än en gissning
        self.assertEqual(tentapos.positioner(self.p('a.pdf', [[(60, 200, '1. Ensam.')]])), {})
        self.assertEqual(tentapos.positioner(self.p('b.pdf', [[(60, 200, '3. A.'), (60, 400, '4. B.')]])), {})


if __name__ == '__main__':
    unittest.main()
