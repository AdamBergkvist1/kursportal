"""Tester för bygg/videor.py: underlag och skriv för videosökningen (docs/uppgiftskort/6.3-videosok/spec.md)."""
import json, os, subprocess, sys

import pytest

HAR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HAR, '..', 'bygg'))
import videor  # noqa: E402

ID = lambda n: ('vid%08d' % n)[:11]  # elva tecken


def _skriv(p, d):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(d, f)


def _las(p):
    with open(p, encoding='utf-8') as f:
        return json.load(f)


@pytest.fixture(autouse=True)
def utan_nat(monkeypatch):
    # inga nätanrop i testerna: miniatyren går inte att hämta (som ett nätfel)
    monkeypatch.setattr(videor, 'HAMTA', lambda vid: None)


def _jpeg(b=320, h=180):
    import io
    from PIL import Image
    f = io.BytesIO(); Image.new('RGB', (b, h), (200, 30, 30)).save(f, 'JPEG'); return f.getvalue()


@pytest.fixture
def miljo(tmp_path):
    arbete, km = str(tmp_path / 'arbete'), str(tmp_path / 'kurs')
    _skriv(arbete + '/uppdrag.json', {'kurs': {'namn': 'Testkurs', 'installningar': {'intuition': False}},
                                      'lankar': {'videor': ['https://www.youtube.com/playlist?list=A', 'https://www.youtube.com/playlist?list=B']}})
    _skriv(km + '/struktur.json', {'kapitel': [
        {'nr': '2', 'titel': 'Två', 'avsnitt': [{'nr': '2.1', 'titel': 'Annat'}]},
        {'nr': '3', 'titel': 'Tre', 'avsnitt': [{'nr': '3.1', 'titel': 'Ett'}, {'nr': '3.2', 'titel': 'Två'}, {'nr': '3.3', 'titel': 'Tre'}]}]})
    _skriv(km + '/videor.json', {'serier': [], 'videor': [{'id': ID(1), 'serie': 's', 'titel': 'Inbyggd', 'avsnitt': ['3.1'], 'nedslag': []}]})
    return arbete, km, str(tmp_path)


def _forslag(i, avsnitt, **kw):
    return dict({'id': ID(i), 'titel': 'T%d' % i, 'kanal': 'K', 'avsnitt': [avsnitt], 'skal': 's', 'kalla': 'webb', 'foreslagen': '2026-11-01T00:00:00Z'}, **kw)


def _underlag(miljo, beslut=None, kap='3'):
    arbete, km, tmp = miljo
    _skriv(tmp + '/beslut.json', beslut or {})
    r = videor.underlag(arbete, km, kap, tmp + '/beslut.json', tmp + '/ut.json')
    return r, _las(tmp + '/ut.json')


def test_underlag_sok_uteslut_och_logg(miljo):
    arbete, km, tmp = miljo
    # 3.1: 1 inbyggd + 1 godkänd + 1 obesvarad = 3 -> sok falskt; hela listan (inkl. borttagen) i uteslut
    _skriv(arbete + '/resultat/videor-kap3.json', {'kapitel': '3', 'sokt': 'x', 'tomma': [], 'videor': [
        _forslag(2, '3.1', kanal='A', kalla='kurs'), _forslag(3, '3.1'), _forslag(4, '3.2', kanal='A', kalla='kurs')]})
    _skriv(arbete + '/resultat/videor-kap2.json', {'kapitel': '2', 'videor': [_forslag(5, '2.1')], 'tomma': []})
    beslut = {'beslut': {ID(2): {'lage': 'godkand', 't': 'T1'}, ID(4): {'lage': 'borttagen', 't': 'T2'}, ID(9): {'lage': 'borttagen', 't': 'T3'}}}
    r, u = _underlag(miljo, beslut)
    av = {a['nr']: a for a in u['avsnitt']}
    assert [a['nr'] for a in u['avsnitt']] == ['3.1', '3.2', '3.3']
    assert (av['3.1']['godkanda'], av['3.1']['obesvarade'], av['3.1']['sok']) == (2, 1, False)
    assert (av['3.2']['godkanda'], av['3.2']['obesvarade'], av['3.2']['sok']) == (0, 0, True)
    assert set(u['uteslut']) == {ID(1), ID(2), ID(3), ID(4), ID(5), ID(9)}
    assert u['kapitel'] == '3' and u['kurs'] == 'Testkurs'
    assert (u['max_per_avsnitt'], u['max_minuter']) == (3, 20)
    assert [k['typ'] for k in u['kallor']] == ['kurs', 'kurs', 'webb']
    assert u['kallor'][0]['url'].endswith('list=A')
    assert u['kanaler'] == {'A': {'traff': 1, 'miss': 1}}
    assert r == {'kapitel': '3', 'avsnitt_sok': 2, 'uteslut': 6, 'traff': 1, 'miss': 1}
    # id 9 saknas i filerna och loggas inte; en andra körning lägger inte till dubbelt
    logg = _las(arbete + '/resultat/videologg.json')
    assert set(logg['utfall']) == {ID(2), ID(4)}
    assert logg['utfall'][ID(2)] == {'lage': 'godkand', 'kanal': 'A', 'kalla': 'kurs', 'avsnitt': ['3.1'], 't': 'T1'}
    r2, _ = _underlag(miljo, beslut)
    assert r2 == r and _las(arbete + '/resultat/videologg.json') == logg


