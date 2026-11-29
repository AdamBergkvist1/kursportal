"""Tester för skriptsöket i bygg/videor.py (sok, kor, jamfor): videoförslag utan modell (BESLUT 2026-11-29)."""
import json, os, sys

import pytest

HAR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HAR, '..', 'bygg'))
import videor  # noqa: E402

ID = lambda n: ('vid%08d' % n)[:11]


def _skriv(p, d):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(d, f)


def _las(p):
    with open(p, encoding='utf-8') as f:
        return json.load(f)


class FalskYt:
    """Svarar på search.list ur `traffar` (fråga -> [(n, titel, kanal)]) och videos.list ur `langd` (n -> sekunder)."""

    def __init__(self, traffar, langd, fel=False):
        self.traffar, self.langd, self.fel, self.anrop = traffar, langd, fel, []

    def __call__(self, metod, params):
        self.anrop.append((metod, dict(params)))
        if self.fel:
            raise videor.YtFel('search.list: HTTP 403 (quotaExceeded)')
        if metod == 'search.list':
            return {'items': [{'id': {'videoId': ID(n)}, 'snippet': {'title': t, 'channelTitle': k}}
                              for n, t, k in self.traffar.get(params['q'], [])]}
        if metod == 'videos.list':
            ut = []
            for i in params['id'].split(','):
                n = int(i[3:])
                if n in self.langd:
                    ut.append({'id': i, 'snippet': {'title': 'T%d' % n, 'channelTitle': 'K%d' % n},
                               'contentDetails': {'duration': 'PT%dM%dS' % divmod(self.langd[n], 60)}})
            return {'items': ut}
        raise AssertionError(metod)


@pytest.fixture(autouse=True)
def utan_nat(monkeypatch):
    monkeypatch.setattr(videor, 'HAMTA', lambda vid: None)


def _und(avsnitt, **extra):
    d = {'kapitel': '4', 'kurs': 'Linjär algebra II', 'avsnitt': avsnitt, 'uteslut': [], 'katalog': [],
         'kanaler': {}, 'max_per_avsnitt': 3, 'max_minuter': 20}
    d.update(extra)
    return d


def _av(nr, titel, g=0, o=0):
    return {'nr': nr, 'titel': titel, 'godkanda': g, 'obesvarade': o, 'sok': g + o < 3}


def test_nyckelord_tar_bort_smaord_och_kortar_ord():
    o = videor.nyckelord('Egenvärden och egenvektorer')
    assert 'och' not in ' '.join(o)
    assert any('egenvärde'.startswith(s) for s in o) and any('egenvektor'.startswith(s) for s in o)
    assert videor.traff('Egenvärde – ett exempel', o) == 1


def test_fragor_svenska_och_engelska():
    f = videor.fragor(_av('4.1', 'Egenvärden'), 'Linjär algebra II', {'4.1': 'eigenvalues linear algebra'})
    assert f == [('Egenvärden linjär algebra', 'sv'), ('eigenvalues linear algebra', 'en')]
    assert videor.fragor(_av('4.1', 'Egenvärden'), 'Linjär algebra II', {}) == [('Egenvärden linjär algebra', 'sv')]


