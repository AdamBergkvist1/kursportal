"""Tester för bygg/videor.py: underlag och skriv för videosökningen (docs/uppgiftskort/6.3-videosok/spec.md)."""
import io, json, os, subprocess, sys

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

    # inget API-nät heller: som standard svarar YT inte (reservläget)
    def _fel(metod, params):
        raise videor.YtFel('inget nät i testerna')
    monkeypatch.setattr(videor, 'YT', _fel)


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


# ---------------------------------------------------------------- 6.3b-01: API-lagret, katalog, kontroll

def _iso(sek):
    h, r = divmod(sek, 3600); m, s = divmod(r, 60)
    return 'PT%s%s%sS' % ('%dH' % h if h else '', '%dM' % m if m else '', s)


class FakeYT:
    """Byter ut videor.YT: videos = {id: (titel, kanal, sekunder)}, listor = {playlistId: [id]},
    kanaler = {'@namn': playlistId}, sok = [(id, titel, kanal)]. Loggar anropen."""
    def __init__(self, videos=None, listor=None, kanaler=None, sok=None, sida=50):
        self.videos, self.listor, self.kanaler, self.sok, self.sida = videos or {}, listor or {}, kanaler or {}, sok or [], sida
        self.anrop = []

    def __call__(self, metod, params):
        self.anrop.append((metod, dict(params)))
        if metod == 'videos.list':
            ids = params['id'].split(',')
            assert len(ids) <= 50
            return {'items': [{'id': i, 'snippet': {'title': self.videos[i][0], 'channelTitle': self.videos[i][1]},
                               'contentDetails': {'duration': _iso(self.videos[i][2])}} for i in ids if i in self.videos]}
        if metod == 'search.list':
            return {'items': [{'id': {'videoId': i}, 'snippet': {'title': t, 'channelTitle': k}} for i, t, k in self.sok]}
        if metod == 'channels.list':
            pl = self.kanaler.get(params['forHandle'])
            return {'items': [{'contentDetails': {'relatedPlaylists': {'uploads': pl}}}] if pl else []}
        if metod == 'playlistItems.list':
            ids = self.listor.get(params['playlistId'], [])
            start = int(params.get('pageToken') or 0)
            sida = ids[start:start + self.sida]
            ut = {'items': [{'contentDetails': {'videoId': i}, 'snippet': {'title': 'x'}} for i in sida]}
            if start + self.sida < len(ids):
                ut['nextPageToken'] = str(start + self.sida)
            return ut
        raise AssertionError(metod)


@pytest.fixture
def yt(monkeypatch):
    def satt(**kw):
        f = FakeYT(**kw)
        monkeypatch.setattr(videor, 'YT', f)
        return f
    return satt


@pytest.mark.parametrize('iso,ut', [('PT1H2M3S', '1:02:03'), ('PT8M5S', '8:05'), ('PT45S', '0:45'), ('PT10M', '10:00'),
                                    ('PT1H', '1:00:00'), ('PT0S', '0:00'), ('PT59M59S', '59:59')])
def test_langd_ur_iso(iso, ut):
    # yt_info:s längd: _sek tolkar ISO 8601, _mss skriver m:ss eller h:mm:ss
    assert videor._mss(videor._sek(iso)) == ut


@pytest.mark.parametrize('iso', [None, '', 'P0D', 'P1DT2H', '8:05', 'PT', 'abc', 5])
def test_langd_ur_iso_okand(iso):
    assert videor._sek(iso) is None


def test_yt_utan_nat_ger_ytfel(monkeypatch):
    monkeypatch.setattr(videor, 'YT', videor._yt)
    monkeypatch.setenv('VIDEOR_UTAN_NAT', '1')
    with pytest.raises(videor.YtFel):
        videor.yt_info([ID(1)])


def test_yt_skickar_ingen_nyckel(monkeypatch):
    sedda = []

    class Svar:
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def read(self): return b'{"items": []}'
    monkeypatch.setattr(videor.urllib.request, 'urlopen', lambda req, timeout=None: (sedda.append((req, timeout)), Svar())[1])
    monkeypatch.delenv('VIDEOR_UTAN_NAT', raising=False)
    assert videor._yt('videos.list', {'part': 'snippet', 'id': 'abc'}) == {'items': []}
    req, timeout = sedda[0]
    url = req if isinstance(req, str) else req.full_url
    assert url.startswith('https://www.googleapis.com/youtube/v3/videos?') and 'key=' not in url and timeout == 15
    assert not [h for h in getattr(req, 'headers', {}) if 'key' in h.lower()]


