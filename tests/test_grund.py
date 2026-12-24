"""Tester för bygg/grund.py: förbered -> (låtsade AI-resultat) -> sammanställ -> giltig kursmapp -> portal."""
import json, os, re, shutil, sys, tempfile, unittest

HAR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HAR, '..', 'bygg'))
import grund, bygg, bilder  # noqa: E402

BOK = os.path.join(HAR, 'fixtur', 'bok', 'testbok.pdf')


def nytt(d):
    """Tentakärnan-data med det nya namnet metoder (pluggvy 02); testernas fixturer har gamla namnet operationer."""
    return json.loads(json.dumps(d).replace('"operationer"', '"metoder"'))


def pdf(path, rader):
    from reportlab.pdfgen import canvas
    c = canvas.Canvas(path)
    y = 780
    for r in rader:
        c.drawString(60, y, r); y -= 24
    c.save()


class Grund(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        in_ = os.path.join(cls.tmp, 'in'); os.makedirs(os.path.join(in_, 'filer'))
        shutil.copyfile(BOK, os.path.join(in_, 'filer', 'bok1.pdf'))
        pdf(os.path.join(in_, 'filer', 't1.pdf'), ['Tenta 2025-01-10', '1. Berakna (1,2)+(3,4).'])
        pdf(os.path.join(in_, 'filer', 't1l.pdf'), ['Losning 2025-01-10', '1. (4,6)'])
        pdf(os.path.join(in_, 'filer', 't2.pdf'), ['Tenta 2024-06-01', '1. Rita en vektor.'])
        # en inskannad (handskriven) lösning: bara en bild, inget textlager
        from PIL import Image, ImageDraw
        im = Image.new('RGB', (600, 800), 'white'); ImageDraw.Draw(im).line((50, 100, 500, 140), fill='black', width=4)
        im.save(os.path.join(in_, 'filer', 't2l.pdf'))
        pdf(os.path.join(in_, 'filer', 'a1.pdf'), ['Arbetsblad 1', '1. Berakna en vinkel.'])
        post = {'namn': 'Testkurs', 'kod': 'T1', 'tentadatum': '2027-01-12', 'installningar': {'figur': 'platta', 'ledtrad': True, 'plan': True},
                'text': {'info': 'Tentan ger 40 poäng.'},
                'filer': {'bok': [{'id': 'bok1', 'namn': 'testbok.pdf'}],
                          'tentor': [{'id': 't1', 'namn': '2025-01-10.pdf'}, {'id': 't1l', 'namn': '2025-01-10losn.pdf'}, {'id': 't2', 'namn': '2024-06-01.pdf', 'provtenta': True}, {'id': 't2l', 'namn': '2024-06-01 lösning.pdf'}],
                          'lektioner': [{'id': 'a1', 'namn': 'arbetsblad_1.pdf'}]}}
        with open(os.path.join(in_, 'kurspost.json'), 'w') as f:
            json.dump(post, f)
        cls.arbete = os.path.join(cls.tmp, 'arbete')
        cls.u = grund.forbered(in_, cls.arbete, 'https://claude.ai/artifact/MinaKurserTest1')

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp)

    def test_avsnitt_som_objekt_blir_nummer(self):
        # LA2 2026-11-06: tentaskrivaren skrev avsnitten som objekt, vilket stoppade sammanställningen
        self.assertEqual(grund.avsnittsnummer([{'nr': '3.5', 'titel': 'Egenvärden'}, '1.2', {'avsnitt': '2.1'}, 4.1, None, {'titel': 'x'}]),
                         ['3.5', '1.2', '2.1', '4.1'])
        self.assertEqual(grund.avsnittsnummer('3.5'), ['3.5'])
        self.assertEqual(grund.avsnittsnummer(None), [])

    def test_kurskod_bara_om_den_star_i_texten(self):
        # LA2 2026-11-07: tentaskrivaren satte 1MA024 på tentor där ingen kod står (kopierat ur exemplet)
        self.assertEqual(grund.kurskod('1MA024', 'TENTAMEN1MA024LINJÄRALGEBRAII'), '1MA024')
        self.assertEqual(grund.kurskod('1ma 024', 'TENTAMEN1MA024'), '1ma 024', 'mellanslag och gemener spelar ingen roll')
        self.assertIsNone(grund.kurskod('1MA024', 'TENTAMENLINJÄRALGEBRAII'), 'koden står inte på tentan')
        self.assertEqual(grund.kurskod('1MA024', None), '1MA024', 'utan textlager går det inte att kontrollera: AI:ns läsning står kvar')
        self.assertIsNone(grund.kurskod(None, 'TENTAMEN1MA024'))

    def test_positioner_ur_textlagret_gar_fore_ai(self):
        t = {'positioner': {'uppgift': {'1': {'sida': 1, 'pos': {'y': 0.3, 'h': 0.1}}, '2': {'sida': 2, 'pos': {'y': 0.1, 'h': 0.2}}},
                            'losning': {'1': {'sida': 1, 'pos': {'y': 0.5, 'h': 0.1}}}}}
        ai = [{'nr': '1', 'orig': {'sida': 1, 'pos': {'y': 0.25, 'h': 0.3}}, 'losning_orig': None},
              {'nr': '2a', 'orig': None, 'losning_orig': {'sida': 1, 'pos': {'y': 0.7, 'h': 0.1}}},
              {'nr': 3, 'orig': {'sida': 1, 'pos': {'y': 0.8, 'h': 0.1}}}]
        ut = grund.anvand_positioner(ai, t)
        self.assertEqual(ut[0]['orig'], {'sida': 1, 'pos': {'y': 0.3, 'h': 0.1}})
        self.assertEqual(ut[0]['losning_orig'], {'sida': 1, 'pos': {'y': 0.5, 'h': 0.1}})
        self.assertEqual(ut[1]['orig'], {'sida': 2, 'pos': {'y': 0.1, 'h': 0.2}}, '"2a" hör till uppgift 2')
        self.assertEqual(ut[1]['losning_orig'], {'sida': 1, 'pos': {'y': 0.7, 'h': 0.1}}, 'saknas i textlagret: AI:ns gäller')
        self.assertEqual(ut[2]['orig'], {'sida': 1, 'pos': {'y': 0.8, 'h': 0.1}})
        self.assertEqual(grund.anvand_positioner(ai, {})[0]['orig'], ai[0]['orig'], 'utan positioner: oförändrat')

    def test_forbered_ger_uppdrag_och_bilder(self):
        u = self.u
        self.assertEqual(u['kurs']['namn'], 'Testkurs')
        self.assertEqual(u['kurs']['tentadatum'], '2027-01-12')
        self.assertEqual(u['kurs']['minakurser'], 'https://claude.ai/artifact/MinaKurserTest1')
        self.assertEqual(len(u['bok']['sidbilder']), u['bok']['sidor'])
        self.assertEqual([g['kapitel'] for g in u['uppgiftsgrupper']], ['1', '2'])
        x = u['uppgiftsgrupper'][0]['uppgifter'][2]
        self.assertEqual((x['nr'], x['avsnitt']), ('1.3', '1.2'))
        self.assertTrue(os.path.exists(x['bild']) and os.path.exists(x['facitbild']))
        t = {t['nyckel']: t for t in u['tentor']}
        self.assertEqual(len(t['2025-01-10']['uppgiftssidor']), 1)
        self.assertEqual(len(t['2025-01-10']['losningssidor']), 1)
        self.assertEqual(len(t['2024-06-01']['losningssidor']), 1)
        self.assertTrue(t['2025-01-10']['losning_textlager'], 'maskinskriven lösning har text')
        self.assertFalse(t['2024-06-01']['losning_textlager'], 'inskannad lösning: inget textlager (handskriven eller bild)')
        # positioner ur textlagret: tentan har bara en uppgift, så de är osäkra och lämnas tomma
        self.assertEqual(t['2025-01-10']['positioner'], {'uppgift': {}, 'losning': {}})
        self.assertEqual(t['2024-06-01']['positioner']['losning'], {}, 'inskannad lösning har inga positioner')
        self.assertTrue(t['2024-06-01']['provtenta'])
        self.assertEqual((u['blad'][0]['samling'], u['blad'][0]['prefix']), ('Arbetsblad 1', 'A1.'))
        self.assertEqual((t['2025-01-10']['id'], t['2024-06-01']['id']), ('25-01-10', '24-06-01'), 'fasta id:n ur filnamnen')

    def test_trasiga_filer_och_samma_datum(self):
        in_ = os.path.join(self.tmp, 'in-trasig'); os.makedirs(os.path.join(in_, 'filer'))
        for n in ('a', 'b'):
            pdf(os.path.join(in_, 'filer', n + '.pdf'), ['Tenta', '1. Berakna.'])
        open(os.path.join(in_, 'filer', 'tom.pdf'), 'w').close()
        with open(os.path.join(in_, 'filer', 'skrap.pdf'), 'w') as f:
            f.write('inte en pdf')
        post = {'namn': 'T', 'filer': {'tentor': [{'id': 'a', 'namn': '2024-01-05.pdf'}, {'id': 'b', 'namn': 'tenta 2024-01-05 B.pdf'},
                                                  {'id': 'tom', 'namn': '2023-01-05.pdf'}], 'lektioner': [{'id': 'skrap', 'namn': 'blad_1.pdf'}]}}
        with open(os.path.join(in_, 'kurspost.json'), 'w') as f:
            json.dump(post, f)
        u = grund.forbered(in_, os.path.join(self.tmp, 'arbete-trasig'))
        self.assertEqual([t['id'] for t in u['tentor']], ['24-01-05', '24-01-05-2'], 'två tentor samma datum skriver inte över varandra')
        self.assertEqual((u['trasiga'], u['blad']), (['2023-01-05.pdf', 'blad_1.pdf'], []))

    def test_filens_id_far_inte_peka_ut_ur_mappen(self):
        in_ = os.path.join(self.tmp, 'in')
        self.assertTrue(grund._fil(in_, {'id': 't1', 'namn': 'x.PDF'}).endswith('t1.pdf'))
        self.assertTrue(grund._fil(in_, {'id': 't1', 'namn': 'Tenta 1.2 om vektorer'}).endswith('t1.pdf'), 'punkt i namnet är ingen ändelse')
        for fid in ('../kurspost', '', 'a/b', None):
            with self.assertRaises(ValueError):
                grund._fil(in_, {'id': fid, 'namn': 'x.json'})

    def test_indata_kontrolleras_innan_kommandon(self):
        l = 'https://claude.ai/artifact/abc'
        ok = {'kurs': 'kurs-1', 'sida': l, 'motor': l, 'del': 'grund', 'kapitel': ['2'], 'modell_skriv': 'sonnet', 'videor': False}
        self.assertIsNone(grund.indata_fel(ok, {'trigger': 'trig_01A'}))
        self.assertIsNone(grund.indata_fel(dict(ok, kapitel=None, avsnitt=['2.3'], metod='text_bild', modell_skriv=None)))
        for falt, v in [('kurs', 'a b'), ('kurs', None), ('kapitel', ['2; ls']), ('kapitel', '2'), ('avsnitt', ['$(ls)']), ('metod', 'bild x'), ('sida', l + '?a'), ('del', 'x')]:
            self.assertEqual(grund.indata_fel(dict(ok, **{falt: v})), falt)
        self.assertEqual(grund.indata_fel(ok, {'trigger': 'x y'}), 'trigger')

    def test_trasigt_resultat_sager_vilken_fil(self):
        p = os.path.join(self.tmp, 'avbruten.json')
        with open(p, 'w') as f:
            f.write('{"a": [1,')
        with self.assertRaises(SystemExit) as e:
            grund._las(p)
        self.assertIn('avbruten.json', str(e.exception))

    def test_sammanstall_utan_ai_resultat_ger_giltig_kurs(self):
        km = os.path.join(self.tmp, 'kurs0')
        self.assertEqual(grund.sammanstall(self.arbete, km), [])
        u = json.load(open(os.path.join(km, 'uppgifter.json')))
        self.assertEqual(sorted(u), ['1.1', '1.2', '1.3', '2.1'])
        self.assertTrue(all(x['inlast'] is False for x in u.values()), 'grundportalen: inga uppgifter inlästa än')
        st = json.load(open(os.path.join(km, 'struktur.json')))
        av = {a['nr']: a for k in st['kapitel'] for a in k['avsnitt']}
        self.assertEqual(av['2.2'].get('pos'), {'y': 0.3045}, 'avsnittets startposition följer med till kursdatan (kort karta-b1x/04)')
        t = json.load(open(os.path.join(km, 'tentor.json')))
        self.assertEqual([x['id'] for x in t['tentor']], ['25-01-10', '24-06-01'], 'olästa tentor finns med, i filordning')
        self.assertTrue(all(x['inlast'] is False and x['uppgifter'] == [] for x in t['tentor']))
        org = t['tentor'][0]['original']
        self.assertEqual((len(org['uppgift']), len(org['losning'])), (1, 1))
        self.assertTrue(all(os.path.exists(os.path.join(km, p)) and p.endswith('.webp') for p in org['uppgift'] + org['losning']))
        self.assertEqual(t['provtentor'], ['24-06-01'])
        ut = bygg.bygg(km, os.path.join(self.tmp, 'dist0'))
        self.assertTrue(os.path.exists(os.path.join(os.path.dirname(ut), org['uppgift'][0])), 'tentans original följer med portalen')

    def test_sammanstall_med_ai_resultat_och_bygg(self):
        arbete = os.path.join(self.tmp, 'arbete-med-ai')
        shutil.copytree(self.arbete, arbete)
        # uppdraget pekar på den ursprungliga mappen; resultaten läggs där uppdraget säger
        upp = json.load(open(os.path.join(arbete, 'uppdrag.json')))
        upp = json.loads(json.dumps(upp).replace(self.arbete, arbete))
        json.dump(upp, open(os.path.join(arbete, 'uppdrag.json'), 'w'))
        r = os.path.join(arbete, 'resultat')
        json.dump({'1.3': {'text': 'Bestäm vinkeln mellan $(1,0)$ och $(1,1)$.', 'svar': '$\\frac{\\pi}{4}$', 'facit_typ': 'svar', 'facit_text': '$\\frac{\\pi}{4}$'}},
                  open(os.path.join(r, 'uppgifter-kap1.json'), 'w'))
        json.dump({'id': 'AI-hittade-pa-eget-id', 'datum': '2025-01-10', 'kurs': 'T1', 'i_kursen': True, 'uppgifter': [
            {'nr': '1', 'poang': 5, 'text': 'Beräkna $(1,2)+(3,4)$.', 'losning': '$(4,6)$', 'svar': '$(4,6)$', 'avsnitt': ['1.1', '9.9'], 'typ': 'Vektoraddition', 'bild': None,
             'kontroll': {'auto': True, 'granskad': '2026-11-03'}}]}, open(os.path.join(r, 'tenta-2025-01-10.json'), 'w'))
        json.dump({'samling': 'Arbetsblad 1', 'uppgifter': {'1': {'avsnitt': '1.2', 'text': 'Beräkna en vinkel.', 'svar': '$\\pi/3$', 'losning': 'Använd Sats 1.2.'}}},
                  open(os.path.join(r, 'blad-arbetsblad_1.json'), 'w'))
        json.dump({'extra': ['2.1'], 'examination': {'uppgifter': 8, 'poang_per_uppgift': 5, 'granser': {'3': 18, '4': 25, '5': 32}, 'kalla': {'egen': True}}},
                  open(os.path.join(r, 'avgransning.json'), 'w'))
        km = os.path.join(self.tmp, 'kurs1')
        self.assertEqual(grund.sammanstall(arbete, km), [])
        u = json.load(open(os.path.join(km, 'uppgifter.json')))
        self.assertEqual(u['1.3']['text'], 'Bestäm vinkeln mellan $(1,0)$ och $(1,1)$.')
        self.assertEqual(u['A1.1']['samling'], 'Arbetsblad 1')
        self.assertTrue(u['1.3']['inlast']); self.assertFalse(u['1.1']['inlast']); self.assertTrue(u['A1.1']['inlast'])
        t = json.load(open(os.path.join(km, 'tentor.json')))
        self.assertEqual(t['tentor'][0]['uppgifter'][0]['avsnitt'], ['1.1'], 'okända avsnitt tas bort')
        self.assertEqual(t['tentor'][0]['id'], '25-01-10', 'id:t ur filnamnet gäller, inte AI:ns')
        self.assertIsNone(t['tentor'][0]['kurs'], 'en kurskod som inte står på tentan tas bort')
        self.assertIsNone(t['tentor'][0]['i_kursen'], 'i_kursen vilar inte på en gissad kod')
        self.assertTrue(t['tentor'][0]['inlast']); self.assertTrue(t['tentor'][0]['original']['uppgift'])
        self.assertFalse(t['tentor'][1]['inlast'])
        # Tentakärnan (resultat/karna.json) följer med genom sammanställningen: bara kopplingar och avsnitt som
        # finns blir kvar, och tentauppgifterna får sina metoder ur kopplingarna
        karna = {'grupper': [{'rubrik': 'Vektorer', 'operationer': ['M1', 'M2']}], 'regler': [], 'operationer': [
            {'id': 'M1', 'namn': 'Addera vektorer', 'avsnitt': ['1.1', '9.9'], 'nar': 'n', 'givet': 'g', 'sokt': 's',
             'tentor': [{'tenta': '25-01-10', 'nr': '1'}, {'tenta': '25-01-10', 'nr': '7'}, {'tenta': '99-01-01', 'nr': '1'}], 'kontroll': {'auto': True, 'granskad': '2026-11-11'}},
            {'id': 'M2', 'namn': 'Rita', 'avsnitt': ['1.1'], 'nar': 'n', 'givet': 'g', 'sokt': 's', 'tentor': [{'tenta': '24-06-01', 'nr': '1'}], 'kontroll': {'auto': True, 'granskad': '2026-11-11'}}]}
        json.dump(karna, open(os.path.join(r, 'karna.json'), 'w'))
        self.assertEqual(grund.sammanstall(arbete, km), [])
        ka = json.load(open(os.path.join(km, 'karna.json')))
        self.assertEqual(ka['metoder'][0]['tentor'], [{'tenta': '25-01-10', 'nr': '1'}], 'kopplingar till uppgifter som inte finns tas bort')
        self.assertEqual(ka['metoder'][0]['avsnitt'], ['1.1'])
        self.assertEqual(ka['metoder'][1]['tentor'], [], 'tentan 24-06-01 är inte inläst än')
        tk = json.load(open(os.path.join(km, 'tentor.json')))
        self.assertEqual(tk['tentor'][0]['uppgifter'][0]['metoder'], ['M1'])
        self.assertNotIn('operationer', tk['tentor'][0]['uppgifter'][0])
        ids = grund.innehall(arbete, km, os.path.join(self.tmp, 'innehall-karna'))
        self.assertIn('karna', ids)
        dk = json.load(open(os.path.join(self.tmp, 'innehall-karna', 'karna.json')))
        self.assertEqual((dk['typ'], [o['id'] for o in dk['karna']['metoder']]), ('karna', ['M1', 'M2']))
        os.remove(os.path.join(r, 'karna.json'))
        # en skriven tenta räknas som inläst utan granskning (BESLUT 2026-11-07; före: inte inläst förrän granskad)
        json.dump({'datum': '2024-06-01', 'uppgifter': [{'nr': '1', 'text': 'Rita en vektor.', 'avsnitt': ['1.1'], 'kontroll': {'auto': True, 'granskad': None}}]},
                  open(os.path.join(r, 'tenta-2024-06-01.json'), 'w'))
        self.assertEqual(grund.sammanstall(arbete, km), [])
        t2 = json.load(open(os.path.join(km, 'tentor.json')))['tentor'][1]
        self.assertEqual((t2['id'], t2['inlast'], [x['text'] for x in t2['uppgifter']]), ('24-06-01', True, ['Rita en vektor.']))
        os.remove(os.path.join(r, 'tenta-2024-06-01.json')); grund.sammanstall(arbete, km)
        # påfyllning: ett dokument per färdig del och ett statusdokument
        ut = os.path.join(self.tmp, 'innehall')
        docs = grund.innehall(arbete, km, ut)
        self.assertEqual(sorted(docs), ['status', 'tenta-25-01-10', 'uppgifter-blad-arbetsblad_1', 'uppgifter-kap1'])
        d = json.load(open(os.path.join(ut, 'uppgifter-kap1.json')))
        self.assertEqual((d['typ'], sorted(d['uppgifter'])), ('uppgifter', ['1.3']), 'bara det som är inläst')
        self.assertEqual(json.load(open(os.path.join(ut, 'tenta-25-01-10.json')))['tenta']['id'], '25-01-10')
        self.assertEqual(json.load(open(os.path.join(ut, 'status.json'))), {'klar': False, 'kapitel': [1, 2], 'tentor': [1, 2], 'blad': [1, 1], 'kapitel_lista': [{'nr': '1', 'klar': True}, {'nr': '2', 'klar': False}]})
        # bildernas namn bär innehållets fingeravtryck: en ny bild med samma sida får ett nytt namn och
        # laddas upp på nytt, i stället för att den gamla adressen återanvänds (LA2 2026-11-06)
        import re as _re
        st0 = json.load(open(os.path.join(km, 'struktur.json')))
        self.assertTrue(all(_re.match(r'^sidor/sida-\d{3}-[0-9a-f]{8}\.webp$', v) for v in st0['sidbilder'].values()), st0['sidbilder'])
        org0 = [p for t_ in json.load(open(os.path.join(km, 'tentor.json')))['tentor'] for p in t_['original']['uppgift']]
        self.assertTrue(all(_re.match(r'^tentor/[^/]+/u-\d+-[0-9a-f]{8}\.webp$', p) for p in org0), org0)
        # bilderna: lokala sökvägar listas, laddas upp och skrivs om till fillagrets adresser
        st = json.load(open(os.path.join(km, 'struktur.json')))
        lok = bilder.lokala(km)
        self.assertIn(st['sidbilder']['1'], lok); self.assertIn(t['tentor'][1]['original']['uppgift'][0], lok)
        karta = {p: '/_blob/%032x' % i for i, p in enumerate(lok)}
        self.assertEqual(bilder.att_ladda_upp(km, {lok[0]: karta[lok[0]]}), lok[1:])
        bilder.skriv_om(km, karta)
        self.assertEqual(bilder.lokala(km), [])
        for p in ('../hemlig.png', 'bilder/../../x.png', '..\\x.png', '/etc/passwd', 'https://x.se/a.png'):
            self.assertFalse(bilder._lokal(p), p)
        self.assertEqual(json.load(open(os.path.join(km, 'tentor.json')))['tentor'][1]['original']['uppgift'][0], karta[t['tentor'][1]['original']['uppgift'][0]])
        self.assertEqual(grund.validera.validera(km), [])
        self.assertTrue([a for k in st['kapitel'] for a in k['avsnitt'] if a['nr'] == '2.1'][0]['extra'])
        self.assertTrue(all(p.startswith('/_blob/') for p in json.load(open(os.path.join(km, 'struktur.json')))['sidbilder'].values()))
        self.assertEqual(json.load(open(os.path.join(km, 'kurs.json')))['examination']['granser']['5'], 32)
        ut = bygg.bygg(km, os.path.join(self.tmp, 'dist'))
        self.assertTrue(os.path.getsize(ut) > 100000)


