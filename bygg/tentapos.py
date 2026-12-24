"""Var tentans uppgifter står, ur PDF:ens textlager (FORBATTRINGAR 9, BESLUT 2026-11-06).

    python3 bygg/tentapos.py <tenta.pdf>      -> {"1": {"sida": 1, "pos": {"y": 0.34, "h": 0.06}}, …}

Maskinskrivna tentor och lösningar har ett textlager med koordinater. Uppgifternas nummer ("1.",
"2)", "Uppgift 3") står först på raden, längst till vänster och i ordning 1, 2, 3 … Ur det räknas
var varje uppgift börjar och slutar, i stället för att AI:n uppskattar det ur bilden.

Är svaret osäkert ges {} och AI:ns uppskattning används som förut:
- filen saknar textlager (inskannad, handskriven eller en bild)
- färre än två uppgifter hittas, eller numreringen börjar inte på 1
En tvåspråkig tenta har två följder 1, 2, 3 …; den på svenska väljs.
"""
import html, json, os, re, sys, unicodedata

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import filer as F  # noqa: E402

ORDET = re.compile(r'^(?:uppgift|problem|question|exercise|fråga|task)\s+(\d{1,2})(?=[\s.):]|$)', re.I)
LOSNING = re.compile(r'^(?:lösning|losning|svar)\s+(?:till\s+)?(?:problem|uppgift|fråga)\s+(\d{1,2})(?=[\s.):]|$)', re.I)
BARA = re.compile(r'^(\d{1,2})[.)](?=\s|$)')
SIDNUMMER = re.compile(r'^(?:\d{1,3}|(?:sida|page)\s+\d+(?:\s*(?:av|of)\s*\d+)?|\d+\s*\(\s*\d+\s*\))$', re.I)
SVENSKA = {'bestäm', 'bestam', 'beräkna', 'berakna', 'lös', 'los', 'visa', 'och', 'att', 'är', 'ar', 'för', 'for',
           'med', 'av', 'som', 'vilka', 'till', 'om', 'en', 'ett', 'den', 'det', 'har', 'ange', 'avgör', 'avgor'}
ENGELSKA = {'determine', 'compute', 'calculate', 'solve', 'show', 'the', 'and', 'of', 'that', 'find', 'is', 'are',
            'for', 'with', 'which', 'to', 'if', 'a', 'an', 'this', 'has', 'give', 'decide', 'let'}


def _rader(pdf):
    """Rader per sida: {x, y, nedre, text} med koordinater som andel av sidan."""
    if not str(pdf).lower().endswith('.pdf'):
        return []
    r = F.kor(['pdftotext', '-q', '-bbox-layout', pdf, '-'])
    if r.returncode != 0:
        return []
    xml = r.stdout.decode('utf-8', 'replace')
    sidor = []
    for sm in re.finditer(r'<page width="([\d.]+)" height="([\d.]+)">(.*?)</page>', xml, re.S):
        w, h = float(sm.group(1)), float(sm.group(2))
        rader = []
        for lm in re.finditer(r'<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="[\d.]+" yMax="([\d.]+)">(.*?)</line>', sm.group(3), re.S):
            t = ' '.join(html.unescape(x) for x in re.findall(r'<word [^>]*>(.*?)</word>', lm.group(4), re.S)).strip()
            t = unicodedata.normalize('NFC', t)  # "ö" kan komma som o + trema
            if t:
                rader.append({'x': float(lm.group(1)) / w, 'y': float(lm.group(2)) / h, 'nedre': float(lm.group(3)) / h, 'text': t})
        rader.sort(key=lambda r: (r['y'], r['x']))
        sidor.append(rader)
    return sidor


def _nummer(text, sort='uppgift'):
    if sort == 'losning':
        m = LOSNING.match(text)
        if m:
            return int(m.group(1))
    m = ORDET.match(text) or BARA.match(text)
    return int(m.group(1)) if m else None


def _ar_losningsrubrik(text):
    return bool(LOSNING.match(text))


def _sprak(text):
    """Positivt = svenska, negativt = engelska."""
    ord_ = re.findall(r'[a-zåäöé]+', text.lower())
    return sum(o in SVENSKA for o in ord_) - sum(o in ENGELSKA for o in ord_) + 2 * len(re.findall(r'[åäö]', text.lower()))


