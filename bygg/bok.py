"""Läser en kursbok (PDF) till ett utkast: kapitel, avsnitt, rutor, uppgifter med facit, text och sidbilder.

Allt här är vanlig kod utan AI. Byggkörningen tar utkastet, låter AI rätta och fylla i det som
koden inte klarar (uppgifternas text som LaTeX, en bok utan innehållsförteckning) och skriver
sedan dataformatets filer (docs/DATAFORMAT.md).

    python3 bygg/bok.py <bok.pdf> <utkast.json> [--bilder <mapp>]

Antaganden, med reserv: innehållsförteckningen i PDF:en (bokmärken) ger kapitel och avsnitt;
rutor står på egen rad som "Sats 2.3: Namn"; uppgifter står som "2.13)" under rubriker
"Avsnitt 2.1" i ett avsnitt "Uppgifter" eller "Övningar"; facit i ett kapitel "Lösningar",
"Facit" eller "Svar". Det som inte hittas lämnas tomt, och utkastet säger vad som saknas.
"""
import json, os, re, sys

import pypdf

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import filer as F  # noqa: E402

RUTTYPER = ['Definition', 'Sats', 'Lemma', 'Följdsats', 'Korollarium', 'Proposition', 'Metod', 'Exempel', 'Anmärkning']
RUTA_RE = re.compile(r'^(%s)\s+(\d+(?:\.\d+)+)\s*(?::\s*(.+))?$' % '|'.join(RUTTYPER))
UPPG_RE = re.compile(r'^(\d+\.\d+)\)\s*(.*)$')
AVSNITT_RE = re.compile(r'^Avsnitt\s+(\d+\.\d+)\b')
OVNING_TITLAR = re.compile(r'^(uppgifter|övningar|övningsuppgifter|problem)\b', re.I)
FACIT_TITLAR = re.compile(r'^(lösningar|facit|svar)\b', re.I)
SLUT_TITLAR = re.compile(r'^(register|index|sakregister|litteratur|referenser)\b', re.I)
# T1-typsnitt utan teckentabell ger ligaturerna som styrtecken
LIGATURER = str.maketrans({'\x1b': 'ff', '\x1c': 'fi', '\x1d': 'fl', '\x1e': 'ffi', '\x1f': 'ffl', '\ufb00': 'ff', '\ufb01': 'fi', '\ufb02': 'fl', '\ufb03': 'ffi', '\ufb04': 'ffl'})
NUMMER_RE = re.compile(r'^(\d+(?:\.\d+)*)\s+(.*)$')


def _sidnummer(reader, extra=None):
    """Tryckt sidnummer per PDF-sida (sidetiketter om de är siffror, annars sidans ordning).
    extra: {"sidnummer": […]} lästa före en delning (uppstart/pdfstruktur.js) gäller före PDF:ens egna."""
    if extra and len(extra.get('sidnummer') or []) == len(reader.pages):
        return [int(x) for x in extra['sidnummer']]
    try:
        etiketter = reader.page_labels
    except Exception:
        etiketter = []
    ut = []
    for i in range(len(reader.pages)):
        e = etiketter[i] if i < len(etiketter) else ''
        ut.append(int(e) if str(e).isdigit() else i + 1)
    return ut


def _bokmarken(reader, extra=None):
    """Platt lista [(nivå, titel, pdf-index)] ur PDF:ens bokmärken, eller ur extra["bokmarken"]
    när boken delats (delarna har inga bokmärken)."""
    if extra and extra.get('bokmarken'):
        return [(int(n), str(t).strip(), int(i)) for n, t, i in extra['bokmarken'] if 0 <= int(i) < len(reader.pages)]
    ut = []

    def gå(lista, niva):
        for x in lista:
            if isinstance(x, list):
                gå(x, niva + 1)
            else:
                try:
                    ut.append((niva, str(x.title).strip(), reader.get_destination_page_number(x)))
                except Exception:
                    pass
    try:
        gå(reader.outline, 0)
    except Exception:
        return []
    return ut