class Typsnitt(unittest.TestCase):
    """Säkerhet, L1: sidorna hämtar inga typsnitt utifrån."""

    def test_inbakade_i_bada_sidorna(self):
        import bygg_uppstart
        with tempfile.TemporaryDirectory() as d:
            for p in (bygg.bygg(os.path.join(HAR, 'fixtur', 'kurs'), os.path.join(d, 'p')), bygg_uppstart.bygg(os.path.join(d, 'u'))):
                with open(p, encoding='utf-8') as f:
                    s = f.read()
                self.assertNotRegex(s, r'fonts\.(googleapis|gstatic)|\{\{[A-Z_]+\}\}')
                for namn in ('Source Serif 4', 'Public Sans', 'IBM Plex Mono'):
                    self.assertIn('@font-face{font-family:"%s"' % namn, s)


if __name__ == '__main__':
    unittest.main()


class DeladBok(unittest.TestCase):
    """En stor bok delas i webbläsaren och tappar då bokmärken och sidetiketter. Uppstarten läser dem
    före delningen (uppstart/pdfstruktur.js) och lägger dem på första delen; bygget använder dem."""

    def test_bok_i_delar_far_sin_struktur(self):
        import pypdf
        tmp = tempfile.mkdtemp()
        try:
            in_ = os.path.join(tmp, 'in'); os.makedirs(os.path.join(in_, 'filer'))
            r = pypdf.PdfReader(BOK)
            bm = grund.B._bokmarken(r); sn = grund.B._sidnummer(r)
            mitt = len(r.pages) // 2
            for namn, sidor in [('d1', range(0, mitt)), ('d2', range(mitt, len(r.pages)))]:
                w = pypdf.PdfWriter()
                for i in sidor:
                    w.add_page(r.pages[i])
                with open(os.path.join(in_, 'filer', namn + '.pdf'), 'wb') as f:
                    w.write(f)
            post = {'namn': 'Delad', 'filer': {'bok': [
                {'id': 'd1', 'namn': 'bok.pdf', 'delAv': 'x', 'bokmarken': bm, 'sidnummer': sn},
                {'id': 'd2', 'namn': 'bok.pdf', 'delAv': 'x'}]}}
            json.dump(post, open(os.path.join(in_, 'kurspost.json'), 'w'))
            u = grund.forbered(in_, os.path.join(tmp, 'arbete'))
            self.assertEqual(u['bok']['saknas'], [])
            self.assertEqual([g['kapitel'] for g in u['uppgiftsgrupper']], ['1', '2'])
            self.assertEqual(len(u['bok']['avsnitt']), 4)  # testboken har 2.2 sedan kort karta-b1x/03
            # med toppar (pdfstruktur.js sedan 2026-12-13) följer de med till bygget
            post['filer']['bok'][0]['toppar'] = [[t, i, v] for (t, i), v in grund.B._toppar(r).items()]
            json.dump(post, open(os.path.join(in_, 'kurspost.json'), 'w'))
            from unittest import mock
            sett = []
            with mock.patch.object(grund.B, 'las_bok', side_effect=lambda pdf, extra=None, _f=grund.B.las_bok: sett.append(extra) or _f(pdf, extra)):
                grund.forbered(in_, os.path.join(tmp, 'arbete3'))
            self.assertTrue(sett and sett[0].get('toppar'), 'toppar skickas till bok.py')
            post['filer']['bok'][0].pop('toppar')
            # utan strukturen: samma delar ger ingen struktur (det är felet som rättas)
            post['filer']['bok'][0].pop('bokmarken'); post['filer']['bok'][0].pop('sidnummer')
            json.dump(post, open(os.path.join(in_, 'kurspost.json'), 'w'))
            self.assertTrue(grund.forbered(in_, os.path.join(tmp, 'arbete2'))['bok']['saknas'])
        finally:
            shutil.rmtree(tmp)


class Fyll(unittest.TestCase):
    """grund.py fyll: sammanställ + bilder + påfyllning + mellanresultat i ett steg, med färdiga
    skrivningar för ArtifactData batch (bara det som är nytt eller ändrat)."""

    def test_fyll_ger_batchar_med_bara_det_nya(self):
        tmp = tempfile.mkdtemp()
        try:
            arb = os.path.join(tmp, 'arbete')
            g = Grund; Grund.setUpClass.__func__(g)  # samma förberedda testkurs
            shutil.copytree(g.arbete, arb)
            upp = json.loads(open(os.path.join(arb, 'uppdrag.json')).read().replace(g.arbete, arb))
            json.dump(upp, open(os.path.join(arb, 'uppdrag.json'), 'w'))
            km, ut = os.path.join(tmp, 'kurs'), os.path.join(tmp, 'ut')
            karta = os.path.join(arb, 'bilder.json')
            r1 = grund.fyll(arb, km, ut, karta)
            self.assertEqual(r1['fel'], 0)
            self.assertGreater(r1['utan_adress'], 0, 'inga bilder uppladdade än')
            p1 = json.load(open(os.path.join(ut, 'portal-batch.json')))
            self.assertEqual([w['doc_id'] for w in p1], ['status'], 'bara status innan något är skrivet')
            self.assertTrue(all(w['op'] == 'set' and 'if_version' not in w for w in p1), 'nya dokument skapas utan version')
            # ett kapitel blir klart, bilderna får adresser
            json.dump({'1.3': {'text': 'Vinkel.', 'svar': '$\\\\pi/4$', 'facit_typ': 'svar', 'facit_text': '$\\\\pi/4$'}}, open(os.path.join(arb, 'resultat', 'uppgifter-kap1.json'), 'w'))
            json.dump({p: '/_blob/%032x' % i for i, p in enumerate(grund.bilder.lokala(km))}, open(karta, 'w'))
            r2 = grund.fyll(arb, km, ut, karta, versioner={'innehall/status': 3})
            self.assertEqual((r2['fel'], r2['utan_adress']), (0, 0))
            p2 = {w['doc_id']: w for w in json.load(open(os.path.join(ut, 'portal-batch.json')))}
            self.assertEqual(sorted(p2), ['status', 'uppgifter-kap1'])
            self.assertEqual(p2['status']['if_version'], 3)
            self.assertEqual(json.load(open(p2['uppgifter-kap1']['file_path']))['typ'], 'uppgifter')
            m2 = {w['doc_id']: w for w in json.load(open(os.path.join(ut, 'minakurser-batch.json')))}
            self.assertIn('uppgifter-kap1', m2); self.assertIn('bilder', m2)
            self.assertEqual(m2['bilder']['collection'], 'bygg/<kurs>/resultat')
            self.assertEqual(json.load(open(m2['uppgifter-kap1']['file_path']))['data']['1.3']['text'], 'Vinkel.')
            # inget nytt: inget att skicka
            r3 = grund.fyll(arb, km, ut, karta, versioner={'innehall/status': 4, 'innehall/uppgifter-kap1': 1, 'resultat/uppgifter-kap1': 1, 'resultat/bilder': 1})
            self.assertEqual((r3['portal'], r3['minakurser']), (0, 0))
        finally:
            shutil.rmtree(tmp)


class Varningar(unittest.TestCase):
    """Kort 6.7/05 (BESLUT 2026-12-02): varningar som objekt med steg, och Adams val av tentadatum i portalen."""
    DATUM = {'text': 'Schemat anger 15 januari, Mina kurser 13 februari.', 'steg': 'schema', 'amne': 'tentadatum',
             'tentadatum': {'schemat': '2027-01-15', 'minakurser': '2027-02-13'}}

    def test_text_blir_objekt_dubbletter_och_okanda_steg_bort(self):
        v = grund.varningar_ut(['Inga gamla tentor.'], ['Inga gamla tentor.', {'text': 'A', 'steg': 'bok', 'amne': 'x'},
                               {'text': 'B', 'steg': 'info'}, {'text': 'B', 'steg': 'info'}, '', None], {})
        self.assertEqual(v, [{'text': 'Inga gamla tentor.'}, {'text': 'A', 'amne': 'x'}, {'text': 'B', 'steg': 'info'}])

    def test_valt_tentadatum_tar_bort_datumvarningen(self):
        val = {'tentadatum': {'datum': '2027-01-15', 'valt': '2026-12-02T10:00:00Z'}}
        self.assertEqual(grund.varningar_ut([], [self.DATUM, {'text': 'B', 'steg': 'info'}], val), [{'text': 'B', 'steg': 'info'}])
        self.assertEqual(len(grund.varningar_ut([], [self.DATUM], {})), 1, 'utan val ligger den kvar')

    def test_sammanstall_och_fyll_med_valet(self):
        tmp = tempfile.mkdtemp()
        try:
            arb = os.path.join(tmp, 'arbete')
            g = Grund; Grund.setUpClass.__func__(g)
            shutil.copytree(g.arbete, arb)
            upp = json.loads(open(os.path.join(arb, 'uppdrag.json')).read().replace(g.arbete, arb))
            json.dump(upp, open(os.path.join(arb, 'uppdrag.json'), 'w'))
            json.dump({'tentadatum': '2027-01-15', 'varningar': [self.DATUM, {'text': 'Inga poänggränser.', 'steg': 'info', 'amne': 'tentans upplägg'}]},
                      open(upp['resultat']['avgransning'], 'w'))
            km, ut = os.path.join(tmp, 'kurs'), os.path.join(tmp, 'ut')
            self.assertEqual(grund.sammanstall(arb, km), [])
            k = json.load(open(os.path.join(km, 'kurs.json')))
            self.assertEqual(len(k['varningar']), 2, 'utan val: båda varningarna')
            # Adam väljer 13 februari i portalen; körningen sparar portal/val som portalval.json
            json.dump({'tentadatum': {'datum': '2027-02-13', 'valt': '2026-12-02T10:00:00Z'}}, open(os.path.join(arb, 'portalval.json'), 'w'))
            self.assertEqual(grund.sammanstall(arb, km), [])
            k = json.load(open(os.path.join(km, 'kurs.json')))
            self.assertEqual(k['tentadatum'], '2027-02-13', 'valet vinner över schemat')
            self.assertEqual([v['amne'] for v in k['varningar']], ['tentans upplägg'])
            r = grund.fyll(arb, km, ut, os.path.join(arb, 'bilder.json'), kurs_id='kurs-ab1')
            mk = json.load(open(os.path.join(ut, 'minakurser-batch.json')))
            self.assertIn({'op': 'update', 'collection': 'kurser', 'doc_id': 'kurs-ab1', 'data': {'tentadatum': '2027-02-13'}}, mk)
            grund.fyll(arb, km, ut, os.path.join(arb, 'bilder.json'), kurs_id='kurs-ab1')
            mk2 = json.load(open(os.path.join(ut, 'minakurser-batch.json')))
            self.assertFalse([w for w in mk2 if w.get('collection') == 'kurser'], 'datumet skickas en gång')
        finally:
            shutil.rmtree(tmp)


