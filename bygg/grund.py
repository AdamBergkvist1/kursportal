"""Grunden för en kursportal: förbereder materialet åt AI-stegen och sätter ihop resultatet.

Byggkörningen (docs/BYGGKORNING.md) gör så här:

    python3 bygg/grund.py forbered <in> <arbete>
        <in>/kurspost.json   kursens post ur Mina kurser (kurser/<id>)
        <in>/filer/<id>.pdf  de uppladdade filerna, namngivna efter fillagrets id
      -> <arbete>/uppdrag.json, sidbilder, utklipp och sidor att läsa för AI-stegen

    (AI-stegen skriver <arbete>/resultat/*.json enligt uppdrag.json)

    python3 bygg/grund.py sammanstall <arbete> <kursmapp>
      -> kursmappen i dataformatet (docs/DATAFORMAT.md), kontrollerad med validera.py.
         Utan AI-resultat blir det grundportalen: uppgifter och tentor med inlast: false.

    python3 bygg/grund.py fyll <arbete> <kursmapp> <utmapp> <bilder.json> <kurs-id> ['{"innehall/status": 3, …}']
      -> sammanställ + bilder + påfyllning + mellanresultat i ett steg, med färdiga batchar (en rad ut)

    python3 bygg/grund.py grupper <arbete> [bild|text_bild]
      -> en uppdragsfil per underagent (samlat), det som redan är klart hoppas över

    python3 bygg/grund.py koppling <utmapp> <nu.json> <trigger> <sida> <kurs-id> <motor>
      -> portalens installning/bygg och tillåtelsen mcp jämförda med hur de ska vara: koppling-batch.json
         (bara det som saknas eller är fel) och deklaration.json (bara när mcp saknas), en rad ut

    python3 bygg/grund.py innehall <arbete> <kursmapp> <utmapp>
      -> ett dokument per färdig del + status, för portalens databas (påfyllning under bygget)

Allt som går att göra med vanlig kod görs här, så att AI bara läser och skriver det som kräver AI.
"""
import ast, builtins, contextlib, json, os, re, shutil, subprocess, sys, time
import xml.etree.ElementTree as ET

HAR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HAR)
import bok as B  # noqa: E402
import bilder  # noqa: E402
import filer as F  # noqa: E402
import validera  # noqa: E402
import tentapos  # noqa: E402

ROT = os.path.dirname(HAR)


def _skriv(p, d):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(d, f, ensure_ascii=False, indent=1)


def _las(p, standard=None):
    if not os.path.exists(p):
        return standard
    with open(p, encoding='utf-8') as f:
        try:
            return json.load(f)
        except ValueError:
            raise SystemExit('%s är inte giltig JSON. Skriv om filen.' % p)


def _las_karna(p, standard=None):
    """En Tentakärnan-fil (överblicken, utkast, granskningar), gamla namnet operationer läst som metoder och gamla
    id K<n> som M<n>."""
    return validera.karna_metoder(_las(p, standard))


def kurs_json(post):
    """kurs.json ur kursposten, med samma regler som uppstarten (uppstart/logik.js)."""
    js = 'const U=require(%s);process.stdout.write(JSON.stringify(U.kursJson(JSON.parse(require("fs").readFileSync(0,"utf8")))))' % json.dumps(os.path.join(ROT, 'uppstart', 'logik.js'))
    r = subprocess.run(['node', '-e', js], input=json.dumps(post).encode(), capture_output=True, check=True)
    return json.loads(r.stdout)


def _fil(in_, f):
    # id och namn kommer ur kursposten i databasen: bara en fil direkt i in/filer (säkerhet 2026-12-24)
    fid, namn = str(f.get('id') or ''), str(f.get('namn') or '')
    if not re.fullmatch(r'[A-Za-z0-9_-]{1,200}', fid):
        raise ValueError('ogiltigt fil-id')
    m = re.search(r'\.([A-Za-z0-9]{1,8})$', namn)
    p = os.path.join(in_, 'filer', fid + '.' + (m.group(1).lower() if m else 'pdf'))
    if not os.path.exists(p):
        alt = [x for x in os.listdir(os.path.join(in_, 'filer')) if x.split('.')[0] == fid]
        if not alt:
            raise SystemExit('Filen %s (%s) saknas i %s/filer' % (namn, fid, in_))
        p = os.path.join(in_, 'filer', alt[0])
    return p


def _slå_ihop(in_, delar, ut):
    """En bok som laddats upp i delar (delAv) blir en PDF igen, i sidordning."""
    import pypdf
    w = pypdf.PdfWriter()
    for d in delar:
        w.append(_fil(in_, d))
    with open(ut, 'wb') as f:
        w.write(f)
    return ut


def _sidor_som_bilder(pdf, mapp, prefix, dpi=170):
    """Alla sidor i en PDF eller en bild som PNG för AI-läsning. Ger sökvägarna."""
    os.makedirs(mapp, exist_ok=True)
    if not pdf.lower().endswith('.pdf'):
        ut = os.path.join(mapp, prefix + '-1' + os.path.splitext(pdf)[1].lower())
        shutil.copyfile(pdf, ut)
        return [ut]
    F.kor(['pdftoppm', '-r', str(F.dpi_ryms(pdf, dpi)), '-png', pdf, os.path.join(mapp, prefix)], check=True)
    return sorted([os.path.join(mapp, x) for x in os.listdir(mapp) if x.startswith(prefix + '-') and x.endswith('.png')],
                  key=lambda p: int(re.search(r'-(\d+)\.png$', p).group(1)))


def _har_text(fil):
    """Har filen ett textlager? Nej betyder inskannad eller handskriven (bilden måste läsas)."""
    if not fil.lower().endswith('.pdf'):
        return False
    r = F.kor(['pdftotext', '-q', fil, '-'])
    return len(re.sub(r'\s+', '', r.stdout.decode('utf-8', 'replace'))) >= 20


def _kodtext(fil):
    """Tentans text utan mellanrum och med versaler, för att se om en kurskod står där. None utan textlager."""
    if not fil or not _har_text(fil):
        return None
    r = F.kor(['pdftotext', '-q', fil, '-'])
    return re.sub(r'\s+', '', r.stdout.decode('utf-8', 'replace')).upper()


def kurskod(kod, kodtext):
    """Tentaskrivarens kurskod, bara om den står i tentans text (LA2 2026-11-07: 1MA024 sattes på tentor
    utan kod, troligen kopierat ur instruktionens exempel). Utan textlager går det inte att kontrollera,
    och då står AI:ns läsning kvar (säkert reservläge: koden tas bort bara när texten visar att den saknas)."""
    if not kod or kodtext is None:
        return kod or None
    return kod if re.sub(r'\s+', '', str(kod)).upper() in kodtext else None


def _hela(in_, par, trasiga):
    """Paren utan de filer som inte går att läsa. Namnen läggs i trasiga: en trasig fil ska inte stoppa hela bygget."""
    for g in par:
        for sida in ('uppgifter', 'losning'):
            f = g[sida]
            if f and not _gar_att_lasa(_fil(in_, f)):
                trasiga.append(f['namn'])
                g[sida] = None
        if g['uppgifter'] or g['losning']:
            yield g


def _gar_att_lasa(p):
    if not p.lower().endswith('.pdf'):
        return os.path.getsize(p) > 0
    return F.kor(['pdfinfo', p]).returncode == 0


def _eget_id(tid, ids):
    """Två tentor samma datum får var sitt id: den första i namnordning behåller sitt."""
    ids[tid] = ids.get(tid, 0) + 1
    return tid if ids[tid] == 1 else _eget_id('%s-%d' % (tid, ids[tid]), ids)


def forbered(in_, arbete, minakurser=None):
    post = _las(os.path.join(in_, 'kurspost.json'))
    if not post:
        raise SystemExit('kurspost.json saknas i ' + in_)
    os.makedirs(arbete, exist_ok=True)
    fil = post.get('filer') or {}
    uppdrag = {'kurs': kurs_json(post), 'text': post.get('text') or {}, 'lankar': post.get('lankar') or {}, 'bok': None,
               'uppgiftsgrupper': [], 'tentor': [], 'blad': [], 'ovrigt': [], 'kursplan': [], 'schema': [], 'info': [], 'trasiga': [], 'resultat': {}}
    if minakurser:
        uppdrag['kurs']['minakurser'] = minakurser  # länken tillbaka från portalens meny
    # kursboken: delar som hör ihop slås ihop, varje bok läses för sig (oftast en)
    bocker, sedda, extra = [], set(), {}
    for f in fil.get('bok') or []:
        if f.get('delAv'):
            if f['delAv'] in sedda:
                continue
            sedda.add(f['delAv'])
            delar = [x for x in fil['bok'] if x.get('delAv') == f['delAv']]
            # bokmärken och sidnummer lästes före delningen och ligger på en av delarna
            s = next((x for x in delar if x.get('bokmarken') or x.get('sidnummer')), None)
            if s:
                extra[len(bocker)] = {'bokmarken': s.get('bokmarken') or [], 'sidnummer': s.get('sidnummer') or [],
                                      'toppar': s.get('toppar') or []}
            bocker.append(_slå_ihop(in_, delar, os.path.join(arbete, 'bok-%d.pdf' % len(bocker))))
        elif f['namn'].lower().endswith('.pdf'):
            dst = os.path.join(arbete, 'bok-%d.pdf' % len(bocker))
            shutil.copyfile(_fil(in_, f), dst)
            bocker.append(dst)
    if bocker:
        pdf = bocker[0]  # den första boken är kursboken; fler böcker läses som övrigt material
        try:
            u = B.las_bok(pdf, extra.get(0))
        except Exception as e:
            raise SystemExit('Kursboken gick inte att läsa (%s). Ladda upp den igen.' % type(e).__name__)
        _skriv(os.path.join(arbete, 'utkast_bok.json'), u)
        bilder = B.rendera(pdf, os.path.join(arbete, 'sidor'), extra=extra.get(0))
        uppdrag['bok'] = {'pdf': pdf, 'sidor': u['sidor'], 'sidbilder': bilder, 'saknas': u['saknas'],
                          'avsnitt': [{'nr': a['nr'], 'titel': a['titel'], 'kapitel': k['nr'], 'sidor': a['sidor']} for k in u['kapitel'] for a in k['avsnitt']]}
        # uppgifterna per kapitel, med utklipp av uppgiften och facit att läsa
        per_kap, index = {}, {n: i for i, n in reversed(list(enumerate(u['sidnummer'])))}  # tryckt sida -> PDF-sida
        for nr, x in sorted(u['uppgifter'].items(), key=lambda kv: [int(t) for t in kv[0].split('.')]):
            kap = nr.split('.')[0]
            ub = B.utklipp(pdf, index[x['sida']], x['pos']['y'], x['pos']['h'], os.path.join(arbete, 'ai', 'uppgifter', nr + '.png'), fortsattning=x.get('fortsatter'))
            fb = B.utklipp(pdf, index[x['facit']['sida']], x['facit']['pos']['y'], x['facit']['pos']['h'], os.path.join(arbete, 'ai', 'facit', nr + '.png'), fortsattning=x['facit'].get('fortsatter')) if x['facit'] else None
            per_kap.setdefault(kap, []).append({'nr': nr, 'avsnitt': x['avsnitt'], 'sida': x['sida'], 'bild': ub, 'facitbild': fb, 'text_ra': x['text'], 'facit_ra': (x['facit'] or {}).get('text')})
        for kap, lista in per_kap.items():
            r = os.path.join(arbete, 'resultat', 'uppgifter-kap%s.json' % kap)
            uppdrag['uppgiftsgrupper'].append({'kapitel': kap, 'uppgifter': lista, 'resultat': r})
        uppdrag['ovrigt'] += [{'namn': os.path.basename(p), 'pdf': p} for p in bocker[1:]]
    # tentor: varje par av tenta och lösning blir ett uppdrag
    provnamn = {F._bas(f['namn'])[0].lower() for f in fil.get('tentor') or [] if f.get('provtenta')}
    ids = {}
    for g in _hela(in_, F.para(fil.get('tentor') or []), uppdrag['trasiga']):
        nyckel = g['nyckel']
        mapp = os.path.join(arbete, 'ai', 'tentor', re.sub(r'[^\w.-]+', '_', nyckel))
        t = {'nyckel': nyckel, 'id': _eget_id(tenta_id(nyckel), ids), 'datum': F.datum(nyckel), 'provtenta': nyckel.lower() in provnamn,
             'uppgiftssidor': _sidor_som_bilder(_fil(in_, g['uppgifter']), mapp, 'uppgift') if g['uppgifter'] else [],
             'losningssidor': _sidor_som_bilder(_fil(in_, g['losning']), mapp, 'losning') if g['losning'] else [],
             'losning_textlager': _har_text(_fil(in_, g['losning'])) if g['losning'] else None,
             # tentans text, för kontrollen av kurskoden i sammanställningen
             'kodtext': _kodtext(_fil(in_, g['uppgifter'])) if g['uppgifter'] else None,
             # var uppgifterna står, ur textlagret; tomt när det är osäkert (då uppskattar AI:n)
             'positioner': {'uppgift': tentapos.positioner(_fil(in_, g['uppgifter'])) if g['uppgifter'] else {},
                            'losning': tentapos.positioner(_fil(in_, g['losning']), 'losning') if g['losning'] else {}},
             'resultat': os.path.join(arbete, 'resultat', 'tenta-%s.json' % re.sub(r'[^\w.-]+', '_', nyckel))}
        uppdrag['tentor'].append(t)
    # lektionsblad och räkneövningar
    for g in _hela(in_, F.para(fil.get('lektioner') or []), uppdrag['trasiga']):
        mapp = os.path.join(arbete, 'ai', 'blad', re.sub(r'[^\w.-]+', '_', g['nyckel']))
        bladtext = ' '.join(_pdftext(_fil(in_, x)) for x in (g['uppgifter'], g['losning']) if x)
        uppdrag['blad'].append({'nyckel': g['nyckel'], 'samling': F.samlingsnamn(g['nyckel']), 'prefix': prefix(F.samlingsnamn(g['nyckel'])),
                                'kapitel': bladkapitel(bladtext, (uppdrag.get('bok') or {}).get('avsnitt') or []),
                                'sidor': _sidor_som_bilder(_fil(in_, g['uppgifter']), mapp, 'uppgift') if g['uppgifter'] else [],
                                'losningssidor': _sidor_som_bilder(_fil(in_, g['losning']), mapp, 'losning') if g['losning'] else [],
                                'resultat': os.path.join(arbete, 'resultat', 'blad-%s.json' % re.sub(r'[^\w.-]+', '_', g['nyckel']))})
    for grupp in ['ovrigt', 'kursplan', 'schema', 'info']:
        for f in fil.get(grupp) or []:
            uppdrag[grupp].append({'namn': f['namn'], 'fil': _fil(in_, f)})
    uppdrag['resultat']['avgransning'] = os.path.join(arbete, 'resultat', 'avgransning.json')
    os.makedirs(os.path.join(arbete, 'resultat'), exist_ok=True)
    _skriv(os.path.join(arbete, 'uppdrag.json'), uppdrag)
    return uppdrag


def _pdftext(p):
    if not str(p).lower().endswith('.pdf'):
        return ''
    r = F.kor(['pdftotext', '-q', p, '-'])
    return r.stdout.decode('utf-8', 'replace') if r.returncode == 0 else ''


def bladkapitel(text, avsnitt):
    """Vilket kapitel ett blad hör till, ur dess text: avsnittsnummer ("2.1") och avsnittens titlar räknas
    per kapitel. Ger kapitlet med flest träffar, eller None om inget går att säga (inskannat eller utan
    koppling). Ett blad utan kapitel byggs med det första kapitlet, så att det inte blir liggande."""
    if not text.strip():
        return None
    poang = {}
    lag = text.lower()
    for a in avsnitt:
        nr, titel = str(a.get('nr', '')), str(a.get('titel', '')).lower()
        kap = nr.split('.')[0]
        n = len(re.findall(r'(?<![\d.])' + re.escape(nr) + r'(?![\d])', text))
        if len(titel) >= 6:
            n += 2 * lag.count(titel)
        if n:
            poang[kap] = poang.get(kap, 0) + n
    return max(poang, key=lambda k: (poang[k], -int(k) if k.isdigit() else 0)) if poang else None