def test_sok_valjer_matchande_korta_och_hoppar_over_langa_shorts_och_uteslutna(monkeypatch):
    yt = FalskYt({'Diagonalisering linjär algebra': [
        (1, 'Föreläsning 12 hela', 'Uni'),           # för lång
        (2, 'Diagonalisering av matriser', 'Kanal A'),
        (3, 'Diagonalisering #shorts', 'Kanal B'),   # för kort
        (4, 'Diagonalisering exempel', 'Kanal C'),   # utesluten
        (5, 'Matlagning', 'Kanal D'),                 # inget ord och långt ner
        (6, 'Diagonalisering steg för steg', 'Kanal E')]},
        {1: 3000, 2: 600, 3: 40, 4: 500, 5: 400, 6: 900})
    monkeypatch.setattr(videor, 'YT', yt)
    svar, st = videor.sok(_und([_av('4.3', 'Diagonalisering', o=1)], uteslut=[ID(4)]), {})
    ids = [videor.video_id(f['url']) for f in svar['forslag']]
    assert ids == [ID(2), ID(6)]                     # högst 3 - 1 obesvarad
    f = svar['forslag'][0]
    assert f['avsnitt'] == '4.3' and f['kalla'] == 'webb' and f['kanal'] == 'Kanal A'
    # kanal och längd står redan på raden ovanför (Adam 2026-11-29): skälet börjar med "Tar upp"
    assert 'Kanal A' not in f['skal'] and '10:00' not in f['skal'] and 'Titeln' not in f['skal']
    assert f['skal'].startswith('Tar upp diagonalisering'), f['skal']
    assert st['sokningar'] == 1 and svar['tomma'] == []


def test_katalogen_forst_och_utan_sokning_nar_den_racker(monkeypatch):
    yt = FalskYt({}, {7: 700, 8: 800, 9: 600})
    monkeypatch.setattr(videor, 'YT', yt)
    kat = [{'id': ID(7), 'titel': 'Egenvärden del 1', 'kanal': 'Lärare', 'langd': '11:40'},
           {'id': ID(8), 'titel': 'Egenvärden del 2', 'kanal': 'Lärare', 'langd': '13:20'},
           {'id': ID(9), 'titel': 'Egenvärden del 3', 'kanal': 'Lärare', 'langd': '10:00'},
           {'id': ID(10), 'titel': 'Determinanter', 'kanal': 'Lärare', 'langd': '9:00'}]
    svar, st = videor.sok(_und([_av('4.1', 'Egenvärden')], katalog=kat), {})
    assert [videor.video_id(f['url']) for f in svar['forslag']] == [ID(7), ID(8), ID(9)]
    assert {f['kalla'] for f in svar['forslag']} == {'katalog'}
    assert 'spellista' in svar['forslag'][0]['skal']
    assert st['sokningar'] == 0


def test_kanalhistorik_styr_ordningen(monkeypatch):
    yt = FalskYt({'Basbyte linjär algebra': [(1, 'Basbyte', 'Dålig'), (2, 'Basbyte', 'Bra')]}, {1: 600, 2: 600})
    monkeypatch.setattr(videor, 'YT', yt)
    kanaler = {'Dålig': {'traff': 0, 'miss': 2}, 'Bra': {'traff': 1, 'miss': 0}}
    svar, _ = videor.sok(_und([_av('3.4', 'Basbyte', g=2)], kanaler=kanaler), {})
    assert [videor.video_id(f['url']) for f in svar['forslag']] == [ID(2)]
    assert 'godkänd' in svar['forslag'][0]['skal']


def test_samma_video_bara_en_gang_i_kapitlet_och_en_per_kanal(monkeypatch):
    yt = FalskYt({'Egenvärden linjär algebra': [(1, 'Egenvärden', 'A'), (2, 'Egenvärden igen', 'A'), (3, 'Egenvärden', 'B')],
                  'Egenvektorer linjär algebra': [(1, 'Egenvärden', 'A'), (4, 'Egenvektorer', 'C')]},
                 {1: 600, 2: 600, 3: 600, 4: 600})
    monkeypatch.setattr(videor, 'YT', yt)
    svar, _ = videor.sok(_und([_av('4.1', 'Egenvärden'), _av('4.2', 'Egenvektorer')]), {})
    per = {}
    for f in svar['forslag']:
        per.setdefault(f['avsnitt'], []).append(videor.video_id(f['url']))
    assert per == {'4.1': [ID(1), ID(3)], '4.2': [ID(4)]}