class Grupper(unittest.TestCase):
    """grund.py grupper: underagenternas uppdrag (samlat), färdiga filer så att huvudkörningen inte läser uppdrag.json."""

    def arbete(self):
        g = Grund; Grund.setUpClass.__func__(g)
        tmp = tempfile.mkdtemp(); self.addCleanup(shutil.rmtree, tmp)
        arb = os.path.join(tmp, 'arbete'); shutil.copytree(g.arbete, arb)
        upp = json.loads(open(os.path.join(arb, 'uppdrag.json')).read().replace(g.arbete, arb))
        json.dump(upp, open(os.path.join(arb, 'uppdrag.json'), 'w'))
        return arb, upp

    def test_grupper_samlat(self):
        arb, upp = self.arbete()
        gr = grund.grupper(arb, 'bild', kapitel=['1', '2'])
        self.assertEqual([x['avsnitt'] for x in gr], ['bokuppgifter', 'tentauppgifter', 'arbetsblad', 'karta', 'karta'], 'en bokgrupp, en tentaskrivare, ett blad-uppdrag, en karta per kapitel')
        bok = json.load(open(gr[0]['fil']))
        self.assertEqual([k['kapitel'] for k in bok['uppgiftsgrupper']], ['1', '2'])
        self.assertNotIn('text_ra', json.dumps(bok), 'metoden bild: PDF:ens text skickas inte med')
        self.assertIn('avsnitt', bok, 'avsnittslistan följer med för tentor och blad')
        self.assertIn('text_ra', json.dumps(json.load(open(grund.grupper(arb, 'text_bild', kapitel=['1'])[0]['fil']))))
        tentor = json.load(open(gr[1]['fil']))['tentor']
        self.assertEqual(len(tentor), 2)
        self.assertTrue(all('losningssidor' not in t for t in tentor), 'första omgången: bara uppgifterna, inga lösningar')
        # det som redan har resultat hoppas över
        open(upp['uppgiftsgrupper'][0]['resultat'], 'w').write('{}')
        open(upp['uppgiftsgrupper'][1]['resultat'], 'w').write('{}')
        self.assertEqual([x['avsnitt'] for x in grund.grupper(arb, 'bild', kapitel=['1', '2'])], ['tentauppgifter', 'arbetsblad', 'karta', 'karta'], 'kartorna är egna resultat')

    def test_ett_kapitel_i_taget(self):
        # BESLUT 2026-11-06: utan angivet kapitel byggs nästa kapitel som inte är byggt
        arb, upp = self.arbete()
        gr = grund.grupper(arb, 'bild')
        self.assertEqual(json.load(open(gr[0]['fil']))['kapitel'], ['1'])
        self.assertEqual([k['kapitel'] for k in json.load(open(gr[0]['fil']))['uppgiftsgrupper']], ['1'])
        self.assertIn('tentauppgifter', [x['avsnitt'] for x in gr], 'tentornas uppgifter görs direkt, för överblicken')
        open(upp['uppgiftsgrupper'][0]['resultat'], 'w').write('{}')
        gr2 = grund.grupper(arb, 'bild')
        self.assertEqual([k['kapitel'] for k in json.load(open(gr2[0]['fil']))['uppgiftsgrupper']], ['2'])

    def test_tentornas_losningar_per_kapitel(self):
        arb, upp = self.arbete()
        # första omgången klar (ogranskad räcker, BESLUT 2026-11-07): uppgift 1 på båda tentorna hör till kapitel 1
        for t in upp['tentor']:
            json.dump({'id': t['id'], 'datum': t['datum'], 'uppgifter': [{'nr': '1', 'poang': 5, 'text': 'Beräkna.', 'avsnitt': ['1.2'], 'typ': 'Skalärprodukt',
                       'kontroll': {'auto': True, 'granskad': None}}]}, open(t['resultat'], 'w'))
        self.assertNotIn('tentasvar', [x['avsnitt'] for x in grund.grupper(arb, 'bild', kapitel=['2'])], 'inga tentauppgifter i kapitel 2')
        gr = grund.grupper(arb, 'bild', kapitel=['1'])
        e = [x for x in gr if x['avsnitt'] == 'tentasvar']
        self.assertEqual(len(e), 1)
        d = {t['id']: t for t in json.load(open(e[0]['fil']))['tentor']}
        self.assertEqual(sorted(d), sorted(t['id'] for t in upp['tentor']))
        for t in d.values():
            self.assertEqual(t['uppgifter'], ['1'])
            self.assertTrue(t['resultat'].endswith('-los-kap1.json'))
        hand = [t for t in d.values() if t['losning_textlager'] is False]
        self.assertEqual(len(hand), 1, 'den inskannade lösningen: bara svaret ska plockas ut')
        # lösningarna sätts ihop direkt, utan granskning (BESLUT 2026-11-07)
        for t in d.values():
            json.dump({'1': {'svar': '$11$', 'losning': None if t['losning_textlager'] is False else 'Räkna $1\\cdot 3 + 2\\cdot 4$.',
                             'kontroll': {'auto': True, 'granskad': None}}}, open(t['resultat'], 'w'))
        km = os.path.join(os.path.dirname(arb), 'kurs')
        self.assertEqual(grund.sammanstall(arb, km), [])
        u = {x['id']: x['uppgifter'][0] for x in json.load(open(os.path.join(km, 'tentor.json')))['tentor']}
        self.assertTrue(all(x['svar'] == '$11$' for x in u.values()))
        self.assertEqual(sorted(x['losning'] is None for x in u.values()), [False, True], 'handskrivet: inget avskrivet, bara bilden')
        self.assertEqual([x['avsnitt'] for x in grund.grupper(arb, 'bild', kapitel=['1']) if x['avsnitt'] == 'tentasvar'], [], 'klart: görs inte om')

    def test_skrivna_tentor_granskas_inte(self):
        # BESLUT 2026-11-07: ingen granskare (C) för tentor; skrivna tentor skrivs inte om,
        # och E behövs inte där svaret redan finns (äldre bygge som skrev av allt på en gång)
        arb, upp = self.arbete()
        for t in upp['tentor']:
            json.dump({'id': t['id'], 'uppgifter': [{'nr': '1', 'text': 'Beräkna.', 'avsnitt': ['1.2'], 'svar': '$11$', 'losning': 'Räkna.',
                       'kontroll': {'auto': True, 'granskad': None}}]}, open(t['resultat'], 'w'))
        self.assertEqual([x['avsnitt'] for x in grund.grupper(arb, 'bild', kapitel=['1']) if x['avsnitt'] in 'BCE'], [])
        # en avskriven lösning utan textlager (handskriven eller inskannad) visas inte som text, bara som bild
        km = os.path.join(os.path.dirname(arb), 'kurs')
        self.assertEqual(grund.sammanstall(arb, km), [])
        u = {x['id']: x['uppgifter'][0] for x in json.load(open(os.path.join(km, 'tentor.json')))['tentor']}
        lag = {t['id']: t['losning_textlager'] for t in upp['tentor']}
        for tid, x in u.items():
            self.assertEqual(x['svar'], '$11$')
            self.assertEqual(x['losning'] is None, lag[tid] is False)

    def test_bladens_kapitel(self):
        avs = [{'nr': '1.1', 'titel': 'Vektorer i planet'}, {'nr': '1.2', 'titel': 'Skalärprodukt'}, {'nr': '2.1', 'titel': 'Gausselimination'}, {'nr': '2.2', 'titel': 'Lösningsmängder'}]
        self.assertEqual(grund.bladkapitel('Arbetsblad. Avsnitt 2.1 och 2.2: Gausselimination av systemet.', avs), '2')
        self.assertEqual(grund.bladkapitel('Beräkna skalärprodukten. Se 1.2.', avs), '1')
        self.assertIsNone(grund.bladkapitel('', avs))
        self.assertIsNone(grund.bladkapitel('Allmänna frågor utan koppling.', avs))


class VideorInnehall(unittest.TestCase):
    """innehall: videoförslagen (resultat/videor-kap<N>.json) blir dokumentet videor-kap<N> med typ videor."""

    def test_videor_kap_blir_dokument(self):
        tmp = tempfile.mkdtemp()
        try:
            arbete, km, ut = [os.path.join(tmp, x) for x in ('arbete', 'kurs', 'ut')]
            os.makedirs(os.path.join(arbete, 'resultat')); os.makedirs(km)
            with open(os.path.join(arbete, 'uppdrag.json'), 'w') as f:
                json.dump({'uppgiftsgrupper': [], 'blad': [], 'tentor': []}, f)
            self.assertNotIn('videor-kap3', grund.innehall(arbete, km, ut))
            innehall = {'kapitel': '3', 'sokt': '2026-11-25T10:00:00Z', 'videor': [{'id': 'abcdefghijk'}], 'tomma': ['3.5']}
            with open(os.path.join(arbete, 'resultat', 'videor-kap3.json'), 'w') as f:
                json.dump(innehall, f)
            self.assertIn('videor-kap3', grund.innehall(arbete, km, ut))
            self.assertEqual(json.load(open(os.path.join(ut, 'videor-kap3.json'))), dict(innehall, typ='videor'))
        finally:
            shutil.rmtree(tmp)


class Koppling(unittest.TestCase):
    """grund.py koppling: portalens koppling till byggkörningen (installning/bygg) och tillåtelsen mcp
    jämförs med hur de ska vara. Bara det som saknas eller är fel skrivs (kort portalens-koppling/01)."""

    MK = 'https://claude.ai/artifact/minakurser'
    MOTOR = 'https://claude.ai/artifact/motor'
    MCP = {'servers': [{'server': 'Claude Code Remote', 'tools': ['fire_trigger']}]}

    def bygg(self, data=None, version=None):
        return grund.koppling_bygg(data, version, 'trig_ny', self.MK, 'kurs-1', self.MOTOR)

    def test_ny_portal_far_hela_kopplingen_utan_version(self):
        w = self.bygg()
        self.assertEqual(w['op'], 'set')
        self.assertEqual((w['collection'], w['doc_id']), ('installning', 'bygg'))
        self.assertNotIn('if_version', w, 'ett nytt dokument skapas utan version')
        self.assertEqual(w['data'], {'trigger': 'trig_ny', 'sida': self.MK, 'kurs': 'kurs-1', 'motor': self.MOTOR, 'modell': 'sonnet'})

    def test_riktig_koppling_skrivs_inte_igen(self):
        # som LA2 i dag
        nu = {'trigger': 'trig_ny', 'sida': self.MK, 'kurs': 'kurs-1', 'motor': self.MOTOR, 'modell': 'sonnet'}
        self.assertIsNone(self.bygg(nu, 4))

    def test_gammal_trigger_rattas_med_version_och_resten_behalls(self):
        nu = {'trigger': 'trig_gammal', 'sida': self.MK, 'kurs': 'kurs-1', 'motor': self.MOTOR, 'modell': 'opus', 'extra': 1}
        w = self.bygg(nu, 4)
        self.assertEqual(w['if_version'], 4, 'en skrivning utan version nekas när dokumentet finns')
        self.assertEqual(w['data']['trigger'], 'trig_ny')
        self.assertEqual(w['data']['modell'], 'opus', 'ett valt skrivmodellval ändras inte')
        self.assertEqual(w['data']['extra'], 1, 'okända fält behålls')

    def test_ofullstandig_koppling_fylls_i(self):
        # som Mina kurser i dag: utan kurs
        w = self.bygg({'trigger': 'trig_ny', 'sida': self.MK, 'motor': self.MOTOR}, 2)
        self.assertEqual(w['data']['kurs'], 'kurs-1')
        self.assertEqual(w['if_version'], 2)

    def test_saknat_varde_skriver_ingenting(self):
        for fel in [('', self.MK, 'kurs-1', self.MOTOR), ('trig', None, 'kurs-1', self.MOTOR), ('trig', self.MK, ' ', self.MOTOR), ('trig', self.MK, 'kurs-1', '')]:
            with self.assertRaises(ValueError):
                grund.koppling_bygg(None, None, *fel)

    def test_deklaration_utan_mcp_far_den_och_behaller_resten(self):
        # som provkursen i dag
        ny = grund.deklaration_med_mcp({'assets': {}, 'db': {}, 'sample': {}})
        self.assertEqual(ny, {'assets': {}, 'db': {'rules': grund.DB_REGLER}, 'sample': {}, 'mcp': self.MCP})

    def test_deklaration_med_mcp_andras_inte(self):
        self.assertIsNone(grund.deklaration_med_mcp({'assets': {}, 'db': {'rules': grund.DB_REGLER}, 'desktop': {}, 'mcp': self.MCP, 'sample': {}}))

    def test_databasen_far_regler_bara_nar_de_saknas(self):
        # säkerhet 2026-12-22: bara ägaren läser och skriver, även om sidan delas
        ny = grund.deklaration_med_mcp({'db': {}, 'mcp': self.MCP})
        self.assertEqual(ny, {'db': {'rules': [{'path': '', 'read': 'owner', 'write': 'owner'}]}, 'mcp': self.MCP})
        egna = {'db': {'rules': [{'path': 'innehall', 'read': 'view', 'write': 'admin'}]}, 'mcp': self.MCP}
        self.assertIsNone(grund.deklaration_med_mcp(egna), 'egna regler behålls')

    def test_mcp_med_andra_servrar_och_verktyg_behalls(self):
        nu = {'db': {}, 'mcp': {'servers': [{'server': 'Annan', 'tools': ['x']}, {'server': 'Claude Code Remote', 'tools': ['list_triggers']}]}}
        ny = grund.deklaration_med_mcp(nu)
        self.assertEqual(ny['mcp']['servers'], [{'server': 'Annan', 'tools': ['x']}, {'server': 'Claude Code Remote', 'tools': ['list_triggers', 'fire_trigger']}])
        self.assertEqual(nu['mcp']['servers'][1]['tools'], ['list_triggers'], 'indata ändras inte')

    def test_kommandot_skriver_batch_och_deklaration(self):
        import subprocess
        tmp = tempfile.mkdtemp()
        try:
            nu = os.path.join(tmp, 'nu.json')
            skript = os.path.join(HAR, '..', 'bygg', 'grund.py')

            def kor(d):
                json.dump(d, open(nu, 'w'))
                p = subprocess.run([sys.executable, skript, 'koppling', tmp, nu, 'trig_ny', self.MK, 'kurs-1', self.MOTOR], capture_output=True, text=True)
                self.assertEqual(p.returncode, 0, p.stderr)
                return json.loads(p.stdout.strip().splitlines()[-1])

            # provkursen i dag: inget dokument, deklaration utan mcp
            r = kor({'data': None, 'version': None, 'capabilities': {'db': {}, 'sample': {}, 'assets': {}}})
            self.assertEqual(r, {'bygg': 'skrivs', 'deklaration': 'skrivs', 'batch': 1})
            b = json.load(open(os.path.join(tmp, 'koppling-batch.json')))
            self.assertEqual(len(b), 1)
            self.assertEqual(json.load(open(b[0]['file_path']))['trigger'], 'trig_ny')
            self.assertNotIn('data', b[0], 'samma form som de andra batcharna: file_path')
            self.assertIn('mcp', json.load(open(os.path.join(tmp, 'deklaration.json'))))
            # allt rätt, inget att skicka och ingen gammal deklarationsfil kvar
            r = kor({'data': {'trigger': 'trig_ny', 'sida': self.MK, 'kurs': 'kurs-1', 'motor': self.MOTOR, 'modell': 'sonnet'}, 'version': 4,
                     'capabilities': {'db': {'rules': grund.DB_REGLER}, 'mcp': self.MCP}})
            self.assertEqual(r, {'bygg': 'ok', 'deklaration': 'ok', 'batch': 0})
            self.assertEqual(json.load(open(os.path.join(tmp, 'koppling-batch.json'))), [])
            self.assertFalse(os.path.exists(os.path.join(tmp, 'deklaration.json')))
            # deklarationen gick inte att läsa: okänd, ingenting gissas
            r = kor({'data': None, 'version': None, 'capabilities': None})
            self.assertEqual(r['deklaration'], 'okand')
            self.assertFalse(os.path.exists(os.path.join(tmp, 'deklaration.json')))
        finally:
            shutil.rmtree(tmp)


class KopplingSparrar(unittest.TestCase):
    """Spärrarna mot de två riskerna: fel värden skriver över en riktig koppling, och en deklaration som inte
    lästes riktigt skrivs över. Hellre ingen skrivning än en felaktig."""

    MK = 'https://claude.ai/artifact/Exempel14'
    MOTOR = 'https://claude.ai/artifact/Exempel5'
    LA2 = {'kurs': 'kurs-prov1', 'modell': 'sonnet', 'motor': MOTOR, 'sida': MK, 'trigger': 'trig_exempel'}

    def test_annan_kurs_skriver_aldrig_over(self):
        with self.assertRaises(ValueError):
            grund.koppling_bygg(dict(self.LA2), 4, 'trig_exempel', self.MK, 'provkurs', self.MOTOR)

    def test_konstiga_varden_nekas(self):
        bra = ['trig_exempel', self.MK, 'kurs-prov1', self.MOTOR]
        for i, fel in [(0, 'trig 01'), (0, '<trigger>'), (1, 'GeKKJxywKabU3Crd3LEtS4'), (1, 'https://exempel.se/artifact/x'),
                       (2, '<kurs>'), (2, 'Kurs UQ'), (3, 'motor'), (3, self.MOTOR + '/extra')]:
            v = list(bra); v[i] = fel
            with self.assertRaises(ValueError, msg=fel):
                grund.koppling_bygg(None, None, *v)

    def test_riktiga_kurs_id_godkanns(self):
        for kurs in ['kurs-prov1', 'provkurs', 'mall-test']:
            self.assertIsNotNone(grund.koppling_bygg(None, None, 'trig_exempel', self.MK, kurs, self.MOTOR))

    def test_deklaration_utan_db_ar_inte_last_riktigt(self):
        tmp = tempfile.mkdtemp()
        try:
            for caps in [{}, {'mcp': {}}, 'fel', []]:
                r = grund.koppling(tmp, {'data': None, 'version': None, 'capabilities': caps}, 'trig_1', self.MK, 'provkurs', self.MOTOR)
                self.assertEqual(r['deklaration'], 'okand', caps)
                self.assertFalse(os.path.exists(os.path.join(tmp, 'deklaration.json')))
        finally:
            shutil.rmtree(tmp)

    def test_ny_deklaration_behaller_allt_som_fanns(self):
        for caps in [{'assets': {}, 'db': {}, 'sample': {}}, {'db': {'x': 1}, 'desktop': {}, 'mcp': {'servers': [{'server': 'Annan', 'tools': ['y']}]}}]:
            ny = grund.deklaration_med_mcp(caps)
            for k, v in caps.items():
                if k == 'db':
                    self.assertEqual({x: y for x, y in ny[k].items() if x != 'rules'}, v)
                elif k != 'mcp':
                    self.assertEqual(ny[k], v)
            for s in (caps.get('mcp') or {}).get('servers', []):
                self.assertIn(s, ny['mcp']['servers'])

    def test_stopp_ror_ingenting(self):
        tmp = tempfile.mkdtemp()
        try:
            _ = grund.koppling(tmp, {'data': None, 'version': None, 'capabilities': {'db': {}}}, 'trig_1', self.MK, 'provkurs', self.MOTOR)
            self.assertTrue(os.path.exists(os.path.join(tmp, 'deklaration.json')))
            # samma utmapp, men nu fel kurs mot en riktig koppling: varken batch eller deklaration finns kvar
            r = grund.koppling(tmp, {'data': dict(self.LA2), 'version': 4, 'capabilities': {'db': {}}}, 'trig_1', self.MK, 'provkurs', self.MOTOR)
            self.assertEqual((r['bygg'], r['deklaration'], r['batch']), ('stopp', 'orord', 0))
            self.assertIn('kurs-prov1', r['fel'])
            self.assertEqual(json.load(open(os.path.join(tmp, 'koppling-batch.json'))), [])
            self.assertFalse(os.path.exists(os.path.join(tmp, 'deklaration.json')))
        finally:
            shutil.rmtree(tmp)