def test_yt_fel_blir_ytfel(monkeypatch):
    def kasta(req, timeout=None):
        raise videor.urllib.error.HTTPError('u', 403, 'Forbidden', {}, None)
    monkeypatch.setattr(videor.urllib.request, 'urlopen', kasta)
    monkeypatch.delenv('VIDEOR_UTAN_NAT', raising=False)
    with pytest.raises(videor.YtFel) as e:
        videor._yt('search.list', {'q': 'x'})
    assert '403' in str(e.value)


def test_yt_info_omgangar_om_50(yt):
    f = yt(videos={ID(i): ('T%d' % i, 'K', 125) for i in range(1, 121)})
    r = videor.yt_info([ID(i) for i in range(1, 121)] + [ID(999)])
    assert [len(p['id'].split(',')) for m, p in f.anrop] == [50, 50, 21]
    assert all(m == 'videos.list' and p['part'] == 'snippet,contentDetails' for m, p in f.anrop)
    assert len(r) == 120 and ID(999) not in r
    assert r[ID(7)] == {'titel': 'T7', 'kanal': 'K', 'langd': '2:05', 'sekunder': 125, 'sprak': None}
    assert videor.yt_info([]) == {} and len(f.anrop) == 3


def test_yt_sok_formen(yt):
    f = yt(sok=[(ID(1), 'Egenvärden', 'Kanal A'), (ID(2), 'Diagonalisering', 'Kanal B')])
    r = videor.yt_sok('egenvärden förklarat')
    assert r == [{'id': ID(1), 'titel': 'Egenvärden', 'kanal': 'Kanal A', 'url': 'https://www.youtube.com/watch?v=' + ID(1)},
                 {'id': ID(2), 'titel': 'Diagonalisering', 'kanal': 'Kanal B', 'url': 'https://www.youtube.com/watch?v=' + ID(2)}]
    m, p = f.anrop[0]
    assert m == 'search.list' and p['type'] == 'video' and p['q'] == 'egenvärden förklarat'
    assert p['part'] == 'snippet' and p['maxResults'] == 8 and p['relevanceLanguage'] == 'sv'
    videor.yt_sok('x', n=3, sprak='en')
    assert f.anrop[1][1]['maxResults'] == 3 and f.anrop[1][1]['relevanceLanguage'] == 'en'


def test_katalog_fran_spellista(yt):
    f = yt(listor={'PL1': [ID(1), ID(2), ID(3)]}, videos={ID(i): ('Del %d' % i, 'Jonas', 615) for i in (1, 2, 3)})
    k = videor.yt_katalog(['https://www.youtube.com/playlist?list=PL1'])
    assert k['hamtad'].endswith('Z') and len(k['hamtad']) == 20
    assert k['kallor'] == [{'url': 'https://www.youtube.com/playlist?list=PL1', 'antal': 3}]
    assert [v['id'] for v in k['videor']] == [ID(1), ID(2), ID(3)]
    assert k['videor'][0] == {'id': ID(1), 'titel': 'Del 1', 'kanal': 'Jonas', 'langd': '10:15'}
    assert [m for m, _ in f.anrop] == ['playlistItems.list', 'videos.list']
    assert f.anrop[0][1]['playlistId'] == 'PL1' and f.anrop[0][1]['maxResults'] == 50


def test_katalog_fran_kanal(yt):
    f = yt(kanaler={'@JonasMånsson': 'UU1'}, listor={'UU1': [ID(1), ID(2)]}, videos={ID(1): ('A', 'J', 60), ID(2): ('B', 'J', 90)})
    k = videor.yt_katalog(['https://www.youtube.com/@JonasM%C3%A5nsson'])
    assert [m for m, _ in f.anrop] == ['channels.list', 'playlistItems.list', 'videos.list']
    assert f.anrop[0][1]['forHandle'] == '@JonasMånsson' and f.anrop[0][1]['part'] == 'contentDetails'
    assert f.anrop[1][1]['playlistId'] == 'UU1'
    assert [v['id'] for v in k['videor']] == [ID(1), ID(2)] and k['kallor'][0]['antal'] == 2


