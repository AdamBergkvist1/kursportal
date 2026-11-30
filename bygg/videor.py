"""Videosöket (spec: docs/uppgiftskort/6.3-videosok/spec.md). Själva sökningen gör en underagent i körningen;
det här skriptet förbereder underlaget och tar emot svaret.

    python3 bygg/videor.py underlag <arbete> <kursmapp> <kap> <beslut.json> <ut.json>
        beslut.json = dokumentet portal/videor ({} om det saknas). Skriver ut.json (underlaget till sökningen)
        och uppdaterar <arbete>/resultat/videologg.json. Skriver ut en rad JSON.

    python3 bygg/videor.py skriv <arbete> <kap> <underlag.json> <svar.json>
        Kontrollerar underagentens svar och lägger förslagen i <arbete>/resultat/videor-kap<kap>.json
        (tidigare förslag ligger kvar) och en rad i loggens sokningar. Skriver ut en rad JSON.
        Varje nytt förslag får YouTubes miniatyr som data-URI (`bild`, 160x90). Svarar i.ytimg.com 404 finns
        videon inte och förslaget avvisas. Vid nätfel: ingen bild, förslaget behålls (portalen visar en ikon).

    python3 bygg/videor.py yt-sok "<fråga>"
        Söker med YouTube Data API (search.list). Skriver en rad JSON: träffarna [{id, titel, kanal, url}] eller
        {"fel": "..."} (slutkod 0).

    python3 bygg/videor.py katalog <arbete>
        Hämtar kursens videokatalog (uppdrag.json lankar.videor) till <arbete>/resultat/videokatalog.json, om
        den saknas eller är äldre än 30 dagar. Skriver {"antal": N, "ny": true|false} eller {"fel": "..."}.

    API:t anropas via YT (utbytbar i testerna). Koden skickar ingen nyckel: proxyn i körningen sätter headern.
    VIDEOR_UTAN_NAT gör att alla anrop ger YtFel.

    python3 bygg/videor.py natdiagnos [<arbete>]
        Felsökning: provar search/videos/channels/playlistItems (kursens spellistor) och i.ytimg.com och skriver
        status och svarets början per mål. Körs när katalogen, API-kontrollen eller miniatyrerna fallerar.

    python3 bygg/videor.py kor <arbete> <kursmapp> <kap> <beslut.json> [<sokord.json>]
        Hela videosöket utan modell (BESLUT 2026-11-29): katalog, underlag, sök (spellistan, search.list sv/en),
        skriv och miniatyrer i alla kapitel. sokord.json = {"<avsnitt>": "<engelsk sökfråga>"}, sparas i loggen.
        Skriver ut en rad JSON (nya, avvisade, kontrollerade, med_bild, sokningar, fel …).

    python3 bygg/videor.py sokord-saknas <arbete> <kap> <beslut.json> [<kursmapp>]
        [{nr, titel}] för avsnitt som ska sökas men saknar engelskt sökord (körningen skriver sokord.json för dem).

    python3 bygg/videor.py batch <arbete> <ut> <kurs> '<versioner>' <kap,kap,…>
        Tunna vägen utan fyll: <ut>/portal-batch.json (innehall/videor-kap<N>) och <ut>/minakurser-batch.json
        (videosökets mellanresultat). kursmapp '-' i kor/sokord-saknas = bara resultat/videounderlag.json.

    python3 bygg/videor.py jamfor <arbete> <kursmapp> <kap,kap,…> <beslut.json>
        Söker som `kor` men skriver inget i resultat/: hur många godkända förslag skriptet hade hittat.

    python3 bygg/videor.py bilder <videor.json>
        Lägger till `bild` på inbyggda videor som saknar den (t.ex. LA2 kapitel 2). Skriver ut en rad JSON.
"""
import base64, html, io, json, os, re, sys
import urllib.error, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone

MAX_PER_AVSNITT = 3
MAX_MINUTER = 20
KALLOR = ('kurs', 'intuition', 'webb', 'katalog')
YT_BAS = 'https://www.googleapis.com/youtube/v3/'
KATALOG_DAGAR = 30
KATALOG_MAX_SIDOR = 20
_ID = r'([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])'
_URL = [re.compile(p) for p in (
    r'^https?://(?:www\.|m\.)?youtube\.com/watch\?(?:[^#]*&)?v=' + _ID,
    r'^https?://youtu\.be/' + _ID,
    r'^https?://(?:www\.|m\.)?youtube\.com/shorts/' + _ID)]
_LANGD = re.compile(r'^(?:\d+:)?[0-5]?\d:[0-5]\d$')


def _hamta(vid, storlek='mqdefault'):
    """Miniatyren från i.ytimg.com: bytes, 404 om videon inte finns, None vid annat fel."""
    if os.environ.get('VIDEOR_UTAN_NAT'):  # för testerna
        return None
    try:
        with urllib.request.urlopen('https://i.ytimg.com/vi/%s/%s.jpg' % (vid, storlek), timeout=10) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        BILDFEL[0] = 'HTTP %d: %s' % (e.code, ' '.join(_kropp(e).split())[:120] or e.reason)
        return 404 if e.code == 404 else None
    except Exception as e:
        BILDFEL[0] = ('%s: %s' % (type(e).__name__, e))[:160]
        return None


BILDFEL = [None]  # senaste felet vid hämtning av en miniatyr (loggas av kor)
HAMTA = _hamta  # byts ut i testerna


class YtFel(Exception):
    """YouTube-API:t svarade inte (nät, 403, kvoten slut, ogiltigt svar)."""