class Avsnittsbygge(unittest.TestCase):
    """BESLUT 2026-11-30: ett bygge får vara ett avsnitt. Testboken: kap 1 = 1.1 (uppg 1.1, 1.2), 1.2 (uppg 1.3); kap 2 = 2.1."""

    arbete = Grupper.arbete

    def tentor_b(self, upp, avsnitt='1.2'):
        for t in upp['tentor']:
            json.dump({'id': t['id'], 'datum': t['datum'], 'uppgifter': [{'nr': '1', 'text': 'Beräkna.', 'avsnitt': [avsnitt], 'kontroll': {'auto': True, 'granskad': None}}]}, open(t['resultat'], 'w'))

    def test_a_och_e_bara_for_avsnittet(self):
        arb, upp = self.arbete()
        self.tentor_b(upp, '1.2')
        gr = grund.grupper(arb, 'bild', avsnitt=['1.2'])
        a = [x for x in gr if x['avsnitt'] == 'bokuppgifter']
        self.assertEqual(len(a), 1)
        bok = json.load(open(a[0]['fil']))
        self.assertEqual([u['nr'] for g in bok['uppgiftsgrupper'] for u in g['uppgifter']], ['1.3'], 'bara avsnittets uppgifter')
        self.assertTrue(bok['uppgiftsgrupper'][0]['resultat'].endswith('uppgifter-kap1-avs1.2.json'))
        e = [x for x in gr if x['avsnitt'] == 'tentasvar']
        self.assertEqual(len(e), 1)
        self.assertTrue(all(t['resultat'].endswith('-los-kap1.2.json') for t in json.load(open(e[0]['fil']))['tentor']))
        self.assertNotIn('arbetsblad', [x['avsnitt'] for x in gr], 'bladen väntar tills kapitlet är komplett')
        self.assertNotIn('tentasvar', [x['avsnitt'] for x in grund.grupper(arb, 'bild', avsnitt=['1.1'])], 'inga tentauppgifter i 1.1')

    def test_klart_avsnitt_status_och_innehall(self):
        arb, upp = self.arbete()
        grund.grupper(arb, 'bild', avsnitt=['1.2'])
        self.assertEqual(grund.avsnitt_klara(upp, arb), set(), 'inget resultat än')
        self.assertEqual(json.load(open(os.path.join(arb, 'resultat', 'bestallda-avsnitt.json'))), ['1.2'], 'beställningen sparas bland mellanresultaten')
        g1 = upp['uppgiftsgrupper'][0]
        json.dump({'1.3': {'text': 'Vinkel.'}}, open(grund.avs_resultat(g1, '1.2'), 'w'))
        self.assertEqual(grund.avsnitt_klara(upp, arb), {'1.2'})
        self.assertFalse(grund.kapitel_klart(upp, arb, g1))
        self.assertEqual(grund.nasta_kapitel(upp, arb), '1')
        km = os.path.join(os.path.dirname(arb), 'kurs')
        self.assertEqual(grund.sammanstall(arb, km), [])
        u = json.load(open(os.path.join(km, 'uppgifter.json')))
        self.assertEqual((u['1.3']['text'], u['1.3']['inlast'], u['1.1']['inlast']), ('Vinkel.', True, False))
        ut = os.path.join(os.path.dirname(arb), 'innehall')
        docs = grund.innehall(arb, km, ut)
        self.assertEqual(sorted(json.load(open(os.path.join(ut, 'uppgifter-kap1.json')))['uppgifter']), ['1.3'])
        st = json.load(open(os.path.join(ut, 'status.json')))
        self.assertEqual((st['kapitel'], st['avsnitt'], st['kapitel_lista'][0]['klar']), ([0, 2], ['1.2'], False))
        self.assertIn('status', docs)

    def test_sista_avsnittet_ger_blad_och_klart_kapitel(self):
        arb, upp = self.arbete()
        g1 = upp['uppgiftsgrupper'][0]
        grund.grupper(arb, 'bild', avsnitt=['1.2'])
        json.dump({'1.3': {'text': 'Vinkel.'}}, open(grund.avs_resultat(g1, '1.2'), 'w'))
        gr = grund.grupper(arb, 'bild', avsnitt=['1.1'])
        self.assertIn('arbetsblad', [x['avsnitt'] for x in gr], 'kapitlet blir komplett: bladen följer med')
        json.dump({'1.1': {'text': 'A.'}, '1.2': {'text': 'B.'}}, open(grund.avs_resultat(g1, '1.1'), 'w'))
        self.assertTrue(grund.kapitel_klart(upp, arb, g1))
        self.assertEqual(grund.nasta_kapitel(upp, arb), '2')

    def test_hela_kapitlet_efter_ett_avsnitt_bygger_bara_resten(self):
        arb, upp = self.arbete()
        g1 = upp['uppgiftsgrupper'][0]
        grund.grupper(arb, 'bild', avsnitt=['1.2'])
        json.dump({'1.3': {'text': 'Vinkel.'}}, open(grund.avs_resultat(g1, '1.2'), 'w'))
        gr = grund.grupper(arb, 'bild', kapitel=['1'])
        a = [x for x in gr if x['avsnitt'] == 'bokuppgifter']
        self.assertEqual([u['nr'] for g in json.load(open(a[0]['fil']))['uppgiftsgrupper'] for u in g['uppgifter']], ['1.1', '1.2'], 'inget byggs om')
        self.assertIn('arbetsblad', [x['avsnitt'] for x in gr])

    def test_gammalt_kapitelbygge_oforandrat(self):
        arb, upp = self.arbete()
        gr = grund.grupper(arb, 'bild', kapitel=['1'])
        bok = json.load(open(gr[0]['fil']))
        self.assertTrue(bok['uppgiftsgrupper'][0]['resultat'].endswith('uppgifter-kap1.json'))
        open(upp['uppgiftsgrupper'][0]['resultat'], 'w').write('{}')
        self.assertEqual(grund.avsnitt_klara(upp, arb), {'1.1', '1.2'}, 'helt kapitel: alla dess avsnitt')
        self.assertTrue(grund.kapitel_klart(upp, arb, upp['uppgiftsgrupper'][0]))


class Byggko(unittest.TestCase):
    """Kön (portal/byggko): körningen startar nästa när den är klar; ett fel pausar kön (BESLUT 2026-11-30)."""

    def test_klar_startar_nasta(self):
        a, b = {'typ': 'avsnitt', 'nr': '2.2'}, {'typ': 'avsnitt', 'nr': '2.3'}
        ko, nasta = grund.ko_efter({'poster': [b], 'pagar': a, 'pausad': False, 'fel': None}, a, True)
        self.assertEqual(nasta, b)
        self.assertEqual(ko, {'poster': [], 'pagar': b, 'pausad': False, 'fel': None})
        ko, nasta = grund.ko_efter(ko, b, True)
        self.assertEqual((ko, nasta), ({'poster': [], 'pagar': None, 'pausad': False, 'fel': None}, None))

    def test_fel_pausar(self):
        a, b = {'typ': 'avsnitt', 'nr': '2.2'}, {'typ': 'avsnitt', 'nr': '2.3'}
        ko, nasta = grund.ko_efter({'poster': [b], 'pagar': a}, a, False)
        self.assertIsNone(nasta)
        self.assertEqual(ko, {'poster': [b], 'pagar': None, 'pausad': True, 'fel': a})
        self.assertEqual(grund.ko_efter(ko, None, True), (ko, None), 'pausad kö: inget startas')

    def test_lyckat_bygge_slapper_pausad_ko(self):
        """Kort 6.6/06 (b): ett lyckat bygge (t.ex. från Mina kurser) medan kön är pausad efter ett fel släpper kön."""
        a, b, k3 = {'typ': 'avsnitt', 'nr': '2.2'}, {'typ': 'avsnitt', 'nr': '2.3'}, {'typ': 'kapitel', 'nr': '3'}
        pausad = {'poster': [b], 'pagar': dict(k3, kalla='mina-kurser'), 'pausad': True, 'fel': a}
        ko, nasta = grund.ko_efter(pausad, k3, True)
        self.assertEqual(nasta, b, 'nästa i kön startar')
        self.assertEqual(ko, {'poster': [], 'pagar': b, 'pausad': False, 'fel': None})
        ko, nasta = grund.ko_efter({'poster': [], 'pagar': a, 'pausad': True, 'fel': a}, a, True)
        self.assertEqual((ko, nasta), ({'poster': [], 'pagar': None, 'pausad': False, 'fel': None}, None), 'samma post lyckades nu')
        ko, nasta = grund.ko_efter(pausad, k3, False)
        self.assertEqual((ko['pausad'], ko['fel'], nasta), (True, k3, None), 'ett nytt fel pausar som förut')

    def test_tom_eller_saknad_ko(self):
        self.assertEqual(grund.ko_efter(None, None, True), ({'poster': [], 'pagar': None, 'pausad': False, 'fel': None}, None))

    def test_indata(self):
        self.assertEqual(grund.indata_post({'kapitel': ['2']}), {'typ': 'kapitel', 'nr': '2'})
        self.assertEqual(grund.indata_post({'avsnitt': ['2.3']}), {'typ': 'avsnitt', 'nr': '2.3'})
        self.assertIsNone(grund.indata_post({}))


class ByggkoStart(unittest.TestCase):
    """Uppgiftskort 6.6/01: ett bygge från Mina kurser syns i portalens kö direkt efter steg 2 (BESLUT 2026-12-01)."""
    k2 = {'typ': 'kapitel', 'nr': '2'}

    def test_tom_ko_far_pagar(self):
        ko, skriv = grund.ko_start(None, {'kapitel': ['2']})
        self.assertTrue(skriv)
        self.assertEqual(ko, {'poster': [], 'pagar': {'typ': 'kapitel', 'nr': '2', 'kalla': 'mina-kurser'}, 'pausad': False, 'fel': None})

    def test_avsnitt(self):
        ko, skriv = grund.ko_start({'poster': [], 'pagar': None}, {'avsnitt': ['2.3']})
        self.assertEqual((skriv, ko['pagar']), (True, {'typ': 'avsnitt', 'nr': '2.3', 'kalla': 'mina-kurser'}))

    def test_portalen_startade_redan(self):
        fore = {'poster': [], 'pagar': self.k2, 'pausad': False, 'fel': None}
        self.assertEqual(grund.ko_start(fore, {'kapitel': ['2']}), (fore, False), 'portalen har redan skrivit pagar')
        a = {'typ': 'avsnitt', 'nr': '3.1'}
        fore = {'poster': [], 'pagar': a, 'pausad': False, 'fel': None}
        self.assertEqual(grund.ko_start(fore, {'kapitel': ['2']}), (fore, False), 'annat pagar skrivs aldrig över')

    def test_starttiden_och_ett_dott_bygge(self):
        # uppgiftskort 6.6/09: pagar har starttid; ett bygge äldre än 45 minuter har dött och skrivs över
        nu, a = '2026-12-22T15:00:00Z', {'typ': 'avsnitt', 'nr': '3.1'}
        ko = lambda post, startad: {'poster': [], 'pagar': dict(post, startad=startad), 'pausad': False, 'fel': None}
        self.assertEqual(grund.ko_start(None, {'kapitel': ['2']}, nu=nu)[0]['pagar']['startad'], nu)
        self.assertFalse(grund.ko_start(ko(a, '2026-12-22T14:20:00Z'), {'kapitel': ['2']}, nu=nu)[1], 'ett annat bygge, 40 minuter')
        ny, skriv = grund.ko_start(ko(a, '2026-12-22T14:14:00Z'), {'kapitel': ['2']}, nu=nu)
        self.assertEqual((skriv, ny['pagar']), (True, dict(self.k2, kalla='mina-kurser', startad=nu)), 'dött bygge, 46 minuter')
        self.assertFalse(grund.ko_start(ko(self.k2, '2026-12-22T14:58:00Z'), {'kapitel': ['2']}, nu=nu)[1], 'portalen startade det nyss')
        self.assertEqual(grund.ko_start(ko(self.k2, '2026-12-22T14:30:00Z'), {'kapitel': ['2']}, nu=nu)[0]['pagar']['startad'], nu, 'samma bygge körs igen: ny starttid')
        self.assertFalse(grund.ko_start(ko(a, 'trasig'), {'kapitel': ['2']}, nu=nu)[1])
        b = {'typ': 'kapitel', 'nr': '4'}
        efter, nasta = grund.ko_efter({'poster': [b], 'pagar': self.k2}, self.k2, True, nu=nu)
        self.assertEqual((efter['pagar'], nasta), (dict(b, startad=nu), b), 'nästa i kön får starttid')

    def test_posten_tas_ur_kon(self):
        k3 = {'typ': 'kapitel', 'nr': '3'}
        ko, skriv = grund.ko_start({'poster': [self.k2, k3], 'pagar': None}, {'kapitel': ['2']})
        self.assertTrue(skriv)
        self.assertEqual(ko['poster'], [k3], 'annars startar portalen samma kapitel en gång till')

    def test_pausad_ko_behaller_felet(self):
        fore = {'poster': [], 'pagar': None, 'pausad': True, 'fel': self.k2}
        ko, skriv = grund.ko_start(fore, {'kapitel': ['2']})
        self.assertTrue(skriv)
        self.assertEqual((ko['pausad'], ko['fel'], ko['pagar']['nr']), (True, self.k2, '2'))

    def test_utan_kapitel_skrivs_inget(self):
        self.assertEqual(grund.ko_start(None, {})[1], False, 'nästa kapitel är okänt före grupper')

    def test_stads_av_ko_efter(self):
        ko, _ = grund.ko_start(None, {'kapitel': ['2']})
        ko, nasta = grund.ko_efter(ko, grund.indata_post({'kapitel': ['2']}), True)
        self.assertEqual((ko['pagar'], nasta), (None, None))

    def test_kommandot(self):
        import subprocess
        ut = subprocess.run([sys.executable, os.path.join(HAR, '..', 'bygg', 'grund.py'), 'ko-start', 'null', '{"kapitel": ["2"]}'],
                            capture_output=True, text=True, check=True).stdout
        r = json.loads(ut)
        self.assertEqual((r['skriv'], r['ko']['pagar']['kalla']), (True, 'mina-kurser'))


class JsonSomFil(unittest.TestCase):
    """Säkerhet, fynd 5: databasens text skickas som fil (@<fil>), aldrig i skalkommandot."""

    def test_alla_kommandon_tar_fil(self):
        import subprocess
        with tempfile.TemporaryDirectory() as d:
            def fil(namn, x):
                with open(os.path.join(d, namn), 'w', encoding='utf-8') as f:
                    json.dump(x, f, ensure_ascii=False)
                return '@' + os.path.join(d, namn)
            ko, indata = fil('ko.json', None), fil('indata.json', {'kapitel': ['2'], 'not': "l'Hôpital $(touch x)"})
            for args in (['ko-start', ko, indata], ['ko-efter', ko, indata, 'ok', fil('poster.json', [])],
                         ['sparr', ko, ko, indata, '2026-12-22T12:00:00Z'], ['start-status', ko, indata, '2026-12-22T12:00:00Z']):
                r = subprocess.run([sys.executable, os.path.join(HAR, '..', 'bygg', 'grund.py'), *args], capture_output=True, text=True)
                self.assertEqual(r.returncode, 0, (args[0], r.stderr[-300:]))
                json.loads(r.stdout)

    def test_instruktionen_klistrar_inte_in_json(self):
        with open(os.path.join(HAR, '..', 'docs', 'BYGGKORNING.md'), encoding='utf-8') as f:
            s = f.read()
        self.assertEqual(re.findall(r"(?:grund|videor)\.py [^`]*?(?:'<|\$\()[^`]*", s), [])


class KoPortal(unittest.TestCase):
    """Uppgiftskort 6.6/02: vad som väntar i portalens kö, för Mina kursers status (BESLUT 2026-12-01)."""

    def test_vantande(self):
        k3, k4 = {'typ': 'kapitel', 'nr': '3'}, {'typ': 'kapitel', 'nr': '4'}
        self.assertEqual(grund.ko_portal({'poster': [k3, k4], 'pagar': None, 'pausad': False}), [k3, k4])
        self.assertEqual(grund.ko_portal({'poster': [k4], 'pagar': dict(k3, kalla='mina-kurser'), 'pausad': False}), [k3, k4],
                         'startat av körningen: först, utan kalla')
        self.assertEqual(grund.ko_portal({'poster': [k3], 'pagar': None, 'pausad': True}), [], 'pausad kö: inget står på tur')
        self.assertEqual(grund.ko_portal(None), [])

    def test_kommandot_ko_efter(self):
        import subprocess
        k3 = {'typ': 'kapitel', 'nr': '3'}
        ko = {'poster': [k3], 'pagar': {'typ': 'kapitel', 'nr': '2'}, 'pausad': False, 'fel': None}
        ut = subprocess.run([sys.executable, os.path.join(HAR, '..', 'bygg', 'grund.py'), 'ko-efter', json.dumps(ko), '{"kapitel": ["2"]}', 'ok'],
                            capture_output=True, text=True, check=True).stdout
        r = json.loads(ut)
        self.assertEqual((r['starta'], r['ko_portal']), (k3, [k3]))


class StartStatus(unittest.TestCase):
    """Kort 6.6/06 (c): körningen skriver status startar i Mina kurser direkt när bygget inte startades där."""
    nu = '2026-12-13T01:00:00Z'

    def test_fran_portalen(self):
        fore = {'status': 'klar', 'del': 'grund', 'steg': {'motor': {'lage': 'klar'}}, 'logg': [{'t': 'x', 'text': 'gammal'}],
                'portal': 'https://p', 'delar': {'kapitel': [1, 3]}, 'ko_portal': [{'typ': 'kapitel', 'nr': '2'}], 'sammanfattning': 's'}
        u = grund.start_status(fore, {'del': 'grund', 'kapitel': ['2']}, self.nu)
        self.assertEqual(u['status'], 'startar')
        self.assertEqual((u['startad'], u['uppdaterad'], u['steg'], u['kapitel'], u['del']), (self.nu, self.nu, {}, ['2'], 'grund'))
        self.assertEqual((u['fel'], u['sammanfattning'], u['ko_portal']), (None, None, None))
        self.assertEqual(u['logg'][-1], {'t': self.nu, 'text': 'Bygget startat.'})
        self.assertEqual(u['logg'][0]['text'], 'gammal', 'loggen behålls')
        for k in ('portal', 'delar'):
            self.assertNotIn(k, u, 'update rör bara byggets fält')

    def test_avsnitt(self):
        u = grund.start_status({'status': 'fel'}, {'del': 'grund', 'avsnitt': ['2.3']}, self.nu)
        self.assertEqual((u['status'], u['kapitel']), ('startar', ['2.3']), 'Mina kurser visar 2.3 som avsnitt')
        u = grund.start_status({'status': 'klar'}, {'del': 'grund', 'kapitel': ['2', '3']}, self.nu)
        self.assertEqual(u['kapitel'], ['2', '3'], 'alla kapitel, som Mina kurser skriver dem')

    def test_startad_fran_mina_kurser(self):
        self.assertIsNone(grund.start_status({'status': 'startar'}, {'del': 'grund', 'kapitel': ['2']}, self.nu), 'Mina kurser skrev redan startar')

    def test_utan_status_eller_post(self):
        self.assertIsNone(grund.start_status(None, {'del': 'grund', 'kapitel': ['2']}, self.nu), 'ingen kurs att skriva till')
        self.assertIsNone(grund.start_status({'status': 'klar'}, {'del': 'videor', 'kapitel': ['2']}, self.nu), 'videosöket har egen status')
        self.assertIsNone(grund.start_status({'status': 'klar'}, {'del': 'grund'}, self.nu), 'hela grundbygget startas bara i Mina kurser')

    def test_lang_logg_kortas(self):
        u = grund.start_status({'status': 'klar', 'logg': [{'t': str(i), 'text': 'x'} for i in range(70)]}, {'del': 'grund', 'kapitel': ['2']}, self.nu)
        self.assertEqual(len(u['logg']), 40, 'BYGGKORNING: högst 40 rader')


class ByggkoMinaKurser(unittest.TestCase):
    def test_fler_fran_mina_kurser(self):
        k3, k4 = {'typ': 'kapitel', 'nr': '3'}, {'typ': 'kapitel', 'nr': '4'}
        a = {'typ': 'avsnitt', 'nr': '2.2'}
        ko, nasta = grund.ko_efter({'poster': [k3], 'pagar': a}, a, True, fler=[k3, k4])
        self.assertEqual((nasta, ko['poster']), (k3, [k4]), 'dubbletter läggs inte till')
        ko, nasta = grund.ko_efter({'poster': [], 'pagar': a}, a, False, fler=[k4])
        self.assertEqual((nasta, ko['poster'], ko['pausad']), (None, [k4], True), 'fel: posterna kommer med men kön är pausad')