def test_katalog_flera_sidor_tak_och_dubbletter(yt):
    ids = [ID(i) for i in range(1, 131)]  # 130 -> 3 sidor om 50
    f = yt(listor={'PL1': ids, 'PL2': ids[:10] + [ID(500)]}, videos={i: ('T', 'K', 60) for i in ids + [ID(500)]})
    k = videor.yt_katalog(['https://www.youtube.com/playlist?list=PL1', 'https://www.youtube.com/playlist?list=PL2'])
    assert len(k['videor']) == 131, 'ett id bara en gång'
    assert [x['antal'] for x in k['kallor']] == [130, 1]
    assert [p.get('pageToken') for m, p in f.anrop if m == 'playlistItems.list'][:3] == [None, '50', '100']
    # högst 20 sidor per källa
    stor = [ID(i) for i in range(1, 1101)]
    f = yt(listor={'PL1': stor}, videos={i: ('T', 'K', 60) for i in stor})
    k = videor.yt_katalog(['https://www.youtube.com/playlist?list=PL1'])
    assert len([1 for m, _ in f.anrop if m == 'playlistItems.list']) == 20 and len(k['videor']) == 1000


def test_katalog_okand_lank_och_saknad_info(yt):
    f = yt(listor={'PL1': [ID(1), ID(2)]}, videos={ID(1): ('A', 'K', 60)})  # ID(2): privat/borttagen -> ingen info
    k = videor.yt_katalog(['https://example.com/x', 'https://www.youtube.com/watch?v=' + ID(9), 'https://www.youtube.com/playlist?list=PL1'])
    assert [v['id'] for v in k['videor']] == [ID(1)]
    assert [x['url'] for x in k['kallor']] == ['https://www.youtube.com/playlist?list=PL1']


def _katalog_arbete(miljo, alder_dagar=None, antal=2):
    from datetime import datetime, timedelta, timezone
    arbete, km, tmp = miljo
    if alder_dagar is not None:
        t = (datetime.now(timezone.utc) - timedelta(days=alder_dagar)).strftime('%Y-%m-%dT%H:%M:%SZ')
        urlar = ((_las(arbete + '/uppdrag.json') or {}).get('lankar') or {}).get('videor') or []
        _skriv(arbete + '/resultat/videokatalog.json', {'hamtad': t, 'kallor': [{'url': u, 'antal': 1} for u in urlar], 'videor': [
            {'id': ID(i), 'titel': 'Gammal', 'kanal': 'K', 'langd': '1:00'} for i in range(100, 100 + antal)]})
    return arbete


def test_katalog_kommando_skriver_och_hoppar_over(miljo, yt):
    arbete = _katalog_arbete(miljo)
    f = yt(listor={'A': [ID(1)], 'B': [ID(2), ID(3)]}, videos={ID(i): ('T', 'K', 60) for i in (1, 2, 3)})
    assert videor.katalog(arbete) == {'antal': 3, 'ny': True}
    d = _las(arbete + '/resultat/videokatalog.json')
    assert [v['id'] for v in d['videor']] == [ID(1), ID(2), ID(3)]
    n = len(f.anrop)
    # färsk fil (< 30 dagar): inga anrop
    assert videor.katalog(arbete) == {'antal': 3, 'ny': False} and len(f.anrop) == n


def test_katalog_kommando_gammal_fil_laddas_om(miljo, yt):
    arbete = _katalog_arbete(miljo, alder_dagar=31)
    yt(listor={'A': [ID(1)], 'B': []}, videos={ID(1): ('T', 'K', 60)})
    assert videor.katalog(arbete) == {'antal': 1, 'ny': True}
    assert [v['id'] for v in _las(arbete + '/resultat/videokatalog.json')['videor']] == [ID(1)]
    arbete = _katalog_arbete(miljo, alder_dagar=29, antal=4)
    assert videor.katalog(arbete) == {'antal': 4, 'ny': False}