def tenta_id(nyckel):
    """Tentans fasta id ur filnamnet: "2025-01-10" -> "25-01-10". Utan datum: namnet utan specialtecken."""
    d = F.datum(nyckel)
    return d[2:] if d else (re.sub(r'[^\w-]+', '-', nyckel).strip('-').lower() or 'tenta')


def _avtryck(p):
    """Kort fingeravtryck av en fil. Det står i bildens namn, så att en ändrad bild får ett nytt namn
    och laddas upp på nytt i stället för att den gamla adressen i bildkartan återanvänds."""
    import hashlib
    with open(p, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()[:8]


def _original(sidor, km, mapp, bokstav):
    """Tentans sidor som WebP i kursmappen: tentor/<id>/<u|l>-N.webp. Ger sökvägarna i kursmappen.
    Vita marginaler tas bort i sidled, lika för alla sidor, så att texten blir större (pos gäller som förut)."""
    from PIL import Image
    ut = []
    os.makedirs(os.path.join(km, 'tentor', mapp), exist_ok=True)
    bilder = [Image.open(p).convert('RGB') for p in sidor or []]
    v, h = B.sidled(bilder) if bilder else (0, 0)
    for i, im in enumerate(bilder):
        tmp = os.path.join(km, 'tentor', mapp, '_%s-%d.webp' % (bokstav, i + 1))
        im.crop((v, 0, min(im.width, h), im.height)).save(tmp, 'WEBP', quality=80)
        rel = 'tentor/%s/%s-%d-%s.webp' % (mapp, bokstav, i + 1, _avtryck(tmp))
        os.replace(tmp, os.path.join(km, rel))
        ut.append(rel)
    return ut


def avsnittsnummer(a):
    """Avsnitt som nummer ("3.5"), även när AI:n skrev dem som objekt ({"nr": "3.5", "titel": …}) eller tal."""
    if a is None:
        return []
    if not isinstance(a, list):
        a = [a]
    ut = []
    for x in a:
        if isinstance(x, dict):
            x = x.get('nr') or x.get('avsnitt')
        if isinstance(x, (int, float)):
            x = str(x)
        if isinstance(x, str) and x.strip():
            ut.append(x.strip())
    return ut


def anvand_positioner(uppgifter, t):
    """Positionerna ur textlagret (tentapos) går före AI:ns uppskattning. "2a" hör till uppgift 2."""
    pos = (t or {}).get('positioner') or {}
    ut = []
    for x in uppgifter:
        x = dict(x)
        m = re.match(r'\d+', str(x.get('nr', '')))
        nr = m.group(0) if m else None
        for falt, sort in (('orig', 'uppgift'), ('losning_orig', 'losning')):
            p = (pos.get(sort) or {}).get(nr)
            if p:
                x[falt] = p
        ut.append(x)
    return ut


def prefix(samling):
    """Uppgiftsnummer för blad: "Arbetsblad 3" -> "A3.", "Räkneövning 1" -> "R1."."""
    m = re.match(r'^(\w)\w*\s*(\d+)$', samling)
    return (m.group(1).upper() + m.group(2) + '.') if m else re.sub(r'\W+', '', samling)[:3].upper() + '.'


VARNINGSSTEG = ('schema', 'info', 'kursplan', 'tentor')  # stegen i Mina kurser (kort 6.7/05)


def varningar_ut(kursens, avgransningens, val):
    """Varningarna i kurs.json (BESLUT 2026-12-02): text blir {"text"}, dubbletter (samma text) och steg
    utanför VARNINGSSTEG tas bort (säkert reservläge: upplysning utan knapp). Har Adam valt tentadatum i
    portalen (portal/val) tas varningen om tentadatumet bort."""
    valt = bool(((val or {}).get('tentadatum') or {}).get('datum'))
    ut, sedda = [], set()
    for v in list(kursens or []) + list(avgransningens or []):
        v = {'text': v} if isinstance(v, str) else dict(v or {})
        if not v.get('text') or v['text'] in sedda:
            continue
        if v.get('steg') not in VARNINGSSTEG:
            v.pop('steg', None)
        if valt and v.get('tentadatum'):
            continue
        sedda.add(v['text'])
        ut.append(v)
    return ut


KARTTYPER = ('ny', 'sam', 'knyt')
KARTSORTER = ('boken', 'samma_ide')
KARTMENING = 110  # tecken (DATAFORMAT karta.json)


def _bokkoppling(x, text, rutor):
    """En koppling märkt boken stämmer om bokens text för `till` nämner `fran`: en ruta (kalla.ruta, "Sats 1.2")
    som hör till `fran`, eller på sidan kalla.sida en sådan ruta eller "avsnitt <fran>" (BESLUT 2026-11-01)."""
    k = x.get('kalla') or {}
    t = text.get(x['till']) or ''
    egna = [r for r in rutor if r.get('avsnitt') == x['fran']]

    def namner(s, ruta=None):
        s = s.lower()
        kandidater = [ruta] if ruta else ['%s %s' % (r['typ'], r['nr']) for r in egna]
        if any(c and re.search(r'(?<![\w.])%s(?![\w]|\.\d)' % re.escape(c.lower()), s) for c in kandidater):
            return True
        return not ruta and re.search(r'avsnitt(?:et)?\s+%s(?![\w]|\.\d)' % re.escape(x['fran']), s) is not None

    if k.get('ruta'):
        if not any('%s %s' % (r['typ'], r['nr']) == k['ruta'] for r in egna):
            return False
        return namner(t, k['ruta'])
    if k.get('sida') is not None:
        m = re.search(r'\[s\. %s\](.*?)(?=\[s\. |\Z)' % re.escape(str(k['sida'])), t, re.S)
        return bool(m) and namner(m.group(1))
    return False


def karta_kontroll(r, kapitlets, alla, text, rutor):
    """Kontrollerna för ett kapitels karta (kort karta-b1x/02). Ger (karta, skäl).
    Det som ett skript kan laga lagas, och står i skälen: kopplingar som inte går att lita på tas bort (okänt
    avsnitt, fel riktning, boken utan stöd i texten), en för lång mening kortas vid ett ord med "…", och knyt med
    färre än två kopplingar in blir sam. Det som inte går att laga (okänd typ, saknat avsnitt, tom mening) ger
    karta None: kapitlet blir utan karta, som variant A (reservläget)."""
    if not isinstance(r, dict) or not isinstance(r.get('avsnitt'), dict):
        return None, ['karta saknas eller har fel form']
    skal, fel = [], []
    av = r['avsnitt']
    for nr in kapitlets:
        a = av.get(nr)
        if not isinstance(a, dict):
            fel.append('avsnitt %s saknas' % nr)
        elif a.get('typ') not in KARTTYPER:
            fel.append('avsnitt %s har typen %r' % (nr, a.get('typ')))
        elif not isinstance(a.get('forklaring'), str) or not a['forklaring'].strip():
            fel.append('avsnitt %s: meningen saknas' % nr)
    for nr in av:
        if nr not in kapitlets:
            fel.append('avsnitt %s hör inte till kapitlet' % nr)
    ordning = {a: i for i, a in enumerate(alla)}
    kop = []
    for x in r.get('kopplingar') or []:
        if not isinstance(x, dict):
            continue
        f, t = x.get('fran'), x.get('till')
        namn = '%s → %s' % (f, t)
        if t not in kapitlets or f not in ordning or f == t or ordning[f] > ordning[t] and f not in kapitlets:
            skal.append('koppling %s borttagen: avsnitten' % namn)
        elif x.get('sort') not in KARTSORTER:
            skal.append('koppling %s borttagen: sorten %r' % (namn, x.get('sort')))
        elif x['sort'] == 'boken' and not _bokkoppling(x, text, rutor):
            skal.append('koppling %s borttagen: står inte i boken' % namn)
        elif not any(y['fran'] == f and y['till'] == t for y in kop):
            kop.append(x)
    if fel:
        return None, fel + skal
    ut = {}
    for nr in kapitlets:
        typ, m = av[nr]['typ'], ' '.join(av[nr]['forklaring'].split())
        if typ == 'knyt' and len({y['fran'] for y in kop if y['till'] == nr}) < 2:
            typ = 'sam'
            skal.append('avsnitt %s: knyter ihop med färre än två kopplingar in, blir känd idé' % nr)
        if len(m) > KARTMENING:
            m = _korta(m, KARTMENING)
            skal.append('avsnitt %s: meningen kortad' % nr)
        ut[nr] = {'typ': typ, 'forklaring': m}
    return {'avsnitt': ut, 'kopplingar': kop}, skal


def _korta(m, n):
    """Högst n tecken: kapas vid sista mellanslaget som inte delar en formel ($…$), med "…"."""
    for i in range(n - 1, 0, -1):
        if m[i] == ' ' and m[:i].count('$') % 2 == 0:
            return m[:i].rstrip(',;:–- ') + '…'
    i = m[:n - 1].rfind('$') if m[:n - 1].count('$') % 2 else -1  # utan mellanslag: kapa före en formel som inte ryms
    return (m[:i].rstrip() if i > 0 else m[:n - 1]) + '…'


def karta_ut(arbete, utk, kursmapp):
    """Kapitlens kartor (resultat/karta-kap<N>.json) kontrollerade och ihopslagna till karta.json.
    Utfallet per kapitel (skälen, [] = godkänd utan anmärkning) sparas som resultat/karta-kontroll.json."""
    rm = os.path.join(arbete, 'resultat')
    ut, utfall = {'avsnitt': {}, 'kopplingar': []}, {}
    if utk:
        alla = [a['nr'] for k in utk['kapitel'] for a in k['avsnitt']]
        for kap in utk['kapitel']:
            p = os.path.join(rm, 'karta-kap%s.json' % kap['nr'])
            if not os.path.exists(p):
                continue
            k, skal = karta_kontroll(_las(p), [a['nr'] for a in kap['avsnitt']], alla, utk.get('kurstext') or {}, utk.get('rutor') or [])
            utfall[str(kap['nr'])] = (['utan karta'] if k is None else []) + skal
            if k:
                ut['avsnitt'].update(k['avsnitt'])
                ut['kopplingar'] += k['kopplingar']
    if utfall:
        _skriv(os.path.join(rm, 'karta-kontroll.json'), utfall)
    p = os.path.join(kursmapp, 'karta.json')
    if ut['avsnitt']:
        _skriv(p, ut)
    elif os.path.exists(p):
        os.remove(p)
    return utfall


def sammanstall(arbete, kursmapp):
    """Dataformatets filer ur utkastet och AI-stegens resultat. Saknade resultat ger tomma delar, inte fel."""
    upp = _las(os.path.join(arbete, 'uppdrag.json'))
    utk = _las(os.path.join(arbete, 'utkast_bok.json'))
    avg = _las(upp['resultat']['avgransning'], {}) or {}
    os.makedirs(kursmapp, exist_ok=True)
    kurs = dict(upp['kurs'])
    for k in ['tentadatum', 'examination', 'bonus', 'upplagg']:
        if avg.get(k):
            kurs[k] = avg[k]
    val = _las(os.path.join(arbete, 'portalval.json'), {}) or {}  # portal/val, sparad av körningen (kort 6.7/05)
    if (val.get('tentadatum') or {}).get('datum'):
        kurs['tentadatum'] = val['tentadatum']['datum']
    kurs['varningar'] = varningar_ut(kurs.get('varningar'), avg.get('varningar'), val)
    _skriv(os.path.join(kursmapp, 'kurs.json'), kurs)
    extra = set(avg.get('extra') or [])
    # struktur och sidbilder
    st = {'kapitel': [], 'rutor': [], 'sidbilder': {}}
    if utk:
        for k in utk['kapitel']:
            st['kapitel'].append({'nr': k['nr'], 'titel': k['titel'], 'sidor': k['sidor'],
                                  'avsnitt': [dict(a, extra=a['nr'] in extra) for a in k['avsnitt']]})
        avs = {a['nr'] for k in st['kapitel'] for a in k['avsnitt']}
        sedda = set()
        for r in utk['rutor']:
            if r['avsnitt'] in avs and (r['typ'], r['nr']) not in sedda:
                sedda.add((r['typ'], r['nr']))
                st['rutor'].append({k: r[k] for k in ['typ', 'nr', 'namn', 'sida', 'avsnitt', 'pos']})
        sidmapp = os.path.join(kursmapp, 'sidor')
        os.makedirs(sidmapp, exist_ok=True)
        for n, namn in upp['bok']['sidbilder'].items():
            src = os.path.join(arbete, 'sidor', namn)
            ny = namn.replace('.webp', '-%s.webp' % _avtryck(src))
            shutil.copyfile(src, os.path.join(sidmapp, ny))
            st['sidbilder'][n] = 'sidor/' + ny
        _skriv(os.path.join(kursmapp, 'kurstext.json'), {'om': 'Kursbokens text per avsnitt, för chatten.', 'avsnitt': utk['kurstext']})
    else:
        # utan bok: en kapitelrad per avsnitt som AI-stegen tagit fram ur kursplanen
        for k in avg.get('kapitel') or []:
            st['kapitel'].append({'nr': k['nr'], 'titel': k['titel'], 'avsnitt': [dict(a, extra=a['nr'] in extra) for a in k['avsnitt']]})
    _skriv(os.path.join(kursmapp, 'struktur.json'), st)
    avsnitt = {a['nr'] for k in st['kapitel'] for a in k['avsnitt']}
    # uppgifter: bokens (utkastet + AI-text) och bladens
    uppg = {}
    if utk:
        ai = {}
        for g in upp['uppgiftsgrupper']:
            ai.update(_las(g['resultat'], {}) or {})
            for nr in sorted({u['avsnitt'] for u in g['uppgifter'] if u.get('avsnitt')}, key=_avsnr):
                ai.update(_las(avs_resultat(g, nr), {}) or {})
        for nr, x in utk['uppgifter'].items():
            a = ai.get(nr) or {}
            f = x['facit']
            uppg[nr] = {'avsnitt': x['avsnitt'], 'sida': x['sida'], 'pos': x['pos'], 'text': a.get('text') or _ren(x['text']),
                        'svar': a.get('svar'), 'facit': ({'sida': f['sida'], 'pos': f['pos'], 'typ': a.get('facit_typ') or 'svar', 'text': a.get('facit_text') or _ren(f['text'])} if f else None),
                        'bokfel': a.get('bokfel'), 'kontroll': {'auto': bool(a), 'granskad': None}, 'inlast': bool(a)}
    for b in upp['blad']:
        r = _las(b['resultat'], {}) or {}
        for nr, x in (r.get('uppgifter') or {}).items():
            uppg[b['prefix'] + str(nr)] = {'avsnitt': (avsnittsnummer(x.get('avsnitt')) or [None])[0], 'samling': b['samling'], 'text': x.get('text', ''), 'svar': x.get('svar'),
                                          'facit': {'typ': 'losning', 'text': x['losning']} if x.get('losning') else None, 'bokfel': None,
                                          'kontroll': {'auto': True, 'granskad': None}, 'inlast': True}
    uppg = {nr: u for nr, u in uppg.items() if u['avsnitt'] in avsnitt}
    _skriv(os.path.join(kursmapp, 'uppgifter.json'), uppg)
    # tentor
    tentor, prov = [], []
    # nyaste först, fast ordning från början så att inget flyttar sig när tentorna fylls på
    for t in sorted(upp['tentor'], key=lambda t: t.get('datum') or '', reverse=True):
        tid = t.get('id') or tenta_id(t['nyckel'])
        org = {'uppgift': _original(t['uppgiftssidor'], kursmapp, tid, 'u'), 'losning': _original(t['losningssidor'], kursmapp, tid, 'l')}
        r = _las(t['resultat'])
        if r:
            # svar och lösningar per kapitel (tentasvar); ingen granskning av tentorna (BESLUT 2026-11-07)
            mapp_r = os.path.dirname(t['resultat']); bas = os.path.basename(t['resultat'])[:-5] + '-los-kap'
            for f in sorted(os.listdir(mapp_r)):
                if f.startswith(bas) and f.endswith('.json'):
                    for nr, l in (_las(os.path.join(mapp_r, f), {}) or {}).items():
                        for x in r.get('uppgifter') or []:
                            if str(x.get('nr')) == str(nr):
                                x['svar'], x['losning'] = l.get('svar'), l.get('losning')
                                if l.get('losning_orig'):
                                    x['losning_orig'] = l['losning_orig']
                                if l.get('egen_losning'):
                                    x['egen_losning'] = True
        if r:
            # id:t ur filnamnet gäller alltid, så att status och stjärnor följer med när tentan fylls på
            r['id'], r['inlast'], r['original'] = tid, True, org
            r.setdefault('datum', t['datum'])
            if r.get('kurs') and not kurskod(r['kurs'], t.get('kodtext')):
                r['kurs'], r['i_kursen'] = None, None  # i_kursen vilade på koden
            r['uppgifter'] = [dict(x, avsnitt=[a for a in avsnittsnummer(x.get('avsnitt')) if a in avsnitt], metoder=[]) for x in anvand_positioner(r.get('uppgifter') or [], t)]
        else:
            r = {'id': tid, 'datum': t['datum'], 'inlast': False, 'uppgifter': [], 'original': org}
        if r and t.get('losning_textlager') is False:
            # lösning utan textlager (handskriven eller inskannad) visas bara som bild (BESLUT 2026-11-06)
            for x in r.get('uppgifter') or []:
                if not x.get('egen_losning'):
                    x['losning'] = None
        if not org['uppgift']:
            continue  # en lösning utan tenta har inget att visa
        tentor.append(r)
        if t['provtenta']:
            prov.append(tid)
    # Tentakärnan (resultat/karna.json, BYGGKORNING "Tentakärnan"): kopplingar till tentauppgifter och avsnitt
    # som inte finns (än) tas bort, och tentauppgifterna får sina metoder ur kopplingarna
    karna_ut(arbete, upp)
    ka = _las_karna(os.path.join(arbete, 'resultat', 'karna.json'))
    # kapitlens innehåll per metod (karna-kapitel, kort karna-korning/02); överblicken på disk rörs inte
    ka = karna_kapitel_ut(arbete, upp, utk, ka, {'%s %s' % (r['typ'], r['nr']) for r in st['rutor']}, prov)
    if ka and ka.get('metoder'):
        finns = {(t['id'], str(x.get('nr'))): x for t in tentor for x in t.get('uppgifter') or []}
        for o in ka['metoder']:
            o['avsnitt'] = [a for a in o.get('avsnitt') or [] if a in avsnitt]
            o['tentor'] = [k for k in o.get('tentor') or [] if (k.get('tenta'), str(k.get('nr'))) in finns]
            for k in o['tentor']:
                finns[(k['tenta'], str(k['nr']))]['metoder'].append(o['id'])
        _skriv(os.path.join(kursmapp, 'karna.json'), ka)
    elif os.path.exists(os.path.join(kursmapp, 'karna.json')):
        os.remove(os.path.join(kursmapp, 'karna.json'))
    if tentor:
        _skriv(os.path.join(kursmapp, 'tentor.json'), {'tentor': tentor, 'provtentor': prov})
    karta_ut(arbete, utk, kursmapp)
    fel = validera.validera(kursmapp)
    return fel


def innehall(arbete, kursmapp, utmapp):
    """Dokument för portalens databas (samling innehall) ur en sammanställd kursmapp: ett per färdig
    del och ett statusdokument. Körs efter bilder.py skriv_om, så att bilderna pekar på fillagret.
    Ger dokumentens id; filerna heter <id>.json och skickas med ArtifactData set (file_path)."""
    upp = _las(os.path.join(arbete, 'uppdrag.json'))
    uppg = _las(os.path.join(kursmapp, 'uppgifter.json'), {}) or {}
    tentor = (_las(os.path.join(kursmapp, 'tentor.json'), {}) or {}).get('tentor') or []
    os.makedirs(utmapp, exist_ok=True)
    docs = {}
    klara_kap = 0
    kap_lista = []
    for g in upp['uppgiftsgrupper']:
        klar_g = kapitel_klart(upp, arbete, g)
        kap_lista.append({'nr': str(g['kapitel']), 'klar': klar_g})
        nr = set(_las(g['resultat'], {}) or {})
        for a in {u['avsnitt'] for u in g['uppgifter'] if u.get('avsnitt')}:
            nr |= set(_las(avs_resultat(g, a), {}) or {})
        klara_kap += 1 if klar_g else 0
        if not klar_g and not nr:
            continue
        docs['uppgifter-kap%s' % g['kapitel']] = {'typ': 'uppgifter', 'uppgifter': {n: u for n, u in uppg.items() if n in nr and u.get('inlast')}}
    klara_blad = 0
    for b in upp['blad']:
        if not os.path.exists(b['resultat']):
            continue
        klara_blad += 1
        docs['uppgifter-blad-%s' % re.sub(r'[^\w.-]+', '_', b['nyckel'])] = {'typ': 'uppgifter', 'uppgifter': {n: u for n, u in uppg.items() if n.startswith(b['prefix'])}}
    for t in tentor:
        if t.get('inlast'):
            docs['tenta-%s' % t['id']] = {'typ': 'tenta', 'tenta': t}
    n_ten = len([t for t in upp['tentor'] if t.get('uppgiftssidor')])
    st = {'kapitel': [klara_kap, len(upp['uppgiftsgrupper'])], 'tentor': [len([t for t in tentor if t.get('inlast')]), n_ten], 'blad': [klara_blad, len(upp['blad'])]}
    st = dict({'klar': all(a >= b for a, b in st.values())}, **st)
    st['kapitel_lista'] = kap_lista
    klara_kapnr = {x['nr'] for x in kap_lista if x['klar']}
    kav = _kap_av(upp)
    halv = sorted((nr for nr in avsnitt_klara(upp, arbete) if not any(nr in kav.get(k, []) for k in klara_kapnr)), key=_avsnr)
    if halv:
        st['avsnitt'] = halv  # inlästa avsnitt i kapitel som inte är klara (BESLUT 2026-11-30)
    docs['status'] = st
    ka = _las_karna(os.path.join(kursmapp, 'karna.json'))
    if ka and ka.get('metoder'):
        docs['karna'] = {'typ': 'karna', 'karna': ka}
    rm = os.path.join(arbete, 'resultat')
    for fn in sorted(os.listdir(rm)) if os.path.isdir(rm) else []:
        m = re.match(r'^videor-kap(\w+)\.json$', fn)
        if m:  # videoförslag (videosökningen, bygg/videor.py)
            docs['videor-kap' + m.group(1)] = dict(_las(os.path.join(rm, fn), {}) or {}, typ='videor')
    for k, d in docs.items():
        _skriv(os.path.join(utmapp, k + '.json'), d)
    return sorted(docs)


def _avsnr(nr):
    return [int(x) if x.isdigit() else x for x in re.split(r'[.]', str(nr))]


def avs_resultat(g, nr):
    """Resultatfilen för ett avsnitts bokuppgifter (bygge per avsnitt, BESLUT 2026-11-30)."""
    return re.sub(r'\.json$', '-avs%s.json' % nr, g['resultat'])


def _kap_av(upp):
    ut = {}
    for a in (upp.get('bok') or {}).get('avsnitt') or []:
        ut.setdefault(str(a['kapitel']), []).append(str(a['nr']))
    return ut


def _bestallda(arbete):
    return _las(os.path.join(arbete, 'resultat', 'bestallda-avsnitt.json'), []) if arbete else []


def _avsnitt_klart(upp, g, nr):
    """Avsnittets bokuppgifter och tentornas svar (uppdragen bokuppgifter och tentasvar) finns."""
    if any(u.get('avsnitt') == nr for u in g['uppgifter']) and not os.path.exists(avs_resultat(g, nr)):
        return False
    for t in upp['tentor']:
        r = _las(t['resultat']) if os.path.exists(t['resultat']) else None
        if not t.get('losningssidor') or not r:
            continue
        if any(nr in avsnittsnummer(x.get('avsnitt')) and not x.get('svar') for x in r.get('uppgifter') or []) \
                and not os.path.exists(los_resultat(t, nr)) and not os.path.exists(los_resultat(t, g['kapitel'])):
            return False
    return True


def avsnitt_klara(upp, arbete=None):
    """Inlästa avsnitt: alla i ett kapitel med kapitelresultat, och beställda avsnitt vars A och E är klara."""
    kav, best, ut = _kap_av(upp), _bestallda(arbete), set()
    for g in upp['uppgiftsgrupper']:
        av = kav.get(str(g['kapitel'])) or sorted({u['avsnitt'] for u in g['uppgifter']}, key=_avsnr)
        if os.path.exists(g['resultat']):
            ut.update(av)
            continue
        ut.update(nr for nr in av if nr in best and _avsnitt_klart(upp, g, nr))
    return ut


def kapitel_klart(upp, arbete, g):
    if os.path.exists(g['resultat']):
        return True
    av = _kap_av(upp).get(str(g['kapitel'])) or []
    return bool(av) and set(av) <= avsnitt_klara(upp, arbete)


def nasta_kapitel(upp, arbete=None):
    """Det första kapitlet som inte är helt byggt, eller None när alla är klara."""
    for g in upp['uppgiftsgrupper']:
        if not kapitel_klart(upp, arbete, g):
            return g['kapitel']
    return None


KO_TYST_MIN = 45  # ett bygge som pågått längre räknas som dött (uppgiftskort 6.6/09); samma som TYST_MIN i sida/logik.js


def ko_efter(ko, klar_post, lyckades, fler=None, nu=None):
    """Kön (portal/byggko) när körningen är klar: lyckat = starta nästa, fel = pausa (BESLUT 2026-11-30).
    fler = poster som lagts i kö i Mina kurser (byggko/<kurs>), läggs sist utan dubbletter.
    nu (ISO) skrivs som startad på nästa bygge.
    Ger (ny kö, posten att starta eller None)."""
    k = {'poster': list((ko or {}).get('poster') or []), 'pagar': (ko or {}).get('pagar'),
         'pausad': bool((ko or {}).get('pausad')), 'fel': (ko or {}).get('fel')}
    for p in fler or []:
        if (p.get('typ'), str(p.get('nr'))) not in [(x.get('typ'), str(x.get('nr'))) for x in k['poster'] + [k['pagar'] or {}]]:
            k['poster'].append({'typ': p.get('typ'), 'nr': str(p.get('nr'))})
    if klar_post is not None:
        k['pagar'] = None
        if not lyckades:
            k['pausad'], k['fel'] = True, klar_post
            return k, None
        # ett lyckat bygge släpper en kö som pausats efter ett fel (kort 6.6/06 (b))
        k['pausad'], k['fel'] = False, None
    if k['pagar'] or k['pausad'] or not k['poster']:
        return k, None
    nasta = k['poster'].pop(0)
    k['pagar'] = dict(nasta, startad=nu) if nu else nasta
    return k, nasta


def _nu():
    from datetime import datetime, timezone
    return datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def _minuter(fran, till):
    """Minuterna mellan två ISO-tider, eller None när någon saknas eller inte går att läsa."""
    from datetime import datetime
    try:
        return (datetime.fromisoformat(str(till).replace('Z', '+00:00')) - datetime.fromisoformat(str(fran).replace('Z', '+00:00'))).total_seconds() / 60
    except (TypeError, ValueError):
        return None


def ko_start(ko, indata, nu=None):
    """Kön (portal/byggko) när körningen börjar (efter steg 2, uppgiftskort 6.6/01, BESLUT 2026-12-01): ett bygge
    som startats från Mina kurser skrivs som pagar, så att portalen visar "Bygger …" i stället för "Bygg … nu".
    Skriver aldrig över ett färskt pagar (portalen startade bygget själv). Är det äldre än KO_TYST_MIN har det bygget
    dött och skrivs över, och samma bygge som körs igen får ny starttid (kort 6.6/09). Tar bort samma post ur poster.
    Ger (ny kö, skriv): skriv = False betyder att inget ska skickas."""
    post = indata_post(indata)
    k = {'poster': list((ko or {}).get('poster') or []), 'pagar': (ko or {}).get('pagar'),
         'pausad': bool((ko or {}).get('pausad')), 'fel': (ko or {}).get('fel')}
    if post is None:
        return ko, False
    nyckel = (post['typ'], post['nr'])
    if k['pagar']:
        alder = _minuter(k['pagar'].get('startad'), nu)
        samma = (k['pagar'].get('typ'), str(k['pagar'].get('nr'))) == nyckel
        if alder is None or alder <= (10 if samma else KO_TYST_MIN):
            return ko, False
    k['poster'] = [p for p in k['poster'] if (p.get('typ'), str(p.get('nr'))) != nyckel]
    k['pagar'] = dict(post, kalla='mina-kurser', **({'startad': nu} if nu else {}))
    return k, True


def start_status(status, indata, nu):
    """Status startar i Mina kurser för ett bygge från portalen eller kön (kort 6.6/06 (c), BYGGKORNING steg 1).
    Ger fälten till en update, eller None (redan startar, ingen status, inget kapitel eller avsnitt, videosök).
    kapitel som Mina kurser skriver det: indatas kapitel, eller avsnittet ('2.3' visas som avsnitt)."""
    post = indata_post(indata)
    if not status or status.get('status') == 'startar' or post is None or indata.get('del', 'grund') != 'grund':
        return None
    logg = list(status.get('logg') or []) + [{'t': nu, 'text': 'Bygget startat.'}]
    return {'status': 'startar', 'del': 'grund', 'startad': nu, 'uppdaterad': nu,
            'kapitel': [str(k) for k in indata.get('kapitel') or [post['nr']]], 'steg': {}, 'logg': logg[-40:],
            'fel': None, 'sammanfattning': None, 'videoforslag': None, 'ko_portal': None, 'om': indata.get('om') is True}


def sparr(status, ko, indata, nu):
    """Spärr mot dubbelstart (kort 6.6/06 (a), BYGGKORNING steg 1): ett bygge som portalen startat (indata kalla
    portal) avstår när Mina kurser redan har ett färskt bygge igång (startar under 10 min, kör under 25 min, samma
    gränser som Mina kursers "tyst"). Ger None (bygg som vanligt) eller {'ko', 'text'}: kön där det som faktiskt
    byggs står som pagar och portalens bygge först i poster, så att portalen startar det när det pågående är klart."""
    if indata.get('kalla') != 'portal' or indata.get('del', 'grund') != 'grund' or not status:
        return None
    grans = {'startar': 10, 'kör': 25}.get(status.get('status'))
    senast = status.get('uppdaterad') or status.get('startad')
    if grans is None or not senast:
        return None
    alder = _minuter(senast, nu)
    if alder is None or alder > grans:
        return None
    egen = indata_post(indata)
    k = {'poster': list((ko or {}).get('poster') or []), 'pagar': None,
         'pausad': bool((ko or {}).get('pausad')), 'fel': (ko or {}).get('fel')}
    kap = [str(x) for x in status.get('kapitel') or []]
    if kap:
        k['pagar'] = {'typ': 'avsnitt' if '.' in kap[0] else 'kapitel', 'nr': kap[0], 'kalla': 'mina-kurser', 'startad': status.get('startad') or senast}
    nycklar = lambda p: (p.get('typ'), str(p.get('nr')))
    upptagna = {nycklar(k['pagar'])} if k['pagar'] else set()
    k['poster'] = [p for p in k['poster'] if nycklar(p) not in upptagna | ({nycklar(egen)} if egen else set())]
    if egen and nycklar(egen) not in upptagna:
        k['poster'].insert(0, egen)
    vad = (('avsnitt ' if k['pagar']['typ'] == 'avsnitt' else 'kapitel ') + kap[0]) if kap else 'något annat'
    return {'ko': k, 'text': 'Mina kurser bygger redan ' + vad + '. Bygget från portalen väntar i kön.'}


def ko_portal(ko):
    """Det som väntar i portalens kö, för Mina kursers status (`ko_portal`, uppgiftskort 6.6/02, BESLUT 2026-12-01):
    pagar först, sedan poster. Pausad kö = tom lista (portalen visar felet, inget står på tur)."""
    if not ko or ko.get('pausad'):
        return []
    ut = [ko['pagar']] if ko.get('pagar') else []
    return [{'typ': p.get('typ'), 'nr': str(p.get('nr'))} for p in ut + list(ko.get('poster') or [])]


def indata_post(indata):
    """Vad körningen bygger, som en post i kön: {'typ': 'avsnitt'|'kapitel', 'nr'} eller None."""
    if indata.get('avsnitt'):
        return {'typ': 'avsnitt', 'nr': str(indata['avsnitt'][0])}
    if indata.get('kapitel'):
        p = {'typ': 'kapitel', 'nr': str(indata['kapitel'][0])}
        return dict(p, om=True) if indata.get('om') is True else p
    return None


def indata_fel(indata, bygg=None):
    """Första värdet i blocket (eller i installning/bygg) med fel form, annars None. Värdena hamnar i skalkommandon i
    BYGGKORNING, så de kontrolleras i en fil innan något kommando byggs av dem (säkerhet 2026-12-24)."""
    lank, nr = r'https://claude\.ai/(code/)?artifact/[A-Za-z0-9-]+', r'[A-Za-z0-9]{1,8}(\.[A-Za-z0-9]{1,8}){0,3}'
    if not isinstance(indata, dict) or not isinstance(bygg or {}, dict):
        return 'indata'
    former = [(indata, 'kurs', r'[A-Za-z0-9_-]{1,100}', True), (indata, 'sida', lank, True), (indata, 'motor', lank, True),
              (indata, 'del', r'grund|videor', False), (indata, 'metod', r'[a-z_]{1,20}', False),
              (indata, 'modell_skriv', r'[a-z0-9-]{1,40}', False), (bygg or {}, 'trigger', r'trig_[A-Za-z0-9]+', False)]
    for d, falt, form, kravs in former:
        v = d.get(falt)
        if (v is None and kravs) or (v is not None and not (isinstance(v, str) and re.fullmatch(form, v))):
            return falt
    for falt in ('kapitel', 'avsnitt'):
        v = indata.get(falt)
        if v is not None and not (isinstance(v, list) and all(isinstance(x, (str, int)) and re.fullmatch(nr, str(x)) for x in v)):
            return falt
    return None


def los_resultat(t, kap):
    return re.sub(r'\.json$', '-los-kap%s.json' % kap, t['resultat'])


def _gamla(arbete):
    return os.path.join(arbete, 'gamla')


def lagg_undan(arbete, upp, kapitel):
    """Ombygget (indata om: true, BESLUT 2026-12-22): kapitlens resultat flyttas till <arbete>/gamla, så att grupper gör om
    dem: bokuppgifter, tentornas svar, blad, karta och Tentakärnans innehåll. Tentornas uppgifter, överblicken och
    videorna ligger kvar. En gång per körning. Mina kursers mellanresultat rörs inte: dör körningen finns det gamla där."""
    if os.path.isdir(_gamla(arbete)):
        return
    os.makedirs(_gamla(arbete))
    rm, kav = os.path.join(arbete, 'resultat'), _kap_av(upp)
    forsta = upp['uppgiftsgrupper'][0]['kapitel'] if upp['uppgiftsgrupper'] else None
    for kap in kapitel:
        filer = [os.path.join(rm, 'karta-kap%s.json' % kap)] + list(_karna_kap(rm, kap))
        for g in upp['uppgiftsgrupper']:
            if str(g['kapitel']) == kap:
                filer += [g['resultat']] + [avs_resultat(g, nr) for nr in kav.get(kap, [])]
        for t in upp['tentor']:
            filer += [los_resultat(t, x) for x in [kap] + kav.get(kap, [])]
        filer += [b['resultat'] for b in upp['blad'] if str(b.get('kapitel') or forsta) == kap]
        for f in filer:
            if os.path.exists(f):
                shutil.move(f, os.path.join(_gamla(arbete), os.path.basename(f)))


@contextlib.contextmanager
def _med_gamla(arbete):
    """Under ett ombygge: det gamla resultatet gäller tills det nya finns, så att portalen aldrig tappar innehåll.
    Tentakärnans utkast och granskning följs åt: ett nytt utkast utan ny granskning får vänta, annars skulle den
    gamla granskningen godkänna ett innehåll den aldrig sett."""
    gm, rm = _gamla(arbete), os.path.join(arbete, 'resultat')
    if not os.path.isdir(gm):
        yield
        return
    lagda, vantar = [], []
    try:
        for namn in sorted(os.listdir(gm)):
            m = re.match(r'^karna-granskning-kap(.+)\.json$', namn)
            utkast, gransk = _karna_kap(rm, m.group(1)) if m else (None, None)
            if m and os.path.exists(utkast) and not os.path.exists(gransk):
                shutil.move(utkast, utkast + '.vantar')
                vantar.append(utkast)
        for namn in sorted(os.listdir(gm)):
            if not os.path.exists(os.path.join(rm, namn)):
                shutil.copy2(os.path.join(gm, namn), os.path.join(rm, namn))
                lagda.append(os.path.join(rm, namn))
        yield
    finally:
        for f in lagda:
            os.remove(f)
        for f in vantar:
            shutil.move(f + '.vantar', f)


def grupper(arbete, metod='bild', max_uppgifter=40, max_tentor=4, kapitel=None, avsnitt=None, om=False):
    """Underagenternas uppdrag (BYGGKORNING steg 6–8), ett kapitel i taget (BESLUT 2026-11-06).
    kapitel = lista med kapitel att bygga; None = nästa kapitel som inte är byggt.
    - A: bokens uppgifter i kapitlen
    - B: alla tentors uppgifter (inte lösningarna), för överblicken och Tentakärnan
    - E: tentornas svar och lösningar för de tentauppgifter som hör till kapitlen; kräver att B är klart.
      Handskrivna lösningar skrivs inte av: bara svaret plockas ut, originalet visas som bild.
    - D: bladen som hör till kapitlen (blad utan känt kapitel följer med det första kapitlet)
    Skriver en fil per underagent i <arbete>/ai/grupper/ och ger [{namn, avsnitt, fil, resultat}].
    Tentorna granskas inte (BESLUT 2026-11-07; före: granskare C för tentorna, nivå B).
    Det som redan har resultat hoppas över. Kör igen när B är klart, så kommer E med.
    avsnitt = lista med avsnitt att bygga (BESLUT 2026-11-30): A och E bara för avsnitten, bladen när kapitlet
    blir komplett. Ett kapitel som redan har byggda avsnitt byggs som sina återstående avsnitt.
    om = gör om kapitlen (lagg_undan); bara med kapitel."""
    upp = _las(os.path.join(arbete, 'uppdrag.json'))
    if om and kapitel:
        lagg_undan(arbete, upp, [str(k) for k in kapitel])
    mapp = os.path.join(arbete, 'ai', 'grupper')
    os.makedirs(mapp, exist_ok=True)
    avs = (upp.get('bok') or {}).get('avsnitt') or []
    kav, best = _kap_av(upp), _bestallda(arbete)
    klara = avsnitt_klara(upp, arbete)
    avsnitt = [str(a) for a in avsnitt or []]
    if kapitel is None and not avsnitt:
        n = nasta_kapitel(upp, arbete)
        kapitel = [n] if n else []
    kapitel = [str(k) for k in kapitel or []]
    kartkap = list(kapitel)  # kartan byggs bara i kapitelbygget, inte per avsnitt (kort karta-b1x/02)
    gkap = {str(g['kapitel']): g for g in upp['uppgiftsgrupper']}
    for k in list(kapitel):
        if any(nr in best for nr in kav.get(k, [])) and not os.path.exists(gkap[k]['resultat'] if k in gkap else ''):
            kapitel.remove(k)
            avsnitt += [nr for nr in kav[k] if nr not in klara and nr not in avsnitt]
    avs_kap = {nr: next((k for k, v in kav.items() if nr in v), nr.split('.')[0]) for nr in avsnitt}
    if avsnitt:
        _skriv(os.path.join(arbete, 'resultat', 'bestallda-avsnitt.json'), sorted(set(best) | set(avsnitt), key=_avsnr))
    alla_kap = kapitel + [k for k in dict.fromkeys(avs_kap.values()) if k not in kapitel]
    forsta = upp['uppgiftsgrupper'][0]['kapitel'] if upp['uppgiftsgrupper'] else None
    ut = []

    def lagg(namn, avsnitt, data, resultat):
        fil = os.path.join(mapp, re.sub(r'[^\w.-]+', '_', namn) + '.json')
        _skriv(fil, dict(data, avsnitt=avs, metod=metod, kapitel=alla_kap))
        ut.append({'namn': namn, 'avsnitt': avsnitt, 'fil': fil, 'resultat': resultat})

    kvar = [g for g in upp['uppgiftsgrupper'] if g['kapitel'] in kapitel and not os.path.exists(g['resultat'])]
    for nr in avsnitt:
        g = gkap.get(avs_kap[nr])
        if not g or os.path.exists(g['resultat']) or os.path.exists(avs_resultat(g, nr)):
            continue
        lista = [u for u in g['uppgifter'] if u.get('avsnitt') == nr]
        if lista:
            kvar.append(dict(g, uppgifter=lista, resultat=avs_resultat(g, nr), del_av=nr))
    grupp, n = [], 0
    for g in kvar + [None]:
        if g is None or (grupp and n + len(g['uppgifter']) > max_uppgifter):
            if grupp:
                lagg('bok ' + ', '.join(('avs ' + x['del_av']) if x.get('del_av') else ('kap ' + x['kapitel']) for x in grupp), 'bokuppgifter', {'uppgiftsgrupper': grupp}, [x['resultat'] for x in grupp])
            grupp, n = [], 0
        if g is not None:
            if metod != 'text_bild':
                g = dict(g, uppgifter=[{k: v for k, v in u.items() if k not in ('text_ra', 'facit_ra')} for u in g['uppgifter']])
            grupp.append(g); n += len(g['uppgifter'])
    # B: tentornas uppgifter, utan lösningssidorna
    tentor = [{k: v for k, v in t.items() if k not in ('losningssidor',)} for t in upp['tentor'] if t.get('uppgiftssidor') and not os.path.exists(t['resultat'])]
    for i in range(0, len(tentor), max_tentor):
        d = tentor[i:i + max_tentor]
        lagg('tentor ' + ', '.join(t['id'] for t in d), 'tentauppgifter', {'tentor': d}, [t['resultat'] for t in d])
    # E: svar och lösningar för kapitlens tentauppgifter
    los = []
    for t in upp['tentor']:
        r = _las(t['resultat']) if os.path.exists(t['resultat']) else None
        if not t.get('losningssidor') or not r:
            continue
        for kap in kapitel:
            nr = [str(x.get('nr')) for x in r.get('uppgifter') or []
                  if any(a.split('.')[0] == kap for a in avsnittsnummer(x.get('avsnitt')))
                  and not x.get('svar')]  # svaret finns redan (äldre bygge som skrev av allt på en gång)
            if nr and not os.path.exists(los_resultat(t, kap)):
                los.append({'id': t['id'], 'kapitel': kap, 'uppgifter': nr, 'losningssidor': t['losningssidor'],
                            'losning_textlager': t.get('losning_textlager'), 'positioner': {'losning': (t.get('positioner') or {}).get('losning') or {}},
                            'resultat': los_resultat(t, kap)})
        for nr in avsnitt:
            n = [str(x.get('nr')) for x in r.get('uppgifter') or []
                 if nr in avsnittsnummer(x.get('avsnitt')) and not x.get('svar')]
            if n and not os.path.exists(los_resultat(t, nr)) and not os.path.exists(los_resultat(t, avs_kap[nr])):
                los.append({'id': t['id'], 'kapitel': nr, 'uppgifter': n, 'losningssidor': t['losningssidor'],
                            'losning_textlager': t.get('losning_textlager'), 'positioner': {'losning': (t.get('positioner') or {}).get('losning') or {}},
                            'resultat': los_resultat(t, nr)})
    for i in range(0, len(los), max_tentor):
        d = los[i:i + max_tentor]
        lagg('losningar ' + ', '.join('%s kap %s' % (t['id'], t['kapitel']) for t in d), 'tentasvar', {'tentor': d}, [t['resultat'] for t in d])
    # bladen: kapitlen som byggs hela, och kapitel som blir kompletta med avsnitten i det här bygget
    hela = list(kapitel) + [k for k in dict.fromkeys(avs_kap.values()) if set(kav.get(k, [])) <= klara | set(avsnitt)]
    blad = [b for b in upp['blad'] if not os.path.exists(b['resultat'])
            and (b.get('kapitel') in hela or (b.get('kapitel') is None and forsta in hela))]
    if blad:
        lagg('blad ' + ', '.join(b['nyckel'] for b in blad), 'arbetsblad', {'blad': blad}, [b['resultat'] for b in blad])
    # K: kapitlets karta (typ, mening, kopplingar) ur kapitlets text, ett uppdrag per kapitel
    utk = _las(os.path.join(arbete, 'utkast_bok.json'))
    if utk:
        text, tidigare = utk.get('kurstext') or {}, []
        for k in utk['kapitel']:
            nr_k = [a['nr'] for a in k['avsnitt']]
            res = os.path.join(arbete, 'resultat', 'karta-kap%s.json' % k['nr'])
            if str(k['nr']) in kartkap and not os.path.exists(res):
                lagg('karta kap ' + str(k['nr']), 'karta', {'karta': {
                    'kapitel': str(k['nr']), 'titel': k['titel'],
                    'avsnitt_kapitlet': [{'nr': a['nr'], 'titel': a['titel'], 'text': text.get(a['nr'], '')} for a in k['avsnitt']],
                    'tidigare': list(tidigare),
                    'rutor': [{x: r.get(x) for x in ('typ', 'nr', 'namn', 'avsnitt', 'sida')} for r in utk.get('rutor') or []
                              if r.get('avsnitt') in nr_k or r.get('avsnitt') in {a['nr'] for a in tidigare}],
                    'resultat': res}}, [res])
            tidigare += [{'nr': a['nr'], 'titel': a['titel']} for a in k['avsnitt']]
    # karna-skriv och karna-granska: Tentakärnans överblick, en gång, när alla tentors uppgifter är inlästa (kort karna-korning/01)
    k = karna_uppdrag(arbete, upp, utk)
    if k:
        lagg(k[0], k[1], {'karna': k[2]}, [k[2]['resultat']])
    # karna-kapitel och karna-kapitel-granska: metodernas innehåll, i kapitelbygget som kartan (kort karna-korning/02)
    for kap in kartkap:
        k = karna_kapitel_uppdrag(arbete, upp, utk, kap)
        if k:
            lagg(k[0], k[1], {'karna_kapitel': k[2]}, [k[2]['resultat']])
    return ut


KARNA_UTKAST, KARNA_GRANSKNING, KARNA_KONTROLL = 'karna-utkast.json', 'karna-granskning.json', 'karna-kontroll.json'
KARNA_ID = re.compile(r'^M\d+$')  # gamla K<n> läses som M<n> i validera.karna_metoder (pluggvy 13)
KURSPLAN_TECKEN = 8000  # kursplanens text i karna-skrivs underlag (lärandemålen), mer behövs inte


def _tentauppgifter(upp):
    """De inlästa tentauppgifterna: {(tentans id, nr): uppgiften}. Id:t ur uppdraget gäller, som i sammanställningen."""
    ut = {}
    for t in upp['tentor']:
        r = _las(t['resultat']) if os.path.exists(t['resultat']) else None
        for x in (r or {}).get('uppgifter') or []:
            if isinstance(x, dict) and x.get('nr') is not None:
                ut[(t['id'], str(x['nr']))] = x
    return ut


def karna_uppdrag(arbete, upp, utk):
    """Uppdraget karna-skriv (skriv överblicken) eller karna-granska (granska den), eller None. karna-skriv när alla
    tentor med uppgifter har sitt resultat från tentauppgifter och överblicken saknas; karna-granska när utkastet finns men inte granskningen. Finns resultat/karna.json (LA2,
    byggd i chatt) eller både utkast och granskning görs inget: ingen andra chans (spec karna-korning)."""
    rm = os.path.join(arbete, 'resultat')
    if os.path.exists(os.path.join(rm, 'karna.json')):
        return None
    tentor = [t for t in upp['tentor'] if t.get('uppgiftssidor')]
    avs = (upp.get('bok') or {}).get('avsnitt') or []
    if not tentor or not avs or not all(os.path.exists(t['resultat']) for t in tentor):
        return None
    titlar = {str(k['nr']): k['titel'] for k in (utk or {}).get('kapitel') or []}
    kapitel = []
    for a in avs:
        if not kapitel or kapitel[-1]['nr'] != str(a['kapitel']):
            kapitel.append({'nr': str(a['kapitel']), 'titel': titlar.get(str(a['kapitel']), ''), 'avsnitt': []})
        kapitel[-1]['avsnitt'].append({'nr': a['nr'], 'titel': a['titel']})
    tu = []
    for t in tentor:
        r = _las(t['resultat'], {}) or {}
        tu.append({'id': t['id'], 'datum': t.get('datum'), 'provtenta': bool(t.get('provtenta')),
                   'uppgifter': [{f: x.get(f) for f in ('nr', 'poang', 'text', 'avsnitt', 'typ')}
                                 for x in r.get('uppgifter') or [] if isinstance(x, dict)]})
    plan = [(upp.get('text') or {}).get('kursplan') or ''] + [_pdftext(f['fil']) for f in upp.get('kursplan') or []]
    data = {'kurs': {'namn': upp['kurs'].get('namn'), 'kod': upp['kurs'].get('kod')}, 'kapitel': kapitel, 'tentor': tu,
            'kursplan': '\n\n'.join(x for x in plan if x.strip())[:KURSPLAN_TECKEN]}
    utkast, gransk = os.path.join(rm, KARNA_UTKAST), os.path.join(rm, KARNA_GRANSKNING)
    if not os.path.exists(utkast):
        return 'karna skriv', 'karna-skriv', dict(data, resultat=utkast)
    if not os.path.exists(gransk):
        return 'karna granska', 'karna-granska', dict(data, utkast=utkast, resultat=gransk)
    return None


def karna_regler(regler, ids):
    """Räknereglernas valfria fält anvands_i (id:n på metoderna regeln används i, pluggvy 06) mot metoderna som finns.
    Okända och dubbla id:n tas bort, och fältet om det blir tomt; regler utan fältet lämnas, regeln tas aldrig bort.
    Ger (regler, skäl)."""
    ut, skal = [], []
    for i, r in enumerate(regler or []):
        if not isinstance(r, dict) or 'anvands_i' not in r:
            ut.append(r)
            continue
        lista = r['anvands_i'] if isinstance(r['anvands_i'], list) else []
        namn = 'regel %d (%s)' % (i + 1, str(r.get('regel', ''))[:30])
        kvar = list(dict.fromkeys(x for x in lista if isinstance(x, str) and x in ids))
        bort = list(dict.fromkeys(str(x) for x in lista if not (isinstance(x, str) and x in ids)))
        if bort:
            skal.append('%s: används i %s som inte finns, borttaget' % (namn, ', '.join(bort)))
        elif not kvar:
            skal.append('%s: används i är tomt, fältet borttaget' % namn)
        ut.append(dict(r, anvands_i=kvar) if kvar else {k: v for k, v in r.items() if k != 'anvands_i'})
    return ut, skal


def karna_kontroll(r, avsnitt, tentauppgifter):
    """Kontrollen av överblickens utkast, utan AI (kort karna-korning/01). Ger (överblick, skäl).
    Lagas: okända avsnitt och tentakopplingar tas bort, dubbla kopplingar slås ihop, en metod i flera grupper
    behålls i den första, grupper som pekar på okänt eller blir tomma rensas. Tas bort: metod med fel id
    (inte M<n>; gamla K<n> läses som M<n>), dubbelt id, tomt namn/När/Givet/Sökt, inga kända avsnitt eller ingen grupp.
    Ingen metod kvar ger None: ingen överblick (reservläget). Gamla namnet operationer läses som metoder.
    Räknereglernas anvands_i rensas mot metoderna som klarade kontrollen (karna_regler)."""
    r = validera.karna_metoder(r)
    if not isinstance(r, dict) or not isinstance(r.get('metoder'), list) or not isinstance(r.get('grupper'), list):
        return None, ['överblicken saknas eller har fel form']
    skal, ops, sedda = [], [], set()
    for o in r['metoder']:
        oid = o.get('id') if isinstance(o, dict) else None
        if not isinstance(oid, str) or not KARNA_ID.match(oid):
            skal.append('metod %r borttagen: id:t' % (oid,))
            continue
        if oid in sedda:
            skal.append('metod %s borttagen: finns dubbelt' % oid)
            continue
        sedda.add(oid)
        tomma = [f for f in ('namn', 'nar', 'givet', 'sokt') if not isinstance(o.get(f), str) or not o[f].strip()]
        if tomma:
            skal.append('metod %s borttagen: %s saknas' % (oid, ', '.join(tomma)))
            continue
        av = avsnittsnummer(o.get('avsnitt'))
        kanda = list(dict.fromkeys(a for a in av if a in avsnitt))
        if not kanda:
            skal.append('metod %s borttagen: inga kända avsnitt' % oid)
            continue
        if len(kanda) < len(av):
            skal.append('%s: okända avsnitt borttagna (%s)' % (oid, ', '.join(a for a in av if a not in avsnitt)))
        kop, n = [], 0
        for k in o.get('tentor') or []:
            n += 1
            nyckel = (str(k.get('tenta')), str(k.get('nr'))) if isinstance(k, dict) else None
            if nyckel in tentauppgifter and {'tenta': nyckel[0], 'nr': nyckel[1]} not in kop:
                kop.append({'tenta': nyckel[0], 'nr': nyckel[1]})
        if len(kop) < n:
            skal.append('%s: %d tentakopplingar borttagna (okända eller dubbla)' % (oid, n - len(kop)))
        ops.append(dict(o, avsnitt=kanda, tentor=kop))
    ids = {o['id'] for o in ops}
    grupper, placerade = [], set()
    for g in r['grupper']:
        if not isinstance(g, dict) or not isinstance(g.get('rubrik'), str) or not g['rubrik'].strip():
            skal.append('en grupp utan rubrik borttagen')
            continue
        lista = []
        for x in g.get('metoder') or []:
            if x not in ids:
                skal.append('gruppen %s pekar på %s som inte finns' % (g['rubrik'], x))
            elif x in placerade:
                skal.append('%s ligger i flera grupper, behålls i den första' % x)
            else:
                lista.append(x); placerade.add(x)
        if lista:
            grupper.append(dict(g, metoder=lista))
        else:
            skal.append('gruppen %s är tom, borttagen' % g['rubrik'])
    for o in [o for o in ops if o['id'] not in placerade]:
        skal.append('metod %s borttagen: ligger inte i någon grupp' % o['id'])
    ops = [o for o in ops if o['id'] in placerade]
    if not ops:
        return None, skal + ['ingen metod klarade kontrollen']
    ut = dict(r, grupper=grupper, metoder=ops)
    if 'regler' in r:
        ut['regler'], s2 = karna_regler(r['regler'], {o['id'] for o in ops})
        skal += s2
    return ut, skal


def karna_granskning(k, g, datum):
    """Granskaren karna-granskas utfall på den kontrollerade överblicken. g = {"metoder": [{"id", "godkand", "skal",
    "kopplingar_bort": [{"tenta", "nr", "skal"}]}]}. Underkänd koppling bort; underkänd eller ej bedömd metod
    bort (dess tentauppgifter blir okopplade). kontroll.granskad = datum på det godkända. Ingen kvar: None.
    Gamla namnet operationer (också i g) läses som metoder."""
    k, g = validera.karna_metoder(k), validera.karna_metoder(g)
    if not k or not isinstance(g, dict) or not isinstance(g.get('metoder'), list):
        return None, ['granskningen saknas eller har fel form']
    dom = {x['id']: x for x in g['metoder'] if isinstance(x, dict) and isinstance(x.get('id'), str)}
    ops, skal = [], []
    for o in k['metoder']:
        d = dom.get(o['id'])
        if d is None:
            skal.append('metod %s borttagen: inte granskad' % o['id'])
            continue
        if d.get('godkand') is not True:
            skal.append('metod %s underkänd: %s' % (o['id'], d.get('skal') or 'utan skäl'))
            continue
        bort = {(str(x.get('tenta')), str(x.get('nr'))) for x in d.get('kopplingar_bort') or [] if isinstance(x, dict)}
        kop = [t for t in o['tentor'] if (t['tenta'], t['nr']) not in bort]
        if len(kop) < len(o['tentor']):
            skal.append('%s: %d tentakopplingar underkända' % (o['id'], len(o['tentor']) - len(kop)))
        ops.append(dict(o, tentor=kop, kontroll={'auto': True, 'granskad': datum}))
    if not ops:
        return None, skal + ['ingen metod godkänd']
    ids = {o['id'] for o in ops}
    grupper = [dict(x, metoder=[i for i in x['metoder'] if i in ids]) for x in k['grupper']]
    regler, s2 = karna_regler(k.get('regler') or [], ids)
    return {'grupper': [x for x in grupper if x['metoder']], 'metoder': ops, 'regler': regler}, skal + s2


def karna_ut(arbete, upp):
    """Överblicken resultat/karna.json ur utkastet (karna-skriv), kontrollen och granskningen (karna-granska), en gång: finns den redan
    görs inget (LA2). Utfallet sparas som resultat/karna-kontroll.json."""
    rm = os.path.join(arbete, 'resultat')
    p = os.path.join(rm, 'karna.json')
    u, g = os.path.join(rm, KARNA_UTKAST), os.path.join(rm, KARNA_GRANSKNING)
    if os.path.exists(p) or not os.path.exists(u) or not os.path.exists(g):
        return None
    avsnitt = [a['nr'] for a in (upp.get('bok') or {}).get('avsnitt') or []]
    tu = _tentauppgifter(upp)
    k, skal = karna_kontroll(_las_karna(u), avsnitt, tu)
    ut, skal2 = karna_granskning(k, _las_karna(g), time.strftime('%Y-%m-%d')) if k else (None, [])
    utfall = {'ok': ut is not None, 'skal': skal + skal2, 'tentauppgifter': len(tu)}
    if ut:
        _skriv(p, ut)
        utfall['metoder'] = len(ut['metoder'])
        utfall['kopplade'] = len({(t['tenta'], t['nr']) for o in ut['metoder'] for t in o['tentor']})
    _skriv(os.path.join(rm, KARNA_KONTROLL), utfall)
    return utfall


KARNA_KAPITEL_KONTROLL = 'karna-kapitel-kontroll.json'
SYMPY_TIDSGRANS = 10  # sekunder per exempel (spec karna-korning)


def _karna_kap(rm, kap):
    return os.path.join(rm, 'karna-kap%s.json' % kap), os.path.join(rm, 'karna-granskning-kap%s.json' % kap)


def _forsta_kapitel(o, avs_kap):
    """Kapitlet där metodens första avsnitt (lägsta nummer) ligger; där byggs dess innehåll (spec karna-korning)."""
    av = [a for a in o.get('avsnitt') or [] if a in avs_kap]
    return avs_kap[min(av, key=_avsnr)] if av else None


def _bokuppgifter_text(upp, utk):
    """Bokens uppgifter {nr: (avsnitt, text)}: den inlästa texten om den finns, annars PDF:ens."""
    ai = {}
    for g in upp['uppgiftsgrupper']:
        ai.update(_las(g['resultat'], {}) or {})
        for nr in {u['avsnitt'] for u in g['uppgifter'] if u.get('avsnitt')}:
            ai.update(_las(avs_resultat(g, nr), {}) or {})
    return {nr: (x['avsnitt'], (ai.get(nr) or {}).get('text') or _ren(x['text'])) for nr, x in utk['uppgifter'].items()}


def karna_kapitel_uppdrag(arbete, upp, utk, kap):
    """Uppdraget karna-kapitel (skriv innehållet för kapitlets metoder) eller karna-kapitel-granska, eller None.
    Kapitlets metoder = de vars första avsnitt ligger i kapitlet. Kräver överblicken (resultat/karna.json) och
    kursboken. Hoppas över när alla kapitlets metoder redan har steg; ingen andra chans när utkast och
    granskning finns."""
    rm = os.path.join(arbete, 'resultat')
    ka = _las_karna(os.path.join(rm, 'karna.json'))
    if not utk or not ka or not ka.get('metoder'):
        return None
    kav = _kap_av(upp)
    avs_kap = {nr: k for k, v in kav.items() for nr in v}
    ops = [o for o in ka['metoder'] if _forsta_kapitel(o, avs_kap) == str(kap) and not o.get('steg')]
    utkast, gransk = _karna_kap(rm, kap)
    if not ops or os.path.exists(gransk):
        return None
    kapitlet = next((k for k in utk['kapitel'] if str(k['nr']) == str(kap)), None)
    if not kapitlet:
        return None
    nr_k = [a['nr'] for a in kapitlet['avsnitt']]
    text, tu = utk.get('kurstext') or {}, _tentauppgifter(upp)
    figur = '3d' if ((upp.get('kurs') or {}).get('installningar') or {}).get('figur') == '3d' else 'platta'
    data = {'kapitel': str(kap), 'titel': kapitlet['titel'], 'figur': figur,
            'avsnitt_kapitlet': [{'nr': a['nr'], 'titel': a['titel'], 'text': text.get(a['nr'], '')} for a in kapitlet['avsnitt']],
            'rutor': [{x: r.get(x) for x in ('typ', 'nr', 'namn', 'avsnitt', 'sida')} for r in utk.get('rutor') or [] if r.get('avsnitt') in nr_k],
            'bokuppgifter': [{'nr': nr, 'avsnitt': a, 't': t} for nr, (a, t) in _bokuppgifter_text(upp, utk).items() if a in nr_k],
            'metoder': [{'id': o['id'], 'namn': o.get('namn'), 'avsnitt': o.get('avsnitt'), 'nar': o.get('nar'),
                             'givet': o.get('givet'), 'sokt': o.get('sokt'),
                             'tentauppgifter': [{'tenta': t['tenta'], 'nr': t['nr'], 'text': (tu.get((t['tenta'], str(t['nr']))) or {}).get('text')}
                                                for t in o.get('tentor') or []]} for o in ops]}
    for u in data['bokuppgifter']:
        u['text'] = u.pop('t')
    if not os.path.exists(utkast):
        return 'karna kapitel %s' % kap, 'karna-kapitel', dict(data, resultat=utkast)
    return 'karna kapitel %s granska' % kap, 'karna-kapitel-granska', dict(data, utkast=utkast, resultat=gransk)


_SYMPY_PROGRAM = """try:
    import resource as _r
    _r.setrlimit(_r.RLIMIT_AS, (2 * 1024 ** 3, 2 * 1024 ** 3))
except (ImportError, ValueError, OSError):
    pass  # gränsen finns inte på alla system
import re as _re
import sympy.parsing.sympy_parser as _tolk
import sympy.physics.units, sympy.solvers.ode, sympy.integrals.manualintegrate  # läser egna namn som text första gången


def _bara_tal(s, *a, _tolka=_tolk.parse_expr, **k):
    # sympy läser text som kod. Text kan byggas ihop medan koden körs, så här släpps bara tal igenom.
    if not _re.fullmatch(r'[-+]?[0-9.]+(e[-+]?[0-9]+)?', str(s).strip()):
        raise ValueError('text som uttryck')
    return _tolka(s, *a, **k)


_tolk.parse_expr = _bara_tal
from sympy import *
from sympy.sets.sets import Set as _Mangd


def _lika(a, b):
    if isinstance(a, dict) and isinstance(b, dict):
        return len(a) == len(b) and all(any(_lika(k, k2) and _lika(v, b[k2]) for k2 in b) for k, v in a.items())
    if isinstance(a, tuple) and isinstance(b, tuple):
        return len(a) == len(b) and all(_lika(x, y) for x, y in zip(a, b))
    if isinstance(a, (list, set, frozenset, _Mangd)) and isinstance(b, (list, set, frozenset, _Mangd)):
        a, b = list(a), list(b)  # lösningsmängder: ordningen spelar ingen roll
        return len(a) == len(b) and all(any(_lika(x, y) for y in b) for x in a) and all(any(_lika(x, y) for x in a) for y in b)
    try:
        if a == b:
            return True
    except Exception:
        pass
    try:
        A, B = sympify(a), sympify(b)
        if hasattr(A, 'shape') or hasattr(B, 'shape'):
            return getattr(A, 'shape', None) == getattr(B, 'shape', None) and all(simplify(x - y) == 0 for x, y in zip(A, B))
        return simplify(A - B) == 0
    except Exception:
        return False


%s

_angivet = eval(%r)
print('LIKA' if _lika(resultat, _angivet) else 'OLIKA: ' + str(resultat)[:200])
"""


# Koden kommer från modellen, som läst kursens PDF:er, och python3 -I är ingen sandlåda. Därför bara räkneuttryck:
# kända namn, inga understreck, ingen import utom de nedan, och text bara som namn på symboler (sympy tolkar annars
# text som kod: solve("…")). Säkerhet 2026-12-22, provat mot LA2:s alla exempel. Sedan 2026-12-24 är också attributen
# en vitlista (KOD_ATTR), och _SYMPY_PROGRAM stoppar text som byggs ihop medan koden körs och sätter en minnesgräns.
KOD_TEXT_I = {'symbols', 'Symbol', 'Dummy', 'Function', 'MatrixSymbol'}
KOD_IMPORT = {'itertools': {'combinations', 'permutations', 'product'}}
KOD_NAMN = KOD_TEXT_I | set("""
    abs all any bool complex dict enumerate filter float frozenset int len list map max min pow range reversed round set
    sorted sum tuple zip
    S I E pi oo zoo nan Integer Rational Float Number Eq Ne Lt Le Gt Ge And Or Not Xor true false Piecewise Lambda Tuple
    Add Mul Pow Mod Abs sign re im arg conjugate sqrt cbrt root exp log ln sin cos tan cot sec csc asin acos atan atan2
    acot sinh cosh tanh asinh acosh atanh floor ceiling factorial binomial gcd lcm Max Min Heaviside DiracDelta gamma erf
    simplify expand factor cancel apart together collect trigsimp expand_trig powsimp radsimp ratsimp nsimplify
    logcombine expand_log powdenest numer denom fraction cse solve solveset linsolve nonlinsolve dsolve checkodesol roots real_roots nroots
    solve_linear_system reduce_inequalities solve_univariate_inequality Poly degree LC LM div quo rem resultant discriminant
    groebner diff Derivative integrate Integral limit Limit series Order O summation Sum product Product
    Matrix ImmutableMatrix MutableDenseMatrix ImmutableDenseMatrix eye zeros ones diag GramSchmidt BlockMatrix Identity ZeroMatrix
    Transpose Inverse Trace trace det hessian wronskian casoratian jordan_cell rot_axis1 rot_axis2 rot_axis3
    Point Point2D Point3D Line Line2D Line3D Plane Segment Ray Triangle Circle Ellipse Polygon
    FiniteSet Interval Union Intersection Complement EmptySet UniversalSet ConditionSet ImageSet ProductSet Contains
    Reals Integers Naturals Naturals0 Rationals Complexes Range N evalf deg rad isprime primefactors factorint divisors
    laplace_transform inverse_laplace_transform fourier_series rsolve besselj legendre hermite chebyshevt Rel Unequality Equality
""".split())
KOD_NODER = {getattr(ast, n) for n in """Module Expression Expr Assign AugAssign For While If Pass Break Continue
    ImportFrom alias Name Load Store Constant Call keyword Starred Attribute Subscript Slice Tuple List Set Dict
    BinOp UnaryOp BoolOp Compare IfExp Lambda arguments arg ListComp SetComp DictComp GeneratorExp comprehension
    Add Sub Mult Div FloorDiv Mod Pow MatMult USub UAdd Not Invert And Or BitAnd BitOr BitXor
    Eq NotEq Lt LtE Gt GtE Is IsNot In NotIn""".split()}
# attribut och metoder på matriser, uttryck, mängder, geometri och Pythons listor och uppslag
KOD_ATTR = set("""
    T H C shape rows cols row col row_join col_join row_insert col_insert row_del col_del hstack vstack diag eye zeros ones
    det rank inv pinv transpose adjoint adjugate conjugate trace norm normalized dot cross project multiply multiply_elementwise
    nullspace columnspace rowspace orthogonalize rref echelon_form is_echelon eigenvals eigenvects diagonalize is_diagonalizable
    jordan_form charpoly minor cofactor cofactor_matrix minor_submatrix solve LUsolve QRsolve gauss_jordan_solve cholesky
    LUdecomposition QRdecomposition LDLdecomposition singular_values condition_number exp log sqrt applyfunc extract reshape vec
    tolist flat values copy elementary_row_op elementary_col_op row_swap col_swap permute is_symmetric is_square is_zero_matrix
    is_positive_definite is_positive_semidefinite is_negative_definite is_negative_semidefinite is_indefinite is_hermitian
    is_diagonal is_upper is_lower is_nilpotent jacobian hessian as_mutable as_immutable
    subs xreplace replace evalf n doit simplify expand factor cancel together apart collect trigsimp radsimp ratsimp powsimp
    nsimplify rewrite coeff coeffs all_coeffs coeff_monomial as_coefficients_dict as_coeff_Mul as_coeff_Add as_numer_denom
    as_real_imag as_expr as_poly as_ordered_terms as_ordered_factors args free_symbols atoms has equals diff integrate limit
    series removeO is_real is_integer is_rational is_positive is_negative is_zero is_nonzero is_number is_finite is_even is_odd
    is_prime is_constant is_polynomial numerator denominator p q lhs rhs reversed real imag degree LC TC nth terms monoms gens
    eval all_roots nroots real_roots roots div quo rem gcd lcm discriminant resultant
    union intersect intersection complement contains is_subset is_superset issubset issuperset is_disjoint boundary closure
    interior start end left right inf sup measure as_relational sets
    distance midpoint length slope direction direction_ratio direction_cosine points p1 p2 x y z equation arbitrary_point
    parallel_line perpendicular_line perpendicular_plane parallel_plane perpendicular_segment projection projection_line
    angle_between smallest_angle_between is_parallel is_perpendicular is_collinear is_coplanar is_concurrent normal_vector
    center radius area perimeter circumference vertices sides angles centroid tangent_lines unit scale rotate translate reflect
    keys items get append extend insert pop remove index count sort reverse add update discard difference
    symmetric_difference as_integer_ratio bit_length
""".split())


def _kod_text_ok(v, nyckelord):
    if any(x in dir(builtins) for x in re.findall(r'\w+', v)) or '__' in v:
        return False
    return bool(re.fullmatch(r'[a-z]{1,12}|[+-]{1,2}' if nyckelord else r'[\w ,:]{1,200}', v))


def karna_kod_fel(kod, svar):
    """Första otillåtna i sympy-kontrollens kod och svar, eller None. Ett syntaxfel lämnas till körningen."""
    try:
        trad = [ast.parse(kod), ast.parse(svar.strip(), mode='eval')]
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        return 'koden gick inte att läsa'
    noder = [n for t in trad for n in ast.walk(t)]
    egna = {n.id for n in noder if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store)} | {n.arg for n in noder if isinstance(n, ast.arg)}
    okej = set()
    for n in noder:
        if type(n) not in KOD_NODER:
            return '%s är inte tillåtet' % type(n).__name__
        if isinstance(n, ast.ImportFrom):
            tillat = KOD_NAMN | {'*'} if n.module == 'sympy' else KOD_IMPORT.get(n.module, set())
            if n.level or any(a.name not in tillat or a.asname for a in n.names):
                return 'import från %s är inte tillåten' % n.module
            egna |= {a.name for a in n.names if a.name != '*'}
        elif isinstance(n, ast.Call):
            if isinstance(n.func, ast.Name) and n.func.id in KOD_TEXT_I:
                okej |= {id(a) for a in n.args if isinstance(a, ast.Constant) and isinstance(a.value, str) and _kod_text_ok(a.value, False)}
            okej |= {id(k.value) for k in n.keywords if isinstance(k.value, ast.Constant) and isinstance(k.value.value, str) and _kod_text_ok(k.value.value, True)}
    for n in noder:
        if isinstance(n, ast.Name) and (n.id.startswith('_') or n.id not in KOD_NAMN | egna):
            return 'namnet %s är inte tillåtet' % n.id[:40]
        if isinstance(n, (ast.arg, ast.keyword)) and (n.arg or '').startswith('_'):
            return 'namnet %s är inte tillåtet' % n.arg[:40]
        if isinstance(n, ast.Attribute) and n.attr not in KOD_ATTR:
            return 'attributet %s är inte tillåtet' % n.attr[:40]
        if isinstance(n, ast.Constant) and isinstance(n.value, (str, bytes)) and id(n) not in okej:
            return 'text är bara tillåten som namn på symboler'
    return None