class Karta(unittest.TestCase):
    """Kort karta-b1x/02: körningen bygger karta.json per kapitel (BESLUT 2026-12-05, B1x)."""

    arbete = Grupper.arbete
    KAP = ['2.1', '2.2', '2.3']
    ALLA = ['1.1', '1.2', '2.1', '2.2', '2.3']
    TEXT = {'1.2': '[s. 4] Skalärprodukt. Sats 1.2: Vinkel.',
            '2.3': '[s. 9] Här används Sats 1.2 och avsnitt 2.2. [s. 10] Mer text utan hänvisning.'}
    RUTOR = [{'typ': 'Sats', 'nr': '1.2', 'avsnitt': '1.2', 'sida': 4}]

    def bra(self):
        return {'avsnitt': {'2.1': {'typ': 'ny', 'forklaring': 'Radoperationer.'},
                            '2.2': {'typ': 'sam', 'forklaring': 'Samma idé som i 2.1.'},
                            '2.3': {'typ': 'knyt', 'forklaring': 'Vinklar och lösningsmängder tillsammans.'}},
                'kopplingar': [{'fran': '1.2', 'till': '2.3', 'sort': 'boken', 'kalla': {'ruta': 'Sats 1.2'}},
                               {'fran': '2.2', 'till': '2.3', 'sort': 'boken', 'kalla': {'sida': 9}},
                               {'fran': '2.1', 'till': '2.2', 'sort': 'samma_ide'}]}

    def kontroll(self, r):
        return grund.karta_kontroll(r, self.KAP, self.ALLA, self.TEXT, self.RUTOR)

    def test_bra_karta_godkands_hel(self):
        k, skal = self.kontroll(self.bra())
        self.assertEqual(skal, [])
        self.assertEqual(k, self.bra())

    def test_okand_typ_lang_mening_eller_saknat_avsnitt_ger_ingen_karta(self):
        for andra in [lambda r: r['avsnitt']['2.1'].update(typ='viktig'),
                      lambda r: r['avsnitt']['2.1'].update(forklaring=''),
                      lambda r: r['avsnitt'].pop('2.2'),
                      lambda r: r['avsnitt'].update({'3.1': {'typ': 'ny', 'forklaring': 'Fel kapitel.'}})]:
            r = self.bra(); andra(r)
            k, skal = self.kontroll(r)
            self.assertIsNone(k, 'reservläget: kapitlet blir utan karta')
            self.assertTrue(skal)
        self.assertEqual(self.kontroll(None), (None, ['karta saknas eller har fel form']))
        self.assertEqual(self.kontroll({'avsnitt': []})[0], None)

    def test_knyt_med_en_koppling_in_blir_kand_ide(self):
        r = self.bra(); r['kopplingar'] = [x for x in r['kopplingar'] if x['fran'] != '1.2']
        k, skal = self.kontroll(r)
        self.assertEqual(k['avsnitt']['2.3']['typ'], 'sam', 'skriptet lagar: kartan behålls')
        self.assertIn('2.3', ' '.join(skal))

    def test_for_lang_mening_kortas_vid_ett_ord(self):
        r = self.bra()
        r['avsnitt']['2.1']['forklaring'] = 'Lösa system ' + 'med radoperationer ' * 5 + 'och $\\det(A) \\neq 0$ som villkor för en entydig lösning.'
        k, skal = self.kontroll(r)
        m = k['avsnitt']['2.1']['forklaring']
        self.assertLessEqual(len(m), 110)
        self.assertTrue(m.endswith('…'))
        self.assertEqual(m.count('$') % 2, 0, 'en formel delas aldrig')
        self.assertEqual(skal, ['avsnitt 2.1: meningen kortad'])
        m = grund._korta('Ord $' + 'x+' * 70 + 'y$', 110)
        self.assertEqual(m, 'Ord…', 'en lång formel kapas före, inte mitt i')

    def test_overifierad_bokkoppling_tas_bort(self):
        r = self.bra()
        r['kopplingar'].append({'fran': '1.1', 'till': '2.2', 'sort': 'boken', 'kalla': {'sida': 10}})  # sidan nämner inte 1.1
        r['kopplingar'].append({'fran': '1.1', 'till': '2.1', 'sort': 'boken', 'kalla': {'ruta': 'Sats 1.2'}})  # rutan hör inte till 1.1
        r['kopplingar'].append({'fran': '1.1', 'till': '2.1', 'sort': 'boken'})  # ingen källa
        k, skal = self.kontroll(r)
        self.assertEqual(k['kopplingar'], self.bra()['kopplingar'])
        self.assertEqual(len(skal), 3, 'varje borttagen koppling står i skälen')

    def test_kopplingar_till_okant_eller_ut_ur_kapitlet_tas_bort(self):
        r = self.bra()
        r['kopplingar'] += [{'fran': '9.9', 'till': '2.1', 'sort': 'samma_ide'},  # okänt avsnitt
                            {'fran': '2.1', 'till': '1.1', 'sort': 'samma_ide'},  # pekar in i ett annat kapitel
                            {'fran': '2.1', 'till': '2.1', 'sort': 'samma_ide'},  # till sig själv
                            {'fran': '2.1', 'till': '2.2', 'sort': 'boken?'}]  # okänd sort
        k, _ = self.kontroll(r)
        self.assertEqual(k['kopplingar'], self.bra()['kopplingar'])

    def test_bara_kapitelbygge_ger_kartuppdrag(self):
        arb, upp = self.arbete()
        gr = grund.grupper(arb, 'bild', kapitel=['1'])
        k = [x for x in gr if x['avsnitt'] == 'karta']
        self.assertEqual(len(k), 1)
        d = json.load(open(k[0]['fil']))
        self.assertEqual(d['karta']['kapitel'], '1')
        self.assertEqual([a['nr'] for a in d['karta']['avsnitt_kapitlet']], ['1.1', '1.2'])
        self.assertIn('[s. 3]', d['karta']['avsnitt_kapitlet'][0]['text'], 'underlaget är kapitlets text')
        self.assertEqual(d['karta']['tidigare'], [], 'kapitel 1 har inga tidigare avsnitt')
        self.assertTrue(d['karta']['resultat'].endswith('resultat/karta-kap1.json'))
        self.assertEqual([a['nr'] for a in json.load(open([x for x in grund.grupper(arb, 'bild', kapitel=['2']) if x['avsnitt'] == 'karta'][0]['fil']))['karta']['tidigare']], ['1.1', '1.2'])
        self.assertNotIn('karta', [x['avsnitt'] for x in grund.grupper(arb, 'bild', avsnitt=['1.2'])], 'avsnittsbygge rör inte kartan')
        json.dump(self.bra(), open(d['karta']['resultat'], 'w'))
        self.assertNotIn('karta', [x['avsnitt'] for x in grund.grupper(arb, 'bild', kapitel=['1'])], 'redan byggd karta görs inte om')

    def test_kartuppdrag_aven_nar_kapitlet_fortsatter_efter_ett_avsnitt(self):
        arb, upp = self.arbete()
        grund.grupper(arb, 'bild', avsnitt=['1.1'])
        self.assertIn('karta', [x['avsnitt'] for x in grund.grupper(arb, 'bild', kapitel=['1'])])

    def test_sammanstall_slar_ihop_kapitlen_och_reservlaget(self):
        arb, upp = self.arbete()
        rm = os.path.join(arb, 'resultat'); os.makedirs(rm, exist_ok=True)
        json.dump({'avsnitt': {'1.1': {'typ': 'ny', 'forklaring': 'Vektorer som talpar.'}, '1.2': {'typ': 'ny', 'forklaring': 'Vinklar.'}},
                   'kopplingar': [{'fran': '1.1', 'till': '1.2', 'sort': 'samma_ide'}]}, open(os.path.join(rm, 'karta-kap1.json'), 'w'))
        json.dump({'avsnitt': {'2.1': {'typ': 'viktig', 'forklaring': 'Okänd typ.'}}, 'kopplingar': []}, open(os.path.join(rm, 'karta-kap2.json'), 'w'))
        km = os.path.join(arb, '..', 'kurs-karta')
        self.assertEqual(grund.sammanstall(arb, km), [])
        k = json.load(open(os.path.join(km, 'karta.json')))
        self.assertEqual(sorted(k['avsnitt']), ['1.1', '1.2'], 'kapitel 2 föll i kontrollen och blir utan karta')
        self.assertEqual(k['kopplingar'], [{'fran': '1.1', 'till': '1.2', 'sort': 'samma_ide'}])
        utfall = json.load(open(os.path.join(rm, 'karta-kontroll.json')))
        self.assertEqual(utfall['1'], [])
        self.assertTrue(utfall['2'])
        rad = grund.fyll(arb, km, os.path.join(arb, '..', 'ut-karta'), os.path.join(arb, 'bilder.json'))
        self.assertEqual(rad['karta']['1'], 'ok')
        self.assertTrue(rad['karta']['2'].startswith('utan karta: avsnitt 2.1 har typen'))
        os.remove(os.path.join(rm, 'karta-kap1.json'))
        grund.sammanstall(arb, km)
        self.assertFalse(os.path.exists(os.path.join(km, 'karta.json')), 'ingen godkänd karta: ingen fil')


class KarnaOverblick(unittest.TestCase):
    """Kort karna-korning/01: körningen bygger Tentakärnans överblick (uppdragen T och GT, BESLUT 2026-12-05)."""

    arbete = Grupper.arbete

    def tentor_klara(self, upp):
        for t in upp['tentor']:
            json.dump({'id': t['id'], 'datum': t['datum'], 'uppgifter': [
                {'nr': '1', 'poang': 5, 'text': 'Beräkna.', 'avsnitt': ['1.1'], 'typ': 'Vektorsumma'},
                {'nr': '2', 'poang': 5, 'text': 'Lös systemet.', 'avsnitt': ['2.1'], 'typ': 'Linjärt system'}]},
                open(t['resultat'], 'w'))

    def utkast(self):
        return {'grupper': [{'rubrik': 'Vektorer', 'operationer': ['M1']}, {'rubrik': 'System', 'operationer': ['M2']}],
                'operationer': [
                    {'id': 'M1', 'namn': 'Addera vektorer', 'avsnitt': ['1.1'], 'nar': 'n', 'givet': 'g', 'sokt': 's',
                     'tentor': [{'tenta': '25-01-10', 'nr': '1'}, {'tenta': '24-06-01', 'nr': '1'}]},
                    {'id': 'M2', 'namn': 'Lösa system', 'avsnitt': ['2.1'], 'nar': 'n', 'givet': 'g', 'sokt': 's',
                     'tentor': [{'tenta': '25-01-10', 'nr': '2'}]}]}

    def kontroll(self, r):
        tu = {('25-01-10', '1'), ('25-01-10', '2'), ('24-06-01', '1'), ('24-06-01', '2')}
        return grund.karna_kontroll(r, ['1.1', '1.2', '2.1', '2.2'], tu)

    def test_gamla_id_K_las_som_M(self):
        # pluggvy 13: utkast med gamla id K<n> (också i grupperna) godkänns och får id M<n>; M<n> gäller som förut
        gammal = json.loads(json.dumps(self.utkast()).replace('"M1"', '"K1"').replace('"M2"', '"K2"'))
        a, b = self.kontroll(gammal)[0], self.kontroll(self.utkast())[0]
        self.assertEqual([o['id'] for o in a['metoder']], ['M1', 'M2'])
        self.assertEqual(a, b)
        self.assertEqual(grund.validera.karna_metoder({'metoder': [{'id': 'K3', 'godkand': True}]})['metoder'][0]['id'], 'M3',
                         'granskningar och kapitlens resultat läses lika')
        fel = dict(self.utkast()['operationer'][0], id='X1')
        r, skal = self.kontroll({'grupper': [{'rubrik': 'x', 'metoder': ['X1', 'M2']}], 'metoder': [fel, self.utkast()['operationer'][1]]})
        self.assertEqual([o['id'] for o in r['metoder']], ['M2'], 'annat id än K/M tas bort som förut')

    def test_T_forst_nar_alla_tentors_uppgifter_ar_inlasta(self):
        arb, upp = self.arbete()
        self.assertNotIn('karna-skriv', [x['avsnitt'] for x in grund.grupper(arb, 'bild', kapitel=['1'])], 'tentauppgifterna är inte klara')
        self.tentor_klara(upp)
        t = [x for x in grund.grupper(arb, 'bild', kapitel=['1']) if x['avsnitt'] == 'karna-skriv']
        self.assertEqual(len(t), 1)
        d = json.load(open(t[0]['fil']))['karna']
        self.assertTrue(d['resultat'].endswith('resultat/karna-utkast.json'))
        self.assertEqual(sorted(x['id'] for x in d['tentor']), sorted(x['id'] for x in upp['tentor']))
        u = d['tentor'][0]['uppgifter'][0]
        self.assertEqual(sorted(u), ['avsnitt', 'nr', 'poang', 'text', 'typ'], 'bara det överblicken behöver')
        self.assertEqual([a['nr'] for k in d['kapitel'] for a in k['avsnitt']][:2], ['1.1', '1.2'])
        self.assertIn('karna-skriv', [x['avsnitt'] for x in grund.grupper(arb, 'bild', avsnitt=['1.2'])], 'även i ett avsnittsbygge')

    def test_GT_efter_T_och_inget_nar_overblicken_finns(self):
        arb, upp = self.arbete()
        self.tentor_klara(upp)
        rm = os.path.join(arb, 'resultat')
        json.dump(self.utkast(), open(os.path.join(rm, 'karna-utkast.json'), 'w'))
        gr = [x for x in grund.grupper(arb, 'bild', kapitel=['1']) if x['avsnitt'] in ('karna-skriv', 'karna-granska')]
        self.assertEqual([x['avsnitt'] for x in gr], ['karna-granska'])
        d = json.load(open(gr[0]['fil']))['karna']
        self.assertTrue(d['utkast'].endswith('karna-utkast.json'))
        self.assertTrue(d['resultat'].endswith('karna-granskning.json'))
        json.dump({'operationer': []}, open(os.path.join(rm, 'karna-granskning.json'), 'w'))
        self.assertEqual([x for x in grund.grupper(arb, 'bild', kapitel=['1']) if x['avsnitt'] in ('karna-skriv', 'karna-granska')], [], 'ingen andra chans')
        # LA2: överblicken finns (byggd i chatt) och byggs aldrig om
        for f in ('karna-utkast.json', 'karna-granskning.json'):
            os.remove(os.path.join(rm, f))
        json.dump(self.utkast(), open(os.path.join(rm, 'karna.json'), 'w'))
        self.assertEqual([x for x in grund.grupper(arb, 'bild', kapitel=['1']) if x['avsnitt'] in ('karna-skriv', 'karna-granska')], [])

    def test_bra_utkast_godkands_helt(self):
        k, skal = self.kontroll(self.utkast())
        self.assertEqual(skal, [])
        self.assertEqual(k, nytt(self.utkast()), 'gamla namnet läst som metoder')

    def test_kontrollen_lagar_det_som_gar(self):
        r = self.utkast()
        r['operationer'][0]['avsnitt'].append('9.9')
        r['operationer'][0]['tentor'] += [{'tenta': '99-01-01', 'nr': '1'}, {'tenta': '25-01-10', 'nr': '1'}]
        r['operationer'][1]['tentor'][0]['nr'] = 2  # tal i stället för text
        r['grupper'][1]['operationer'] += ['M1', 'M7']  # M1 i två grupper, M7 finns inte
        r['grupper'].append({'rubrik': 'Tom', 'operationer': []})
        k, skal = self.kontroll(r)
        self.assertEqual(k['metoder'][0]['avsnitt'], ['1.1'])
        self.assertEqual(k['metoder'][0]['tentor'], self.utkast()['operationer'][0]['tentor'], 'okänd och dubbel koppling bort')
        self.assertEqual(k['metoder'][1]['tentor'], [{'tenta': '25-01-10', 'nr': '2'}])
        self.assertEqual(k['grupper'], nytt(self.utkast())['grupper'], 'varje operation i exakt en grupp, tomma grupper bort')
        self.assertEqual(len(skal), 5, skal)

    def test_operation_som_inte_gar_att_laga_tas_bort(self):
        for andra in [lambda o: o.update(nar=''), lambda o: o.pop('sokt'), lambda o: o.update(avsnitt=['9.9']),
                      lambda o: o.update(id='X2'), lambda o: o.update(namn=' ')]:
            r = self.utkast(); andra(r['operationer'][1])
            k, skal = self.kontroll(r)
            self.assertEqual([o['id'] for o in k['metoder']], ['M1'])
            self.assertEqual(k['grupper'], [{'rubrik': 'Vektorer', 'metoder': ['M1']}])
            self.assertTrue(skal)
            self.assertTrue(skal[0].startswith(('metod M2 borttagen', "metod 'X2' borttagen")), skal)
            self.assertFalse(any('operation' in x for x in skal), skal)
        r = self.utkast(); r['operationer'][1]['id'] = 'M1'
        self.assertEqual([o['namn'] for o in self.kontroll(r)[0]['metoder']], ['Addera vektorer'], 'dubbelt id: den andra bort')
        r = self.utkast(); r['grupper'] = r['grupper'][:1]
        self.assertEqual([o['id'] for o in self.kontroll(r)[0]['metoder']], ['M1'], 'utan grupp: bort')

    def test_reservlaget_ingen_overblick(self):
        self.assertEqual(self.kontroll(None)[0], None)
        self.assertEqual(self.kontroll({'grupper': [], 'operationer': []})[0], None)
        self.assertEqual(self.kontroll({'grupper': [], 'metoder': []})[1], ['ingen metod klarade kontrollen'])
        r = self.utkast()
        for o in r['operationer']:
            o['nar'] = ''
        self.assertIsNone(self.kontroll(r)[0])

    def test_regler_anvands_i_rensas(self):
        # pluggvy 06: okända id:n i "används i" bort, tomt fält bort, regler utan fältet oförändrade
        r = nytt(self.utkast())
        r['regler'] = [{'grupp': 'V', 'regel': 'a', 'karna': True, 'anvands_i': ['M1', 'M9', 'M1']},
                       {'grupp': 'V', 'regel': 'b', 'karna': False, 'anvands_i': ['M8']},
                       {'grupp': 'V', 'regel': 'c', 'karna': True},
                       {'grupp': 'V', 'regel': 'd', 'karna': True, 'anvands_i': []}]
        k, skal = self.kontroll(r)
        self.assertEqual(k['regler'][0]['anvands_i'], ['M1'], 'okänt och dubbelt bort')
        self.assertNotIn('anvands_i', k['regler'][1], 'tomt efter rensning: fältet bort')
        self.assertEqual(k['regler'][2], r['regler'][2], 'utan fältet: oförändrad')
        self.assertNotIn('anvands_i', k['regler'][3])
        self.assertEqual(len(k['regler']), 4, 'regeln själv tas aldrig bort')
        self.assertEqual(len(skal), 3, skal)
        # en metod som tas bort i kontrollen eller granskningen försvinner ur fältet
        r['regler'][0]['anvands_i'] = ['M1', 'M2']
        r['metoder'][1]['nar'] = ''
        self.assertEqual(self.kontroll(r)[0]['regler'][0]['anvands_i'], ['M1'])
        k, _ = self.kontroll(dict(r, metoder=nytt(self.utkast())['metoder']))
        ut, skal = grund.karna_granskning(k, {'metoder': [{'id': 'M1', 'godkand': True}, {'id': 'M2', 'godkand': False}]}, 'd')
        self.assertEqual(ut['regler'][0]['anvands_i'], ['M1'])
        self.assertTrue(any('M2' in x and 'används i' in x for x in skal), skal)

    def test_granskningen_tar_bort_och_satter_granskad(self):
        k, _ = self.kontroll(self.utkast())
        g = {'operationer': [{'id': 'M1', 'godkand': True, 'kopplingar_bort': [{'tenta': '24-06-01', 'nr': '1', 'skal': 'mellansteg'}]},
                             {'id': 'M2', 'godkand': False, 'skal': 'två operationer i en'}]}
        ut, skal = grund.karna_granskning(k, g, '2026-12-05')
        self.assertEqual([o['id'] for o in ut['metoder']], ['M1'])
        self.assertEqual(ut['metoder'][0]['tentor'], [{'tenta': '25-01-10', 'nr': '1'}])
        self.assertEqual(ut['metoder'][0]['kontroll'], {'auto': True, 'granskad': '2026-12-05'})
        self.assertEqual(ut['grupper'], [{'rubrik': 'Vektorer', 'metoder': ['M1']}])
        self.assertEqual(ut['regler'], [])
        self.assertEqual(len(skal), 2)
        ut, _ = grund.karna_granskning(k, {'operationer': [{'id': 'M1', 'godkand': True}]}, 'd')
        self.assertEqual([o['id'] for o in ut['metoder']], ['M1'], 'en operation som granskaren inte bedömt är inte granskad')
        self.assertIsNone(grund.karna_granskning(k, {'operationer': [{'id': 'M1', 'godkand': False}, {'id': 'M2', 'godkand': False}]}, 'd')[0])
        self.assertIsNone(grund.karna_granskning(k, None, 'd')[0])

    def test_namnbyte_bada_namnen_ger_samma_overblick_med_metoder(self):
        gammal, ny = self.kontroll(self.utkast()), self.kontroll(nytt(self.utkast()))
        self.assertEqual(gammal, ny)
        self.assertNotIn('operationer', json.dumps(ny[0]), 'efter kontrollen finns bara metoder')
        g = {'operationer': [{'id': 'M1', 'godkand': True}, {'id': 'M2', 'godkand': False, 'skal': 'x'}]}
        a, b = grund.karna_granskning(gammal[0], g, 'd'), grund.karna_granskning(ny[0], nytt(g), 'd')
        self.assertEqual(a, b)
        self.assertEqual(sorted(a[0]), ['grupper', 'metoder', 'regler'])
        self.assertEqual(a[0]['grupper'], [{'rubrik': 'Vektorer', 'metoder': ['M1']}])

    def test_fyll_med_nya_namnet(self):
        arb, upp = self.arbete()
        self.tentor_klara(upp)
        rm = os.path.join(arb, 'resultat')
        json.dump(nytt(self.utkast()), open(os.path.join(rm, 'karna-utkast.json'), 'w'))
        json.dump({'metoder': [{'id': 'M1', 'godkand': True}, {'id': 'M2', 'godkand': True}]},
                  open(os.path.join(rm, 'karna-granskning.json'), 'w'))
        km = os.path.join(arb, '..', 'kurs-karna-ny')
        rad = grund.fyll(arb, km, os.path.join(arb, '..', 'ut-karna-ny'), os.path.join(arb, 'bilder.json'))
        self.assertEqual(rad['fel'], 0, rad)
        self.assertEqual(rad['karna'], 'ok: 2 metoder, 3 av 4 tentauppgifter kopplade')
        ka = json.load(open(os.path.join(km, 'karna.json')))
        self.assertEqual([o['id'] for o in ka['metoder']], ['M1', 'M2'])
        self.assertNotIn('operationer', ka)

    def test_fyll_bygger_overblicken_en_gang(self):
        arb, upp = self.arbete()
        self.tentor_klara(upp)
        rm = os.path.join(arb, 'resultat')
        json.dump(self.utkast(), open(os.path.join(rm, 'karna-utkast.json'), 'w'))
        km = os.path.join(arb, '..', 'kurs-karna')
        self.assertEqual(grund.sammanstall(arb, km), [], 'utan granskning: ingen överblick än, inget fel')
        self.assertFalse(os.path.exists(os.path.join(rm, 'karna.json')))
        json.dump({'operationer': [{'id': 'M1', 'godkand': True}, {'id': 'M2', 'godkand': True}]},
                  open(os.path.join(rm, 'karna-granskning.json'), 'w'))
        rad = grund.fyll(arb, km, os.path.join(arb, '..', 'ut-karna'), os.path.join(arb, 'bilder.json'))
        self.assertEqual(rad['fel'], 0, rad)
        self.assertEqual(rad['karna'], 'ok: 2 metoder, 3 av 4 tentauppgifter kopplade')
        ka = json.load(open(os.path.join(rm, 'karna.json')))
        self.assertTrue(all(o['kontroll']['granskad'] for o in ka['metoder']))
        self.assertTrue(os.path.exists(os.path.join(km, 'karna.json')))
        kt = json.load(open(os.path.join(rm, 'karna-kontroll.json')))
        self.assertEqual(kt['metoder'], 2, 'räknaren heter metoder (pluggvy 04)')
        self.assertNotIn('operationer', kt)
        # gamla mellanresultat (räknaren operationer, före pluggvy 04) läses som förut
        kt['operationer'] = kt.pop('metoder')
        json.dump(kt, open(os.path.join(rm, 'karna-kontroll.json'), 'w'))
        rad = grund.fyll(arb, km, os.path.join(arb, '..', 'ut-karna-gammal'), os.path.join(arb, 'bilder.json'))
        self.assertEqual(rad['karna'], 'ok: 2 metoder, 3 av 4 tentauppgifter kopplade')
        # skrivs aldrig om, även om utkastet eller granskningen ändras
        json.dump({'operationer': []}, open(os.path.join(rm, 'karna-granskning.json'), 'w'))
        grund.sammanstall(arb, km)
        self.assertEqual(json.load(open(os.path.join(rm, 'karna.json'))), ka)

    def test_fyll_reservlaget(self):
        arb, upp = self.arbete()
        self.tentor_klara(upp)
        rm = os.path.join(arb, 'resultat')
        json.dump({'operationer': 'trasigt'}, open(os.path.join(rm, 'karna-utkast.json'), 'w'))
        json.dump({'operationer': []}, open(os.path.join(rm, 'karna-granskning.json'), 'w'))
        km = os.path.join(arb, '..', 'kurs-karna2')
        rad = grund.fyll(arb, km, os.path.join(arb, '..', 'ut-karna2'), os.path.join(arb, 'bilder.json'))
        self.assertEqual(rad['fel'], 0)
        self.assertTrue(rad['karna'].startswith('utan överblick: '), rad['karna'])
        self.assertFalse(os.path.exists(os.path.join(rm, 'karna.json')))
        self.assertFalse(os.path.exists(os.path.join(km, 'karna.json')))


