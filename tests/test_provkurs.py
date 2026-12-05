"""Provkursen (PLAN 3.7): generatorn och rättningen, utan AI.

Genererar provkursen, kör bygget med "perfekta AI-resultat" skrivna ur facit och kontrollerar att
rättningen ger allt rätt. Lägger sedan in kända fel och kontrollerar att rättningen hittar dem.
"""
import copy, json, os, shutil, sys, tempfile, unittest

HAR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HAR, '..', 'bygg'))
sys.path.insert(0, os.path.join(HAR, 'provkurs'))
import grund, gor, ratta  # noqa: E402


class Provkurs(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        pk = os.path.join(cls.tmp, 'provkurs')
        cls.F = gor.gor(pk)
        in_ = os.path.join(cls.tmp, 'in'); os.makedirs(os.path.join(in_, 'filer'))
        post = json.load(open(os.path.join(pk, 'kurspost.json'), encoding='utf-8'))
        n = 0
        for lista in post['filer'].values():
            for f in lista:
                n += 1
                f['id'] = 'f%02d' % n
                shutil.copyfile(os.path.join(pk, 'filer', f.get('fil', f['namn'])), os.path.join(in_, 'filer', f['id'] + '.pdf'))
        cls.post = post
        json.dump(post, open(os.path.join(in_, 'kurspost.json'), 'w'), ensure_ascii=False)
        cls.arbete = os.path.join(cls.tmp, 'arbete')
        cls.u = grund.forbered(in_, cls.arbete)
        # perfekta AI-resultat ur facit
        F = cls.F
        for g in cls.u['uppgiftsgrupper']:
            res = {}
            for x in g['uppgifter']:
                f = F['uppgifter'][x['nr']]
                res[x['nr']] = {'text': f['text'], 'svar': f['svar'], 'facit_typ': f['facit_typ'] or 'svar', 'facit_text': f['facit_text'],
                                'bokfel': 'Facit säger 10, rätt är -2.' if f.get('bokfel') else None}
            json.dump(res, open(g['resultat'], 'w'), ensure_ascii=False)
        for t in cls.u['tentor']:
            f = F['tentor'][t['id']]
            json.dump({'datum': f['datum'], 'kurs': f['kurs'], 'i_kursen': f['kurs'] == 'PK101', 'uppgifter': [
                {'nr': x['nr'], 'poang': x['poang'], 'text': x['text'], 'losning': x['losning'] or 'Egen lösning, inte lärarens.', 'svar': x['svar'], 'avsnitt': x['avsnitt'],
                 'typ': 'x', 'egen_losning': x['losning'] is None, 'bild': None, 'kontroll': {'auto': True, 'granskad': '2026-11-03'}} for x in f['uppgifter']]},
                open(t['resultat'], 'w'), ensure_ascii=False)
        for b in cls.u['blad']:
            uu = {k[len(b['prefix']):]: v for k, v in F['uppgifter'].items() if k.startswith(b['prefix'])}
            json.dump({'samling': b['samling'], 'uppgifter': {n: {'avsnitt': v['avsnitt'], 'text': v['text'], 'svar': v['svar'], 'losning': v['svar']} for n, v in uu.items()}},
                      open(b['resultat'], 'w'), ensure_ascii=False)
        json.dump({'tentadatum': '2027-01-15', 'examination': {'uppgifter': 6, 'poang_per_uppgift': 5, 'granser': {'3': 15, '4': 20, '5': 25}, 'kalla': {'egen': True}},
                   'bonus': 'Alla tre inlämningsuppgifter i tid ger 2 bonuspoäng.', 'extra': ['1.3'], 'varningar': ['Tentan 25-01-14 är från PK099']},
                  open(cls.u['resultat']['avgransning'], 'w'), ensure_ascii=False)
        cls.km = os.path.join(cls.tmp, 'kurs')
        cls.fel = grund.sammanstall(cls.arbete, cls.km)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp)

    def test_materialet_tacker_alla_delar(self):
        u = self.u
        self.assertEqual(u['bok']['saknas'], [], 'boken i två delar får sin struktur')
        self.assertEqual(len(u['bok']['avsnitt']), 9)
        self.assertEqual(sum(len(g['uppgifter']) for g in u['uppgiftsgrupper']), 26)
        t = {x['id']: x for x in u['tentor']}
        self.assertEqual(sorted(t), ['24-10-28', '25-01-14', '25-08-20', '26-01-12', 'provtenta'])
        self.assertFalse(t['25-08-20']['losning_textlager'], 'den inskannade lösningen har inget textlager')
        self.assertIsNone(t['24-10-28']['losning_textlager'], 'tentan utan lösning')
        self.assertTrue(t['provtenta']['provtenta'], 'provtentan är markerad i kursposten')
        self.assertFalse(t['26-01-12']['provtenta'])
        self.assertEqual([b['samling'] for b in u['blad']], ['Arbetsblad 1', 'Arbetsblad 2', 'Arbetsblad 3'])
        self.assertEqual(u['blad'][1]['losningssidor'], [])
        self.assertIsNone(u['blad'][2]['kapitel'], 'det inskannade bladet har ingen text att gissa kapitel ur')
        self.assertEqual(len(u['kursplan']), 1); self.assertEqual(len(u['ovrigt']), 1); self.assertEqual(len(u['schema']), 1)
        self.assertEqual(len(self.post['filer']['bok']), 2)
        self.assertTrue(self.post['filer']['bok'][0]['bokmarken'])
        self.assertTrue(self.post['installningar']['videosok'], 'videosteget på (PLAN 6.5)')

    def test_avsnitt_utan_uppgifter(self):
        self.assertIn('3.4', [a['nr'] for a in self.u['bok']['avsnitt']])
        self.assertNotIn('3.4', [x['avsnitt'] for g in self.u['uppgiftsgrupper'] for x in g['uppgifter']])

    def test_tryckfel_i_facit(self):
        f = self.F['uppgifter']['3.9']
        self.assertTrue(f['bokfel'])
        self.assertEqual(f['svar'], '$10$', 'svaret skrivs av som det står i boken')

    def test_perfekt_bygge_ger_allt_ratt(self):
        self.assertEqual(self.fel, [])
        r = ratta.ratta(ratta.las_portal(self.km), self.F)
        self.assertEqual(r['totalt']['ratt'], r['totalt']['antal'], ratta.text(r))
        self.assertGreater(r['totalt']['antal'], 100)

    def test_kartan_rattas_bara_nar_den_finns(self):
        D = copy.deepcopy(ratta.las_portal(self.km))
        D.pop('karta', None)
        r = ratta.ratta(D, self.F)
        self.assertNotIn('karta-typ', r['delar'])
        self.assertEqual(r['karta_saknas'], ['1.1', '1.2', '1.3'])
        D['karta'] = {'avsnitt': {'1.1': {'typ': 'ny', 'forklaring': 'Vektorer som tripplar.'}, '1.2': {'typ': 'knyt', 'forklaring': 'x' * 120}},
                      'kopplingar': [{'fran': '1.1', 'till': '1.2', 'sort': 'boken', 'kalla': {'sida': 3}}]}
        r = ratta.ratta(D, self.F)
        self.assertEqual((r['summa']['karta-typ'], r['summa']['karta-mening'], r['summa']['karta-boken']), ('1/2', '1/2', '0/1'))
        self.assertEqual(r['karta_saknas'], ['1.3'])

    def test_rattningen_hittar_fel(self):
        D = copy.deepcopy(ratta.las_portal(self.km))
        D['uppgifter']['2.2']['svar'] = D['uppgifter']['2.2']['svar'].replace('[[1, 1, -1 | 2]', '[[1, 1, 7 | 2]')
        D['uppgifter']['3.2']['svar'] = '[[1, 4, 7], [2, 5, 8]]'
        D['uppgifter']['1.5']['svar'] = '$-1$'
        D['uppgifter']['1.1']['text'] = 'Beräkna summan $(1, 2, 3) + (4, -1, 2)$.'
        del D['uppgifter']['3.8']
        D['tentor']['tentor'] = [t for t in D['tentor']['tentor'] if t['id'] != '25-08-20']
        r = ratta.ratta(D, self.F)
        fel = {(f['id'], f.get('falt')): f['fel'] for f in r['fel']}
        self.assertEqual(fel[('2.2', 'svar')], ['siffra'])
        self.assertIn('struktur', fel[('3.2', 'svar')])
        self.assertEqual(fel[('1.5', 'svar')], ['tecken'])
        self.assertEqual(fel[('1.1', 'text')], ['text'])
        self.assertEqual(fel[('3.8', 'text')], ['saknas'])
        self.assertEqual(r['delar']['tenta-text']['fel'].get('saknas'), 3, 'den inskannade tentans tre uppgifter saknas')

    def test_rattningen_hittar_tryckfel_och_provtenta(self):
        D = copy.deepcopy(ratta.las_portal(self.km))
        D['uppgifter']['3.9']['bokfel'] = None
        D['uppgifter']['1.2']['bokfel'] = 'Facit är fel.'
        D['tentor']['provtentor'] = []
        r = ratta.ratta(D, self.F)
        fel = {(f['id'], f.get('falt')): f['fel'] for f in r['fel']}
        self.assertEqual(fel[('3.9', 'bokfel')], ['saknas'])
        self.assertEqual(fel[('1.2', 'bokfel')], ['tryckfel som inte finns'])
        self.assertEqual(fel[('provtenta', 'provtenta')], ['saknas'])

    def test_normalisering(self):
        self.assertEqual(ratta.norm('$\\frac12$'), ratta.norm('$\\frac{1}{2}$'))
        self.assertEqual(ratta.norm('$(1, −2)$.'), ratta.norm('$(1,-2)$'))
        self.assertEqual(ratta.norm('$\\mathbf{u}$'), ratta.norm('$\\vek{u}$'))
        self.assertEqual(ratta.matriser('[[1, 2 | 3], [4, 5 | 6]]'), [(2, 3, True)])


if __name__ == '__main__':
    unittest.main()