def _toppar(reader):
    """Var på sidan varje bokmärke pekar ({(titel, pdf-index): överkant som andel av sidans höjd}), ur målens
    /XYZ-överkant (kort karta-b1x/03). Mål utan överkant saknas i listan."""
    ut = {}

    def gå(lista):
        for x in lista:
            if isinstance(x, list):
                gå(x)
                continue
            try:
                idx, top = reader.get_destination_page_number(x), x.get('/Top')
                if top is None:
                    continue
                box = reader.pages[idx].mediabox
                ut[(str(x.title).strip(), idx)] = round(min(1.0, max(0.0, 1 - (float(top) - float(box.bottom)) / float(box.height))), 4)
            except Exception:
                pass
    try:
        gå(reader.outline)
    except Exception:
        return {}
    return ut


def struktur(reader, extra=None):
    """Kapitel med avsnitt och sidintervall, var uppgifterna står per kapitel och var facit står."""
    sn = _sidnummer(reader, extra)
    antal = len(reader.pages)
    bm = [b for b in _bokmarken(reader, extra) if b[0] <= 1]
    # en delad bok: positionerna lästes före delningen (uppstart/pdfstruktur.js), annars ur PDF:en; saknas = reservläget
    if extra and extra.get('bokmarken'):
        toppar = {(str(t).strip(), int(i)): float(v) for t, i, v in (extra.get('toppar') or [])}
    else:
        toppar = _toppar(reader)
    kapitel, ovning, facit = [], {}, None
    for j, (niva, titel, idx) in enumerate(bm):
        nasta = next((b[2] for b in bm[j + 1:] if b[0] <= niva), antal)
        slut = max(idx, nasta - 1)
        if niva == 0:
            if FACIT_TITLAR.match(re.sub(r'^\d+\s+', '', titel)):
                facit = (idx, slut)
                continue
            if SLUT_TITLAR.match(titel):
                continue
            m = NUMMER_RE.match(titel)
            nr = m.group(1) if m else str(len(kapitel) + 1)
            kapitel.append({'nr': nr, 'titel': m.group(2) if m else titel, 'pdf': [idx, slut], 'avsnitt': []})
        elif kapitel:
            k = kapitel[-1]
            if OVNING_TITLAR.match(titel):
                ovning[k['nr']] = (idx, slut)
                continue
            m = NUMMER_RE.match(titel)
            nr = m.group(1) if m else '%s.%d' % (k['nr'], len(k['avsnitt']) + 1)
            k['avsnitt'].append({'nr': nr, 'titel': m.group(2) if m else titel, 'pdf': [idx, slut], 'topp': toppar.get((titel, idx))})
    # avsnittet slutar där kapitlets uppgifter börjar
    for k in kapitel:
        if k['nr'] in ovning and k['avsnitt']:
            sista = k['avsnitt'][-1]
            sista['pdf'][1] = min(sista['pdf'][1], max(sista['pdf'][0], ovning[k['nr']][0] - 1))
        for a in k['avsnitt']:
            a['sidor'] = [sn[a['pdf'][0]], sn[a['pdf'][1]]]
        k['sidor'] = [sn[k['pdf'][0]], sn[k['pdf'][1]]]
    return {'kapitel': kapitel, 'ovning': ovning, 'facit': facit, 'sidnummer': sn}


def _rader_alla(pdf):
    """Textrader per sida med överkant som andel av sidans höjd, ur pdftotext -bbox-layout
    (klarar ligaturer som "fi", vilket pdfplumber inte gör med alla typsnitt)."""
    import html
    xml = F.kor(['pdftotext', '-bbox-layout', pdf, '-'], check=True).stdout.decode('utf-8', 'replace')
    sidor = []
    for sm in re.finditer(r'<page width="([\d.]+)" height="([\d.]+)">(.*?)</page>', xml, re.S):
        h = float(sm.group(2))
        rader = []
        for lm in re.finditer(r'<line xMin="[\d.]+" yMin="([\d.]+)" xMax="[\d.]+" yMax="([\d.]+)">(.*?)</line>', sm.group(3), re.S):
            ord_ = [html.unescape(w).translate(LIGATURER) for w in re.findall(r'<word [^>]*>(.*?)</word>', lm.group(3), re.S)]
            t = ' '.join(ord_).strip()
            if t:
                rader.append({'text': t, 'y': round(float(lm.group(1)) / h, 4), 'nedre': round(float(lm.group(2)) / h, 4)})
        rader.sort(key=lambda r: r['y'])
        sidor.append(rader)
    return sidor