def karna_sympy(s, tidsgrans=SYMPY_TIDSGRANS):
    """Exemplets sympy-kontroll (spec karna-korning): s = {"kod", "svar"}; koden ska sätta variabeln resultat och
    svar är det angivna svaret som sympy-uttryck. Körs med python3 -I i en tom mapp, med tidsgräns. Ger (ok, skäl).
    s = None: ingen räkning att kontrollera (bevis, resonemang), godkänns."""
    import tempfile
    if s is None:
        return True, None
    if not isinstance(s, dict) or not isinstance(s.get('kod'), str) or not isinstance(s.get('svar'), str) or not s['svar'].strip():
        return False, 'sympy har fel form'
    fel = karna_kod_fel(s['kod'], s['svar'])
    if fel:
        return False, 'sympy: ' + fel
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, 'kontroll.py')
        with open(p, 'w') as f:
            f.write(_SYMPY_PROGRAM % (s['kod'], s['svar']))
        try:
            r = subprocess.run([sys.executable, '-I', p], cwd=d, capture_output=True, text=True, timeout=tidsgrans,
                               env={'PATH': os.defpath, 'HOME': d})
        except subprocess.TimeoutExpired:
            return False, 'sympy: över tidsgränsen (%d s)' % tidsgrans
    rad = (r.stdout.strip().splitlines() or [''])[-1]
    if r.returncode == 0 and rad == 'LIKA':
        return True, None
    if r.returncode == 0:
        return False, 'sympy: svaret stämmer inte (räknat: %s)' % rad[7:]
    return False, 'sympy: koden gick inte att köra (%s)' % ((r.stderr.strip().splitlines() or ['?'])[-1][:200])