def test_katalog_hamtas_om_nar_lankarna_bytts(miljo, yt):
    # Adam bytte spellista 2026-11-29: en färsk katalog från andra länkar ska inte återanvändas
    arbete = _katalog_arbete(miljo, alder_dagar=1, antal=4)
    k = _las(arbete + '/resultat/videokatalog.json')
    k['kallor'] = [{'url': 'https://www.youtube.com/playlist?list=GAMMAL', 'antal': 4}]
    _skriv(arbete + '/resultat/videokatalog.json', k)
    yt(listor={'A': [ID(1)], 'B': []}, videos={ID(1): ('T', 'K', 60)})
    assert videor.katalog(arbete) == {'antal': 1, 'ny': True}


def test_katalog_kommando_fel_ror_inte_filen(miljo):
    arbete = _katalog_arbete(miljo, alder_dagar=40, antal=2)
    fore = _las(arbete + '/resultat/videokatalog.json')
    r = videor.katalog(arbete)  # YT svarar med YtFel (autouse)
    assert 'fel' in r and 'ny' not in r
    assert _las(arbete + '/resultat/videokatalog.json') == fore


def test_katalog_utan_lankar(miljo):
    arbete = miljo[0]
    up = _las(arbete + '/uppdrag.json'); up['lankar'] = {}
    _skriv(arbete + '/uppdrag.json', up)
    assert videor.katalog(arbete) == {'antal': 0, 'ny': False}
    assert not os.path.exists(arbete + '/resultat/videokatalog.json')


def _kor(miljo, *args, nat=True):
    env = dict(os.environ, VIDEOR_UTAN_NAT='1') if nat else os.environ
    r = subprocess.run([sys.executable, os.path.join(HAR, '..', 'bygg', 'videor.py'), *args], capture_output=True, text=True, env=env)
    return r


def test_kommandon_yt_sok_och_katalog_fel_ger_slutkod_0(miljo):
    arbete = miljo[0]
    r = _kor(miljo, 'yt-sok', 'egenvärden')
    assert r.returncode == 0 and 'fel' in json.loads(r.stdout)
    r = _kor(miljo, 'katalog', arbete)
    assert r.returncode == 0 and 'fel' in json.loads(r.stdout)
    assert not os.path.exists(arbete + '/resultat/videokatalog.json')


def test_yt_sok_kommando_ger_traffarna_eller_fel(miljo, yt):
    yt(sok=[(ID(1), 'T', 'K')])
    assert videor.sok_kommando('fråga')[0]['id'] == ID(1)


def test_yt_sok_kommando_fel(miljo):
    assert 'fel' in videor.sok_kommando('fråga')  # YT svarar med YtFel (autouse)


def test_underlag_katalog_filtreras_med_uteslut(miljo):
    arbete, km, tmp = miljo
    _skriv(arbete + '/resultat/videokatalog.json', {'hamtad': 'x', 'kallor': [], 'videor': [
        {'id': ID(1), 'titel': 'Inbyggd', 'kanal': 'K', 'langd': '1:00'},
        {'id': ID(60), 'titel': 'Ny', 'kanal': 'K', 'langd': '2:00'},
        {'id': ID(61), 'titel': 'Borttagen', 'kanal': 'K', 'langd': '3:00'}]})
    _, u = _underlag(miljo, {'beslut': {ID(61): {'lage': 'borttagen', 't': 'T'}}})
    assert u['katalog'] == [{'id': ID(60), 'titel': 'Ny', 'kanal': 'K', 'langd': '2:00'}]


def test_underlag_utan_katalogfil_ger_tom_lista(miljo):
    assert _underlag(miljo)[1]['katalog'] == []