def test_engelsk_fraga_med_sokord(monkeypatch):
    yt = FalskYt({'eigenvalues explained': [(1, 'Eigenvalues explained', 'Eng')]}, {1: 600})
    monkeypatch.setattr(videor, 'YT', yt)
    svar, st = videor.sok(_und([_av('4.1', 'Egenvärden')]), {'4.1': 'eigenvalues explained'})
    assert [videor.video_id(f['url']) for f in svar['forslag']] == [ID(1)]
    assert ('search.list', 'en') in [(m, p.get('relevanceLanguage')) for m, p in yt.anrop]
    assert st['sokningar'] == 2


def test_tomt_avsnitt_far_skal(monkeypatch):
    monkeypatch.setattr(videor, 'YT', FalskYt({}, {}))
    svar, _ = videor.sok(_und([_av('3.6', 'Kvadratiska former')]), {})
    assert svar['forslag'] == []
    assert svar['tomma'][0]['avsnitt'] == '3.6' and svar['tomma'][0]['skal']


def test_api_fel_ger_fel_och_inga_forslag(monkeypatch):
    monkeypatch.setattr(videor, 'YT', FalskYt({}, {}, fel=True))
    svar, st = videor.sok(_und([_av('4.1', 'Egenvärden')]), {})
    assert svar['forslag'] == [] and svar['tomma'] == [] and 'quotaExceeded' in st['fel']


def _miljo(tmp_path):
    arbete, km = str(tmp_path / 'arbete'), str(tmp_path / 'kurs')
    _skriv(arbete + '/uppdrag.json', {'kurs': {'namn': 'Linjär algebra II'}, 'lankar': {'videor': []}})
    _skriv(km + '/struktur.json', {'kapitel': [{'nr': '4', 'avsnitt': [{'nr': '4.1', 'titel': 'Egenvärden'}]}]})
    _skriv(km + '/videor.json', {'videor': []})
    _skriv(arbete + '/beslut.json', {})
    return arbete, km


def test_kor_hela_kedjan(tmp_path, monkeypatch):
    arbete, km = _miljo(tmp_path)
    monkeypatch.setattr(videor, 'YT', FalskYt({'Egenvärden linjär algebra': [(1, 'Egenvärden', 'A')]}, {1: 600}))
    r = videor.kor(arbete, km, '4', arbete + '/beslut.json')
    assert r['nya'] == 1 and r['kontrollerade'] == 1 and r['sokningar'] == 1 and r['avsnitt_sok'] == 1
    ut = _las(arbete + '/resultat/videor-kap4.json')
    assert ut['videor'][0]['id'] == ID(1) and ut['videor'][0]['kontrollerad']
    # sökorden sparas och används nästa gång
    _skriv(arbete + '/sokord.json', {'4.1': 'eigenvalues'})
    monkeypatch.setattr(videor, 'YT', FalskYt({}, {}))
    videor.kor(arbete, km, '4', arbete + '/beslut.json', arbete + '/sokord.json')
    assert _las(arbete + '/resultat/videologg.json')['sokord'] == {'4.1': 'eigenvalues'}


def test_kor_hoppar_over_nar_inget_ska_sokas(tmp_path, monkeypatch):
    arbete, km = _miljo(tmp_path)
    _skriv(km + '/videor.json', {'videor': [{'id': ID(n), 'avsnitt': ['4.1']} for n in (1, 2, 3)]})
    yt = FalskYt({}, {})
    monkeypatch.setattr(videor, 'YT', yt)
    r = videor.kor(arbete, km, '4', arbete + '/beslut.json')
    assert r['avsnitt_sok'] == 0 and r['nya'] == 0 and yt.anrop == []