def _text(x):
    return isinstance(x, str) and bool(x.strip())


def _karna_steg(x):
    """Ett steg i metodens Steg: en text, eller ett objekt {text, varfor, fallgrop} (DATAFORMAT karna.json, pluggvy 08)
    där varfor och fallgrop är valfria. Trimmas; tomma fält och okända nycklar tas bort. None om steget saknar text."""
    if _text(x):
        return x.strip()
    if not isinstance(x, dict) or not _text(x.get('text')):
        return None
    s = {'text': x['text'].strip()}
    for f in ('varfor', 'fallgrop'):
        if _text(x.get(f)):
            s[f] = x[f].strip()
    return s


# Figuren enligt figurvalet (kort karna-korning/04). SVG:n sätts rakt in i Pluggvyn (app.js uppdragKort), så
# kontrollen är en säkerhetsspärr: bara vitlistade element och attribut, inget som kör skript eller hämtar något.
FIGUR_MAX_BYTE = 20000
FIGUR3D_MAX_OBJEKT = 12
FIGUR3D_MAX_ETIKETT = 30
SVG_NS = 'http://www.w3.org/2000/svg'
SVG_ELEMENT = {'svg', 'g', 'defs', 'marker', 'path', 'line', 'polyline', 'polygon', 'circle', 'ellipse', 'rect',
               'text', 'tspan', 'title', 'desc'}