SVG_BRA = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 260" role="img" aria-label="Vektorerna u och v">'
           '<title>u och v</title><defs><marker id="pil-M1" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" '
           'markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#B45309"/></marker></defs>'
           '<g stroke-width="3"><line x1="40" y1="220" x2="300" y2="220" stroke="#B45309" marker-end="url(#pil-M1)"/>'
           '<polyline points="1,2 3,4" fill="none" stroke="#1F2328"/><circle cx="40" cy="220" r="3"/></g>'
           '<text x="300" y="240" font-size="15" text-anchor="middle">u = (3, 0)</text>'
           '<text x="10" y="20"><tspan font-style="italic">θ</tspan> = π/4</text></svg>')
F3D_BRA = {'objekt': [{'typ': 'vektor', 'till': [3, 0, 0], 'etikett': 'u'},
                      {'typ': 'vektor', 'fran': [0, 0, 0], 'till': [1, 1, 0], 'etikett': 'v'},
                      {'typ': 'plan', 'normal': [0, 0, 1], 'punkt': [0, 0, 0]},
                      {'typ': 'linje', 'punkt': [1, 0, 0], 'riktning': [0, 1, 1.5], 'etikett': 'L'},
                      {'typ': 'punkt', 'p': [2, 1, -0.5], 'etikett': 'P'}], 'axlar': True}



class Ombygge(unittest.TestCase):
    """BESLUT 2026-12-22: Bygg om (indata om: true) gör om kapitlets innehåll; det gamla gäller tills det nya finns."""

    arbete = Grupper.arbete

    def byggd(self):
        arb, upp = self.arbete()
        rm = os.path.join(arb, 'resultat')
        for t in upp['tentor']:
            json.dump({'id': t['id'], 'datum': t['datum'], 'uppgifter': [{'nr': '1', 'text': 'Beräkna.', 'avsnitt': ['1.2'], 'kontroll': {'auto': True, 'granskad': None}}]}, open(t['resultat'], 'w'))
            json.dump({'1': {'svar': '$11$', 'losning': None, 'kontroll': {'auto': True, 'granskad': None}}}, open(grund.los_resultat(t, '1'), 'w'))
        for g in upp['uppgiftsgrupper']:
            json.dump({u['nr']: {'text': 'Gammal.'} for u in g['uppgifter']}, open(g['resultat'], 'w'))
        for b in upp['blad']:
            json.dump({}, open(b['resultat'], 'w'))
        for k in ('1', '2'):
            json.dump({'gammal': k}, open(os.path.join(rm, 'karta-kap%s.json' % k), 'w'))
        json.dump({'videor': []}, open(os.path.join(rm, 'videor-kap1.json'), 'w'))
        return arb, upp, rm

    def uppdrag(self, arb, **val):
        return sorted({x['avsnitt'] for x in grund.grupper(arb, 'bild', **val)} - {'karna-skriv'})  # kursen saknar överblick

    def test_utan_om_gors_inget_om(self):
        arb, upp, rm = self.byggd()
        self.assertEqual(self.uppdrag(arb, kapitel=['1']), [])

    def test_om_ger_kapitlets_uppdrag_men_inte_tentornas_uppgifter_eller_andra_kapitel(self):
        arb, upp, rm = self.byggd()
        for b in upp['blad']:
            self.assertIn(b['kapitel'], (None, '1', '2'))
        ettans = [b for b in upp['blad'] if b['kapitel'] in (None, '1')]
        vantat = ['bokuppgifter', 'karta', 'tentasvar'] + (['arbetsblad'] if ettans else [])
        self.assertEqual(self.uppdrag(arb, kapitel=['1'], om=True), sorted(vantat))
        self.assertTrue(os.path.exists(os.path.join(rm, 'uppgifter-kap2.json')) and os.path.exists(os.path.join(rm, 'karta-kap2.json')))
        self.assertTrue(os.path.exists(os.path.join(rm, 'videor-kap1.json')))
        # när en del är klar görs den inte om en gång till, med eller utan om
        json.dump({'1.1': {'text': 'Ny.'}}, open(upp['uppgiftsgrupper'][0]['resultat'], 'w'))
        self.assertNotIn('bokuppgifter', self.uppdrag(arb, kapitel=['1'], om=True))
        self.assertIn('karta', self.uppdrag(arb, kapitel=['1']))

    def test_kapitel_byggt_per_avsnitt(self):
        arb, upp, rm = self.byggd()
        g = upp['uppgiftsgrupper'][0]
        os.remove(g['resultat'])
        json.dump(['1.1', '1.2'], open(os.path.join(rm, 'bestallda-avsnitt.json'), 'w'))
        for nr, x in (('1.1', {'1.1': {'text': 'A'}, '1.2': {'text': 'B'}}), ('1.2', {'1.3': {'text': 'C'}})):
            json.dump(x, open(grund.avs_resultat(g, nr), 'w'))
        self.assertNotIn('bokuppgifter', self.uppdrag(arb, kapitel=['1']))
        gr = [x for x in grund.grupper(arb, 'bild', kapitel=['1'], om=True) if x['avsnitt'] == 'bokuppgifter']
        self.assertEqual([u['nr'] for x in gr for h in json.load(open(x['fil']))['uppgiftsgrupper'] for u in h['uppgifter']], ['1.1', '1.2', '1.3'])

    def fyll(self, arb):
        rot = os.path.dirname(arb)
        r = grund.fyll(arb, os.path.join(rot, 'kurs'), os.path.join(rot, 'ut'), os.path.join(rot, 'bilder.json'))
        self.assertEqual(r['fel'], 0, r['felrader'])
        t = json.load(open(os.path.join(rot, 'ut', 'innehall', 'uppgifter-kap1.json')))['uppgifter']['1.1']['text']
        return r, t, [w['doc_id'] for w in json.load(open(os.path.join(rot, 'ut', 'minakurser-batch.json')))]

    def test_portalen_behaller_det_gamla_tills_det_nya_finns(self):
        arb, upp, rm = self.byggd()
        self.fyll(arb)
        self.uppdrag(arb, kapitel=['1'], om=True)
        r, text, mk = self.fyll(arb)
        self.assertEqual((r['status']['kapitel'], text), ([2, 2], 'Gammal.'), 'kapitlet är fortfarande klart, med det gamla innehållet')
        self.assertEqual(mk, [], 'mellanresultaten i Mina kurser rörs inte')
        self.assertFalse(os.path.exists(upp['uppgiftsgrupper'][0]['resultat']), 'efter fyll är det gamla undanlagt igen, så grupper gör om det')
        json.dump({'1.1': {'text': 'Ny.'}}, open(upp['uppgiftsgrupper'][0]['resultat'], 'w'))
        r, text, mk = self.fyll(arb)
        self.assertEqual((text, mk), ('Ny.', ['uppgifter-kap1']))

    def test_nytt_utkast_far_aldrig_den_gamla_granskningen(self):
        arb, upp, rm = self.byggd()
        u, g = grund._karna_kap(rm, '1')
        json.dump({'v': 'gammalt utkast'}, open(u, 'w')); json.dump({'v': 'gammal granskning'}, open(g, 'w'))
        self.uppdrag(arb, kapitel=['1'], om=True)
        lasa = lambda p: json.load(open(p))['v'] if os.path.exists(p) else None
        json.dump({'v': 'nytt utkast'}, open(u, 'w'))
        with grund._med_gamla(arb):
            self.assertEqual((lasa(u), lasa(g)), ('gammalt utkast', 'gammal granskning'))
        self.assertEqual((lasa(u), lasa(g)), ('nytt utkast', None), 'granskaren kommer härnäst')
        json.dump({'v': 'ny granskning'}, open(g, 'w'))
        with grund._med_gamla(arb):
            self.assertEqual((lasa(u), lasa(g)), ('nytt utkast', 'ny granskning'))

    def test_kon_och_statusen(self):
        ind = {'kapitel': ['1'], 'om': True}
        ko, skriv = grund.ko_start(None, ind)
        self.assertEqual((ko['pagar'], skriv), ({'typ': 'kapitel', 'nr': '1', 'om': True, 'kalla': 'mina-kurser'}, True))
        self.assertEqual(grund.ko_efter(ko, grund.indata_post(ind), False)[0]['fel'], {'typ': 'kapitel', 'nr': '1', 'om': True}, 'Försök igen gör om kapitlet')
        self.assertEqual(grund.indata_post({'kapitel': ['1']}), {'typ': 'kapitel', 'nr': '1'})
        self.assertIs(grund.start_status({'status': 'klar', 'om': True}, {'kapitel': ['2']}, 'nu')['om'], False, 'ett vanligt bygge efter ett ombygge')