def _yt(metod, params):
    """GET mot YouTube Data API v3: tolkad JSON, annars YtFel. Ingen nyckel (proxyn sätter headern)."""
    if os.environ.get('VIDEOR_UTAN_NAT'):  # för testerna
        raise YtFel('inget nät (VIDEOR_UTAN_NAT)')
    url = YT_BAS + metod.split('.')[0] + '?' + urllib.parse.urlencode(params)  # 'videos.list' -> /videos
    try:
        with urllib.request.urlopen(urllib.request.Request(url), timeout=15) as r:
            return json.loads(r.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        raise YtFel('%s: HTTP %s (%s)' % (metod, e.code, _skal(e)))
    except Exception as e:
        raise YtFel('%s: %s' % (metod, e))


def _kropp(e):
    try:
        return (e.read() or b'').decode('utf-8', 'replace')
    except Exception:
        return ''


def _skal(e):
    """Googles skäl ur felsvaret (t.ex. playlistNotFound), annars början av svaret märkt 'inte från Google'."""
    t = _kropp(e)
    try:
        f = json.loads(t)['error']
        fel = f.get('errors') or [{}]
        return fel[0].get('reason') or f.get('status') or (f.get('message') or '')[:80]
    except Exception:
        return 'inte från Google: ' + ' '.join(t.split())[:80]


def natdiagnos(arbete=None, spellistor=None):
    """Provar API:t och i.ytimg.com och returnerar status och svarets början per mål (felsökning av nätet)."""
    if spellistor is None:
        upp = _las(os.path.join(arbete, 'uppdrag.json'), {}) or {} if arbete else {}
        spellistor = [pl for pl in (urllib.parse.parse_qs(urllib.parse.urlparse(u).query).get('list', [None])[0]
                                    for u in (upp.get('lankar') or {}).get('videor') or []) if pl]
    mal = [('search.list', YT_BAS + 'search?' + urllib.parse.urlencode({'part': 'id', 'type': 'video', 'q': 'linear algebra', 'maxResults': 1})),
           ('videos.list', YT_BAS + 'videos?part=id&id=dQw4w9WgXcQ'),
           ('channels.list', YT_BAS + 'channels?part=id&forHandle=%40YouTube')]
    mal += [('playlistItems.list ' + pl, YT_BAS + 'playlistItems?' + urllib.parse.urlencode({'part': 'id', 'playlistId': pl, 'maxResults': 1}))
            for pl in spellistor]
    mal.append(('i.ytimg.com', 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg'))
    prov = []
    for namn, url in mal:
        try:
            with urllib.request.urlopen(urllib.request.Request(url), timeout=15) as r:
                d = r.read()
                prov.append({'mal': namn, 'status': getattr(r, 'status', 200),
                             'svar': ('%d byte' % len(d)) if 'ytimg' in url else ' '.join(d[:200].decode('utf-8', 'replace').split())})
        except urllib.error.HTTPError as e:
            prov.append({'mal': namn, 'status': e.code, 'svar': ' '.join(_kropp(e).split())[:200]})
        except Exception as e:
            prov.append({'mal': namn, 'status': None, 'svar': str(e)[:200]})
    return {'proxy': bool(os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')), 'prov': prov}


YT = _yt  # byts ut i testerna

_ISO = re.compile(r'^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$')


def _sek(iso):
    m = _ISO.match(iso) if isinstance(iso, str) else None
    if not m or not any(m.groups()):
        return None
    h, mi, s = (int(x or 0) for x in m.groups())
    return h * 3600 + mi * 60 + s


def _mss(sek):
    h, r = divmod(sek, 3600)
    m, s = divmod(r, 60)
    return '%d:%02d:%02d' % (h, m, s) if h else '%d:%02d' % (m, s)


def iso_langd(iso):
    """'PT1H2M3S' -> '1:02:03', 'PT8M5S' -> '8:05', 'PT45S' -> '0:45'; okänt -> None."""
    sek = _sek(iso)
    return None if sek is None else _mss(sek)


def yt_info(ids):
    """{id: {titel, kanal, langd, sekunder}} via videos.list, 50 id per anrop. Saknade videor ingår inte."""
    ids = list(ids)
    ut = {}
    for i in range(0, len(ids), 50):
        d = YT('videos.list', {'part': 'snippet,contentDetails', 'id': ','.join(ids[i:i + 50]), 'maxResults': 50})
        for it in d.get('items') or []:
            sek = _sek((it.get('contentDetails') or {}).get('duration'))
            sn = it.get('snippet') or {}
            ut[it['id']] = {'titel': html.unescape(sn.get('title') or '').strip(), 'kanal': html.unescape(sn.get('channelTitle') or '').strip(),
                            'langd': None if sek is None else _mss(sek), 'sekunder': sek,
                            'sprak': (sn.get('defaultAudioLanguage') or sn.get('defaultLanguage') or '').split('-')[0].lower() or None}
    return ut


def yt_sok(fraga, n=8, sprak='sv'):
    """[{id, titel, kanal, url}] via search.list (type=video)."""
    d = YT('search.list', {'part': 'snippet', 'type': 'video', 'q': fraga, 'maxResults': n, 'relevanceLanguage': sprak})
    ut = []
    for it in d.get('items') or []:
        i = (it.get('id') or {}).get('videoId')
        if not i:
            continue
        sn = it.get('snippet') or {}
        ut.append({'id': i, 'titel': html.unescape(sn.get('title') or '').strip(), 'kanal': html.unescape(sn.get('channelTitle') or '').strip(),
                   'url': 'https://www.youtube.com/watch?v=' + i})
    return ut


def _uppladdningar(handtag):
    d = YT('channels.list', {'part': 'contentDetails', 'forHandle': handtag})
    for it in d.get('items') or []:
        pl = ((it.get('contentDetails') or {}).get('relatedPlaylists') or {}).get('uploads')
        if pl:
            return pl
    return None


def _spellista_ur(url):
    """Spellistans id ur en länk: list= eller kanalens uppladdningslista (/@namn); annars None."""
    p = urllib.parse.urlparse((url or '').strip())
    if not re.match(r'^(?:www\.|m\.)?youtube\.com$', p.netloc):
        return None
    lista = urllib.parse.parse_qs(p.query).get('list')
    if lista and lista[0]:
        return lista[0]
    m = re.match(r'^/(@[^/]+)', urllib.parse.unquote(p.path))
    return _uppladdningar(m.group(1)) if m else None


def yt_katalog(urlar):
    """{hamtad, kallor: [{url, antal}], videor: [{id, titel, kanal, langd}]} ur kursens videolänkar."""
    sett, ordning, kallor = set(), [], []
    for url in urlar:
        pl = _spellista_ur(url)
        if not pl:
            continue
        antal, token = 0, None
        for _ in range(KATALOG_MAX_SIDOR):
            par = {'part': 'snippet,contentDetails', 'playlistId': pl, 'maxResults': 50}
            if token:
                par['pageToken'] = token
            d = YT('playlistItems.list', par)
            for it in d.get('items') or []:
                i = (it.get('contentDetails') or {}).get('videoId')
                if i and i not in sett:
                    sett.add(i); ordning.append(i); antal += 1
            token = d.get('nextPageToken')
            if not token:
                break
        kallor.append({'url': url, 'antal': antal})
    info = yt_info(ordning)
    videor = [{'id': i, 'titel': info[i]['titel'], 'kanal': info[i]['kanal'], 'langd': info[i]['langd']} for i in ordning if i in info]
    return {'hamtad': _nu(), 'kallor': kallor, 'videor': videor}


def _katalog_farsk(d):
    try:
        t = datetime.strptime(d['hamtad'], '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc)
    except Exception:
        return False
    return datetime.now(timezone.utc) - t < timedelta(days=KATALOG_DAGAR)


def katalog(arbete):
    """Hämtar resultat/videokatalog.json om den saknas eller är äldre än 30 dagar. {antal, ny} eller {fel}."""
    upp = _las(os.path.join(arbete, 'uppdrag.json'), {}) or {}
    fil = os.path.join(arbete, 'resultat', 'videokatalog.json')
    finns = _las(fil, None)
    urlar = (upp.get('lankar') or {}).get('videor') or []
    samma = isinstance(finns, dict) and sorted(k.get('url') for k in finns.get('kallor') or []) == sorted(urlar)
    if samma and _katalog_farsk(finns):  # färsk och från samma länkar; bytta länkar hämtas om
        return {'antal': len(finns.get('videor') or []), 'ny': False}
    if not urlar:
        return {'antal': 0, 'ny': False}
    try:
        k = yt_katalog(urlar)
    except YtFel as e:
        return {'fel': str(e)}
    if not k['videor']:
        return {'fel': 'katalogen blev tom (inga läsbara spellistor eller kanaler)'}
    _skriv(fil, k)
    return {'antal': len(k['videor']), 'ny': True}


def sok_kommando(fraga):
    try:
        return yt_sok(fraga)
    except YtFel as e:
        return {'fel': str(e)}


def _har_pil():
    try:
        from PIL import Image  # noqa: F401  (import PIL räcker inte: systemets Pillow kan sakna _imaging, 2026-11-29)
        return True
    except Exception:
        return False


def _krymp(d):
    from PIL import Image
    im = Image.open(io.BytesIO(d)).convert('RGB').resize((160, 90))
    f = io.BytesIO(); im.save(f, 'JPEG', quality=72, optimize=True)
    return f.getvalue()


def miniatyr(vid):
    """('ok', data-URI 160x90) | ('saknas', None) när videon inte finns | ('okand', None) vid nätfel."""
    pil = _har_pil()
    d = HAMTA(vid) if pil else HAMTA(vid, 'default')  # utan Pillow: YouTubes egen 120x90, ingen krympning
    if d == 404:
        return ('saknas', None)
    if not isinstance(d, (bytes, bytearray)) or not d:
        return ('okand', None)
    if pil:
        try:
            d = _krymp(d)
        except Exception as e:  # trasig Pillow: YouTubes egen lilla bild i stället
            BILDFEL[0] = 'Pillow: %s' % e
            d = HAMTA(vid, 'default')
            if not isinstance(d, (bytes, bytearray)) or not d:
                return ('okand', None)
    return ('ok', 'data:image/jpeg;base64,' + base64.b64encode(d).decode('ascii'))


def bilder(videor_fil, hoppa_over=()):
    """Lägger till `bild` på videor i en videor.json som saknar den (utom id i `hoppa_over`, t.ex. borttagna)."""
    d = _las(videor_fil, {}) or {}
    nya = utan = 0
    for v in d.get('videor') or []:
        if v.get('bild') or v.get('id') in hoppa_over:
            continue
        lage, uri = miniatyr(v.get('id'))
        if uri:
            v['bild'] = uri; nya += 1
        else:
            utan += 1
    if nya:
        _skriv(videor_fil, d)
    return {'nya': nya, 'utan': utan}


def _las(p, standard=None):
    if not os.path.exists(p):
        return standard
    with open(p, encoding='utf-8') as f:
        return json.load(f)


def _skriv(p, d):
    os.makedirs(os.path.dirname(os.path.abspath(p)), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(d, f, ensure_ascii=False, indent=1)


def _nu():
    return datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def _beslut(beslut_fil):
    """{id: {lage, t}} ur portal/videor, sparad som dokumentets data eller inslagen i {"data": …}."""
    d = _las(beslut_fil, {}) or {}
    if isinstance(d.get('data'), dict) and 'beslut' not in d:
        d = d['data']
    return d.get('beslut') or {}


def _forslagsfiler(arbete):
    """[(kapitelnr, innehåll)] för alla resultat/videor-kap*.json."""
    rm = os.path.join(arbete, 'resultat')
    ut = []
    for fn in sorted(os.listdir(rm)) if os.path.isdir(rm) else []:
        m = re.match(r'^videor-kap(\w+)\.json$', fn)
        if m:
            ut.append((m.group(1), _las(os.path.join(rm, fn), {}) or {}))
    return ut


def video_id(url):
    """YouTube-id ur en url (watch, youtu.be, shorts), annars None."""
    for r in _URL:
        m = r.match((url or '').strip())
        if m:
            return m.group(1)
    return None


def underlag(arbete, kursmapp, kap, beslut_fil, ut_fil):
    kap = str(kap)
    upp = _las(os.path.join(arbete, 'uppdrag.json'), {}) or {}
    beslut = _beslut(beslut_fil)
    struktur = _las(os.path.join(kursmapp, 'struktur.json'), {}) or {}
    inbyggda = (_las(os.path.join(kursmapp, 'videor.json'), {}) or {}).get('videor') or []
    filer = _forslagsfiler(arbete)
    # loggen: avgjorda förslag (godkända eller borttagna) läggs in en gång
    logg_fil = os.path.join(arbete, 'resultat', 'videologg.json')
    logg = _las(logg_fil, {}) or {}
    logg.setdefault('utfall', {})
    logg.setdefault('sokningar', [])
    for _, innehall in filer:
        for v in innehall.get('videor') or []:
            b = beslut.get(v.get('id')) or {}
            if b.get('lage') in ('godkand', 'borttagen') and v['id'] not in logg['utfall']:
                logg['utfall'][v['id']] = {'lage': b['lage'], 'kanal': v.get('kanal'), 'kalla': v.get('kalla'),
                                           'avsnitt': v.get('avsnitt') or [], 't': b.get('t')}
    _skriv(logg_fil, logg)
    kanaler = {}
    for u in logg['utfall'].values():
        k = kanaler.setdefault(u.get('kanal') or '', {'traff': 0, 'miss': 0})
        k['traff' if u['lage'] == 'godkand' else 'miss'] += 1
    # avsnitten i kapitlet
    godkanda, obesvarade = {}, {}
    for v in inbyggda:
        for a in v.get('avsnitt') or []:
            godkanda[a] = godkanda.get(a, 0) + 1
    for _, innehall in filer:
        for v in innehall.get('videor') or []:
            lage = (beslut.get(v.get('id')) or {}).get('lage', 'forslag')
            mal = godkanda if lage == 'godkand' else obesvarade if lage == 'forslag' else None
            for a in (v.get('avsnitt') or []) if mal is not None else []:
                mal[a] = mal.get(a, 0) + 1
    kapitlet = next((k for k in struktur.get('kapitel') or [] if str(k.get('nr')) == kap), None)
    bara = None
    if kapitlet is None:
        # ett avsnitts nummer: bara det avsnittet, i sitt kapitel (bygge per avsnitt, BESLUT 2026-11-30)
        kapitlet = next((k for k in struktur.get('kapitel') or [] if any(str(a.get('nr')) == kap for a in k.get('avsnitt') or [])), None)
        bara = kap
    if kapitlet is None:
        raise SystemExit('Kapitel %s finns inte i struktur.json' % kap)
    kap = str(kapitlet['nr'])
    avsnitt = []
    for a in kapitlet.get('avsnitt') or []:
        g, o = godkanda.get(a['nr'], 0), obesvarade.get(a['nr'], 0)
        avsnitt.append({'nr': a['nr'], 'titel': a.get('titel', ''), 'godkanda': g, 'obesvarade': o, 'sok': g + o < MAX_PER_AVSNITT and bara in (None, str(a['nr']))})
    kallor = [{'typ': 'kurs', 'url': u} for u in (upp.get('lankar') or {}).get('videor') or []]
    if ((upp.get('kurs') or {}).get('installningar') or {}).get('intuition'):
        kallor.append({'typ': 'intuition'})
    kallor.append({'typ': 'webb'})
    uteslut = []
    for i in [v.get('id') for v in inbyggda] + [v.get('id') for _, c in filer for v in c.get('videor') or []] + list(beslut):
        if i and i not in uteslut:
            uteslut.append(i)
    katalog_lista = [v for v in ((_las(os.path.join(arbete, 'resultat', 'videokatalog.json'), {}) or {}).get('videor') or [])
                     if v.get('id') not in uteslut]
    _skriv(ut_fil, {'kapitel': kap, 'kurs': (upp.get('kurs') or {}).get('namn', ''), 'avsnitt': avsnitt, 'kallor': kallor,
                    'uteslut': uteslut, 'katalog': katalog_lista, 'kanaler': kanaler, 'max_per_avsnitt': MAX_PER_AVSNITT, 'max_minuter': MAX_MINUTER})
    return {'kapitel': kap, 'avsnitt_sok': len([a for a in avsnitt if a['sok']]), 'uteslut': len(uteslut),
            'traff': sum(k['traff'] for k in kanaler.values()),
            # miss = borttagna plus avsnitt där en sökning inte hittade något (BESLUT 2026-11-24)
            'miss': sum(k['miss'] for k in kanaler.values()) + sum(len(s.get('tomma') or []) for s in logg['sokningar'])}


def skriv(arbete, kap, underlag_fil, svar_fil):
    kap = str(kap)
    und = _las(underlag_fil, {}) or {}
    svar = _las(svar_fil, {}) or {}
    sok = [a['nr'] for a in und.get('avsnitt') or [] if a.get('sok')]
    uteslut = set(und.get('uteslut') or [])
    maxn = und.get('max_per_avsnitt', MAX_PER_AVSNITT)
    sedda, per, nya, skal = set(), {}, [], []
    tomma_skal = {}
    for t in svar.get('tomma') or []:
        if isinstance(t, dict) and isinstance(t.get('avsnitt'), str) and isinstance(t.get('skal'), str) and t['skal'].strip():
            tomma_skal[t['avsnitt']] = t['skal'].strip()[:200]
    nu = _nu()
    for f in svar.get('forslag') or []:
        f = f if isinstance(f, dict) else {}
        i = video_id(f.get('url'))
        av = f.get('avsnitt')
        if i is None:
            fel = 'ogiltig url'
        elif any(not str(f.get(k) or '').strip() for k in ('titel', 'kanal', 'skal')):
            fel = 'titel, kanal eller skäl saknas'
        elif not isinstance(av, str) or av not in sok:
            fel = 'avsnittet söks inte'
        elif i in uteslut:
            fel = 'redan föreslaget, godkänt eller borttaget'
        elif i in sedda:
            fel = 'samma video två gånger'
        elif per.get(av, 0) >= maxn:
            fel = 'fler än %d till avsnitt %s' % (maxn, av)
        elif f.get('kalla') not in KALLOR:
            fel = 'okänd källa'
        else:
            fel = None
        if fel:
            skal.append('%s: %s' % (f.get('url'), fel))
            continue
        sedda.add(i)
        per[av] = per.get(av, 0) + 1
        v = {'id': i, 'titel': f['titel'].strip(), 'kanal': f['kanal'].strip(), 'avsnitt': [av], 'skal': f['skal'].strip()}
        if isinstance(f.get('langd'), str) and _LANGD.match(f['langd'].strip()):
            v['langd'] = f['langd'].strip()
        v.update({'kalla': f['kalla'], 'foreslagen': nu})
        nya.append(v)
    # API-kontrollen: ett yt_info för alla nya id (reservläge vid YtFel)
    kontrollerade, reserv = 0, False
    if nya:
        try:
            info = yt_info([v['id'] for v in nya])
        except YtFel:
            info, reserv = None, True
        kvar = []
        maxsek = 1.5 * und.get('max_minuter', MAX_MINUTER) * 60
        for v in nya:
            if info is None:
                v['kanal_osaker'] = True
            elif v['id'] not in info:
                skal.append('https://youtu.be/%s: videon finns inte' % v['id'])
                per[v['avsnitt'][0]] -= 1
                continue
            else:
                x = info[v['id']]
                if x['sekunder'] is not None and x['sekunder'] > maxsek:
                    skal.append('https://youtu.be/%s: för lång, %s' % (v['id'], x['langd']))
                    per[v['avsnitt'][0]] -= 1
                    continue
                v['titel'], v['kanal'] = x['titel'] or v['titel'], x['kanal'] or v['kanal']
                if x['langd']:
                    v['langd'] = x['langd']
                v['kontrollerad'] = True
                kontrollerade += 1
            kvar.append(v)
        nya = kvar
    # miniatyren: kontrollerar samtidigt att videon finns
    kvar = []
    for v in nya:
        lage, uri = miniatyr(v['id'])
        if lage == 'saknas':
            skal.append('https://youtu.be/%s: videon finns inte' % v['id'])
            per[v['avsnitt'][0]] -= 1
            kontrollerade -= 1 if v.get('kontrollerad') else 0
            continue
        if uri:
            v['bild'] = uri
        kvar.append(v)
    nya = kvar
    per = {a: n for a, n in per.items() if n > 0}
    tomma = [a for a in sok if a not in per]  # ett avsnitt som fick förslag är inte tomt, vad svaret än säger
    fil = os.path.join(arbete, 'resultat', 'videor-kap%s.json' % kap)
    ut = _las(fil, {}) or {}
    ut['kapitel'] = kap
    ut['videor'] = (ut.get('videor') or []) + nya
    ut['sokt'] = nu
    ut['tomma'] = tomma
    ut['tomma_skal'] = {a: tomma_skal[a] for a in tomma if a in tomma_skal}
    _skriv(fil, ut)
    logg_fil = os.path.join(arbete, 'resultat', 'videologg.json')
    logg = _las(logg_fil, {}) or {}
    logg.setdefault('utfall', {})
    logg.setdefault('sokningar', []).append({'t': nu, 'kapitel': kap, 'nya': len(nya), 'avvisade': len(skal), 'tomma': tomma})
    _skriv(logg_fil, logg)
    return {'nya': len(nya), 'avvisade': len(skal), 'tomma': len(tomma), 'kontrollerade': kontrollerade, 'reserv': reserv,
            'med_bild': sum(1 for v in nya if v.get('bild')),
            'skal_avvisade': skal[:5]}


# ---- Skriptsöket (BESLUT 2026-11-29): förslag utan modell -------------------------------------------------
# Källor i ordning: kursens spellista (katalogen), search.list på svenska, search.list på engelska (sökord som
# körningens agent skriver en gång per avsnitt, sparade i loggen). Rangordning med fasta regler, skäl ur en mall.

SMAORD = {'och', 'av', 'i', 'en', 'ett', 'med', 'för', 'till', 'på', 'om', 'som', 'det', 'den', 'de', 'att',
          'the', 'of', 'and', 'a', 'an', 'to', 'in', 'on', 'for', 'with'}
INTUITION_KANALER = ('3Blue1Brown',)
MIN_SEK = 90           # kortare = shorts, ingen förklaring
SPRAK = ('sv', 'en')   # ljudspråk som godtas när YouTube anger ett
SOK_ANTAL = 10


def _ord(text):
    return [w for w in re.findall(r'[^\W\d_]+', (text or '').lower()) if len(w) >= 3 and w not in SMAORD]


def nyckelord(titel):
    """Ordstammar ur en avsnittstitel: småord bort, böjningsändelser kapade (minst 4 tecken)."""
    ut = []
    for w in _ord(titel):
        s = w[:max(4, len(w) - 2)]
        if s not in ut:
            ut.append(s)
    return ut


def traff(titel, stammar):
    """Antal stammar som något ord i titeln börjar med."""
    ord_ = _ord(titel)
    return sum(1 for s in stammar if any(w.startswith(s) for w in ord_))


def _amne(kurs):
    return ' '.join(w for w in (kurs or '').split() if not re.match(r'^(?:[IVX]+|\d+[A-Za-z]?)$', w)).lower()


def _katalogtraff(titel, stammar, kurs):
    """Spellistans titlar är korta och delar ofta allmänna ord ("linjära", "system"): ämnesord ur kursnamnet räknas
    inte, och de matchade stammarna ska täcka minst en tredjedel av stammarnas sammanlagda längd (sett 2026-11-29)."""
    amne = nyckelord(_amne(kurs))
    st = [s for s in stammar if not any(s.startswith(a) or a.startswith(s) for a in amne)] or stammar
    ord_ = _ord(titel)
    traffade = sum(len(s) for s in st if any(w.startswith(s) for w in ord_))
    return traffade > 0 and 3 * traffade >= sum(len(s) for s in st)


def fragor(avsnitt, kurs, sokord):
    """[(fråga, språk)]: avsnittets titel + ämnet på svenska, och sökordet på engelska om det finns."""
    amne = _amne(kurs)
    sv = avsnitt.get('titel', '').strip()
    if amne and amne not in sv.lower():
        sv = (sv + ' ' + amne).strip()
    ut = [(sv, 'sv')]
    en = (sokord or {}).get(avsnitt['nr'])
    if isinstance(en, str) and en.strip():
        ut.append((en.strip(), 'en'))
    return ut


def _sek_ur(langd):
    if not isinstance(langd, str) or not _LANGD.match(langd.strip()):
        return None
    s = 0
    for d in langd.strip().split(':'):
        s = s * 60 + int(d)
    return s


def _ord_i_titel(avsnittstitel, titel, sokord=''):
    ord_ = _ord(titel)
    ut = []
    for w in (avsnittstitel or '').split() + (sokord or '').split():
        st = nyckelord(w)
        if not any(x.startswith(s) for s in st for x in ord_):
            continue
        # samma ord på två språk ("system"/"systems", "differential"/"differentialekvationer") nämns en gång
        if any(a.startswith(b) or b.startswith(a) for a in st for u in ut for b in nyckelord(u)):
            continue
        ut.append(w)
    return ut


def _skal_mall(k, avsnittstitel, kanaler, sokord=''):
    """Skälet under förslaget. Kanal och längd står redan på raden ovanför, så de upprepas inte (Adam 2026-11-29)."""
    if k['kalla'] == 'katalog':
        return 'Ur kursens spellista.'
    delar = []
    ord_ = _ord_i_titel(avsnittstitel, k['titel'], sokord)
    if ord_:
        delar.append('Tar upp ' + ', '.join(o.lower().strip('.,:;') for o in ord_) + '.')
    if (kanaler.get(k['kanal']) or {}).get('traff'):
        delar.append('Kanalen har godkända videor förut.')
    return (' '.join(delar) or 'Träff i YouTube-sökningen.')[:200]


def sok(und, sokord):
    """Förslag till underlagets avsnitt utan modell. (svar, statistik); svaret har samma form som underagentens.
    YtFel avbryter: inga förslag, `fel` i statistiken (förslagen görs om nästa gång)."""
    maxsek = 1.5 * und.get('max_minuter', MAX_MINUTER) * 60
    malsek = und.get('max_minuter', MAX_MINUTER) * 60
    kanaler = und.get('kanaler') or {}
    anvanda = set(und.get('uteslut') or [])
    forslag, tomma, st = [], [], {'sokningar': 0, 'fel': None}
    for a in und.get('avsnitt') or []:
        if not a.get('sok'):
            continue
        plats = und.get('max_per_avsnitt', MAX_PER_AVSNITT) - a.get('godkanda', 0) - a.get('obesvarade', 0)
        stammar = nyckelord(a.get('titel'))
        valda, kanal_valda = [], set()

        def ta(k):
            # en per kanal gäller sökträffarna, inte kursens egen spellista (en kanal)
            if k['id'] in anvanda or len(valda) >= plats or (k['kalla'] != 'katalog' and k['kanal'] in kanal_valda):
                return
            valda.append(k); anvanda.add(k['id']); kanal_valda.add(k['kanal'])

        for v in und.get('katalog') or []:  # 1. kursens spellista: titeln måste ta upp avsnittet
            sek = _sek_ur(v.get('langd'))
            if v.get('id') and _katalogtraff(v.get('titel'), stammar, und.get('kurs')) and (sek is None or MIN_SEK <= sek <= maxsek):
                ta({'id': v['id'], 'titel': v.get('titel', ''), 'kanal': v.get('kanal', ''), 'sek': sek, 'kalla': 'katalog'})
        if len(valda) < plats:
            stammar_en = stammar + [s for s in nyckelord((sokord or {}).get(a['nr'], '')) if s not in stammar]
            kand, pos = [], 0
            for fraga, sprak in fragor(a, und.get('kurs'), sokord):
                if len(valda) + len(kand) >= plats * 3:
                    break
                try:
                    traffar = yt_sok(fraga, SOK_ANTAL, sprak)
                except YtFel as e:
                    st['fel'] = str(e)
                    return {'forslag': [], 'tomma': []}, st
                st['sokningar'] += 1
                for t in traffar:
                    if t['id'] not in anvanda and t['id'] not in [k['id'] for k in kand] and traff(t['titel'], stammar_en):
                        kand.append(dict(t, pos=pos)); pos += 1
                    else:
                        pos += 1
            if kand:
                try:
                    info = yt_info([k['id'] for k in kand])
                except YtFel as e:
                    st['fel'] = str(e)
                    return {'forslag': [], 'tomma': []}, st
                poang = []
                for k in kand:
                    x = info.get(k['id'])
                    if not x or x['sekunder'] is None or not (MIN_SEK <= x['sekunder'] <= maxsek):
                        continue
                    if x.get('sprak') and x['sprak'] not in SPRAK:  # t.ex. tyska (sett 2026-11-29)
                        continue
                    h = kanaler.get(k['kanal']) or {}
                    p = (2 * traff(k['titel'], stammar_en) + min(h.get('traff', 0), 2) - min(h.get('miss', 0), 2)
                         + (1 if k['kanal'] in INTUITION_KANALER else 0) - 0.1 * k['pos']
                         - (1 if x['sekunder'] > malsek else 0))
                    poang.append((-p, k['pos'], {'id': k['id'], 'titel': k['titel'], 'kanal': k['kanal'], 'sek': x['sekunder'],
                                                 'kalla': 'intuition' if k['kanal'] in INTUITION_KANALER else 'webb'}))
                for _, _, k in sorted(poang, key=lambda x: (x[0], x[1])):
                    ta(k)
        for k in valda:
            forslag.append({'url': 'https://www.youtube.com/watch?v=' + k['id'], 'titel': k['titel'], 'kanal': k['kanal'],
                            'avsnitt': a['nr'], 'skal': _skal_mall(k, a.get('titel'), kanaler, (sokord or {}).get(a['nr'], '')), 'kalla': k['kalla']})
        if not valda:
            tomma.append({'avsnitt': a['nr'], 'skal': ('Ingen video på högst %d minuter vars titel tar upp "%s" hittades.'
                                                       % (und.get('max_minuter', MAX_MINUTER), a.get('titel', '')))[:200]})
    return {'forslag': forslag, 'tomma': tomma}, st


VIDEO_RESULTAT = ('videologg', 'videokatalog', 'videounderlag')


def spara_underlag(arbete, kursmapp):
    """resultat/videounderlag.json: det videosöket behöver ur kursen (namn, inställningar, spellistor, kapitlens
    avsnitt, inbyggda videor), så att en körning med del: videor inte behöver filerna eller forbered."""
    upp = _las(os.path.join(arbete, 'uppdrag.json'), {}) or {}
    struktur = _las(os.path.join(kursmapp, 'struktur.json'), {}) or {}
    inbyggda = (_las(os.path.join(kursmapp, 'videor.json'), {}) or {}).get('videor') or []
    kurs = upp.get('kurs') or {}
    _skriv(os.path.join(arbete, 'resultat', 'videounderlag.json'), {
        'kurs': {'namn': kurs.get('namn', ''), 'installningar': kurs.get('installningar') or {}},
        'lankar': {'videor': (upp.get('lankar') or {}).get('videor') or []},
        'struktur': {'kapitel': [{'nr': str(k.get('nr')), 'avsnitt': [{'nr': a['nr'], 'titel': a.get('titel', '')}
                                                                    for a in k.get('avsnitt') or []]}
                                 for k in struktur.get('kapitel') or []]},
        'inbyggda': [{'id': v.get('id'), 'avsnitt': v.get('avsnitt') or []} for v in inbyggda if v.get('id')]})


def _latt(arbete):
    """Tunna vägen: uppdrag.json och en liten kursmapp ur resultat/videounderlag.json. Kursmappen, eller None."""
    vu = _las(os.path.join(arbete, 'resultat', 'videounderlag.json'), None)
    if not isinstance(vu, dict):
        return None
    if not os.path.exists(os.path.join(arbete, 'uppdrag.json')):
        _skriv(os.path.join(arbete, 'uppdrag.json'), {'kurs': vu.get('kurs') or {}, 'lankar': vu.get('lankar') or {}})
    km = os.path.join(arbete, 'kurs-videor')
    _skriv(os.path.join(km, 'struktur.json'), vu.get('struktur') or {})
    _skriv(os.path.join(km, 'videor.json'), {'videor': vu.get('inbyggda') or []})
    return km


def _kursmapp(arbete, kursmapp):
    if kursmapp and kursmapp != '-':
        spara_underlag(arbete, kursmapp)
        return kursmapp
    return _latt(arbete)


def sokord_saknas(arbete, kap, beslut_fil, kursmapp='-'):
    """[{nr, titel}] för avsnitt som ska sökas men saknar engelskt sökord i loggen."""
    km = _kursmapp(arbete, kursmapp)
    if km is None:
        return []
    und_fil = os.path.join(arbete, 'videouppdrag.json')
    underlag(arbete, km, str(kap), beslut_fil, und_fil)
    sokord = (_las(os.path.join(arbete, 'resultat', 'videologg.json'), {}) or {}).get('sokord') or {}
    return [{'nr': a['nr'], 'titel': a['titel']} for a in (_las(und_fil, {}) or {}).get('avsnitt') or []
            if a.get('sok') and not str(sokord.get(a['nr']) or '').strip()]


def kor(arbete, kursmapp, kap, beslut_fil, sokord_fil=None):
    """Hela videosöket för ett kapitel i ett kommando: katalog, underlag, sök, skriv, miniatyrer i alla kapitel.
    kursmapp '-' = tunna vägen (bara resultat/, BESLUT 2026-11-29)."""
    kap = str(kap)
    km = _kursmapp(arbete, kursmapp)
    if km is None:
        return {'kapitel': kap, 'fel': 'videounderlag saknas'}
    ut = {'kapitel': kap, 'katalog': katalog(arbete)}
    und_fil = os.path.join(arbete, 'videouppdrag.json')
    ut.update(underlag(arbete, km, kap, beslut_fil, und_fil))
    kap = ut['kapitel']  # ett avsnitts nummer blir dess kapitel
    logg_fil = os.path.join(arbete, 'resultat', 'videologg.json')
    logg = _las(logg_fil, {}) or {}
    nya_ord = _las(sokord_fil, {}) if sokord_fil else {}
    if nya_ord:
        logg['sokord'] = dict(logg.get('sokord') or {}, **{k: v for k, v in nya_ord.items() if isinstance(v, str) and v.strip()})
        _skriv(logg_fil, logg)
    ut.update({'nya': 0, 'sokningar': 0, 'fel': None})
    andrade = []
    if ut['avsnitt_sok']:
        svar, st = sok(_las(und_fil, {}), logg.get('sokord') or {})
        ut.update(st)
        if st['fel'] is None:
            svar_fil = os.path.join(arbete, 'videosvar.json')
            _skriv(svar_fil, svar)
            ut.update(skriv(arbete, kap, und_fil, svar_fil))
            andrade.append(kap)
    ut['bilder_nya'] = ut['bilder_rensade'] = 0
    BILDFEL[0] = None
    borttagna = {i for i, b in _beslut(beslut_fil).items() if (b or {}).get('lage') == 'borttagen'}
    for k, c in _forslagsfiler(arbete):
        fil = os.path.join(arbete, 'resultat', 'videor-kap%s.json' % k)
        rensade = 0
        for v in c.get('videor') or []:  # borttagna behålls (de ska inte föreslås igen) men behöver ingen bild
            if v.get('id') in borttagna and v.pop('bild', None):
                rensade += 1
        if rensade:
            _skriv(fil, c)
            ut['bilder_rensade'] += rensade
            if k not in andrade:
                andrade.append(k)
        n = bilder(fil, borttagna)['nya']
        ut['bilder_nya'] += n
        if n and k not in andrade:
            andrade.append(k)
    ut['andrade_kapitel'] = andrade
    ut['bilder_fel'] = None
    if BILDFEL[0] and (ut['bilder_nya'] == 0 or ut.get('med_bild', 1) == 0):
        ut['bilder_fel'] = BILDFEL[0] if BILDFEL[0].startswith('Pillow') else 'i.ytimg.com: ' + BILDFEL[0]
    ut['logg'] = _loggrader(ut)
    return ut


def _loggrader(ut):
    """Raderna körningen skriver ordagrant i statusens logg."""
    rader = []
    if ut.get('fel'):
        rader.append('YouTube-API:t svarade med fel: %s. Inga nya förslag.' % ut['fel'])
    elif not ut.get('avsnitt_sok'):
        rader.append('Alla avsnitt i kapitel %s har videor eller obesvarade förslag.' % ut['kapitel'])
    else:
        rader.append('%d videoförslag till kapitel %s (%d avvisade), %d kontrollerade, %d med bild, %d sökningar.' % (
            ut.get('nya', 0), ut['kapitel'], ut.get('avvisade', 0), ut.get('kontrollerade', 0), ut.get('med_bild', 0),
            ut.get('sokningar', 0)))
        if ut.get('skal_avvisade'):
            rader.append('Avvisade: %s' % '; '.join(map(str, ut['skal_avvisade']))[:300])
    if ut.get('bilder_nya'):
        rader.append('Miniatyrer ifyllda: %d nya.' % ut['bilder_nya'])
    if ut.get('bilder_fel'):
        rader.append('Miniatyrer: %s' % ut['bilder_fel'])
    return rader


def batch(arbete, utmapp, kurs_id, versioner, kapitel):
    """Skrivningar för ArtifactData batch utan fyll (tunna vägen): portalens innehall/videor-kap<N> för `kapitel`
    och videosökets mellanresultat (videor-kap*, videologg, videokatalog, videounderlag) till Mina kurser."""
    versioner = versioner or {}
    rm = os.path.join(arbete, 'resultat')

    def w(samling, doc_id, fil, nyckel):
        d = {'op': 'set', 'collection': samling, 'doc_id': doc_id, 'file_path': os.path.abspath(fil)}
        if nyckel in versioner:
            d['if_version'] = versioner[nyckel]
        return d
    portal = []
    for k in [str(x) for x in kapitel]:
        kalla = os.path.join(rm, 'videor-kap%s.json' % k)
        if os.path.exists(kalla):
            fil = os.path.join(utmapp, 'innehall', 'videor-kap%s.json' % k)
            _skriv(fil, dict(_las(kalla, {}) or {}, typ='videor'))
            portal.append(w('innehall', 'videor-kap' + k, fil, 'innehall/videor-kap' + k))
    mk = []
    for fn in sorted(os.listdir(rm)) if os.path.isdir(rm) else []:
        namn = fn[:-5] if fn.endswith('.json') else None
        if namn and (namn in VIDEO_RESULTAT or re.match(r'^videor-kap\w+$', namn)):
            fil = os.path.join(utmapp, 'mellanresultat', fn)
            _skriv(fil, {'data': _las(os.path.join(rm, fn))})
            mk.append(w('bygg/%s/resultat' % kurs_id, namn, fil, 'resultat/' + namn))
    _skriv(os.path.join(utmapp, 'portal-batch.json'), portal)
    _skriv(os.path.join(utmapp, 'minakurser-batch.json'), mk)
    return {'portal': len(portal), 'minakurser': len(mk)}


def jamfor(arbete, kursmapp, kapitel, beslut_fil):
    """Hur många godkända förslag skriptet själv hade hittat (inget skrivs i resultat/). Urvalet sparas i
    <arbete>/videojamforelse.json så att det går att läsa igenom."""
    beslut = _beslut(beslut_fil)
    kursmapp = _kursmapp(arbete, kursmapp)
    if kursmapp is None:
        return {'fel': 'videounderlag saknas'}
    katalog(arbete)  # som i kor, så att spellistan är med i jämförelsen
    upp = _las(os.path.join(arbete, 'uppdrag.json'), {}) or {}
    struktur = _las(os.path.join(kursmapp, 'struktur.json'), {}) or {}
    kat = (_las(os.path.join(arbete, 'resultat', 'videokatalog.json'), {}) or {}).get('videor') or []
    sokord = (_las(os.path.join(arbete, 'resultat', 'videologg.json'), {}) or {}).get('sokord') or {}
    forut = {k: c.get('videor') or [] for k, c in _forslagsfiler(arbete)}
    ut = {'godkanda': 0, 'hittade': 0, 'forut': 0, 'lika_forut': 0, 'sokningar': 0, 'per_kapitel': {}, 'fel': None}
    urval = {}
    for kap in [str(k) for k in kapitel]:
        k = next((x for x in struktur.get('kapitel') or [] if str(x.get('nr')) == kap), None)
        if k is None:
            continue
        und = {'kapitel': kap, 'kurs': (upp.get('kurs') or {}).get('namn', ''), 'uteslut': [], 'katalog': kat, 'kanaler': {},
               'max_per_avsnitt': MAX_PER_AVSNITT, 'max_minuter': MAX_MINUTER,
               'avsnitt': [{'nr': a['nr'], 'titel': a.get('titel', ''), 'godkanda': 0, 'obesvarade': 0, 'sok': True}
                           for a in k.get('avsnitt') or []]}
        svar, st = sok(und, sokord)
        ut['sokningar'] += st['sokningar']
        if st['fel']:
            ut['fel'] = st['fel']
            break
        valda = {video_id(f['url']) for f in svar['forslag']}
        godk = {v['id'] for v in forut.get(kap, []) if (beslut.get(v['id']) or {}).get('lage') == 'godkand'}
        alla = {v['id'] for v in forut.get(kap, [])}
        ut['per_kapitel'][kap] = {'godkanda': len(godk), 'hittade': len(godk & valda)}
        ut['godkanda'] += len(godk); ut['hittade'] += len(godk & valda)
        ut['forut'] += len(alla); ut['lika_forut'] += len(alla & valda)
        urval[kap] = svar
    _skriv(os.path.join(arbete, 'videojamforelse.json'), urval)
    return ut


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[:1] == ['underlag'] and len(a) == 6:
        print(json.dumps(underlag(*a[1:]), ensure_ascii=False))
    elif a[:1] == ['bilder'] and len(a) == 2:
        print(json.dumps(bilder(a[1]), ensure_ascii=False))
    elif a[:1] == ['yt-sok'] and len(a) == 2:
        print(json.dumps(sok_kommando(a[1]), ensure_ascii=False))
    elif a[:1] == ['katalog'] and len(a) == 2:
        print(json.dumps(katalog(a[1]), ensure_ascii=False))
    elif a[:1] == ['natdiagnos'] and len(a) in (1, 2):
        print(json.dumps(natdiagnos(a[1] if len(a) == 2 else None), ensure_ascii=False))
    elif a[:1] == ['kor'] and len(a) in (5, 6):
        print(json.dumps(kor(*a[1:]), ensure_ascii=False))
    elif a[:1] == ['sokord-saknas'] and len(a) in (4, 5):
        print(json.dumps(sokord_saknas(*a[1:]), ensure_ascii=False))
    elif a[:1] == ['batch'] and len(a) == 6:
        print(json.dumps(batch(a[1], a[2], a[3], json.loads(a[4]), [k for k in a[5].split(',') if k]), ensure_ascii=False))
    elif a[:1] == ['jamfor'] and len(a) == 5:
        print(json.dumps(jamfor(a[1], a[2], a[3].split(','), a[4]), ensure_ascii=False))
    elif a[:1] == ['skriv'] and len(a) == 5:
        print(json.dumps(skriv(*a[1:]), ensure_ascii=False))
    else:
        sys.exit(__doc__)