SVG_ATTRIBUT = {'id', 'viewBox', 'width', 'height', 'preserveAspectRatio', 'role', 'aria-label', 'aria-hidden',
                'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points', 'transform', 'dx', 'dy',
                'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray',
                'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'opacity',
                'vector-effect', 'paint-order', 'font-size', 'font-family', 'font-weight', 'font-style',
                'letter-spacing', 'text-anchor', 'dominant-baseline', 'marker-start', 'marker-mid', 'marker-end',
                'markerWidth', 'markerHeight', 'markerUnits', 'refX', 'refY', 'orient'}
SVG_URL_ATTRIBUT = {'marker-start', 'marker-mid', 'marker-end'}
_TAL = r'[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?'
SVG_TRANSFORM = re.compile(r'\s*(?:(?:translate|rotate|scale|matrix)\(\s*{t}(?:(?:\s*,\s*|\s+){t})*\s*\)[\s,]*)+'.format(t=_TAL))


def _har_javascript(t):
    """javascript: någonstans, även med blanktecken eller styrtecken insprängda."""
    return 'javascript:' in re.sub(r'[\s\x00-\x1f]', '', t).lower()


def _svg_fel(s, oid):
    """Första felet i en SVG-figur, eller None. Allt efter tolkningen prövas på de tolkade värdena, så att
    teckenreferenser (&#92; för bakstreck, &#40; för parentes) inte tar sig förbi."""
    if not isinstance(s, str) or not s.strip():
        return 'ska vara en text med <svg>…</svg>'
    s = s.strip()
    if len(s.encode('utf-8')) > FIGUR_MAX_BYTE:
        return 'större än %d byte' % FIGUR_MAX_BYTE
    if '<!' in s:
        return 'innehåller <! (DOCTYPE, ENTITY, CDATA eller kommentar)'
    if '<?' in s:
        return 'innehåller <?'
    if not s.startswith('<svg'):
        return 'börjar inte med <svg'
    if not s.endswith('</svg>'):
        return 'slutar inte med </svg>'
    try:
        rot = ET.fromstring(s)
    except ET.ParseError as e:
        return 'går inte att tolka som XML (%s)' % e
    if rot.tag.rpartition('}')[2] != 'svg':
        return 'roten är inte svg'
    if 'viewBox' not in rot.attrib:
        return 'viewBox saknas'
    ids, urls = set(), []
    for el in rot.iter():
        ns, _, namn = el.tag.rpartition('}')
        if ns not in ('', '{' + SVG_NS):
            return 'elementet %s har fel namnrymd (%s)' % (namn, ns[1:])
        if namn not in SVG_ELEMENT:
            return 'elementet %s är inte tillåtet' % namn
        if namn in ('title', 'desc') and len(el):
            return '%s får bara innehålla text' % namn
        if any(_har_javascript(t or '') for t in [el.text, el.tail, *el.attrib.values()]):
            return 'innehåller javascript: (på %s)' % namn
        for a, v in el.attrib.items():
            if a not in SVG_ATTRIBUT:
                return 'attributet %s är inte tillåtet (på %s)' % (a.rpartition('}')[2], namn)
            # Presentationsattribut tolkas som CSS, där bakstrecket är escape: u\72 l( är samma sak som url(.
            if '\\' in v:
                return 'tecknet \\ är inte tillåtet (%s="%s")' % (a, v[:60])
            # Parenteser (url(, image-set( …) bara där de behövs: transform med tal och url(#id) i marker-*.
            # aria-label är text och tolkas inte som CSS.
            if ('(' in v or ')' in v) and a != 'aria-label':
                m = re.fullmatch(r'\s*url\(#([A-Za-z][\w-]*)\)\s*', v)
                if a in SVG_URL_ATTRIBUT and m:
                    urls.append(m.group(1))
                elif not (a == 'transform' and SVG_TRANSFORM.fullmatch(v)):
                    return ('parenteser bara i transform (translate, rotate, scale, matrix med tal) och som url(#id) i '
                            'marker-start/-mid/-end (%s="%s")' % (a, v[:60]))
            if a == 'id':
                if not re.fullmatch(r'[A-Za-z][\w-]*', v) or not re.search(r'(^|-)%s(-|$)' % re.escape(str(oid)), v):
                    return 'id "%s" ska innehålla metodens id (t.ex. pil-%s)' % (v[:40], oid)
                ids.add(v)
    for u in urls:
        if u not in ids:
            return 'url(#%s) pekar på ett id som inte finns i figuren' % u
    return None