def test_jamfor_raknar_godkanda_som_skriptet_hittar(tmp_path, monkeypatch):
    arbete, km = _miljo(tmp_path)
    _skriv(arbete + '/resultat/videor-kap4.json', {'kapitel': '4', 'videor': [
        {'id': ID(1), 'avsnitt': ['4.1'], 'kanal': 'A'}, {'id': ID(2), 'avsnitt': ['4.1'], 'kanal': 'B'}]})
    _skriv(arbete + '/beslut.json', {'beslut': {ID(1): {'lage': 'godkand'}, ID(2): {'lage': 'godkand'}}})
    monkeypatch.setattr(videor, 'YT', FalskYt({'Egenvärden linjär algebra': [(1, 'Egenvärden', 'A'), (9, 'Egenvärden', 'Z')]},
                                              {1: 600, 9: 600}))
    r = videor.jamfor(arbete, km, ['4'], arbete + '/beslut.json')
    assert r['godkanda'] == 2 and r['hittade'] == 1 and r['per_kapitel']['4'] == {'godkanda': 2, 'hittade': 1}
    assert not os.path.exists(arbete + '/resultat/videor-kap5.json')


def test_kor_sparar_videounderlag_och_klarar_sig_utan_kursmapp(tmp_path, monkeypatch):
    arbete, km = _miljo(tmp_path)
    _skriv(km + '/videor.json', {'videor': [{'id': ID(5), 'avsnitt': ['4.1'], 'titel': 'x'}]})
    monkeypatch.setattr(videor, 'YT', FalskYt({}, {}))
    videor.kor(arbete, km, '4', arbete + '/beslut.json')
    vu = _las(arbete + '/resultat/videounderlag.json')
    assert vu['kurs']['namn'] == 'Linjär algebra II'
    assert vu['struktur']['kapitel'][0]['avsnitt'] == [{'nr': '4.1', 'titel': 'Egenvärden'}]
    assert vu['inbyggda'] == [{'id': ID(5), 'avsnitt': ['4.1']}]
    # tunna vägen: bara resultat/ finns (ingen uppdrag.json, ingen kursmapp)
    os.remove(arbete + '/uppdrag.json')
    monkeypatch.setattr(videor, 'YT', FalskYt({'Egenvärden linjär algebra': [(1, 'Egenvärden', 'A')]}, {1: 600}))
    r = videor.kor(arbete, '-', '4', arbete + '/beslut.json')
    assert r['nya'] == 1 and r['avsnitt_sok'] == 1


def test_kor_utan_kursmapp_och_utan_videounderlag_ger_fel(tmp_path):
    arbete = str(tmp_path / 'arbete')
    _skriv(arbete + '/beslut.json', {})
    r = videor.kor(arbete, '-', '4', arbete + '/beslut.json')
    assert r['fel'] == 'videounderlag saknas'


def test_sokord_saknas_listar_avsnitt_som_ska_sokas(tmp_path):
    arbete, km = _miljo(tmp_path)
    videor.spara_underlag(arbete, km)
    assert videor.sokord_saknas(arbete, '4', arbete + '/beslut.json') == [{'nr': '4.1', 'titel': 'Egenvärden'}]
    _skriv(arbete + '/resultat/videologg.json', {'sokord': {'4.1': 'eigenvalues'}})
    assert videor.sokord_saknas(arbete, '4', arbete + '/beslut.json') == []


def test_batch_skriver_portal_och_mellanresultat(tmp_path):
    arbete, ut = str(tmp_path / 'arbete'), str(tmp_path / 'ut')
    _skriv(arbete + '/resultat/videor-kap4.json', {'kapitel': '4', 'videor': [{'id': ID(1)}]})
    _skriv(arbete + '/resultat/videor-kap5.json', {'kapitel': '5', 'videor': []})
    _skriv(arbete + '/resultat/videologg.json', {'utfall': {}})
    _skriv(arbete + '/resultat/tentor.json', {'stort': True})   # hör inte till videosöket
    r = videor.batch(arbete, ut, 'kurs-x', {'resultat/videologg': 7}, ['4'])
    p = _las(ut + '/portal-batch.json')
    assert [w['doc_id'] for w in p] == ['videor-kap4'] and p[0]['collection'] == 'innehall'
    assert _las(p[0]['file_path'])['typ'] == 'videor'
    m = {w['doc_id']: w for w in _las(ut + '/minakurser-batch.json')}
    assert set(m) == {'videor-kap4', 'videor-kap5', 'videologg'}
    assert m['videologg']['if_version'] == 7 and m['videologg']['collection'] == 'bygg/kurs-x/resultat'
    assert _las(m['videologg']['file_path']) == {'data': {'utfall': {}}}
    assert r == {'portal': 1, 'minakurser': 3}


