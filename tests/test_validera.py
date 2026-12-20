"""Tester för bygg/validera.py: kontrollen av dataformatet (docs/DATAFORMAT.md).

Fixturen i tests/fixtur/kurs är en påhittad kurs. Varje test ändrar en kopia av den och
kontrollerar att just det felet hittas.
"""
import copy, json, os, shutil, sys, tempfile, unittest

HAR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HAR, '..', 'bygg'))
import validera  # noqa: E402

FIXTUR = os.path.join(HAR, 'fixtur', 'kurs')


class Validera(unittest.TestCase):
    def setUp(self):
        self.mapp = tempfile.mkdtemp()
        for f in os.listdir(FIXTUR):
            src = os.path.join(FIXTUR, f)
            if os.path.isfile(src):
                shutil.copy(src, self.mapp)

    def tearDown(self):
        shutil.rmtree(self.mapp)

    def las(self, namn):
        return json.load(open(os.path.join(self.mapp, namn), encoding='utf-8'))

    def skriv(self, namn, data):
        json.dump(data, open(os.path.join(self.mapp, namn), 'w', encoding='utf-8'), ensure_ascii=False)

    def fel(self):
        return validera.validera(self.mapp)

    def har_fel(self, *ord):
        f = self.fel()
        traff = [x for x in f if all(o in x for o in ord)]
        self.assertTrue(traff, 'väntade fel med %r, fick %r' % (ord, f))

    # ---- fixturen är giltig ----
    def test_fixturen_ar_giltig(self):
        self.assertEqual(validera.validera(FIXTUR), [])

    # ---- filer ----
    def test_kurs_json_kravs(self):
        os.remove(os.path.join(self.mapp, 'kurs.json'))
        self.har_fel('kurs.json')

    def test_valfria_filer_far_saknas(self):
        for f in ['karta.json', 'videor.json', 'kurstext.json', 'tentor.json', 'karna.json']:
            os.remove(os.path.join(self.mapp, f))
        self.assertEqual(self.fel(), [])

    def test_trasig_json(self):
        open(os.path.join(self.mapp, 'karna.json'), 'w').write('{inte json')
        self.har_fel('karna.json')

    def test_minakurser_ska_vara_en_artefaktlank(self):
        k = self.las('kurs.json'); k['minakurser'] = 'javascript:alert(1)'; self.skriv('kurs.json', k)
        self.har_fel('kurs.json', 'minakurser')
        k['minakurser'] = 'https://claude.ai/artifact/Exempel14'; self.skriv('kurs.json', k)
        self.assertEqual(self.fel(), [])

    # ---- struktur ----
    def test_kursnamn_kravs(self):
        k = self.las('kurs.json'); k['namn'] = ''; self.skriv('kurs.json', k)
        self.har_fel('kurs.json', 'namn')

    def test_dubbla_avsnitt(self):
        s = self.las('struktur.json'); s['kapitel'][1]['avsnitt'].append(dict(s['kapitel'][0]['avsnitt'][0])); self.skriv('struktur.json', s)
        self.har_fel('1.1', 'dubbel')

    def test_ruta_med_okant_avsnitt(self):
        s = self.las('struktur.json'); s['rutor'][0]['avsnitt'] = '9.9'; self.skriv('struktur.json', s)
        self.har_fel('9.9')

    # ---- uppgifter ----
    def test_uppgift_med_okant_avsnitt(self):
        u = self.las('uppgifter.json'); u['1.1']['avsnitt'] = '7.7'; self.skriv('uppgifter.json', u)
        self.har_fel('1.1', '7.7')

    def test_uppgift_utan_kontroll(self):
        u = self.las('uppgifter.json'); del u['1.1']['kontroll']; self.skriv('uppgifter.json', u)
        self.har_fel('1.1', 'kontroll')

    # ---- Tentakärnan ----
    def test_ova_pekar_pa_okand_uppgift(self):
        k = self.las('karna.json'); k['metoder'][0]['ova'].append('9.99'); self.skriv('karna.json', k)
        self.har_fel('M1', '9.99')

    def test_tenta_pekar_fel(self):
        k = self.las('karna.json'); k['metoder'][0]['tentor'].append({'tenta': '26-01-15', 'nr': '7'}); self.skriv('karna.json', k)
        self.har_fel('M1', '26-01-15', '7')

    def test_karna_med_gamla_namnet_operationer(self):
        # pluggvy 02/04: fixturen har nya namnet metoder; karna.json och tentauppgifter med gamla namnet operationer
        # (också i grupperna) godkänns, och felen hittas lika
        k = json.loads(json.dumps(self.las('karna.json')).replace('"metoder"', '"operationer"')); self.skriv('karna.json', k)
        t = json.loads(json.dumps(self.las('tentor.json')).replace('"metoder"', '"operationer"')); self.skriv('tentor.json', t)
        self.assertEqual(validera.validera(self.mapp), [])
        k['operationer'][1]['kontroll']['granskad'] = None; k['grupper'][0]['operationer'].append('M99'); self.skriv('karna.json', k)
        self.har_fel('inte granskad')
        t['tentor'][0]['uppgifter'][0]['operationer'] = ['M99']; self.skriv('tentor.json', t)
        self.har_fel('metod M99')
        self.har_fel('gruppen pekar på M99')

    def test_karna_med_gamla_id_K(self):
        # pluggvy 13: karna.json och tentauppgifternas koppling med gamla id K<n> godkänns och läses som M<n>
        import re
        k = json.loads(re.sub(r'"M(\d+)"', r'"K\1"', json.dumps(self.las('karna.json')))); self.skriv('karna.json', k)
        t = json.loads(re.sub(r'"M(\d+)"', r'"K\1"', json.dumps(self.las('tentor.json')))); self.skriv('tentor.json', t)
        self.assertEqual(validera.validera(self.mapp), [])
        d, _ = validera.lasa(self.mapp)
        self.assertEqual([o['id'] for o in d['karna']['metoder']], ['M1', 'M2', 'M3', 'M4'])
        self.assertEqual(d['karna']['grupper'][1]['metoder'], ['M2', 'M3', 'M4'])
        self.assertEqual(d['tentor']['tentor'][0]['uppgifter'][1]['metoder'], ['M2', 'M3'])
        self.assertEqual([r.get('anvands_i') for r in d['karna']['regler']][:4], [['M1'], ['M1'], ['M1'], ['M2', 'M3']], 'räknereglernas används i (pluggvy 11)')
        t['tentor'][0]['uppgifter'][0]['metoder'] = ['K99']; self.skriv('tentor.json', t)
        self.har_fel('metod M99')
        k2 = validera.karna_metoder({'metoder': [{'id': 'K1', 'nar': 'Se K2 (och K99).', 'steg': ['Som K2, $K2 = 0$.']}, {'id': 'K2', 'nar': 'x'}]})
        self.assertEqual(k2['metoder'][0]['nar'], 'Se M2 (och K99).', 'hänvisningar till kärnans gamla id översätts')
        self.assertEqual(k2['metoder'][0]['steg'], ['Som M2, $K2 = 0$.'], 'aldrig i formler')
        self.assertEqual(validera.karna_metoder({'metoder': [{'id': 'M1', 'nar': 'Kretsen K1.'}]})['metoder'][0]['nar'], 'Kretsen K1.')

    def test_karna_kraver_granskning(self):
        k = self.las('karna.json'); k['metoder'][1]['kontroll']['granskad'] = None; self.skriv('karna.json', k)
        self.har_fel('M2', 'gransk')

    def test_varfor_kraver_kalla(self):
        k = self.las('karna.json'); del k['metoder'][0]['varfor']['kalla']; self.skriv('karna.json', k)
        self.har_fel('M1', 'källa')

    def test_metod_utan_steg_ar_overblick(self):
        """Överblicken byggs före kapitlen (BESLUT 2026-11-07): utan steg krävs inte varför och exempel."""
        k = self.las('karna.json'); o = k['metoder'][0]
        for f in ('steg', 'varfor', 'exempel', 'fallgrop'):
            o.pop(f, None)
        self.skriv('karna.json', k)
        self.assertEqual(self.fel(), [])

    def test_metod_med_steg_kraver_fortfarande_varfor(self):
        k = self.las('karna.json'); del k['metoder'][0]['varfor']; self.skriv('karna.json', k)
        self.har_fel('M1', 'varför')

    def test_kalla_med_okand_ruta(self):
        k = self.las('karna.json'); k['metoder'][0]['varfor']['kalla'] = {'ruta': 'Sats 9.9'}; self.skriv('karna.json', k)
        self.har_fel('Sats 9.9')

    def test_metod_saknas_i_grupper(self):
        k = self.las('karna.json'); k['grupper'][1]['metoder'] = ['M2']; self.skriv('karna.json', k)
        self.har_fel('M3', 'grupp')

    def test_dubbla_metoder(self):
        k = self.las('karna.json'); k['metoder'].append(copy.deepcopy(k['metoder'][0])); self.skriv('karna.json', k)
        self.har_fel('M1', 'dubbel')

    def test_provtenta_far_inte_finnas_i_exempel(self):
        t = self.las('tentor.json'); t['provtentor'] = ['26-01-15']; self.skriv('tentor.json', t)
        k = self.las('karna.json'); k['metoder'][0]['exempel']['uppgift'] += ' (som 26-01-15)'; self.skriv('karna.json', k)
        self.har_fel('M1', 'provtenta')

    def test_regel_anvands_i(self):
        # pluggvy 06: valfritt fält; finns det ska det vara en icke-tom lista med kända metoder
        k = self.las('karna.json'); k['regler'][0]['anvands_i'] = ['M1', 'M2']; self.skriv('karna.json', k)
        self.assertEqual(self.fel(), [])
        k['regler'][0]['anvands_i'] = ['M1', 'M9']; self.skriv('karna.json', k)
        self.har_fel('regel 1', 'M9')
        k['regler'][0]['anvands_i'] = []; self.skriv('karna.json', k)
        self.har_fel('regel 1', 'anvands_i')

    def test_regel_kraver_kalla(self):
        k = self.las('karna.json'); del k['regler'][0]['kalla']; self.skriv('karna.json', k)
        self.har_fel('regel', 'källa')

    # ---- tentor ----
    def test_tentauppgift_kraver_inte_granskning(self):
        # BESLUT 2026-11-07: bara Tentakärnan granskas oberoende, inte tentornas avskrift
        t = self.las('tentor.json'); t['tentor'][0]['uppgifter'][0]['kontroll']['granskad'] = None; self.skriv('tentor.json', t)
        self.assertEqual([x for x in self.fel() if 'gransk' in x], [])

    def test_tentauppgift_med_okand_metod(self):
        t = self.las('tentor.json'); t['tentor'][0]['uppgifter'][0]['metoder'] = ['M99']; self.skriv('tentor.json', t)
        self.har_fel('M99')

    def test_provtenta_maste_finnas(self):
        t = self.las('tentor.json'); t['provtentor'] = ['99-01-01']; self.skriv('tentor.json', t)
        self.har_fel('99-01-01')

    # ---- karta ----
    def test_koppling_boken_kraver_kalla(self):
        k = self.las('karta.json'); k['kopplingar'][0]['kalla'] = {'egen': True}; self.skriv('karta.json', k)
        self.har_fel('1.1', '1.2', 'boken')

    def test_karta_okand_typ(self):
        k = self.las('karta.json'); k['avsnitt']['1.1']['typ'] = 'viktig'; self.skriv('karta.json', k)
        self.har_fel('1.1', 'viktig')

    def test_begrepp_json_ignoreras(self):
        open(os.path.join(self.mapp, 'begrepp.json'), 'w').write('{inte json')
        self.assertEqual(self.fel(), [])

    def test_koppling_okant_avsnitt(self):
        k = self.las('karta.json'); k['kopplingar'][0]['till'] = '8.8'; self.skriv('karta.json', k)
        self.har_fel('8.8')

    # ---- videor ----
    def test_video_okant_avsnitt(self):
        v = self.las('videor.json'); v['videor'][0]['avsnitt'] = ['5.5']; self.skriv('videor.json', v)
        self.har_fel('testvid0001', '5.5')

    def test_karna_pekar_pa_okand_video(self):
        k = self.las('karna.json'); k['metoder'][0]['videor'] = [{'video': 'okand', 'tid': '0:10'}]; self.skriv('karna.json', k)
        self.har_fel('M1', 'okand')

    def test_karna_video_tid_maste_vara_verifierad(self):
        k = self.las('karna.json'); k['metoder'][0]['videor'] = [{'video': 'testvid0001', 'tid': '5:00'}]; self.skriv('karna.json', k)
        self.har_fel('M1', '5:00')


    # ---- Adams val 2026-11-02: lektionsuppgifter, position på sidan, 3D-figurer ----
    def test_lektionsuppgift_med_samling_och_bild(self):
        u = self.las('uppgifter.json')
        u['L1.1'] = {'avsnitt': '1.1', 'samling': 'Lektion 1', 'text': 'x', 'svar': 'y', 'bild': {'uppgift': 'lektioner/l1.png'}, 'kontroll': {'auto': True, 'granskad': None}}
        self.skriv('uppgifter.json', u)
        self.assertEqual(self.fel(), [])

    def test_samling_maste_vara_text(self):
        u = self.las('uppgifter.json'); u['1.1']['samling'] = 3; self.skriv('uppgifter.json', u)
        self.har_fel('1.1', 'samling')

    def test_position_mellan_0_och_1(self):
        st = self.las('struktur.json'); st['rutor'][0]['pos'] = {'y': 1.4, 'h': 0.1}; self.skriv('struktur.json', st)
        self.har_fel('Definition 1.1', 'pos')
        u = self.las('uppgifter.json'); u['1.1']['pos'] = {'y': 'mitten'}; self.skriv('uppgifter.json', u)
        self.har_fel('uppgift 1.1', 'pos')

    def test_avsnittets_startposition(self):
        st = self.las('struktur.json'); st['kapitel'][1]['avsnitt'][1]['pos'] = {'y': 1.4}; self.skriv('struktur.json', st)
        self.har_fel('avsnitt 2.2', 'pos')

    def test_figur3d_giltig(self):
        k = self.las('karna.json')
        k['metoder'][0]['figur3d'] = {'objekt': [{'typ': 'plan', 'normal': [0, 0, 1], 'punkt': [0, 0, 0]}, {'typ': 'vektor', 'till': [1, 2, 3], 'etikett': 'u'}]}
        self.skriv('karna.json', k)
        self.assertEqual(self.fel(), [])

    def test_figur3d_okand_typ_och_fel_koordinater(self):
        k = self.las('karna.json')
        k['metoder'][0]['figur3d'] = {'objekt': [{'typ': 'kub'}, {'typ': 'vektor', 'till': [1, 2]}]}
        self.skriv('karna.json', k)
        self.har_fel('M1', 'figur3d', 'kub')
        self.har_fel('M1', 'figur3d', 'till')

    def test_figur3d_bara_andliga_tal_av_rimlig_storlek(self):
        # kort karna-korning/04: inte bool, NaN, inf eller tal så stora att de inte går att rita (eller räkna med)
        k = self.las('karna.json')
        k['metoder'][0]['figur3d'] = {'objekt': [{'typ': 'punkt', 'p': p} for p in (
            [True, 0, 0], [float('nan'), 0, 0], [float('inf'), 0, 0], [10 ** 400, 0, 0], [2e6, 0, 0], [-1e6, 0.5, 3])]}
        self.skriv('karna.json', k)
        for i in (1, 2, 3, 4, 5):
            self.har_fel('M1', 'figur3d', 'objekt %d ' % i)
        self.assertFalse([f for f in self.fel() if 'objekt 6 ' in f], 'gränsen 1e6 går')