def _figur3d_fel(f):
    """Första felet i en 3D-figur (DATAFORMAT "3D-figurer"), eller None. Typer och tal prövas i validera._figur3d
    (samma kontroll som för kursens egna figurer); här bara det som gäller skrivarens utkast utöver det."""
    fel = []
    validera._figur3d(f, 'figur3d borttagen', fel)
    if fel:
        return fel[0]
    for x in f:
        if x not in ('objekt', 'axlar'):
            return 'figur3d borttagen: okänd nyckel %s' % x
    if not isinstance(f.get('axlar', False), bool):
        return 'figur3d borttagen: axlar ska vara true eller false'
    if len(f['objekt']) > FIGUR3D_MAX_OBJEKT:
        return 'figur3d borttagen: högst %d objekt' % FIGUR3D_MAX_OBJEKT
    for i, o in enumerate(f['objekt']):
        typ = o['typ']
        for x in o:
            if x not in validera.FIGUR3D[typ] + ['typ', 'etikett'] + (['fran'] if typ == 'vektor' else []):
                return 'figur3d borttagen: objekt %d (%s) har okänd nyckel %s' % (i + 1, typ, x)
        if 'etikett' in o and not (isinstance(o['etikett'], str) and len(o['etikett']) <= FIGUR3D_MAX_ETIKETT):
            return 'figur3d borttagen: objekt %d (%s): etikett ska vara en text på högst %d tecken' % (
                i + 1, typ, FIGUR3D_MAX_ETIKETT)
    return None