def positioner(pdf, sort='uppgift'):
    """sort = 'uppgift' eller 'losning'. En lösningsfil börjar ofta med en kopia av tentan; då gäller
    följden med rubriker som "Lösning till problem 1", annars den sista följden (LA2 2026-11-07)."""
    sidor = _rader(pdf)
    if not sum(len(r) for r in sidor):
        return {}
    # kandidater: ett nummer först på raden
    kand = [(s, i, r, _nummer(r['text'], sort)) for s, rader in enumerate(sidor) for i, r in enumerate(rader)]
    kand = [k for k in kand if k[3] is not None]
    if not kand:
        return {}
    # uppgiftsnumren står längst till vänster; indragna listor och matrisrader räknas inte
    vanster = min(k[2]['x'] for k in kand)
    kand = [k for k in kand if k[2]['x'] <= vanster + 0.04]
    # följder 1, 2, 3 … i dokumentets ordning; en ny 1:a börjar en ny följd (tvåspråkig tenta)
    foljder = []
    for k in kand:
        if k[3] == 1:
            foljder.append([k])
        elif foljder and k[3] == foljder[-1][-1][3] + 1:
            foljder[-1].append(k)
    foljder = [f for f in foljder if len(f) >= 2]
    if not foljder:
        return {}
    def borjan(k):
        """Uppgiften börjar vid numret, eller lite ovanför om en matris i raden sticker upp där."""
        s, y = k[0], k[2]['y']
        vanster_rader = [r for r in sidor[s] if r['x'] <= vanster + 0.04 and r['y'] < y]

        def egen_rad(r):  # inte på samma rad som text i vänsterkanten (till exempel poängen på förra uppgiftens rad)
            return not any(v['y'] < r['nedre'] and r['y'] < v['nedre'] for v in vanster_rader)
        upp = [r['y'] for r in sidor[s] if y - 0.035 <= r['y'] < y and r['x'] > vanster + 0.04 and egen_rad(r)]
        return min(upp + [y])

    def ovre(k):
        """Markeringens överkant: lite marginal ovanför början, men aldrig upp i raden ovanför."""
        b = borjan(k)
        ovanfor = [r['nedre'] for r in sidor[k[0]] if r['nedre'] <= b + 0.001]
        # portalens ram ritas 2 px utanför markeringen: lämna ett litet glapp till raden ovanför
        return max([max(0.0, b - 0.008)] + [min(n + 0.005, (n + b) / 2) for n in ovanfor])

    alla_start = sorted((k[0], borjan(k), fi) for fi, f in enumerate(foljder) for k in f)

    def ar_sidnummer(s, i):
        """Ensam sista rad långt ner med bara ett sidnummer."""
        r = sidor[s][i]
        return i == len(sidor[s]) - 1 and r['y'] > 0.7 and SIDNUMMER.match(r['text']) and (i == 0 or r['y'] - sidor[s][i - 1]['nedre'] > 0.05)

    def slut(k):
        """Uppgiften slutar där nästa uppgift börjar på samma sida (i någon följd), annars vid sidans sista textrad."""
        s, b = k[0], borjan(k)
        nasta = [(yy, fi) for ss, yy, fi in alla_start if ss == s and yy > b + 1e-6]
        if nasta:
            yy, fi = min(nasta)
            if any(k in f for f in foljder[fi:fi + 1]):
                n = next(x for f in foljder for x in f if x[0] == s and abs(borjan(x) - yy) < 1e-9)
                return ovre(n)  # där nästa uppgifts markering börjar
            # nästa är den andra språkversionen: sluta vid första tydliga glappet, före dess rubrik
            mellan = [r for r in sidor[s] if k[2]['y'] <= r['y'] < yy - 0.008]
            for a, c in zip(mellan, mellan[1:]):
                if c['y'] - a['nedre'] > 0.03:
                    return a['nedre'] + 0.008
            return yy - 0.008
        innehall = [r for i, r in enumerate(sidor[s]) if r['y'] >= k[2]['y'] and not ar_sidnummer(s, i)]
        return max(r['nedre'] for r in innehall) + 0.008

    def text(f):
        return ' '.join(r['text'] for k in f for r in sidor[k[0]] if k[2]['y'] <= r['y'] < slut(k))

    if sort == 'losning' and len(foljder) > 1:
        rubriker = [f for f in foljder if sum(_ar_losningsrubrik(k[2]['text']) for k in f) * 2 >= len(f)]
        basta = rubriker[-1] if rubriker else foljder[-1]
    else:
        basta = max(foljder, key=lambda f: (_sprak(text(f)), -foljder.index(f)))
    ut = {}
    for k in basta:
        y = ovre(k)
        h = max(0.02, min(1.0, slut(k)) - y)
        ut[str(k[3])] = {'sida': k[0] + 1, 'pos': {'y': round(y, 4), 'h': round(h, 4)}}
    return ut


if __name__ == '__main__':
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    print(json.dumps(positioner(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'uppgift'), ensure_ascii=False))