if __name__ == '__main__':
    unittest.main()


class UnderBygget(Validera):
    """Grundportalen innan AI-stegen: uppgifter och tentor som inte är inlästa (Adam 2026-11-03)."""

    def test_olast_uppgift_och_tenta_ar_giltiga(self):
        u = self.las('uppgifter.json'); u['1.1']['inlast'] = False; self.skriv('uppgifter.json', u)
        t = self.las('tentor.json')
        t['tentor'].append({'id': '25-08-20', 'datum': '2025-08-20', 'inlast': False, 'uppgifter': [],
                            'original': {'uppgift': ['tentor/25-08-20/u-1.webp'], 'losning': []}})
        self.skriv('tentor.json', t)
        self.assertEqual(self.fel(), [])

    def test_inlast_maste_vara_sant_eller_falskt(self):
        u = self.las('uppgifter.json'); u['1.1']['inlast'] = 'nej'; self.skriv('uppgifter.json', u)
        self.har_fel('1.1', 'inlast')

    def test_olast_tenta_har_inga_uppgifter_men_ett_original(self):
        t = self.las('tentor.json')
        t['tentor'].append({'id': '25-08-20', 'inlast': False, 'uppgifter': [{'nr': 1}]})
        self.skriv('tentor.json', t)
        self.har_fel('25-08-20', 'original')
        self.har_fel('25-08-20', 'uppgifter')

    def test_original_i_fel_format(self):
        t = self.las('tentor.json'); t['tentor'][0]['original'] = {'uppgift': 'en.png'}; self.skriv('tentor.json', t)
        self.har_fel('26-01-15', 'original')