def test_underlag_kallor_intuition(miljo):
    arbete, km, tmp = miljo
    _, u = _underlag(miljo)
    assert 'intuition' not in [k['typ'] for k in u['kallor']]
    up = _las(arbete + '/uppdrag.json'); up['kurs']['installningar']['intuition'] = True; up['lankar'] = {}
    _skriv(arbete + '/uppdrag.json', up)
    _, u = _underlag(miljo)
    assert [k['typ'] for k in u['kallor']] == ['intuition', 'webb']


def _skriv_svar(miljo, forslag, tomma=None, kap='3'):
    arbete, km, tmp = miljo
    _skriv(tmp + '/svar.json', {'forslag': forslag, 'tomma': tomma or []})
    return videor.skriv(arbete, kap, tmp + '/ut.json', tmp + '/svar.json')


def _f(i, avsnitt='3.2', url=None, **kw):
    d = {'url': url or 'https://www.youtube.com/watch?v=%s' % ID(i), 'titel': 'T', 'kanal': 'K', 'avsnitt': avsnitt, 'skal': 'Bra.', 'kalla': 'webb'}
    d.update(kw)
    return d


def test_skriv_avvisar(miljo):
    arbete, km, tmp = miljo
    _underlag(miljo)  # 3.1 har 1 inbyggd; 3.2 och 3.3 söks, 3.1 också (1 < 3)
    up = _las(tmp + '/ut.json')
    for a in up['avsnitt']:
        if a['nr'] == '3.3':
            a['sok'] = False
    _skriv(tmp + '/ut.json', up)
    fall = [
        (_f(10, url='https://example.com/watch?v=%s' % ID(10)), 'ogiltig url'),
        (_f(11, url='https://www.youtube.com/watch?v=kort'), 'ogiltig url'),
        (_f(12, titel=''), 'saknas'),
        (_f(13, kanal=None), 'saknas'),
        (_f(14, skal=' '), 'saknas'),
        (_f(15, avsnitt='3.3'), 'söks inte'),
        (_f(16, avsnitt='9.9'), 'söks inte'),
        (_f(1), 'redan'),
        (_f(17, kalla='tv'), 'okänd källa'),
    ]
    r = _skriv_svar(miljo, [f for f, _ in fall])
    assert (r['nya'], r['avvisade']) == (0, len(fall))
    assert len(r['skal_avvisade']) == 5
    # varje skäl nämns: kör ett i taget
    for f, ord_ in fall:
        r = _skriv_svar(miljo, [f])
        assert r['nya'] == 0 and ord_ in r['skal_avvisade'][0], (f, r)


def test_skriv_dubblett_max_och_urlformer(miljo):
    arbete, km, tmp = miljo
    _underlag(miljo)
    r = _skriv_svar(miljo, [_f(20), _f(20, titel='Andra'), _f(21, url='https://youtu.be/%s?t=5' % ID(21)),
                            _f(22, url='https://m.youtube.com/shorts/%s' % ID(22)), _f(23, url='https://youtube.com/watch?v=%s&list=x' % ID(23))])
    assert (r['nya'], r['avvisade']) == (3, 2)  # dubbletten och fjärde till 3.2
    fil = _las(arbete + '/resultat/videor-kap3.json')
    assert [v['id'] for v in fil['videor']] == [ID(20), ID(21), ID(22)]
    assert fil['videor'][0]['titel'] == 'T' and fil['videor'][0]['avsnitt'] == ['3.2']