class KarnaKapitel(unittest.TestCase):
    """Kort karna-korning/02: kapitelbygget fyller operationernas innehåll (uppdragen karna-kapitel och
    karna-kapitel-granska, BESLUT 2026-12-05)."""

    arbete = Grupper.arbete

    def overblick(self):
        return {'grupper': [{'rubrik': 'Vektorer', 'operationer': ['M1', 'M3']}, {'rubrik': 'System', 'operationer': ['M2']}],
                'operationer': [
                    {'id': 'M1', 'namn': 'Addera vektorer', 'avsnitt': ['1.1'], 'nar': 'n', 'givet': 'g', 'sokt': 's',
                     'tentor': [{'tenta': '25-01-10', 'nr': '1'}], 'kontroll': {'auto': True, 'granskad': '2026-11-07'}},
                    {'id': 'M2', 'namn': 'Lösa system', 'avsnitt': ['2.1'], 'nar': 'n', 'givet': 'g', 'sokt': 's',
                     'tentor': [{'tenta': '25-01-10', 'nr': '2'}], 'kontroll': {'auto': True, 'granskad': '2026-11-07'}},
                    {'id': 'M3', 'namn': 'Räkna vinkeln', 'avsnitt': ['2.1', '1.2'], 'nar': 'n', 'givet': 'g', 'sokt': 's',
                     'tentor': [], 'kontroll': {'auto': True, 'granskad': '2026-11-07'}}],
                'regler': []}

    def med_overblick(self, ka=None):
        arb, upp = self.arbete()
        KarnaOverblick.tentor_klara(self, upp)
        json.dump(ka or self.overblick(), open(os.path.join(arb, 'resultat', 'karna.json'), 'w'))
        return arb, upp

    def innehall(self, oid='M1', **andra):
        o = {'id': oid, 'steg': ['Addera koordinatvis.'], 'varfor': {'text': 'Definitionen.', 'kalla': {'ruta': 'Definition 1.1'}},
             'fallgrop': 'Att blanda ihop ordningen.', 'ova': ['1.1', '1.2'],
             'exempel': {'uppgift': 'Beräkna $(1, 2) + (2, 5)$.', 'steg': [{'gor': 'Addera koordinatvis', 'rakning': [{'etikett': '', 'v': '(1+2, 2+5)', 'h': '(3, 7)'}]}],
                         'svar': '$(3, 7)$', 'kalla': {'egen': True},
                         'sympy': {'kod': 'resultat = Matrix([1, 2]) + Matrix([2, 5])', 'svar': 'Matrix([3, 7])'}}}
        o.update(andra)
        return o

    def kontroll(self, ops, sympy=lambda s: (True, None)):
        return grund.karna_kapitel_kontroll({'operationer': ops}, {'M1': ['1.1'], 'M3': ['2.1', '1.2']},
                                            {'1.1': ['1.1', '1.2'], '1.2': ['1.3'], '2.1': ['2.1']},
                                            {'Definition 1.1', 'Sats 1.2'}, ['24-06-01'], sympy)

    def test_gamla_id_K_i_kapitlets_resultat(self):
        # pluggvy 13: kapitlets innehåll med id K1 hör till M1
        a = self.kontroll([self.innehall('K1')])[0]
        self.assertEqual(sorted(a), ['M1'])

    def test_stegobjekt_slapps_igenom(self):
        # förslag metodtext (natt-forslag-metodtext): steg som {text, varfor, fallgrop}, DATAFORMAT karna.json
        steg = ['  Addera koordinatvis. ',
                {'text': ' Skriv vektorerna som kolonner. ', 'varfor': ' Då står koordinaterna bredvid varandra. ', 'okant': 1},
                {'text': 'Läs av summan.', 'varfor': '', 'fallgrop': 'Att byta plats på $x$ och $y$.'},
                {'varfor': 'Utan text.'}, {'text': '  '}, 7, '']
        k, skal = self.kontroll([self.innehall(steg=steg)])
        self.assertEqual(k['M1']['steg'], [
            'Addera koordinatvis.',
            {'text': 'Skriv vektorerna som kolonner.', 'varfor': 'Då står koordinaterna bredvid varandra.'},
            {'text': 'Läs av summan.', 'fallgrop': 'Att byta plats på $x$ och $y$.'}])
        k, skal = self.kontroll([self.innehall(steg=[{'varfor': 'Bara varför.'}])])
        self.assertEqual(k, {})
        self.assertIn('steg saknas', skal[0])

    def kapitelgrupp(self, arb, **val):
        return [x for x in grund.grupper(arb, 'bild', **val) if x['avsnitt'] in ('karna-kapitel', 'karna-kapitel-granska')]

    def test_uppdraget_i_kapitelbygget_med_operationerna_vars_forsta_avsnitt_ligger_dar(self):
        arb, upp = self.arbete()
        self.assertEqual(self.kapitelgrupp(arb, kapitel=['1']), [], 'utan överblick: inget kapitelinnehåll')
        arb, upp = self.med_overblick()
        gr = self.kapitelgrupp(arb, kapitel=['1'])
        self.assertEqual([x['avsnitt'] for x in gr], ['karna-kapitel'])
        d = json.load(open(gr[0]['fil']))['karna_kapitel']
        self.assertEqual([o['id'] for o in d['metoder']], ['M1', 'M3'], 'M3:s första avsnitt (1.2) ligger i kapitel 1')
        self.assertNotIn('operationer', d)
        self.assertEqual(d['metoder'][0]['tentauppgifter'][0]['text'], 'Beräkna.')
        self.assertEqual(sorted(d['metoder'][0]), ['avsnitt', 'givet', 'id', 'namn', 'nar', 'sokt', 'tentauppgifter'])
        self.assertEqual([a['nr'] for a in d['avsnitt_kapitlet']], ['1.1', '1.2'])
        self.assertTrue(d['avsnitt_kapitlet'][0]['text'])
        self.assertEqual(sorted(u['nr'] for u in d['bokuppgifter']), ['1.1', '1.2', '1.3'], 'bara kapitlets bokuppgifter')
        self.assertTrue(all(r['avsnitt'] in ('1.1', '1.2') for r in d['rutor']))
        self.assertTrue(d['resultat'].endswith('resultat/karna-kap1.json'))
        self.assertEqual(self.kapitelgrupp(arb, avsnitt=['1.2']), [], 'aldrig i ett avsnittsbygge')
        k2 = json.load(open(self.kapitelgrupp(arb, kapitel=['2'])[0]['fil']))['karna_kapitel']
        self.assertEqual([o['id'] for o in k2['metoder']], ['M2'])

    def test_hoppas_over_nar_innehallet_finns_och_granskas_en_gang(self):
        ka = self.overblick()
        ka['operationer'][0]['steg'] = ['Klart sedan tidigare.']
        arb, upp = self.med_overblick(ka)
        d = json.load(open(self.kapitelgrupp(arb, kapitel=['1'])[0]['fil']))['karna_kapitel']
        self.assertEqual([o['id'] for o in d['metoder']], ['M3'], 'M1 har redan innehåll')
        ka['operationer'][2]['steg'] = ['Också klart.']
        arb, upp = self.med_overblick(ka)
        self.assertEqual(self.kapitelgrupp(arb, kapitel=['1']), [], 'allt har innehåll')
        arb, upp = self.med_overblick()
        rm = os.path.join(arb, 'resultat')
        json.dump({'operationer': [self.innehall()]}, open(os.path.join(rm, 'karna-kap1.json'), 'w'))
        gr = self.kapitelgrupp(arb, kapitel=['1'])
        self.assertEqual([x['avsnitt'] for x in gr], ['karna-kapitel-granska'])
        d = json.load(open(gr[0]['fil']))['karna_kapitel']
        self.assertTrue(d['utkast'].endswith('karna-kap1.json'))
        self.assertTrue(d['resultat'].endswith('karna-granskning-kap1.json'))
        json.dump({'operationer': []}, open(os.path.join(rm, 'karna-granskning-kap1.json'), 'w'))
        self.assertEqual(self.kapitelgrupp(arb, kapitel=['1']), [], 'ingen andra chans')

    def test_sympy_kontrollen(self):
        ok = {'kod': 'A = Matrix([[1, 2], [3, 4]])\nresultat = A.det()', 'svar': '-2'}
        self.assertEqual(grund.karna_sympy(ok), (True, None))
        self.assertEqual(grund.karna_sympy(None), (True, None), 'resonemangsuppgift')
        self.assertFalse(grund.karna_sympy(dict(ok, svar='2'))[0])
        self.assertTrue(grund.karna_sympy({'kod': 'resultat = Matrix([1, 2]) + Matrix([2, 5])', 'svar': 'Matrix([3, 7])'})[0])
        self.assertTrue(grund.karna_sympy({'kod': 'x = symbols("x")\nresultat = solve(x**2 - 2, x)', 'svar': '[-sqrt(2), sqrt(2)]'})[0])
        self.assertTrue(grund.karna_sympy({'kod': 'resultat = Matrix([[2, 0], [0, 3]]).eigenvals()', 'svar': '{2: 1, 3: 1}'})[0])
        self.assertTrue(grund.karna_sympy({'kod': 'resultat = sqrt(8)', 'svar': '2*sqrt(2)'})[0])
        self.assertFalse(grund.karna_sympy({'kod': 'resultat = 1/0', 'svar': '1'})[0], 'fel i koden')
        self.assertFalse(grund.karna_sympy({'kod': 'x = 1', 'svar': '1'})[0], 'resultat saknas')
        self.assertFalse(grund.karna_sympy({'kod': 'resultat = 1'})[0], 'svaret saknas')
        ok_, skal = grund.karna_sympy({'kod': 'while True: pass', 'svar': '1'}, tidsgrans=2)
        self.assertFalse(ok_)
        self.assertIn('tidsgräns', skal)


    def test_sympy_kor_bara_rakneuttryck(self):
        # säkerhet 2026-12-22: koden är skriven av modellen, som läst kursens PDF:er
        nej = ['import os\nresultat = 1', 'from os import path\nresultat = 1', 'from sympy import sympify\nresultat = 1',
               'resultat = open("/etc/passwd")', 'resultat = eval("1")', '__import__("os")\nresultat = 1',
               'resultat = solve("__import__(\'os\').getcwd()")', 'resultat = sympify("1")', 'resultat = S("1")',
               'resultat = ().__class__', 'g = (i for i in [1])\nresultat = g.gi_frame', 'resultat = (lambda: 1).func_globals',
               'resultat = lambdify([], 1)', 'resultat = Matrix(["ope" + "n"])', 'x = symbols("open")\nresultat = 1',
               'resultat = symbols(f"{1}")', 'def f(): pass\nresultat = 1', 'class A: pass\nresultat = 1', 'resultat = "{0}".format(1)',
               'resultat = getattr(1, "real")', 'with x: pass\nresultat = 1', 'try:\n    resultat = 1\nexcept: pass']
        for kod in nej:
            ok_, skal = grund.karna_sympy({'kod': kod, 'svar': '1'})
            self.assertFalse(ok_, kod)
            self.assertNotIn('koden gick inte att köra', skal, 'stoppas före körningen: ' + kod)
        self.assertIsNotNone(grund.karna_kod_fel('resultat = 1', '__import__("os").getcwd()'), 'svaret kontrolleras också')
        # former som riktiga exempel använder (LA2)
        for kod, svar in [('from itertools import combinations\na = symbols("a")\nM = Matrix([[a, 0], [0, 1]])\nresultat = [M[list(r), :].rank() for r in combinations(range(2), 1)]', '[1, 1]'),
                          ('f = Function("f")\nx = symbols("x")\nresultat = f(x).diff(x).subs(f(x), x**2).doit().subs(x, 3)', '6'),
                          ('A = Matrix([[3, 1], [1, 3]])\nresultat = sorted(A.eigenvals().keys())', '[2, 4]')]:
            self.assertEqual(grund.karna_sympy({'kod': kod, 'svar': svar}), (True, None), kod)

    def test_sympy_text_som_byggs_ihop_och_minnet_stoppas(self):
        # säkerhet 2026-12-24: granskaren kom förbi vitlistan med text ur en symbols namn
        ihop = 'x = symbols("ab")\nresultat = S(x.name + x.name)'
        self.assertIn('attributet name', grund.karna_kod_fel(ihop, '1'))
        self.assertIsNotNone(grund.karna_kod_fel('x = symbols("ab")\nresultat = list(x.assumptions0)', '1'))
        orig, grund.karna_kod_fel = grund.karna_kod_fel, lambda *a: None
        try:
            ok_, skal = grund.karna_sympy({'kod': ihop, 'svar': '1'})
        finally:
            grund.karna_kod_fel = orig
        self.assertIn('text som uttryck', skal, 'stoppas också när koden körs')
        ok_, skal = grund.karna_sympy({'kod': 'resultat = len([0]*10**9)', 'svar': '10**9'})
        self.assertIn('MemoryError', skal)
        for kod, svar in [('t = symbols("t")\nA = Matrix([[4, -2], [1, 1]])\nresultat = ((A*t).exp()*Matrix([1, 1])).applyfunc(expand)', 'Matrix([exp(2*t), exp(2*t)])'),
                          ('x = symbols("x")\nresultat = integrate(x*exp(x), (x, 0, 1))', '1'),
                          ('x = symbols("x")\nf = Function("f")\nresultat = dsolve(f(x).diff(x) - f(x), f(x), ics={f(0): 2}).rhs', '2*exp(x)'),
                          ('resultat = nsimplify(0.5) + Float(1.5)', '2')]:
            self.assertEqual(grund.karna_sympy({'kod': kod, 'svar': svar}), (True, None), kod)

    def test_svg_vitlistan_ar_samma_i_sidan(self):
        import re
        with open(os.path.join(HAR, '..', 'sida', 'logik.js'), encoding='utf-8') as f:
            js = f.read()
        lista = lambda namn: set(' '.join(re.findall(r"'([^']*)'", re.search(r'var %s = (.*?)\.split' % namn, js, re.S).group(1))).split())
        self.assertEqual(lista('SVG_ELEMENT'), grund.SVG_ELEMENT)
        self.assertEqual(lista('SVG_ATTRIBUT'), grund.SVG_ATTRIBUT)

    def test_bra_innehall_godkanns_och_sympy_stannar_i_mellanresultatet(self):
        k, skal = self.kontroll([self.innehall(), self.innehall('M3', ova=['1.3'])])
        self.assertEqual(skal, [])
        self.assertEqual(sorted(k), ['M1', 'M3'])
        self.assertNotIn('sympy', k['M1']['exempel'])
        self.assertEqual(k['M1']['exempel']['kalla'], {'egen': True})
        self.assertEqual(k['M1']['ova'], ['1.1', '1.2'])
        self.assertEqual(sorted(k['M1']), ['exempel', 'fallgrop', 'ova', 'steg', 'varfor'])

    def test_kontrollen_lagar_smafel(self):
        o = self.innehall(ova=['1.1', '1.3', '9.9', '1.1'])  # 1.3 hör till avsnitt 1.2, inte M1:s
        o['exempel']['kalla'] = {'sida': 3}
        k, skal = self.kontroll([o])
        self.assertEqual(k['M1']['ova'], ['1.1'], 'andra avsnitt, okända och dubbla bort')
        self.assertEqual(k['M1']['exempel']['kalla'], {'egen': True})
        self.assertTrue(skal)
        k, _ = self.kontroll([self.innehall(fallgrop=None)])
        self.assertNotIn('fallgrop', k['M1'], 'fallgropen är valfri')

    def test_det_som_inte_gar_att_laga_ger_operationen_utan_kapitelinnehall(self):
        andringar = [lambda o: o.update(steg=[]), lambda o: o.update(steg=['  ']), lambda o: o.pop('varfor'),
                     lambda o: o.update(varfor={'text': 'x', 'kalla': {'ruta': 'Sats 9.9'}}),
                     lambda o: o.update(varfor={'text': '', 'kalla': {'ruta': 'Sats 1.2'}}),
                     lambda o: o['exempel'].update(steg=[]), lambda o: o['exempel'].update(svar=''),
                     lambda o: o['exempel'].update(uppgift='Som i tentan 24-06-01.'),
                     lambda o: o['exempel'].pop('sympy'), lambda o: o.update(exempel=None)]
        for andra in andringar:
            o = self.innehall(); andra(o)
            k, skal = self.kontroll([o, self.innehall('M3', ova=[])])
            self.assertEqual(sorted(k), ['M3'], o)
            self.assertTrue(skal)
        k, skal = self.kontroll([self.innehall('M2'), self.innehall()])
        self.assertEqual(sorted(k), ['M1'], 'M2 hör inte till kapitlet')
        k, skal = self.kontroll([self.innehall()], sympy=lambda s: (False, 'svaret stämmer inte'))
        self.assertEqual(k, {})
        self.assertIn('svaret stämmer inte', skal[0])
        k, _ = self.kontroll([self.innehall(exempel=dict(self.innehall()['exempel'], sympy=None))], sympy=grund.karna_sympy)
        self.assertEqual(sorted(k), ['M1'], 'sympy: null tillåts')
        self.assertEqual(grund.karna_kapitel_kontroll('trasigt', {'M1': ['1.1']}, {}, set(), [], None)[0], {})

    def test_namnbyte_kapitlets_kontroll_och_sammanslagning_med_nya_namnet(self):
        gammal = self.kontroll([self.innehall()])
        ny = grund.karna_kapitel_kontroll({'metoder': [self.innehall()]}, {'M1': ['1.1'], 'M3': ['2.1', '1.2']},
                                          {'1.1': ['1.1', '1.2'], '1.2': ['1.3'], '2.1': ['2.1']},
                                          {'Definition 1.1', 'Sats 1.2'}, ['24-06-01'], lambda s: (True, None))
        self.assertEqual(gammal[0], ny[0])
        self.assertEqual(sorted(ny[0]), ['M1'])
        # överblicken och kapitlets resultat med nya namnet, och ett uppdrag ur en överblick med nya namnet
        arb, upp = self.med_overblick(nytt(self.overblick()))
        self.assertEqual([x['avsnitt'] for x in self.kapitelgrupp(arb, kapitel=['1'])], ['karna-kapitel'])
        rm = os.path.join(arb, 'resultat')
        json.dump({'metoder': [self.innehall()]}, open(os.path.join(rm, 'karna-kap1.json'), 'w'))
        json.dump({'metoder': [{'id': 'M1', 'godkand': True}]}, open(os.path.join(rm, 'karna-granskning-kap1.json'), 'w'))
        km = os.path.join(arb, '..', 'kurs-kap-ny')
        self.assertEqual(grund.sammanstall(arb, km), [])
        ka = json.load(open(os.path.join(km, 'karna.json')))
        self.assertEqual(ka['metoder'][0]['steg'], ['Addera koordinatvis.'])
        self.assertEqual(ka['grupper'], nytt(self.overblick())['grupper'])

    def test_sammanstall_slar_ihop_overblick_och_kapitel(self):
        arb, upp = self.med_overblick()
        rm = os.path.join(arb, 'resultat')
        fore = open(os.path.join(rm, 'karna.json')).read()
        json.dump({'operationer': [self.innehall(), self.innehall('M3', ova=['1.3'])]}, open(os.path.join(rm, 'karna-kap1.json'), 'w'))
        km = os.path.join(arb, '..', 'kurs-kap')
        self.assertEqual(grund.sammanstall(arb, km), [])
        self.assertFalse(any('steg' in o for o in json.load(open(os.path.join(km, 'karna.json')))['metoder']), 'utan granskning: bara överblick')
        json.dump({'operationer': [{'id': 'M1', 'godkand': True}, {'id': 'M3', 'godkand': False, 'skal': 'fel formel'}]},
                  open(os.path.join(rm, 'karna-granskning-kap1.json'), 'w'))
        rad = grund.fyll(arb, km, os.path.join(arb, '..', 'ut-kap'), os.path.join(arb, 'bilder.json'))
        self.assertEqual(rad['fel'], 0, rad)
        self.assertEqual(rad['karna_kapitel'], {'1': 'ok: 1 av 2 metoder, 1 underkänd av granskaren'})
        ka = json.load(open(os.path.join(km, 'karna.json')))
        ov = self.overblick()
        self.assertEqual([o['id'] for o in ka['metoder']], ['M1', 'M2', 'M3'], 'id:n och ordning oförändrade')
        self.assertEqual(ka['grupper'], nytt(ov)['grupper'])
        for o, f in zip(ka['metoder'], ov['operationer']):
            self.assertEqual({x: o[x] for x in ('namn', 'avsnitt', 'nar', 'tentor')}, {x: f[x] for x in ('namn', 'avsnitt', 'nar', 'tentor')})
        k1, k3 = ka['metoder'][0], ka['metoder'][2]
        self.assertEqual(k1['steg'], ['Addera koordinatvis.'])
        self.assertNotIn('sympy', k1['exempel'])
        self.assertTrue(k1['kontroll']['granskad'])
        self.assertNotIn('steg', k3, 'underkänd: kvar som ren överblick')
        self.assertEqual(k3['kontroll'], ov['operationer'][2]['kontroll'])
        self.assertEqual(open(os.path.join(rm, 'karna.json')).read(), fore, 'överblicken skrivs aldrig om')
        kk = json.load(open(os.path.join(rm, 'karna-kapitel-kontroll.json')))
        self.assertEqual(kk['1']['godkanda'], ['M1'])
        self.assertEqual(kk['1']['metoder'], 2, 'räknaren heter metoder (pluggvy 04)')
        self.assertNotIn('operationer', kk['1'])
        # gamla mellanresultat (räknaren operationer) loggas som förut
        gammal = dict(kk['1']); gammal['operationer'] = gammal.pop('metoder')
        json.dump({'1': gammal}, open(os.path.join(rm, 'karna-kapitel-kontroll.json'), 'w'))
        rad = grund.fyll(arb, km, os.path.join(arb, '..', 'ut-kap-gammal'), os.path.join(arb, 'bilder.json'))
        self.assertEqual(rad['karna_kapitel'], {'1': 'ok: 1 av 2 metoder, 1 underkänd av granskaren'})
        # samma utfall nästa gång, utan att sympy körs om
        datum = k1['kontroll']['granskad']
        orig = grund.karna_sympy
        grund.karna_sympy = lambda *a, **k: self.fail('sympy körs om')
        try:
            grund.sammanstall(arb, km)
        finally:
            grund.karna_sympy = orig
        self.assertEqual(json.load(open(os.path.join(km, 'karna.json')))['metoder'][0]['kontroll']['granskad'], datum)

    # Kort karna-korning/04: figurerna i kapitlets kontroll, uppdrag och granskning (rena kontrollen: KarnaFigur).

    def test_figurvalet_i_uppdraget(self):
        arb, upp = self.med_overblick()
        d = json.load(open(self.kapitelgrupp(arb, kapitel=['1'])[0]['fil']))['karna_kapitel']
        self.assertEqual(d['figur'], 'platta', 'kursens val (platta)')
        for inst, vant in (({'figur': '3d'}, '3d'), ({}, 'platta'), (None, 'platta')):
            u = json.load(open(os.path.join(arb, 'uppdrag.json')))
            if inst is None:
                u['kurs'].pop('installningar', None)
            else:
                u['kurs']['installningar'] = inst
            json.dump(u, open(os.path.join(arb, 'uppdrag.json'), 'w'))
            d = json.load(open(self.kapitelgrupp(arb, kapitel=['1'])[0]['fil']))['karna_kapitel']
            self.assertEqual(d['figur'], vant, inst)
        # granskaren får samma val
        json.dump({'metoder': [self.innehall()]}, open(os.path.join(arb, 'resultat', 'karna-kap1.json'), 'w'))
        gr = self.kapitelgrupp(arb, kapitel=['1'])
        self.assertEqual(gr[0]['avsnitt'], 'karna-kapitel-granska')
        self.assertEqual(json.load(open(gr[0]['fil']))['karna_kapitel']['figur'], 'platta')

    def test_fel_figur_tar_bara_bort_figuren_i_kapitlets_kontroll(self):
        bra = self.innehall(figur=SVG_BRA, figur3d=F3D_BRA)
        k, skal = self.kontroll([bra, self.innehall('M3', ova=['1.3'])])
        self.assertEqual(skal, [])
        self.assertEqual((k['M1']['figur'], k['M1']['figur3d']), (SVG_BRA, F3D_BRA))
        trasig = self.innehall(figur=SVG_BRA.replace('<circle ', '<circle onload="x" '), figur3d={'objekt': []})
        k, skal = self.kontroll([trasig, self.innehall('M3', ova=['1.3'])])
        self.assertEqual(sorted(k), ['M1', 'M3'], 'metoden står kvar')
        self.assertEqual(k['M1']['steg'], ['Addera koordinatvis.'])
        self.assertNotIn('figur', k['M1'])
        self.assertNotIn('figur3d', k['M1'])
        self.assertEqual(len(skal), 2)
        self.assertTrue(all(s.startswith('M1: figur') for s in skal), skal)
        # figurerna i en metod som stoppas av annat följer inte med
        k, _ = self.kontroll([self.innehall(steg=[], figur=SVG_BRA)])
        self.assertEqual(k, {})

    def test_granskaren_underkanner_bara_figuren(self):
        arb, upp = self.med_overblick()
        rm = os.path.join(arb, 'resultat')
        json.dump({'metoder': [self.innehall(figur=SVG_BRA, figur3d=F3D_BRA), self.innehall('M3', ova=['1.3'], figur=SVG_BRA.replace('M1', 'M3'))]},
                  open(os.path.join(rm, 'karna-kap1.json'), 'w'))
        json.dump({'metoder': [{'id': 'M1', 'godkand': True, 'skal': None, 'figur': False, 'figur_skal': 'Vektorn v ritas som (1, 2).'},
                               {'id': 'M3', 'godkand': True, 'skal': None, 'figur': True}]},
                  open(os.path.join(rm, 'karna-granskning-kap1.json'), 'w'))
        km = os.path.join(arb, '..', 'kurs-figur')
        grund.karna_sympy, orig = (lambda s: (True, None)), grund.karna_sympy
        try:
            rad = grund.fyll(arb, km, os.path.join(arb, '..', 'ut-figur'), os.path.join(arb, 'bilder.json'))
        finally:
            grund.karna_sympy = orig
        self.assertEqual(rad['fel'], 0, rad)
        ka = {o['id']: o for o in json.load(open(os.path.join(km, 'karna.json')))['metoder']}
        self.assertEqual(ka['M1']['steg'], ['Addera koordinatvis.'], 'metoden godkänd')
        self.assertNotIn('figur', ka['M1'])
        self.assertNotIn('figur3d', ka['M1'])
        self.assertEqual(ka['M3']['figur'], SVG_BRA.replace('M1', 'M3'), 'godkänd figur står kvar')
        kk1 = json.load(open(os.path.join(rm, 'karna-kapitel-kontroll.json')))['1']
        self.assertIn('M1: figuren borttagen av granskaren: Vektorn v ritas som (1, 2).', kk1['skal'])
        self.assertEqual(kk1['godkanda'], ['M1', 'M3'])