class TentaPosition(unittest.TestCase):
    """Tentauppgiftens plats i originalet (DESIGN.md 2): orig och losning_orig = {sida, pos}."""

    def setUp(self):
        self.mapp = tempfile.mkdtemp()
        for f in os.listdir(FIXTUR):
            if os.path.isfile(os.path.join(FIXTUR, f)):
                shutil.copy(os.path.join(FIXTUR, f), self.mapp)
        t = json.load(open(os.path.join(self.mapp, 'tentor.json')))
        t['tentor'][0]['original'] = {'uppgift': ['tentor/a-1.png', 'tentor/a-2.png'], 'losning': ['tentor/a-l1.png']}
        self.t = t

    def tearDown(self):
        shutil.rmtree(self.mapp)

    def fel(self, orig=None, losning_orig=None):
        u = self.t['tentor'][0]['uppgifter'][0]
        if orig is not None: u['orig'] = orig
        if losning_orig is not None: u['losning_orig'] = losning_orig
        json.dump(self.t, open(os.path.join(self.mapp, 'tentor.json'), 'w'))
        return validera.validera(self.mapp)

    def test_giltig(self):
        self.assertEqual(self.fel({'sida': 2, 'pos': {'y': 0.4, 'h': 0.2}}, {'sida': 1, 'pos': {'y': 0.1, 'h': 0.3}}), [])

    def test_sida_utanfor_originalet(self):
        self.assertTrue([x for x in self.fel({'sida': 3, 'pos': {'y': 0.4, 'h': 0.2}}) if 'orig' in x])
        self.assertTrue([x for x in self.fel(losning_orig={'sida': 2, 'pos': {'y': 0.1, 'h': 0.1}}) if 'losning_orig' in x])

    def test_pos_i_fel_format(self):
        self.assertTrue([x for x in self.fel({'sida': 1, 'pos': {'y': 1.7}}) if 'pos' in x])