def karna_figur(o):
    """Figurkontrollen för en metod i kapitlets utkast (kort karna-korning/04), utan AI. Ger ({figur, figur3d} som
    klarar kontrollen, skäl för det som tas bort). Båda typerna får stå kvar; sidan väljer enligt figurvalet."""
    falt, skal = {}, []
    if o.get('figur') is not None:
        fel = _svg_fel(o['figur'], o.get('id'))
        if fel:
            skal.append('figur (SVG) borttagen: ' + fel)
        else:
            falt['figur'] = o['figur'].strip()
    if o.get('figur3d') is not None:
        fel = _figur3d_fel(o['figur3d'])
        if fel:
            skal.append(fel)
        else:
            falt['figur3d'] = o['figur3d']
    return falt, skal


def karna_kapitel_kontroll(r, ops, uppg_per_avsnitt, rutor, provtentor, sympy):
    """Kontrollen av kapitlets innehåll, utan AI (kort karna-korning/02). ops = {id: avsnitt} för kapitlets
    metoder, uppg_per_avsnitt = {avsnitt: [bokens uppgifter]}, rutor = {"Sats 1.2", …}, sympy = karna_sympy.
    Ger ({id: innehåll}, skäl). Lagas: steg är text eller {text, varfor, fallgrop} (tomma fält bort), Öva behåller bara kända uppgifter i metodens avsnitt, exemplets källa blir
    {"egen": true}, sympy tas bort. Operationen blir utan kapitelinnehåll vid tomma steg, varför utan text eller
    med en källa som inte finns, exempel utan uppgift, steg eller svar, sympy saknas eller underkänd, eller
    exempel som nämner en provtenta. Gamla namnet operationer läses som metoder."""
    r = validera.karna_metoder(r)
    if not isinstance(r, dict) or not isinstance(r.get('metoder'), list):
        return {}, ['kapitlets innehåll saknas eller har fel form']
    ut, skal, sedda = {}, [], set()
    for o in r['metoder']:
        oid = o.get('id') if isinstance(o, dict) else None
        if oid not in ops:
            skal.append('%r hör inte till kapitlet' % (oid,))
            continue
        if oid in sedda:
            skal.append('%s finns dubbelt, den andra bort' % oid)
            continue
        sedda.add(oid)
        fel = []
        steg = [s for s in map(_karna_steg, o['steg']) if s] if isinstance(o.get('steg'), list) else []
        if not steg:
            fel.append('steg saknas')
        v = o.get('varfor')
        k = v.get('kalla') if isinstance(v, dict) else None
        if not isinstance(v, dict) or not _text(v.get('text')):
            fel.append('varför saknas')
        elif not (isinstance(k, dict) and ((k.get('ruta') in rutor) or (isinstance(k.get('sida'), int) and not isinstance(k.get('sida'), bool)))):
            fel.append('varför: källan %s finns inte' % json.dumps(k, ensure_ascii=False))
        ex = o.get('exempel')
        if not isinstance(ex, dict):
            fel.append('exempel saknas')
        else:
            if not _text(ex.get('uppgift')) or not _text(ex.get('svar')):
                fel.append('exemplet saknar uppgift eller svar')
            if not isinstance(ex.get('steg'), list) or not ex['steg'] or not all(isinstance(x, dict) and _text(x.get('gor')) for x in ex['steg']):
                fel.append('exemplets steg saknas eller saknar gor')
            synligt = json.dumps({x: y for x, y in ex.items() if x != 'sympy'}, ensure_ascii=False)
            for p in provtentor:
                if p in synligt:
                    fel.append('exemplet nämner provtentan %s' % p)
            if 'sympy' not in ex:
                fel.append('exemplet saknar sympy')
            if not fel:
                ok, sk = sympy(ex.get('sympy'))
                if not ok:
                    fel.append(sk or 'sympy underkänd')
        if fel:
            skal.append('%s utan kapitelinnehåll: %s' % (oid, '; '.join(fel)))
            continue
        kanda = [u for a in ops[oid] for u in uppg_per_avsnitt.get(a, [])]
        ova_in = [str(x) for x in o.get('ova') or []] if isinstance(o.get('ova'), list) else []
        ova = list(dict.fromkeys(x for x in ova_in if x in kanda))
        if len(ova) < len(ova_in):
            skal.append('%s: %d uppgifter under Öva borttagna (andra avsnitt, okända eller dubbla)' % (oid, len(ova_in) - len(ova)))
        if ex.get('kalla') != {'egen': True}:
            skal.append('%s: exemplets källa satt till egen' % oid)
        c = {'steg': steg, 'varfor': {'text': v['text'].strip(), 'kalla': k},
             'exempel': dict({x: y for x, y in ex.items() if x != 'sympy'}, kalla={'egen': True}), 'ova': ova}
        if _text(o.get('fallgrop')):
            c['fallgrop'] = o['fallgrop'].strip()
        fig, fs = karna_figur(o)
        c.update(fig)
        skal += ['%s: %s' % (oid, x) for x in fs]
        ut[oid] = c
    for oid in ops:
        if oid not in sedda:
            skal.append('%s saknas i utkastet' % oid)
    return ut, skal


def karna_kapitel_ut(arbete, upp, utk, ka, rutor, provtentor):
    """Slår ihop överblicken ka med kapitlens godkända innehåll (resultat/karna-kap<N>.json + granskningen), utan att
    röra id:n, tentor eller grupper. Utfallet per kapitel sparas i resultat/karna-kapitel-kontroll.json med det
    godkända innehållet och datumet, så att sympy körs en gång per utkast och granskad-datumet står still."""
    import hashlib
    rm = os.path.join(arbete, 'resultat')
    ka = validera.karna_metoder(ka)
    if not utk or not ka or not ka.get('metoder'):
        return ka
    kav = _kap_av(upp)
    avs_kap = {nr: k for k, v in kav.items() for nr in v}
    per_avs = {}
    for nr, x in utk['uppgifter'].items():
        per_avs.setdefault(x['avsnitt'], []).append(nr)
    kk_p = os.path.join(rm, KARNA_KAPITEL_KONTROLL)
    kk, andrat = _las(kk_p, {}) or {}, False
    ops = {o['id']: o for o in ka['metoder']}
    for kap in sorted(kav, key=_avsnr):
        u, g = _karna_kap(rm, kap)
        if not (os.path.exists(u) and os.path.exists(g)):
            continue
        with open(u, 'rb') as f1, open(g, 'rb') as f2:
            h = hashlib.sha1(f1.read() + b'\0' + f2.read()).hexdigest()
        post = kk.get(kap)
        if not post or post.get('avtryck') != h:
            kapops = {oid: o['avsnitt'] for oid, o in ops.items() if _forsta_kapitel(o, avs_kap) == kap and not o.get('steg')}
            inn, skal = karna_kapitel_kontroll(_las_karna(u), kapops, per_avs, rutor, provtentor, karna_sympy)
            dg = _las_karna(g)
            dom = {x.get('id'): x for x in dg.get('metoder') or [] if isinstance(x, dict)} if isinstance(dg, dict) else {}
            godk = [oid for oid in inn if (dom.get(oid) or {}).get('godkand') is True]
            for oid in inn:
                if oid not in godk:
                    skal.append('%s underkänd av granskaren: %s' % (oid, (dom.get(oid) or {}).get('skal') or 'inte bedömd'))
            for oid in godk:  # ett fel i figuren underkänner inte metoden: bara figuren tas bort (kort 04)
                if dom[oid].get('figur') is False and ('figur' in inn[oid] or 'figur3d' in inn[oid]):
                    inn[oid] = {x: y for x, y in inn[oid].items() if x not in ('figur', 'figur3d')}
                    skal.append('%s: figuren borttagen av granskaren: %s' % (oid, dom[oid].get('figur_skal') or 'inget skäl'))
            post = {'avtryck': h, 'datum': time.strftime('%Y-%m-%d'), 'metoder': len(kapops), 'godkanda': godk,
                    'underkanda': len(inn) - len(godk), 'stoppade': len(kapops) - len(inn),
                    'innehall': {oid: inn[oid] for oid in godk}, 'skal': skal}
            kk[kap], andrat = post, True
        for oid in post['godkanda']:
            if oid in ops and not ops[oid].get('steg'):
                ops[oid].update(post['innehall'][oid], kontroll={'auto': True, 'granskad': post['datum']})
    if andrat:
        _skriv(kk_p, kk)
    return ka


def plats(utmapp, status, finns_har, kurs, sida):
    """Var kursens portal ligger (BESLUT 2026-12-23). Nya kurser, och kurser som redan ligger i Mina kurser (dokumentet
    portaler/<kurs> finns), får {"url": <sida>, "rot": "portaler/<kurs>/"}. En kurs med en egen portalartefakt sedan
    tidigare fortsätter där: {"url": <portal>, "rot": ""}. Sparas i <utmapp>/plats.json, som fyll, koppling och
    videor.py batch läser, så att samlingarna i deras batchar redan har rätt sökväg."""
    if not re.fullmatch(KOPPLING_FORM['kurs'], kurs or ''):
        raise ValueError('plats: konstigt kurs-id %r' % kurs)
    gammal = (status or {}).get('portal')
    egen = not finns_har and isinstance(gammal, str) and re.fullmatch(r'https://claude\.ai/(code/)?artifact/[A-Za-z0-9-]+', gammal)
    ut = {'url': gammal, 'rot': ''} if egen else {'url': sida, 'rot': 'portaler/%s/' % kurs}
    os.makedirs(utmapp, exist_ok=True)
    _skriv(os.path.join(utmapp, 'plats.json'), ut)
    return dict(ut, portal=gammal if egen else '#p-' + kurs)


def _ligger_har(dok):
    """Dokumentet portaler/<kurs>, som data eller som hela läsningens svar: det gäller bara när det pekar på en fil."""
    d = dok.get('data') if isinstance(dok, dict) else None
    d = d.get('data') if isinstance(d, dict) else d
    return isinstance(d, str) and bool(d)


def rot(utmapp):
    return (_las(os.path.join(utmapp, 'plats.json'), {}) or {}).get('rot') or ''


def fyll(arbete, *a, **k):
    """Påfyllningen (_fyll); under ett ombygge gäller det gamla resultatet tills det nya finns (_med_gamla)."""
    with _med_gamla(arbete):
        return _fyll(arbete, *a, **k)