def test_skriv_med_api_svar_ersatter_och_kontrollerar(miljo, yt):
    _underlag(miljo)
    f = yt(videos={ID(70): ('Riktig titel', 'Riktig kanal', 510), ID(72): ('Lång', 'K', 47 * 60 + 10), ID(73): ('Gräns', 'K', 30 * 60)})
    r = _skriv_svar(miljo, [_f(70, langd='1:00', titel='Agentens', kanal='Agenten', kalla='katalog'), _f(71), _f(72), _f(73, avsnitt='3.3')])
    assert (r['nya'], r['avvisade'], r['kontrollerade'], r['reserv']) == (2, 2, 2, False)
    assert len([1 for m, _ in f.anrop if m == 'videos.list']) == 1, 'ett anrop för alla nya id'
    skal = ' '.join(r['skal_avvisade'])
    assert 'videon finns inte' in skal and 'för lång, 47:10' in skal
    fil = _las(miljo[0] + '/resultat/videor-kap3.json')
    v = {x['id']: x for x in fil['videor']}
    assert set(v) == {ID(70), ID(73)}, '30 min (1,5 x 20) är gränsen och godtas'
    assert (v[ID(70)]['titel'], v[ID(70)]['kanal'], v[ID(70)]['langd']) == ('Riktig titel', 'Riktig kanal', '8:30')
    assert v[ID(70)]['kontrollerad'] is True and 'kanal_osaker' not in v[ID(70)] and v[ID(70)]['kalla'] == 'katalog'
    # avvisade förslag räknas inte mot avsnittet: 3.2 fick ett giltigt, 3.3 fick ett giltigt
    assert fil['tomma'] == ['3.1']


def test_skriv_max_minuter_fran_underlaget(miljo, yt):
    _underlag(miljo)
    up = _las(miljo[2] + '/ut.json'); up['max_minuter'] = 10
    _skriv(miljo[2] + '/ut.json', up)
    yt(videos={ID(80): ('A', 'K', 15 * 60), ID(81): ('B', 'K', 15 * 60 + 1)})
    r = _skriv_svar(miljo, [_f(80), _f(81, avsnitt='3.3')])
    assert r['nya'] == 1 and 'för lång, 15:01' in r['skal_avvisade'][0]


def test_skriv_reservlage_vid_ytfel(miljo):
    _underlag(miljo)  # autouse: YT kastar YtFel
    r = _skriv_svar(miljo, [_f(90, titel='Agentens', kanal='Khan Academy', langd='8:30')])
    assert (r['nya'], r['kontrollerade'], r['reserv']) == (1, 0, True)
    v = _las(miljo[0] + '/resultat/videor-kap3.json')['videor'][0]
    assert (v['titel'], v['kanal'], v['langd']) == ('Agentens', 'Khan Academy', '8:30')
    assert v['kanal_osaker'] is True and 'kontrollerad' not in v


def test_skriv_reservlage_miniatyr_404_avvisar_fortfarande(miljo, monkeypatch):
    _underlag(miljo)
    monkeypatch.setattr(videor, 'HAMTA', lambda vid: 404)
    r = _skriv_svar(miljo, [_f(91)])
    assert r['nya'] == 0 and r['reserv'] is True and 'finns inte' in r['skal_avvisade'][0]


def test_skriv_miniatyr_efter_kontrollen(miljo, yt, monkeypatch):
    _underlag(miljo)
    yt(videos={ID(92): ('A', 'K', 60), ID(93): ('B', 'K', 60)})
    monkeypatch.setattr(videor, 'HAMTA', lambda vid: 404 if vid == ID(93) else _jpeg())
    r = _skriv_svar(miljo, [_f(92), _f(93, avsnitt='3.3')])
    assert (r['nya'], r['kontrollerade'], r['med_bild']) == (1, 1, 1) and 'finns inte' in r['skal_avvisade'][0]
    v = _las(miljo[0] + '/resultat/videor-kap3.json')['videor'][0]
    assert v['id'] == ID(92) and v['kontrollerad'] is True and v['bild'].startswith('data:image/jpeg;base64,')


def test_skriv_tomma_gammalt_och_nytt_format(miljo):
    _underlag(miljo)
    skal_lang = 'x' * 250
    r = _skriv_svar(miljo, [], tomma=['3.1', {'avsnitt': '3.2', 'skal': '  Ingen video om detta.  '},
                            {'avsnitt': '3.3', 'skal': skal_lang}, {'avsnitt': '9.9', 'skal': 'söks inte'}])
    assert r['tomma'] == 3
    fil = _las(miljo[0] + '/resultat/videor-kap3.json')
    assert fil['tomma'] == ['3.1', '3.2', '3.3']
    assert fil['tomma_skal']['3.2'] == 'Ingen video om detta.'
    assert fil['tomma_skal']['3.3'] == 'x' * 200
    assert '3.1' not in fil['tomma_skal'], 'sträng utan skäl ger inget skäl'
    assert '9.9' not in fil['tomma_skal']