def _avsnitt_for(st, idx, y=None):
    """Avsnittet som rad y på sidan idx hör till (kort karta-b1x/03). Med y och avsnittens topp (var på första sidan
    de börjar): det sista avsnittet som börjat ovanför y; ovanför alla hör raden till avsnittet före i samma kapitel,
    om det slutar på sidan innan. Utan y, eller utan topp på sidan (reservläget): det första avsnittet, som förut."""
    for k in st['kapitel']:
        av = k['avsnitt']
        kand = [j for j, a in enumerate(av) if a['pdf'][0] <= idx <= a['pdf'][1]]
        if not kand:
            continue
        if y is None or all(av[j]['topp'] is None for j in kand):
            return av[kand[0]]['nr']
        # påbörjat: började på en tidigare sida, saknar topp, eller började ovanför raden
        borjat = [j for j in kand if av[j]['pdf'][0] < idx or av[j]['topp'] is None or av[j]['topp'] <= y]
        if borjat:
            return av[borjat[-1]]['nr']
        # ovanför första avsnittets början: avsnittet före, om det slutar på sidan innan (aldrig förra kapitlet)
        j = kand[0]
        return av[j - 1]['nr'] if j and av[j - 1]['pdf'][1] == idx - 1 else av[j]['nr']
    return None


def _numrerade(rader_per_sida, sidor, sn):
    """Uppgifter eller facit: "2.13)" under "Avsnitt 2.1"-rubriker. Ger {nr: {avsnitt, sida, pos, text}}."""
    ut, avsnitt, senaste = {}, None, None
    for idx in sidor:
        rader = rader_per_sida[idx]
        for i, r in enumerate(rader):
            m = AVSNITT_RE.match(r['text'])
            if m:
                avsnitt = m.group(1)
                senaste = None
                continue
            m = UPPG_RE.match(r['text'])
            if m:
                nr = m.group(1)
                senaste = {'avsnitt': avsnitt, 'sida': sn[idx], 'pdf': idx, 'pos': {'y': max(0.0, round(r['y'] - 0.01, 4)), 'h': None}, 'text': m.group(2)}
                ut[nr] = senaste
                continue
            if senaste is not None and senaste['pdf'] == idx:
                senaste['text'] += '\n' + r['text']
    # höjden: fram till nästa på samma sida, annars till sidans slut. Den sista på en sida kan
    # fortsätta på nästa sida (LA2 2026-11-06: 1.4 och 1.10 kapades vid en tredjedel av sidan).
    lista = sorted(ut.values(), key=lambda x: (x['pdf'], x['pos']['y']))
    for i, x in enumerate(lista):
        nasta = lista[i + 1] if i + 1 < len(lista) and lista[i + 1]['pdf'] == x['pdf'] else None
        if nasta:
            slut = nasta['pos']['y']
        else:  # till sidans sista textrad (sidnumret längst ner räknas inte)
            efter = [r['nedre'] for r in rader_per_sida[x['pdf']] if r['y'] >= x['pos']['y'] and r['y'] < 0.93]
            slut = min(0.95, (max(efter) if efter else 0.95) + 0.01)
        x['pos']['h'] = round(max(0.03, slut - x['pos']['y']), 4)
        x['fortsatter'] = None
        if not nasta and x['pdf'] + 1 in sidor and rader_per_sida[x['pdf'] + 1]:
            nr = rader_per_sida[x['pdf'] + 1]
            if not (UPPG_RE.match(nr[0]['text']) or AVSNITT_RE.match(nr[0]['text'])):
                ny = [r['y'] for r in nr if UPPG_RE.match(r['text']) or AVSNITT_RE.match(r['text'])]
                x['fortsatter'] = round(max(0.03, (min(ny) if ny else 0.96) - 0.01), 4)
    for x in ut.values():
        del x['pdf']
    return ut