def _fyll(arbete, kursmapp, utmapp, karta, versioner=None, kurs_id='<kurs>'):
    """Ett steg efter varje färdig AI-del (BYGGKORNING "Påfyllning"): sammanställ, skriv om bilderna,
    gör påfyllningsdokumenten och mellanresultaten, och skriv färdiga skrivningar för ArtifactData batch:
      <utmapp>/portal-batch.json      till portalens samling innehall
      <utmapp>/minakurser-batch.json  till Mina kurser, samling bygg/<kurs>/resultat (mellanresultat)
    Bara dokument som är nya eller ändrade sedan förra gången kommer med. versioner = {"innehall/<id>": v,
    "resultat/<id>": v} för dokument som redan finns (ur resultatet av förra batchen).
    Ger en kort sammanfattning som skrivs ut på en rad."""
    import hashlib
    versioner = versioner or {}
    fel = sammanstall(arbete, kursmapp)
    k = _las(karta, {}) or {}
    bilder.skriv_om(kursmapp, k)
    kvar = bilder.lokala(kursmapp)
    docs_mapp = os.path.join(utmapp, 'innehall')
    ids = innehall(arbete, kursmapp, docs_mapp) if not fel else []
    skickat_fil = os.path.join(utmapp, 'skickat.json')
    skickat = _las(skickat_fil, {}) or {}

    def skrivning(nyckel, doc_id, fil, samling):
        with open(fil, 'rb') as f:
            h = hashlib.sha1(f.read()).hexdigest()
        if skickat.get(nyckel) == h:
            return None
        skickat[nyckel] = h
        w = {'op': 'set', 'collection': samling, 'doc_id': doc_id, 'file_path': os.path.abspath(fil)}
        if nyckel in versioner:
            w['if_version'] = versioner[nyckel]
        return w

    portal = [w for w in (skrivning('innehall/' + i, i, os.path.join(docs_mapp, i + '.json'), rot(utmapp) + 'innehall') for i in ids) if w]
    # mellanresultat: varje resultatfil och bildkartan, inslagna som {"data": …}
    mr_mapp = os.path.join(utmapp, 'mellanresultat')
    os.makedirs(mr_mapp, exist_ok=True)
    filer = [p for p in sorted(os.listdir(os.path.join(arbete, 'resultat'))) if p.endswith('.json')] if os.path.isdir(os.path.join(arbete, 'resultat')) else []
    mk = []
    for namn, kalla in [(f[:-5], os.path.join(arbete, 'resultat', f)) for f in filer] + ([('bilder', karta)] if os.path.exists(karta) else []):
        ut = os.path.join(mr_mapp, namn + '.json')
        _skriv(ut, {'data': _las(kalla)})
        w = skrivning('resultat/' + namn, namn, ut, 'bygg/%s/resultat' % kurs_id)
        if w:
            mk.append(w)
    # Adams val av tentadatum i portalen skrivs till kursens post i Mina kurser, en gång (kort 6.7/05)
    td = ((_las(os.path.join(arbete, 'portalval.json'), {}) or {}).get('tentadatum') or {}).get('datum')
    if td and skickat.get('val/tentadatum') != td:
        skickat['val/tentadatum'] = td
        mk.append({'op': 'update', 'collection': 'kurser', 'doc_id': kurs_id, 'data': {'tentadatum': td}})
    _skriv(os.path.join(utmapp, 'portal-batch.json'), portal)
    _skriv(os.path.join(utmapp, 'minakurser-batch.json'), mk)
    _skriv(skickat_fil, skickat)
    st = _las(os.path.join(docs_mapp, 'status.json'), {}) if ids else {}
    ut = {'fel': len(fel), 'felrader': fel[:5], 'utan_adress': len(kvar), 'portal': len(portal), 'minakurser': len(mk), 'status': st}
    kk = _las(os.path.join(arbete, 'resultat', 'karta-kontroll.json'))
    if kk:  # kartans utfall per kapitel, kort (kort karta-b1x/02)
        ut['karta'] = {k: ('utan karta: ' + (v[1] if len(v) > 1 else '?')) if v[:1] == ['utan karta']
                       else 'ok' + (', %d rättelser' % len(v) if v else '') for k, v in kk.items()}
    kt = _las(os.path.join(arbete, 'resultat', KARNA_KONTROLL))
    if kt:  # Tentakärnans överblick (kort karna-korning/01)
        # räknaren hette operationer före pluggvy 04; gamla mellanresultat läses med den
        ut['karna'] = ('ok: %d metoder, %d av %d tentauppgifter kopplade' % (kt.get('metoder', kt.get('operationer')), kt['kopplade'], kt['tentauppgifter'])
                       + (', %d rättelser' % len(kt['skal']) if kt['skal'] else '')) if kt.get('ok') \
            else 'utan överblick: ' + (kt['skal'][-1] if kt.get('skal') else '?')
    kkk = _las(os.path.join(arbete, 'resultat', KARNA_KAPITEL_KONTROLL))
    if kkk:  # kapitlens innehåll i Tentakärnan (kort karna-korning/02)
        ut['karna_kapitel'] = {k: 'ok: %d av %d metoder' % (len(v['godkanda']), v.get('metoder', v.get('operationer')))
                               + (', %d %s av granskaren' % (v['underkanda'], 'underkänd' if v['underkanda'] == 1 else 'underkända') if v['underkanda'] else '')
                               + (', %d stoppade av kontrollen' % v['stoppade'] if v['stoppade'] else '') for k, v in kkk.items()}
    return ut


def _ren(t):
    """Text ur PDF:en utan styrtecken från klammer och matriser (privata Unicode-tecken)."""
    t = re.sub('[\\ue000-\\uf8ff]', ' ', t or '')
    t = re.sub(r'\n(Svar|Uppgift)\s*$', '', t.strip())
    return re.sub(r'[ \t]+', ' ', t).strip()


# Portalens koppling till byggkörningen (kort portalens-koppling/01). Knapparna "Bygg kapitel N nu" och
# "Hitta videor" i sida/app.js visas bara när portalen har dokumentet installning/bygg (trigger, sida, kurs)
# och tillåtelsen mcp för fire_trigger. Kontrollen skriver bara det som saknas eller är fel, aldrig i
# påfyllningens batch: en skrivning utan version nekas när dokumentet finns, och då nekas hela batchen.
MCP_SERVER, MCP_VERKTYG = 'Claude Code Remote', 'fire_trigger'
# Formen på värdena, som de ser ut i de riktiga portalerna (säkerhetskopian docs/backup/koppling-2026-11-29.json).
# Ett värde av annan form (en platshållare, en halv länk) skrivs aldrig.
KOPPLING_FORM = {'trigger': r'trig_[A-Za-z0-9]+', 'sida': r'https://claude\.ai/(code/)?artifact/[A-Za-z0-9-]+',
                 'kurs': r'[a-z0-9][a-z0-9-]*', 'motor': r'https://claude\.ai/(code/)?artifact/[A-Za-z0-9-]+'}


def koppling_bygg(nu, version, trigger, sida, kurs, motor):
    """Skrivningen av portalens installning/bygg, eller None om dokumentet redan är rätt.
    nu = dokumentets data som det är (None om det saknas). Valt `modell` och okända fält behålls."""
    varden = {'trigger': trigger, 'sida': sida, 'kurs': kurs, 'motor': motor}
    tomma = [k for k, v in varden.items() if not (isinstance(v, str) and v.strip())]
    if tomma:
        raise ValueError('koppling: saknar ' + ', '.join(tomma))
    konstiga = [k for k, v in varden.items() if not re.fullmatch(KOPPLING_FORM[k], v)]
    if konstiga:
        raise ValueError('koppling: konstigt värde för ' + ', '.join('%s (%r)' % (k, varden[k]) for k in konstiga))
    if nu and nu.get('kurs') and nu['kurs'] != kurs:
        # portalen hör till en annan kurs: fel portal eller fel indata. Rör ingenting.
        raise ValueError('koppling: portalen hör till kursen %s, inte %s' % (nu['kurs'], kurs))
    data = dict(nu or {})
    data.update(varden)
    data.setdefault('modell', 'sonnet')
    if nu is not None and data == nu:
        return None
    w = {'op': 'set', 'collection': 'installning', 'doc_id': 'bygg', 'data': data}
    if nu is not None and version is not None:
        w['if_version'] = version
    return w


# Bara ägaren läser och skriver databasen, även om sidan delas (säkerhet 2026-12-22). Utan regler får alla med rollen
# Contributor ändra innehållet och kopplingen till bygget. Körningen skriver som ägaren.
DB_REGLER = [{'path': '', 'read': 'owner', 'write': 'owner'}]


def deklaration_med_mcp(caps):
    """Portalens deklaration med tillåtelsen att anropa fire_trigger och databasens regler, eller None om båda redan
    finns. Regler som någon har satt själv behålls.
    Allt annat i deklarationen behålls, och indata ändras inte."""
    ny = json.loads(json.dumps(caps or {}))
    regler = 'db' in ny and not (ny['db'] or {}).get('rules')
    if regler:
        ny['db'] = dict(ny['db'] or {}, rules=json.loads(json.dumps(DB_REGLER)))
    servrar = ny.setdefault('mcp', {}).setdefault('servers', [])
    s = next((x for x in servrar if x.get('server') == MCP_SERVER), None)
    if s is None:
        servrar.append({'server': MCP_SERVER, 'tools': [MCP_VERKTYG]})
    elif MCP_VERKTYG not in s.setdefault('tools', []):
        s['tools'].append(MCP_VERKTYG)
    elif not regler:
        return None
    for k, v in (caps or {}).items():
        assert k in ('mcp', 'db') or ny[k] == v, 'deklarationen tappade ' + k
    return ny


def koppling(utmapp, nu, trigger, sida, kurs, motor):
    """nu = {"data": <installning/bygg eller null>, "version": <n eller null>, "capabilities": <deklarationen eller
    null om den inte gick att läsa>}. Skriver <utmapp>/koppling-batch.json (alltid, kan vara tom) och
    <utmapp>/deklaration.json (bara när mcp saknas). Ger {"bygg", "deklaration", "batch"}."""
    os.makedirs(utmapp, exist_ok=True)
    dekl_fil = os.path.join(utmapp, 'deklaration.json')
    if os.path.exists(dekl_fil):
        os.remove(dekl_fil)
    try:
        w = koppling_bygg(nu.get('data'), nu.get('version'), trigger, sida, kurs, motor)
    except ValueError as e:
        _skriv(os.path.join(utmapp, 'koppling-batch.json'), [])
        return {'bygg': 'stopp', 'deklaration': 'orord', 'batch': 0, 'fel': str(e)}
    batch = []
    if w:
        fil = os.path.join(utmapp, 'koppling', 'bygg.json')
        os.makedirs(os.path.dirname(fil), exist_ok=True)
        _skriv(fil, w.pop('data'))
        w['file_path'] = os.path.abspath(fil)
        w['collection'] = rot(utmapp) + w['collection']
        batch.append(w)
    _skriv(os.path.join(utmapp, 'koppling-batch.json'), batch)
    caps = nu.get('capabilities')
    if rot(utmapp):
        dekl = 'ok'  # portalen ligger i Mina kurser, som redan har tillåtelserna; dess deklaration rörs aldrig av ett bygge
    elif not (isinstance(caps, dict) and 'db' in caps):
        # en portal har alltid db: utan den är deklarationen inte läst riktigt, och då gissas ingenting
        dekl = 'okand'
    else:
        ny = deklaration_med_mcp(caps)
        dekl = 'ok' if ny is None else 'skrivs'
        if ny is not None:
            _skriv(dekl_fil, ny)
    return {'bygg': 'skrivs' if w else 'ok', 'deklaration': dekl, 'batch': len(batch)}


def _json_arg(s):
    """Ett JSON-argument: direkt, eller @<fil>. Databasens innehåll skickas alltid som fil, så att text ur kursen
    aldrig hamnar i ett skalkommando (docs/forslag/sakerhet-2026-12-22.md, fynd 5)."""
    if s.startswith('@'):
        with open(os.path.expanduser(s[1:]), encoding='utf-8') as f:
            return json.load(f)
    return json.loads(s)


if __name__ == '__main__':
    if sys.argv[1:2] == ['grupper'] and len(sys.argv) in (3, 4, 5):
        # grupper <arbete> [metod] [kapitel som JSON-lista, t.ex. '["1"]'; utelämnat = nästa kapitel]
        # eller {"kapitel": [...]} / {"avsnitt": [...]} (bygge per avsnitt, BESLUT 2026-11-30); "om": true gör om kapitlen
        kap = _json_arg(sys.argv[4]) if len(sys.argv) == 5 else None
        avs, om = None, False
        if isinstance(kap, dict):
            kap, avs, om = kap.get('kapitel'), kap.get('avsnitt'), kap.get('om') is True
        gr = grupper(sys.argv[2], sys.argv[3] if len(sys.argv) >= 4 else 'bild', kapitel=kap, avsnitt=avs, om=om)
        kapitel = json.load(open(gr[0]['fil']))['kapitel'] if gr else (kap or [])
        print(json.dumps({'kapitel': kapitel, 'avsnitt': avs or [], 'grupper': [{k: x[k] for k in ('namn', 'avsnitt', 'fil')} for x in gr]}, ensure_ascii=False))
        sys.exit(0)
    if sys.argv[1:2] == ['indata'] and len(sys.argv) in (3, 4):
        # indata <blocket> [installning/bygg]: "ok", annars vilket fält som har fel form
        fel = indata_fel(_json_arg(sys.argv[2]), _json_arg(sys.argv[3]) if len(sys.argv) == 4 else None)
        print('stopp: ' + fel if fel else 'ok')
        sys.exit(1 if fel else 0)
    if sys.argv[1:2] == ['ko-efter'] and len(sys.argv) in (5, 6):
        # ko-efter <kö som JSON, eller null> <indata som JSON> <ok|fel> [<Mina kursers köposter som JSON>]:
        # kön efter körningen och vad som startas härnäst
        ko, nasta = ko_efter(_json_arg(sys.argv[2]), indata_post(_json_arg(sys.argv[3])), sys.argv[4] == 'ok',
                             fler=_json_arg(sys.argv[5]) if len(sys.argv) == 6 else None, nu=_nu())
        print(json.dumps({'ko': ko, 'starta': nasta, 'ko_portal': ko_portal(ko)}, ensure_ascii=False))
        sys.exit(0)
    if sys.argv[1:2] == ['sparr'] and len(sys.argv) == 6:
        # sparr <status eller null> <kö eller null> <indata> <nu>: null, eller {ko, text} när bygget ska avstå
        print(json.dumps(sparr(_json_arg(sys.argv[2]), _json_arg(sys.argv[3]), _json_arg(sys.argv[4]), sys.argv[5]), ensure_ascii=False))
        sys.exit(0)
    if sys.argv[1:2] == ['start-status'] and len(sys.argv) == 5:
        # start-status <statusdokumentet som JSON, eller null> <indata som JSON> <nu>: fälten till en update, eller null
        print(json.dumps(start_status(_json_arg(sys.argv[2]), _json_arg(sys.argv[3]), sys.argv[4]), ensure_ascii=False))
        sys.exit(0)
    if sys.argv[1:2] == ['ko-start'] and len(sys.argv) == 4:
        # ko-start <kö som JSON, eller null> <indata som JSON>: pagar för ett bygge från Mina kurser (BYGGKORNING steg 2)
        ko, skriv = ko_start(_json_arg(sys.argv[2]), _json_arg(sys.argv[3]), nu=_nu())
        print(json.dumps({'ko': ko, 'skriv': skriv}, ensure_ascii=False))
        sys.exit(0)
    if sys.argv[1:2] == ['fyll'] and len(sys.argv) in (7, 8):
        r = fyll(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5], _json_arg(sys.argv[7]) if len(sys.argv) == 8 else None, kurs_id=sys.argv[6])
        print(json.dumps(r, ensure_ascii=False))
        sys.exit(1 if r['fel'] else 0)
    if sys.argv[1:2] == ['plats'] and len(sys.argv) == 7:
        # plats <ut> <status eller null> <portaler/<kurs> eller null> <kurs> <sida>: {"url", "rot", "portal"}
        print(json.dumps(plats(sys.argv[2], _json_arg(sys.argv[3]), _ligger_har(_json_arg(sys.argv[4])), sys.argv[5], sys.argv[6]), ensure_ascii=False))
        sys.exit(0)
    if sys.argv[1:2] == ['koppling'] and len(sys.argv) == 8:
        r = koppling(sys.argv[2], _las(sys.argv[3], {}) or {}, *sys.argv[4:8])
        print(json.dumps(r, ensure_ascii=False))
        sys.exit(1 if r['bygg'] == 'stopp' else 0)
    if sys.argv[1:2] == ['innehall'] and len(sys.argv) == 5:
        print('\n'.join(innehall(sys.argv[2], sys.argv[3], sys.argv[4])))
        sys.exit(0)
    if not (sys.argv[1:2] == ['forbered'] and len(sys.argv) in (4, 5)) and not (sys.argv[1:2] == ['sammanstall'] and len(sys.argv) == 4):
        sys.exit(__doc__)
    if sys.argv[1] == 'forbered':
        u = forbered(sys.argv[2], sys.argv[3], sys.argv[4] if len(sys.argv) == 5 else None)
        print('Förberett: bok %s, %d uppgiftsgrupper, %d tentor, %d blad' % ('ja' if u['bok'] else 'nej', len(u['uppgiftsgrupper']), len(u['tentor']), len(u['blad'])))
        if u['trasiga']:
            print('Gick inte att läsa: %d filer (namnen i uppdrag.trasiga)' % len(u['trasiga']))
    else:
        fel = sammanstall(sys.argv[2], sys.argv[3])
        print('\n'.join(fel) if fel else 'Kursmappen är giltig.')
        sys.exit(1 if fel else 0)