def test_skriv_tomt_skal_utelamnas_och_skal_for_avsnitt_med_forslag_tas_bort(miljo):
    _underlag(miljo)
    r = _skriv_svar(miljo, [_f(95, avsnitt='3.2')], tomma=[
        {'avsnitt': '3.1', 'skal': '   '}, {'avsnitt': '3.2', 'skal': 'Fick ändå ett förslag.'},
        {'avsnitt': '3.3', 'skal': 'Inget hittades.'}])
    fil = _las(miljo[0] + '/resultat/videor-kap3.json')
    assert fil['tomma'] == ['3.1', '3.3']
    assert fil['tomma_skal'] == {'3.3': 'Inget hittades.'}


def test_skriv_tomma_skal_ersatts_vid_varje_sokning(miljo):
    _underlag(miljo)
    _skriv_svar(miljo, [], tomma=[{'avsnitt': '3.3', 'skal': 'Första.'}])
    assert _las(miljo[0] + '/resultat/videor-kap3.json')['tomma_skal'] == {'3.3': 'Första.'}
    _underlag(miljo)
    _skriv_svar(miljo, [_f(96, avsnitt='3.3')], tomma=[])
    fil = _las(miljo[0] + '/resultat/videor-kap3.json')
    assert fil['tomma_skal'] == {} and fil['tomma'] == ['3.1', '3.2']


def _http_fel(kod, kropp):
    def kasta(req, timeout=None):
        raise videor.urllib.error.HTTPError('u', kod, 'x', {}, io.BytesIO(kropp))
    return kasta


def test_yt_fel_tar_med_googles_skal(monkeypatch):
    kropp = b'{"error": {"code": 404, "message": "The playlist identified ...", "errors": [{"reason": "playlistNotFound"}]}}'
    monkeypatch.setattr(videor.urllib.request, 'urlopen', _http_fel(404, kropp))
    monkeypatch.delenv('VIDEOR_UTAN_NAT', raising=False)
    with pytest.raises(videor.YtFel) as e:
        videor._yt('playlistItems.list', {'playlistId': 'PLx'})
    assert str(e.value) == 'playlistItems.list: HTTP 404 (playlistNotFound)'


def test_yt_fel_utan_json_markeras_inte_fran_google(monkeypatch):
    monkeypatch.setattr(videor.urllib.request, 'urlopen', _http_fel(404, b'<html>Not Found</html>\n'))
    monkeypatch.delenv('VIDEOR_UTAN_NAT', raising=False)
    with pytest.raises(videor.YtFel) as e:
        videor._yt('videos.list', {'id': 'x'})
    assert str(e.value) == 'videos.list: HTTP 404 (inte från Google: <html>Not Found</html>)'


def test_natdiagnos_provar_alla_mal(monkeypatch):
    sedda = []

    class Svar:
        status = 200
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def read(self): return b'{"items": []}'

    def oppna(req, timeout=None):
        url = req if isinstance(req, str) else req.full_url
        sedda.append(url)
        if 'ytimg' in url:
            raise videor.urllib.error.HTTPError(url, 404, 'x', {}, io.BytesIO(b'nope'))
        return Svar()
    monkeypatch.setattr(videor.urllib.request, 'urlopen', oppna)
    monkeypatch.delenv('VIDEOR_UTAN_NAT', raising=False)
    monkeypatch.setenv('HTTPS_PROXY', 'http://hemlig:losen@127.0.0.1:1')
    r = videor.natdiagnos(None, ['PLabc'])
    mal = [p['mal'] for p in r['prov']]
    assert mal == ['search.list', 'videos.list', 'channels.list', 'playlistItems.list PLabc', 'i.ytimg.com']
    assert [p['status'] for p in r['prov']] == [200, 200, 200, 200, 404]
    assert r['proxy'] is True and 'losen' not in json.dumps(r)
    assert r['prov'][-1]['svar'] == 'nope'


def test_underlag_ett_avsnitt(miljo):
    # bygge per avsnitt (BESLUT 2026-11-30): kap = avsnittets nummer söker bara avsnittet, i dess kapitel
    r, u = _underlag(miljo, kap='3.2')
    assert u['kapitel'] == '3' and r['kapitel'] == '3'
    assert [a['nr'] for a in u['avsnitt'] if a['sok']] == ['3.2']
    assert r['avsnitt_sok'] == 1