def las_bok(pdf, extra=None):
    reader = pypdf.PdfReader(pdf)
    st = struktur(reader, extra)
    sn = st['sidnummer']
    rader = _rader_alla(pdf)
    ovningssidor = sorted({i for a, b in st['ovning'].values() for i in range(a, b + 1)})
    facitsidor = list(range(st['facit'][0], st['facit'][1] + 1)) if st['facit'] else []
    # var uppgifter och facit börjar på varje sida (en sida kan börja med avsnittets text)
    utanfor = {i: 0.0 for i in facitsidor}
    for start, slut in st['ovning'].values():
        for i in range(start, slut + 1):
            utanfor[i] = 0.0
        rubrik = next((r['y'] for r in rader[start] if OVNING_TITLAR.match(r['text'])), 0.0)
        utanfor[start] = rubrik
    # rutor: på egen rad, utanför uppgifter och facit
    rutor = []
    for idx, rr in enumerate(rader):
        for r in rr:
            if idx in utanfor and r['y'] >= utanfor[idx]:
                continue
            m = RUTA_RE.match(r['text'])
            if m:
                rutor.append({'typ': m.group(1), 'nr': m.group(2), 'namn': (m.group(3) or '').strip() or None, 'sida': sn[idx], 'avsnitt': _avsnitt_for(st, idx, r['y']), 'pos': {'y': max(0.0, round(r['y'] - 0.01, 4)), 'h': 0.12}})
    sedda, unika = set(), []
    for r in rutor:  # samma ruta nämnd i löptext på en senare rad räknas inte
        n = (r['typ'], r['nr'])
        if n not in sedda:
            sedda.add(n)
            unika.append(r)
    uppg = _numrerade(rader, ovningssidor, sn)
    facit = _numrerade(rader, facitsidor, sn)
    for nr, u in uppg.items():
        f = facit.get(nr)
        u['facit'] = {'sida': f['sida'], 'pos': f['pos'], 'text': f['text'], 'fortsatter': f.get('fortsatter')} if f else None
    # bokens text per avsnitt med [s. N], för chatten
    text = {}
    for k in st['kapitel']:
        for a in k['avsnitt']:
            delar = []
            # till och med sidan efter: där kan avsnittets slut stå ovanför nästa avsnitts början (raderna filtreras på avsnitt)
            for idx in range(a['pdf'][0], min(a['pdf'][1] + 2, len(rader))):
                rr = [r['text'] for r in rader[idx] if not (idx in utanfor and r['y'] >= utanfor[idx]) and _avsnitt_for(st, idx, r['y']) == a['nr']]
                if rr or idx <= a['pdf'][1]:
                    delar.append('[s. %d] ' % sn[idx] + '\n'.join(rr))
            text[a['nr']] = '\n'.join(delar)
    saknas = []
    if not st['kapitel']:
        saknas.append('innehållsförteckning (bokmärken) saknas: kapitel och avsnitt måste tas fram på annat sätt')
    if not st['ovning']:
        saknas.append('inga avsnitt "Uppgifter" eller "Övningar" i innehållsförteckningen')
    if not st['facit']:
        saknas.append('inget kapitel med lösningar eller facit')
    for k in st['kapitel']:
        k.pop('pdf', None)
        for a in k['avsnitt']:
            a.pop('pdf', None)
            topp = a.pop('topp', None)
            if topp is not None:  # var på första sidan avsnittet börjar, för bokvisningen (kort karta-b1x/04)
                a['pos'] = {'y': topp}
    return {'sidor': len(sn), 'sidnummer': sn, 'kapitel': st['kapitel'], 'rutor': unika, 'uppgifter': uppg, 'kurstext': text,
            'ovningssidor': [sn[i] for i in ovningssidor], 'facitsidor': [sn[i] for i in facitsidor], 'saknas': saknas}


def sidled(bilder, marginal=0.04):
    """Gemensam beskärning i sidled för sidorna: (vänster, höger) i bildpunkter. Innehållet på alla
    sidor ryms, med lite luft. Bara i sidled, så att höjden och därmed pos (y, h) är oförändrade."""
    from PIL import ImageOps
    v, h, b = None, None, bilder[0].width if bilder else 0
    for im in bilder:
        bb = ImageOps.invert(im.convert('L')).point(lambda x: 255 if x > 24 else 0).getbbox()
        if bb:
            v = bb[0] if v is None else min(v, bb[0])
            h = bb[2] if h is None else max(h, bb[2])
    if v is None:
        return 0, b
    luft = int(marginal * b)
    return max(0, v - luft), min(b, h + luft)


