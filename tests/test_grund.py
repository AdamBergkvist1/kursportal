"""Tester för bygg/grund.py: förbered -> (låtsade AI-resultat) -> sammanställ -> giltig kursmapp -> portal."""
import json, os, shutil, sys, tempfile, unittest

HAR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HAR, '..', 'bygg'))
import grund, bygg, bilder  # noqa: E402

BOK = os.path.join(HAR, 'fixtur', 'bok', 'testbok.pdf')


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

    def test_sammanstall_utan_ai_resultat_ger_giltig_kurs(self):
        km = os.path.join(self.tmp, 'kurs0')
        self.assertEqual(grund.sammanstall(self.arbete, km), [])
        u = json.load(open(os.path.join(km, 'uppgifter.json')))
        self.assertEqual(sorted(u), ['1.1', '1.2', '1.3', '2.1'])
        self.assertTrue(all(x['inlast'] is False for x in u.values()), 'grundportalen: inga uppgifter inlästa än')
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
        # finns blir kvar, och tentauppgifterna får sina operationer ur kopplingarna
        karna = {'grupper': [{'rubrik': 'Vektorer', 'operationer': ['K1', 'K2']}], 'regler': [], 'operationer': [
            {'id': 'K1', 'namn': 'Addera vektorer', 'avsnitt': ['1.1', '9.9'], 'nar': 'n', 'givet': 'g', 'sokt': 's',
             'tentor': [{'tenta': '25-01-10', 'nr': '1'}, {'tenta': '25-01-10', 'nr': '7'}, {'tenta': '99-01-01', 'nr': '1'}], 'kontroll': {'auto': True, 'granskad': '2026-11-11'}},
            {'id': 'K2', 'namn': 'Rita', 'avsnitt': ['1.1'], 'nar': 'n', 'givet': 'g', 'sokt': 's', 'tentor': [{'tenta': '24-06-01', 'nr': '1'}], 'kontroll': {'auto': True, 'granskad': '2026-11-11'}}]}
        json.dump(karna, open(os.path.join(r, 'karna.json'), 'w'))
        self.assertEqual(grund.sammanstall(arbete, km), [])
        ka = json.load(open(os.path.join(km, 'karna.json')))
        self.assertEqual(ka['operationer'][0]['tentor'], [{'tenta': '25-01-10', 'nr': '1'}], 'kopplingar till uppgifter som inte finns tas bort')
        self.assertEqual(ka['operationer'][0]['avsnitt'], ['1.1'])
        self.assertEqual(ka['operationer'][1]['tentor'], [], 'tentan 24-06-01 är inte inläst än')
        tk = json.load(open(os.path.join(km, 'tentor.json')))
        self.assertEqual(tk['tentor'][0]['uppgifter'][0]['operationer'], ['K1'])
        ids = grund.innehall(arbete, km, os.path.join(self.tmp, 'innehall-karna'))
        self.assertIn('karna', ids)
        dk = json.load(open(os.path.join(self.tmp, 'innehall-karna', 'karna.json')))
        self.assertEqual((dk['typ'], [o['id'] for o in dk['karna']['operationer']]), ('karna', ['K1', 'K2']))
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
        self.assertEqual(json.load(open(os.path.join(km, 'tentor.json')))['tentor'][1]['original']['uppgift'][0], karta[t['tentor'][1]['original']['uppgift'][0]])
        self.assertEqual(grund.validera.validera(km), [])
        self.assertTrue([a for k in st['kapitel'] for a in k['avsnitt'] if a['nr'] == '2.1'][0]['extra'])
        self.assertTrue(all(p.startswith('/_blob/') for p in json.load(open(os.path.join(km, 'struktur.json')))['sidbilder'].values()))
        self.assertEqual(json.load(open(os.path.join(km, 'kurs.json')))['examination']['granser']['5'], 32)
        ut = bygg.bygg(km, os.path.join(self.tmp, 'dist'))
        self.assertTrue(os.path.getsize(ut) > 100000)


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
            self.assertEqual(len(u['bok']['avsnitt']), 3)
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
        self.assertEqual([x['avsnitt'] for x in gr], ['A', 'B', 'D'], 'en bokgrupp, en tentaskrivare, ett blad-uppdrag')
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
        self.assertEqual([x['avsnitt'] for x in grund.grupper(arb, 'bild', kapitel=['1', '2'])], ['B', 'D'])

    def test_ett_kapitel_i_taget(self):
        # BESLUT 2026-11-06: utan angivet kapitel byggs nästa kapitel som inte är byggt
        arb, upp = self.arbete()
        gr = grund.grupper(arb, 'bild')
        self.assertEqual(json.load(open(gr[0]['fil']))['kapitel'], ['1'])
        self.assertEqual([k['kapitel'] for k in json.load(open(gr[0]['fil']))['uppgiftsgrupper']], ['1'])
        self.assertIn('B', [x['avsnitt'] for x in gr], 'tentornas uppgifter görs direkt, för överblicken')
        open(upp['uppgiftsgrupper'][0]['resultat'], 'w').write('{}')
        gr2 = grund.grupper(arb, 'bild')
        self.assertEqual([k['kapitel'] for k in json.load(open(gr2[0]['fil']))['uppgiftsgrupper']], ['2'])

    def test_tentornas_losningar_per_kapitel(self):
        arb, upp = self.arbete()
        # första omgången klar (ogranskad räcker, BESLUT 2026-11-07): uppgift 1 på båda tentorna hör till kapitel 1
        for t in upp['tentor']:
            json.dump({'id': t['id'], 'datum': t['datum'], 'uppgifter': [{'nr': '1', 'poang': 5, 'text': 'Beräkna.', 'avsnitt': ['1.2'], 'typ': 'Skalärprodukt',
                       'kontroll': {'auto': True, 'granskad': None}}]}, open(t['resultat'], 'w'))
        self.assertNotIn('E', [x['avsnitt'] for x in grund.grupper(arb, 'bild', kapitel=['2'])], 'inga tentauppgifter i kapitel 2')
        gr = grund.grupper(arb, 'bild', kapitel=['1'])
        e = [x for x in gr if x['avsnitt'] == 'E']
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
        self.assertEqual([x['avsnitt'] for x in grund.grupper(arb, 'bild', kapitel=['1']) if x['avsnitt'] == 'E'], [], 'klart: görs inte om')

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
