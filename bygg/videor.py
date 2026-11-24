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

    python3 bygg/videor.py bilder <videor.json>
        Lägger till `bild` på inbyggda videor som saknar den (t.ex. LA2 kapitel 2). Skriver ut en rad JSON.
"""
import base64, io, json, os, re, sys
import urllib.error, urllib.request
from datetime import datetime, timezone

MAX_PER_AVSNITT = 3
MAX_MINUTER = 20
KALLOR = ('kurs', 'intuition', 'webb')
_ID = r'([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])'
_URL = [re.compile(p) for p in (
    r'^https?://(?:www\.|m\.)?youtube\.com/watch\?(?:[^#]*&)?v=' + _ID,
    r'^https?://youtu\.be/' + _ID,
    r'^https?://(?:www\.|m\.)?youtube\.com/shorts/' + _ID)]
_LANGD = re.compile(r'^(?:\d+:)?[0-5]?\d:[0-5]\d$')


def _hamta(vid):
    """Miniatyren från i.ytimg.com: bytes, 404 om videon inte finns, None vid annat fel."""
    if os.environ.get('VIDEOR_UTAN_NAT'):  # för testerna
        return None
    try:
        with urllib.request.urlopen('https://i.ytimg.com/vi/%s/mqdefault.jpg' % vid, timeout=10) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        return 404 if e.code == 404 else None
    except Exception:
        return None


HAMTA = _hamta  # byts ut i testerna


def miniatyr(vid):
    """('ok', data-URI 160x90) | ('saknas', None) när videon inte finns | ('okand', None) vid nätfel."""
    d = HAMTA(vid)
    if d == 404:
        return ('saknas', None)
    if not isinstance(d, (bytes, bytearray)) or not d:
        return ('okand', None)
    try:
        from PIL import Image
        im = Image.open(io.BytesIO(d)).convert('RGB').resize((160, 90))
        f = io.BytesIO(); im.save(f, 'JPEG', quality=72, optimize=True); d = f.getvalue()
    except Exception:
        return ('okand', None)
    return ('ok', 'data:image/jpeg;base64,' + base64.b64encode(d).decode('ascii'))


def bilder(videor_fil):
    """Lägger till `bild` på videor i en videor.json som saknar den."""
    d = _las(videor_fil, {}) or {}
    nya = utan = 0
    for v in d.get('videor') or []:
        if v.get('bild'):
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
    beslut = ((_las(beslut_fil, {}) or {}).get('beslut')) or {}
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
    if kapitlet is None:
        raise SystemExit('Kapitel %s finns inte i struktur.json' % kap)
    avsnitt = []
    for a in kapitlet.get('avsnitt') or []:
        g, o = godkanda.get(a['nr'], 0), obesvarade.get(a['nr'], 0)
        avsnitt.append({'nr': a['nr'], 'titel': a.get('titel', ''), 'godkanda': g, 'obesvarade': o, 'sok': g + o < MAX_PER_AVSNITT})
    kallor = [{'typ': 'kurs', 'url': u} for u in (upp.get('lankar') or {}).get('videor') or []]
    if ((upp.get('kurs') or {}).get('installningar') or {}).get('intuition'):
        kallor.append({'typ': 'intuition'})
    kallor.append({'typ': 'webb'})
    uteslut = []
    for i in [v.get('id') for v in inbyggda] + [v.get('id') for _, c in filer for v in c.get('videor') or []] + list(beslut):
        if i and i not in uteslut:
            uteslut.append(i)
    _skriv(ut_fil, {'kapitel': kap, 'kurs': (upp.get('kurs') or {}).get('namn', ''), 'avsnitt': avsnitt, 'kallor': kallor,
                    'uteslut': uteslut, 'kanaler': kanaler, 'max_per_avsnitt': MAX_PER_AVSNITT, 'max_minuter': MAX_MINUTER})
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
    # miniatyren: kontrollerar samtidigt att videon finns
    kvar = []
    for v in nya:
        lage, uri = miniatyr(v['id'])
        if lage == 'saknas':
            skal.append('https://youtu.be/%s: videon finns inte' % v['id'])
            per[v['avsnitt'][0]] -= 1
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
    _skriv(fil, ut)
    logg_fil = os.path.join(arbete, 'resultat', 'videologg.json')
    logg = _las(logg_fil, {}) or {}
    logg.setdefault('utfall', {})
    logg.setdefault('sokningar', []).append({'t': nu, 'kapitel': kap, 'nya': len(nya), 'avvisade': len(skal), 'tomma': tomma})
    _skriv(logg_fil, logg)
    return {'nya': len(nya), 'avvisade': len(skal), 'tomma': len(tomma), 'skal_avvisade': skal[:5]}


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[:1] == ['underlag'] and len(a) == 6:
        print(json.dumps(underlag(*a[1:]), ensure_ascii=False))
    elif a[:1] == ['bilder'] and len(a) == 2:
        print(json.dumps(bilder(a[1]), ensure_ascii=False))
    elif a[:1] == ['skriv'] and len(a) == 5:
        print(json.dumps(skriv(*a[1:]), ensure_ascii=False))
    else:
        sys.exit(__doc__)