def test_beslut_som_inslaget_data_godtas(tmp_path, monkeypatch):
    arbete, km = _miljo(tmp_path)
    _skriv(arbete + '/resultat/videor-kap4.json', {'kapitel': '4', 'videor': [{'id': ID(1), 'avsnitt': ['4.1'], 'kanal': 'A'}]})
    _skriv(arbete + '/beslut.json', {'data': {'beslut': {ID(1): {'lage': 'godkand'}}}})
    monkeypatch.setattr(videor, 'YT', FalskYt({'Egenvärden linjär algebra': [(1, 'Egenvärden', 'A')]}, {1: 600}))
    r = videor.jamfor(arbete, km, ['4'], arbete + '/beslut.json')
    assert (r['godkanda'], r['hittade']) == (1, 1)


def test_fel_ljudsprak_valjs_bort_och_kanal_trimmas(monkeypatch):
    yt = FalskYt({'Egenvärden linjär algebra': [(1, 'Egenvärden auf Deutsch', 'De '), (2, 'Egenvärden', 'Sv ')]}, {1: 600, 2: 600})
    orig = yt.__call__

    def med_sprak(metod, params):
        d = orig(metod, params)
        if metod == 'videos.list':
            for it in d['items']:
                it['snippet']['defaultAudioLanguage'] = 'de' if it['id'] == ID(1) else 'sv-SE'
        return d
    monkeypatch.setattr(videor, 'YT', med_sprak)
    svar, _ = videor.sok(_und([_av('4.1', 'Egenvärden', o=2)]), {})
    assert [videor.video_id(f['url']) for f in svar['forslag']] == [ID(2)]
    assert svar['forslag'][0]['kanal'] == 'Sv'


def test_skal_namner_engelska_ord(monkeypatch):
    monkeypatch.setattr(videor, 'YT', FalskYt({'kernel image': [(1, 'Kernel and image explained', 'E')]}, {1: 600}))
    svar, _ = videor.sok(_und([_av('3.4', 'Nollrum och bildrum', o=2)]), {'3.4': 'kernel image'})
    assert 'kernel' in svar['forslag'][0]['skal'].lower()


def test_kor_ger_bildfelet_nar_inga_miniatyrer_gar_att_hamta(tmp_path, monkeypatch):
    arbete, km = _miljo(tmp_path)
    monkeypatch.setattr(videor, 'YT', FalskYt({'Egenvärden linjär algebra': [(1, 'Egenvärden', 'A')]}, {1: 600}))

    def nekad(vid, storlek='mqdefault'):
        videor.BILDFEL[0] = 'HTTP 403: Forbidden'
        return None
    monkeypatch.setattr(videor, 'HAMTA', nekad)
    r = videor.kor(arbete, km, '4', arbete + '/beslut.json')
    assert r['bilder_fel'] == 'i.ytimg.com: HTTP 403: Forbidden'


def test_spellistan_kraver_halften_av_orden(monkeypatch):
    monkeypatch.setattr(videor, 'YT', FalskYt({}, {}))
    kat = [{'id': ID(1), 'titel': 'Linjära ekvationssystem del 2 - Gausselimination', 'kanal': 'M', 'langd': '18:20'},
           {'id': ID(2), 'titel': 'System av differentialekvationer', 'kanal': 'M', 'langd': '12:00'}]
    svar, _ = videor.sok(_und([_av('5.2', 'System av linjära differentialekvationer')], katalog=kat), {})
    assert [videor.video_id(f['url']) for f in svar['forslag']] == [ID(2)]