def test_skriv_vaxer_tomma_och_langd(miljo):
    arbete, km, tmp = miljo
    _underlag(miljo)
    r = _skriv_svar(miljo, [_f(30, langd='12:40'), _f(31, avsnitt='3.1', langd='1:02:03'), _f(32, avsnitt='3.1', langd='tolv minuter')], tomma=['3.3', '9.9'])
    assert (r['nya'], r['avvisade'], r['tomma']) == (3, 0, 1)  # 9.9 har inte sok och räknas inte
    fil = _las(arbete + '/resultat/videor-kap3.json')
    assert fil['kapitel'] == '3' and fil['sokt'].endswith('Z') and len(fil['sokt']) == 20
    v = {x['id']: x for x in fil['videor']}
    assert v[ID(30)]['langd'] == '12:40' and v[ID(31)]['langd'] == '1:02:03'
    assert 'langd' not in v[ID(32)], 'ogiltig längd tas bort men förslaget behålls'
    assert v[ID(30)]['foreslagen'] == fil['sokt']
    assert fil['tomma'] == ['3.3']
    # andra körningen: underlaget görs om, tidigare förslag ligger kvar, nya sist
    _underlag(miljo)
    up = _las(tmp + '/ut.json')
    assert ID(30) in up['uteslut']
    r = _skriv_svar(miljo, [_f(33, avsnitt='3.3')], tomma=[])
    fil2 = _las(arbete + '/resultat/videor-kap3.json')
    assert [x['id'] for x in fil2['videor']] == [ID(30), ID(31), ID(32), ID(33)]
    assert fil2['videor'][0] == fil['videor'][0]
    # 3.1 har nu 3 obesvarade och söks inte; 3.2 söktes utan nytt förslag -> tomma
    assert fil2['tomma'] == ['3.2']
    logg = _las(arbete + '/resultat/videologg.json')
    assert len(logg['sokningar']) == 2
    assert logg['sokningar'][0]['nya'] == 3 and logg['sokningar'][0]['kapitel'] == '3' and logg['sokningar'][0]['tomma'] == ['3.3']
    assert logg['sokningar'][1]['nya'] == 1
    # missarna i underlaget räknar med avsnitten i tomma (3.3 och 3.2)
    assert _underlag(miljo)[0]['miss'] == 2


def test_kommandoraden(miljo):
    arbete, km, tmp = miljo
    _skriv(tmp + '/b.json', {})
    r = subprocess.run([sys.executable, os.path.join(HAR, '..', 'bygg', 'videor.py'), 'underlag', arbete, km, '3', tmp + '/b.json', tmp + '/u.json'], capture_output=True, text=True)
    assert r.returncode == 0 and json.loads(r.stdout)['kapitel'] == '3'
    _skriv(tmp + '/s.json', {'forslag': [_f(40)], 'tomma': []})
    r = subprocess.run([sys.executable, os.path.join(HAR, '..', 'bygg', 'videor.py'), 'skriv', arbete, '3', tmp + '/u.json', tmp + '/s.json'], capture_output=True, text=True, env=dict(os.environ, VIDEOR_UTAN_NAT='1'))
    assert r.returncode == 0 and json.loads(r.stdout)['nya'] == 1


def test_miniatyr_ok_saknas_och_natfel(monkeypatch):
    monkeypatch.setattr(videor, 'HAMTA', lambda vid: _jpeg())
    lage, uri = videor.miniatyr(ID(1))
    assert lage == 'ok' and uri.startswith('data:image/jpeg;base64,') and len(uri) < 12000
    import base64, io
    from PIL import Image
    assert Image.open(io.BytesIO(base64.b64decode(uri.split(',', 1)[1]))).size == (160, 90)
    monkeypatch.setattr(videor, 'HAMTA', lambda vid: 404)
    assert videor.miniatyr(ID(1)) == ('saknas', None)
    monkeypatch.setattr(videor, 'HAMTA', lambda vid: None)
    assert videor.miniatyr(ID(1)) == ('okand', None)


def test_skriv_bild_och_video_som_inte_finns(miljo, monkeypatch):
    arbete, km, tmp = miljo
    _underlag(miljo)
    monkeypatch.setattr(videor, 'HAMTA', lambda vid: 404 if vid == ID(41) else _jpeg())
    r = _skriv_svar(miljo, [_f(40, avsnitt='3.2'), _f(41, avsnitt='3.3')], tomma=[])
    assert r['nya'] == 1 and r['avvisade'] == 1 and any('finns inte' in x for x in r['skal_avvisade'])
    fil = _las(arbete + '/resultat/videor-kap3.json')
    assert [v['id'] for v in fil['videor']] == [ID(40)] and fil['videor'][0]['bild'].startswith('data:image/jpeg;base64,')
    assert '3.3' in fil['tomma'], 'avsnittet vars enda förslag inte fanns räknas som tomt'


def test_bilder_till_inbyggda_videor(miljo, monkeypatch):
    arbete, km, tmp = miljo
    monkeypatch.setattr(videor, 'HAMTA', lambda vid: _jpeg())
    r = videor.bilder(km + '/videor.json')
    assert r == {'nya': 1, 'utan': 0}
    assert _las(km + '/videor.json')['videor'][0]['bild'].startswith('data:image/jpeg;base64,')
    assert videor.bilder(km + '/videor.json') == {'nya': 0, 'utan': 0}, 'befintliga bilder hämtas inte igen'