class KarnaFigur(unittest.TestCase):
    """Kort karna-korning/04: figuren enligt figurvalet. Skrivaren får figurvalet i uppdraget; kontrollen i fyll
    släpper bara igenom säkra figurer (SVG:n sätts rakt in i sidan), och ett fel tar bara bort figuren."""

    def figur(self, **falt):
        return grund.karna_figur(dict({'id': 'M1'}, **falt))


    def test_bra_figurer_star_kvar_bada_typerna(self):
        falt, skal = self.figur(figur='  ' + SVG_BRA + '\n', figur3d=F3D_BRA)
        self.assertEqual(skal, [])
        self.assertEqual(falt, {'figur': SVG_BRA, 'figur3d': F3D_BRA})
        self.assertEqual(self.figur(), ({}, []), 'ingen figur: inget att säga')
        self.assertEqual(self.figur(figur=None, figur3d=None), ({}, []))
        self.assertEqual(self.figur(figur3d={'objekt': [{'typ': 'punkt', 'p': [0, 0, 0]}]})[0],
                         {'figur3d': {'objekt': [{'typ': 'punkt', 'p': [0, 0, 0]}]}}, 'axlar är valfritt')
        # svg utan namnrymd (som i HTML) går också
        utan = SVG_BRA.replace(' xmlns="http://www.w3.org/2000/svg"', '')
        self.assertEqual(self.figur(figur=utan)[0], {'figur': utan})
        # transform med translate, rotate, scale och matrix med tal går
        tr = SVG_BRA.replace('<g ', '<g transform="translate(10, -2.5) rotate(-30 5 5) scale(1.5) matrix(1 0 0 1 0 0)" ')
        self.assertEqual(self.figur(figur=tr), ({'figur': tr}, []))
        # aria-label är text (inte CSS), så parenteser går där
        al = SVG_BRA.replace('aria-label="Vektorerna u och v"', 'aria-label="u = (3, 0) och v = (1, 1)"')
        self.assertEqual(self.figur(figur=al), ({'figur': al}, []))

    def test_instruktionen_raknar_upp_hela_vitlistan(self):
        # skrivaren ska få veta alla regler kontrollen ställer (BYGGKORNING-AGENTER.md, karna-kapitel)
        doc = open(os.path.join(os.path.dirname(HAR), 'docs', 'BYGGKORNING-AGENTER.md'), encoding='utf-8').read()
        doc = doc[doc.index('- `figur` / `figur3d`'):doc.index('- Svara med en rad: antal metoder, antal figurer')]
        for namn in sorted(grund.SVG_ELEMENT | grund.SVG_ATTRIBUT) + ['viewBox` krävs', 'class', 'style', '\\']:
            self.assertIn('`%s' % namn, doc, namn)
        # exemplet i instruktionen (utan utelämningen) klarar kontrollen
        ex = json.loads('{' + re.search(r'`("figur": "<svg.*?</svg>")`', doc).group(1).replace('…', '') + '}')
        self.assertEqual(self.figur(**ex)[1], [])

    def underkand_svg(self, svg, ord=None):
        falt, skal = self.figur(figur=svg, figur3d=F3D_BRA)
        self.assertNotIn('figur', falt, str(svg)[:200])
        self.assertEqual(falt.get('figur3d'), F3D_BRA, 'den andra figuren står kvar')
        self.assertEqual(len(skal), 1, skal)
        self.assertTrue(skal[0].startswith('figur (SVG) borttagen: '), skal)
        if ord:
            self.assertIn(ord, skal[0])

    def test_svg_som_kan_kora_skript_eller_hamta_nagot_tas_bort(self):
        B = SVG_BRA
        for svg, ord in [
                (B.replace('<title>', '<script>alert(1)</script><title>'), 'script'),
                (B.replace('<circle ', '<circle onload="alert(1)" '), 'onload'),
                (B.replace('<circle ', '<circle ONCLICK="alert(1)" '), 'ONCLICK'),
                (B.replace('<circle ', '<circle style="fill:red" '), 'style'),
                (B.replace('<title>', '<style>text{fill:red}</style><title>'), 'style'),
                (B.replace('<title>', '<a href="https://exempel.se"><text>x</text></a><title>'), ' a'),
                (B.replace('<circle ', '<circle href="#x" '), 'href'),
                (B.replace('<svg ', '<svg xmlns:xlink="http://www.w3.org/1999/xlink" ').replace('<circle ', '<circle xlink:href="#x" '), 'href'),
                (B.replace('<title>', '<image href="https://exempel.se/a.png"/><title>'), 'image'),
                (B.replace('<title>', '<use href="#pil-M1"/><title>'), 'use'),
                (B.replace('<title>', '<foreignObject><div>x</div></foreignObject><title>'), 'foreignObject'),
                (B.replace('<title>', '<animate attributeName="x" to="1"/><title>'), 'animate'),
                (B.replace('<title>', '<set attributeName="x" to="1"/><title>'), 'set'),
                (B.replace('marker-end="url(#pil-M1)"', 'marker-end="url(https://exempel.se/a.svg#p)"'), 'url'),
                (B.replace('marker-end="url(#pil-M1)"', 'marker-end="url(#finns-inte-M1)"'), 'finns-inte-M1'),
                (B.replace('fill="#B45309"', 'fill="url(#pil-M1)"'), 'url'),
                # CSS-escape och teckenreferenser förbi url(-kontrollen (presentationsattribut tolkas som CSS)
                (B.replace('fill="#B45309"', 'fill="u\\72 l(https://exempel.se/f.svg#g)"'), 'tecknet \\'),
                (B.replace('marker-end="url(#pil-M1)"', 'marker-end="\\75rl(https://exempel.se/m.svg#m)"'), 'tecknet \\'),
                (B.replace('stroke="#1F2328"', 'stroke="ur\\l(https://exempel.se/s.svg#g)"'), 'tecknet \\'),
                (B.replace('fill="#B45309"', 'fill="u&#92;72 l(https://exempel.se/f.svg#g)"'), 'tecknet \\'),
                (B.replace('stroke="#1F2328"', 'stroke="ur&#92;l(#pil-M1)"'), 'tecknet \\'),
                # parenteser bara i transform (med tal) och som url(#id) i marker-*
                (B.replace('fill="#B45309"', 'fill="image-set(\'https://exempel.se/a.png\')"'), 'transform'),
                (B.replace('fill="#B45309"', 'fill="src(https://exempel.se/a.png)"'), 'transform'),
                (B.replace('fill="#B45309"', 'fill="ur&#108;&#40;https://exempel.se/a.svg#g)"'), 'transform'),
                (B.replace('<g ', '<g transform="translate(url(https://exempel.se/a.svg))" '), 'transform'),
                (B.replace('<g ', '<g transform="skewX(30)" '), 'transform'),
                (B.replace('<g ', '<g transform="rotate(10" '), 'transform'),
                (B.replace('<circle ', '<circle class="javascript:x" '), None),
                (B.replace('u = (3, 0)', 'javascript:alert(1)'), 'javascript'),
                (B.replace('aria-label="Vektorerna u och v"', 'aria-label="&#106;avascript:alert(1)"'), 'javascript'),
                (B.replace('aria-label="Vektorerna u och v"', 'aria-label="java\tscript:x"'), 'javascript'),
        ]:
            self.underkand_svg(svg, ord)

    def test_svg_med_fel_form_tas_bort(self):
        B = SVG_BRA
        for svg, ord in [
                ('<!DOCTYPE svg [<!ENTITY x "y">]>' + B, '<!'),
                (B.replace('<title>', '<!-- kommentar --><title>'), '<!'),
                (B.replace('u = (3, 0)', '<![CDATA[u]]>'), '<!'),
                ('<?xml version="1.0"?>' + B, '<?'),
                (B.replace('<title>', '<?xml-stylesheet href="a.css"?><title>'), '<?'),
                ('<div>' + B + '</div>', '<svg'),
                (B + '<img src=x>', '</svg>'),
                (B.replace('</g>', ''), 'XML'),
                (B.replace(' viewBox="0 0 360 260"', '', 1), 'viewBox'),
                (B.replace('xmlns="http://www.w3.org/2000/svg"', 'xmlns="http://www.w3.org/1999/xhtml"'), 'namnrymd'),
                (B.replace('<title>', '<h:b xmlns:h="http://www.w3.org/1999/xhtml">x</h:b><title>'), 'namnrymd'),
                (B.replace('<title>u och v</title>', '<title><text>u</text></title>'), 'title'),
                (B.replace('id="pil-M1"', 'id="main"').replace('url(#pil-M1)', 'url(#main)'), 'id'),
                (B.replace('</svg>', '<text>' + 'å' * 10000 + '</text></svg>'), '20000'),
        ]:
            self.underkand_svg(svg, ord)
        for x in (7, ['<svg/>'], {'svg': 1}, ''):
            self.underkand_svg(x)

    def underkand_3d(self, f3d, ord=None):
        falt, skal = self.figur(figur=SVG_BRA, figur3d=f3d)
        self.assertEqual(falt, {'figur': SVG_BRA}, f3d)
        self.assertEqual(len(skal), 1, skal)
        self.assertTrue(skal[0].startswith('figur3d borttagen: '), skal)
        if ord:
            self.assertIn(ord, skal[0])

    def test_figur3d_bara_kanda_objekt_och_tal(self):
        def med(**o):
            return {'objekt': [dict({'typ': 'vektor', 'till': [1, 2, 3]}, **o)]}
        nan = float('nan')
        for f3d, ord in [
                ('<svg/>', None), ([], None), ({}, 'objekt'), ({'objekt': []}, 'objekt'),
                ({'objekt': [{'typ': 'punkt', 'p': [0, 0, 0]}] * 13}, '12'),
                (dict(F3D_BRA, farg='red'), 'farg'), (dict(F3D_BRA, axlar='ja'), 'axlar'),
                ({'objekt': [{'typ': 'kub', 'p': [0, 0, 0]}]}, 'kub'), ({'objekt': ['vektor']}, None),
                (med(farg='red'), 'farg'), (med(onclick='x'), 'onclick'),
                ({'objekt': [{'typ': 'plan', 'normal': [0, 0, 1], 'punkt': [0, 0, 0], 'fran': [0, 0, 0]}]}, 'fran'),
                ({'objekt': [{'typ': 'plan', 'normal': [0, 0, 1]}]}, 'punkt'),
                (med(till=[1, 2]), 'till'), (med(till=[1, 2, '3']), 'till'), (med(till=[True, 0, 0]), 'till'),
                (med(till=[nan, 0, 0]), 'till'), (med(till=[float('inf'), 0, 0]), 'till'),
                (med(till=[10 ** 400, 0, 0]), 'till'), (med(till=[0, 2e6, 0]), 'till'),
                (med(fran=[0, 0]), 'fran'), (med(fran=None), 'fran'),
                (med(etikett='x' * 31), 'etikett'), (med(etikett=7), 'etikett'),
        ]:
            self.underkand_3d(f3d, ord)
        self.assertEqual(self.figur(figur3d=med(etikett='x' * 30))[1], [], '30 tecken går')


class Sparr(unittest.TestCase):
    """Kort 6.6/06 (a): ett bygge från portalen avstår när Mina kurser redan har ett färskt bygge igång."""
    nu = '2026-12-13T14:10:00Z'
    ind = {'del': 'grund', 'kapitel': ['3'], 'kalla': 'portal'}

    def status(self, s, uppdaterad='2026-12-13T14:09:00Z', kapitel=('2',)):
        return {'status': s, 'del': 'grund', 'startad': uppdaterad, 'uppdaterad': uppdaterad, 'kapitel': list(kapitel)}

    def test_farskt_bygge_i_mina_kurser_stoppar(self):
        ko = {'poster': [{'typ': 'kapitel', 'nr': '4'}], 'pagar': {'typ': 'kapitel', 'nr': '3'}, 'pausad': False, 'fel': None}
        for s in ('startar', 'kör'):
            ut = grund.sparr(self.status(s), ko, self.ind, self.nu)
            self.assertIsNotNone(ut, s)
            k = ut['ko']
            self.assertEqual(k['pagar'], {'typ': 'kapitel', 'nr': '2', 'kalla': 'mina-kurser', 'startad': '2026-12-13T14:09:00Z'}, 'portalen visar det som faktiskt byggs')
            self.assertEqual(k['poster'], [{'typ': 'kapitel', 'nr': '3'}, {'typ': 'kapitel', 'nr': '4'}], 'portalens bygge står först i kön')
            self.assertIn('kapitel 2', ut['text'])

    def test_samma_kapitel_laggs_inte_i_kon_igen(self):
        ko = {'poster': [], 'pagar': {'typ': 'kapitel', 'nr': '2'}}
        ut = grund.sparr(self.status('startar'), ko, dict(self.ind, kapitel=['2']), self.nu)
        self.assertEqual(ut['ko']['poster'], [])
        self.assertEqual(ut['ko']['pagar']['nr'], '2')

    def test_avsnitt_som_pagar(self):
        ut = grund.sparr(self.status('startar', kapitel=('2.3',)), None, self.ind, self.nu)
        self.assertEqual(ut['ko']['pagar'], {'typ': 'avsnitt', 'nr': '2.3', 'kalla': 'mina-kurser', 'startad': '2026-12-13T14:09:00Z'})
        self.assertEqual(ut['ko']['poster'], [{'typ': 'kapitel', 'nr': '3'}])

    def test_ingen_sparr(self):
        ko = {'poster': [], 'pagar': {'typ': 'kapitel', 'nr': '3'}}
        fall = [
            (self.status('startar'), dict(self.ind, kalla=None), 'utan kalla portal (Mina kurser eller äldre portal)'),
            (self.status('startar', uppdaterad='2026-12-13T13:59:00Z'), self.ind, 'startar äldre än 10 min (tyst)'),
            (self.status('kör', uppdaterad='2026-12-13T13:44:00Z'), self.ind, 'kör äldre än 25 min (tyst)'),
            (self.status('klar'), self.ind, 'inget pågår'),
            (self.status('fel'), self.ind, 'senaste bygget blev fel'),
            (None, self.ind, 'ingen status'),
            (self.status('startar'), dict(self.ind, del_='x', **{'del': 'videor'}), 'videosök'),
        ]
        for st, ind, varfor in fall:
            self.assertIsNone(grund.sparr(st, ko, ind, self.nu), varfor)

    def test_kor_inom_25_min_stoppar(self):
        self.assertIsNotNone(grund.sparr(self.status('kör', uppdaterad='2026-12-13T13:50:00Z'), None, self.ind, self.nu))

    def test_cli(self):
        import subprocess
        rot = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        u = subprocess.run([sys.executable, os.path.join(rot, 'bygg', 'grund.py'), 'sparr', json.dumps(self.status('kör')), 'null',
                            json.dumps(self.ind), self.nu], capture_output=True, text=True, check=True).stdout
        self.assertEqual(json.loads(u)['ko']['pagar']['nr'], '2')
        u = subprocess.run([sys.executable, os.path.join(rot, 'bygg', 'grund.py'), 'sparr', 'null', 'null',
                            json.dumps(self.ind), self.nu], capture_output=True, text=True, check=True).stdout
        self.assertIsNone(json.loads(u))