def rendera(pdf, utmapp, dpi=200, kvalitet=78, forsta=None, sista=None, extra=None):
    """Sidbilder som WebP: <utmapp>/sida-001.webp … Ger {tryckt sidnummer: filnamn}.
    200 dpi och vita marginaler borttagna i sidled (lika för alla sidor), så att boken är skarp och
    stor även i den smala uppgiftsvyn (Adam 2026-11-06; LA1 körde 220 dpi beskuret)."""
    from PIL import Image
    os.makedirs(utmapp, exist_ok=True)
    reader = pypdf.PdfReader(pdf)
    sn = _sidnummer(reader, extra)
    tmp = os.path.join(utmapp, '_png')
    os.makedirs(tmp, exist_ok=True)
    arg = ['pdftoppm', '-r', str(F.dpi_ryms(pdf, dpi)), '-png']
    if forsta:
        arg += ['-f', str(forsta)]
    if sista:
        arg += ['-l', str(sista)]
    F.kor(arg + [pdf, os.path.join(tmp, 's')], 3600, check=True)
    filer = sorted((int(m.group(1)) - 1, f) for f in os.listdir(tmp) for m in [re.match(r's-0*(\d+)\.png$', f)] if m)
    # beskärningen räknas på en nedskalad kopia av varje sida, så att alla 250 sidor inte behöver ligga i minnet
    sma = []
    for _, f in filer:
        im = Image.open(os.path.join(tmp, f))
        sma.append(im.convert('L').resize((max(1, im.width // 4), max(1, im.height // 4))))
    v, h = sidled(sma)
    v, h = v * 4, h * 4
    ut = {}
    for idx, f in filer:
        namn = 'sida-%03d.webp' % sn[idx]
        im = Image.open(os.path.join(tmp, f)).convert('RGB')
        im.crop((v, 0, min(im.width, h), im.height)).save(os.path.join(utmapp, namn), 'WEBP', quality=kvalitet)
        os.remove(os.path.join(tmp, f))
        ut[str(sn[idx])] = namn
    os.rmdir(tmp)
    return ut


if __name__ == '__main__':
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    u = las_bok(sys.argv[1])
    with open(sys.argv[2], 'w', encoding='utf-8') as f:
        json.dump(u, f, ensure_ascii=False, indent=1)
    print('%d sidor, %d kapitel, %d avsnitt, %d rutor, %d uppgifter (%d med facit)' % (
        u['sidor'], len(u['kapitel']), sum(len(k['avsnitt']) for k in u['kapitel']), len(u['rutor']),
        len(u['uppgifter']), sum(1 for x in u['uppgifter'].values() if x['facit'])))
    for s in u['saknas']:
        print('Saknas:', s)
    if '--bilder' in sys.argv:
        b = rendera(sys.argv[1], sys.argv[sys.argv.index('--bilder') + 1])
        print('%d sidbilder' % len(b))


def utklipp(pdf, sida_index, y, h, utfil, dpi=150, marginal=0.012, fortsattning=None):
    """En bit av en sida som PNG (för att låta AI läsa en enskild uppgift eller ett facit).
    fortsattning = hur långt ner på nästa sida uppgiften fortsätter (andel av sidan); den biten
    läggs under, så att en uppgift som går över sidbrytningen blir hel."""
    from PIL import Image
    os.makedirs(os.path.dirname(utfil) or '.', exist_ok=True)
    upplosning = F.dpi_ryms(pdf, dpi)

    def sida(i):
        tmp = utfil + '.tmp%d' % i
        F.kor(['pdftoppm', '-r', str(upplosning), '-png', '-singlefile', '-f', str(i + 1), '-l', str(i + 1), pdf, tmp], check=True)
        im = Image.open(tmp + '.png'); im.load()
        os.remove(tmp + '.png')
        return im
    im = sida(sida_index)
    H = im.height
    topp, botten = max(0, int((y - marginal) * H)), min(H, int((y + h + marginal) * H))
    del_ = [im.crop((0, topp, im.width, max(topp + 10, botten)))]
    if fortsattning:
        n = sida(sida_index + 1)
        del_.append(n.crop((0, 0, n.width, max(10, min(n.height, int((fortsattning + marginal) * n.height))))))
    ut = Image.new('RGB', (max(d.width for d in del_), sum(d.height for d in del_)), 'white')
    yy = 0
    for d in del_:
        ut.paste(d, (0, yy)); yy += d.height
    ut.save(utfil)
    return utfil