def test_miniatyr_utan_pillow_tar_youtubes_lilla_bild(monkeypatch):
    hamtade = []
    monkeypatch.setattr(videor, 'HAMTA', lambda vid, storlek='mqdefault': hamtade.append(storlek) or b'\xff\xd8jpeg')
    monkeypatch.setattr(videor, '_har_pil', lambda: False)
    lage, uri = videor.miniatyr(ID(1))
    assert lage == 'ok' and uri.startswith('data:image/jpeg;base64,') and hamtade == ['default']


def test_kor_skriver_loggrader(tmp_path, monkeypatch):
    arbete, km = _miljo(tmp_path)
    monkeypatch.setattr(videor, 'YT', FalskYt({'Egenvärden linjär algebra': [(1, 'Egenvärden', 'A')]}, {1: 600}))

    def nekad(vid, storlek='mqdefault'):
        videor.BILDFEL[0] = 'HTTP 403: Forbidden'
        return None
    monkeypatch.setattr(videor, 'HAMTA', nekad)
    r = videor.kor(arbete, km, '4', arbete + '/beslut.json')
    assert r['logg'][0].startswith('1 videoförslag till kapitel 4 (0 avvisade), 1 kontrollerade, 0 med bild, 1 sökningar.')
    assert 'Miniatyrer: i.ytimg.com: HTTP 403: Forbidden' in r['logg']


def test_spellistan_vager_orden_och_bortser_fran_amnesord(monkeypatch):
    monkeypatch.setattr(videor, 'YT', FalskYt({}, {}))
    kat = [{'id': ID(1), 'titel': 'Linjära ekvationssystem del 4 - kvadratiska system', 'kanal': 'M', 'langd': '16:58'},
           {'id': ID(2), 'titel': 'Egenskaper linjära avbildningar del 9 - isometrisk och symmetrisk', 'kanal': 'M', 'langd': '13:15'}]
    svar, _ = videor.sok(_und([_av('5.2', 'System av linjära differentialekvationer'),
                               _av('4.4', 'Isometrier och spektralsatsen')], katalog=kat), {})
    assert [(f['avsnitt'], videor.video_id(f['url'])) for f in svar['forslag']] == [('4.4', ID(2))]


def test_trasig_pillow_ger_youtubes_lilla_bild(monkeypatch):
    hamtade = []
    monkeypatch.setattr(videor, 'HAMTA', lambda vid, storlek='mqdefault': hamtade.append(storlek) or b'\xff\xd8jpeg')
    monkeypatch.setattr(videor, '_har_pil', lambda: True)
    monkeypatch.setattr(videor, '_krymp', lambda d: (_ for _ in ()).throw(ImportError("cannot import name '_imaging'")))
    lage, uri = videor.miniatyr(ID(1))
    assert lage == 'ok' and hamtade == ['mqdefault', 'default']


def test_skalet_upprepar_inte_samma_ord_pa_tva_sprak():
    o = videor._ord_i_titel('System av linjära differentialekvationer', 'Lösa system av differentialekvationer',
                            'systems differential equations')
    assert [w.lower() for w in o] == ['system', 'differentialekvationer']


def test_skal_utan_ord_och_katalogen():
    k = {'kalla': 'webb', 'kanal': 'K', 'titel': 'Matlagning', 'sek': 600}
    assert videor._skal_mall(k, 'Diagonalisering', {}) == 'Träff i YouTube-sökningen.'
    assert videor._skal_mall(k, 'Diagonalisering', {'K': {'traff': 2}}) == 'Kanalen har godkända videor förut.'
    kat = {'kalla': 'katalog', 'kanal': 'K', 'titel': 'X', 'sek': 600}
    assert videor._skal_mall(kat, 'Diagonalisering', {}) == 'Ur kursens spellista.'
