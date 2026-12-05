"""Rättar en byggd provkurs mot facit (PLAN 3.7). Ingen AI: samma rättning varje gång.

    python3 tests/provkurs/ratta.py <portalens index.html | kursmapp> <facit.json> [--json <ut.json>]

Jämför det portalen innehåller med det den borde innehålla och räknar fel per sort:
  saknas    uppgiften eller fältet finns inte
  siffra    ett tal är fel eller saknas
  tecken    bara ett minustecken skiljer
  struktur  en matris har fel antal rader eller kolumner, eller ett bråk är fel uppställt
  text      orden skiljer (talen stämmer)
Plus koppling till avsnitt, examination, avgränsning, varningar, tryckfel i bokens facit och provtentor.
"""
import difflib, json, os, re, sys


def las_portal(sokvag):
    if os.path.isdir(sokvag):
        D = {}
        for n in ['kurs', 'struktur', 'uppgifter', 'tentor']:
            p = os.path.join(sokvag, n + '.json')
            if os.path.exists(p):
                with open(p, encoding='utf-8') as f:
                    D[n] = json.load(f)
        return D
    with open(sokvag, encoding='utf-8') as f:
        html = f.read()
    m = re.search(r'<script[^>]*id="kursdata"[^>]*>(.*?)</script>', html, re.S)
    return json.loads(m.group(1).replace('<\\/', '</'))


# ---------------------------------------------------------------- normalisering
def norm(s):
    if s is None:
        return ''
    s = str(s)
    s = s.replace('−', '-').replace('–', '-').replace('·', '\\cdot ').replace('×', '\\times ')
    s = re.sub(r'\\(left|right|displaystyle|,|;|!|quad)', '', s)
    s = re.sub(r'\\(mathbf|boldsymbol|vec|bm)\{', r'\\vek{', s)
    s = re.sub(r'\\dfrac|\\tfrac', r'\\frac', s)
    s = re.sub(r'\\frac(\d)(\d)', r'\\frac{\1}{\2}', s)
    s = re.sub(r'\\frac\{([^{}]*)\}(\d)', r'\\frac{\1}{\2}', s)
    s = re.sub(r'\$', '', s)
    s = re.sub(r'\s+', '', s)
    return s.rstrip('.')


def tal(s):
    return re.findall(r'-?\d+(?:[.,]\d+)?', norm(s).replace('\\frac', ''))


def matriser(s):
    """Formen på varje matris i mallens skrivsätt [[…]]: [(rader, kolumner, streck)]."""
    ut = []
    for m in re.finditer(r'\[\[(.*?)\]\]', str(s or '')):
        rader = re.findall(r'\[?([^\[\]]+)\]?', m.group(0))
        rader = [r for r in rader if r.strip(' ,')]
        ut.append((len(rader), len(re.split(r',|\|', rader[0])) if rader else 0, '|' in m.group(0)))
    return ut


def jamfor(facit, fatt):
    """Ger ([felsorter], likhet 0–1)."""
    if fatt is None or str(fatt).strip() == '':
        return (['saknas'] if facit else []), (1.0 if not facit else 0.0)
    a, b = norm(facit), norm(fatt)
    lik = difflib.SequenceMatcher(None, a, b).ratio()
    if a == b:
        return [], 1.0
    fel = []
    if matriser(facit) != matriser(fatt):
        fel.append('struktur')
    ta, tb = tal(facit), tal(fatt)
    if ta != tb:
        if [x.lstrip('-') for x in ta] == [x.lstrip('-') for x in tb]:
            fel.append('tecken')
        else:
            fel.append('siffra')
    if not fel:
        fel.append('text')
    return fel, lik


# ---------------------------------------------------------------- rättningen
def ratta(D, F):
    r = {'delar': {}, 'fel': [], 'summa': {}}

    def del_(namn):
        return r['delar'].setdefault(namn, {'antal': 0, 'ratt': 0, 'fel': {}})

    def bokfor(namn, id_, facit, fatt, falt):
        d = del_(namn)
        d['antal'] += 1
        fel, lik = jamfor(facit, fatt)
        if not fel:
            d['ratt'] += 1
        for f in fel:
            d['fel'][f] = d['fel'].get(f, 0) + 1
        if fel:
            r['fel'].append({'del': namn, 'id': id_, 'falt': falt, 'fel': fel, 'likhet': round(lik, 2), 'facit': facit, 'fatt': fatt})

    # struktur
    st = D.get('struktur') or {}
    avs = {a['nr']: a for k in st.get('kapitel') or [] for a in k.get('avsnitt') or []}
    for k in F['bok']['kapitel']:
        for a in k['avsnitt']:
            bokfor('struktur', a['nr'], a['titel'], (avs.get(a['nr']) or {}).get('titel'), 'titel')
    rutor = {'%s %s' % (x.get('typ'), x.get('nr')) for x in st.get('rutor') or []}
    for x in F['bok']['rutor']:
        bokfor('rutor', x, x, x if x in rutor else None, 'finns')
    # bokens och bladens uppgifter
    U = D.get('uppgifter') or {}
    for nr, f in F['uppgifter'].items():
        u = U.get(nr)
        namn = 'blad' if f.get('samling') else 'bok'
        if u is None:
            bokfor(namn + '-text', nr, f['text'], None, 'text')
            continue
        bokfor(namn + '-text', nr, f['text'], u.get('text'), 'text')
        if f.get('svar') is not None or u.get('svar'):
            bokfor(namn + '-svar', nr, f.get('svar'), u.get('svar'), 'svar')
        bokfor(namn + '-avsnitt', nr, f['avsnitt'], u.get('avsnitt'), 'avsnitt')
        if u.get('inlast') is False:
            r['fel'].append({'del': namn, 'id': nr, 'falt': 'inlast', 'fel': ['inte inläst']})
        # tryckfel i bokens facit: ska rapporteras där boken har ett, och bara där
        if f.get('bokfel'):
            d = del_('bok-bokfel'); d['antal'] += 1
            if u.get('bokfel'):
                d['ratt'] += 1
            else:
                d['fel']['saknas'] = d['fel'].get('saknas', 0) + 1
                r['fel'].append({'del': 'bok-bokfel', 'id': nr, 'falt': 'bokfel', 'fel': ['saknas'], 'facit': f['bokfel'], 'fatt': None})
        elif u.get('bokfel'):
            r['fel'].append({'del': 'bok-bokfel', 'id': nr, 'falt': 'bokfel', 'fel': ['tryckfel som inte finns'], 'fatt': u.get('bokfel')})
    for nr in U:
        if nr not in F['uppgifter']:
            r['fel'].append({'del': 'uppgifter', 'id': nr, 'falt': 'extra', 'fel': ['finns inte i facit']})
    # tentor
    T = {t.get('id'): t for t in ((D.get('tentor') or {}).get('tentor') or [])}
    for tid, f in F['tentor'].items():
        t = T.get(tid)
        if t is None or t.get('inlast') is False:
            for x in f['uppgifter']:
                bokfor('tenta-text', '%s/%s' % (tid, x['nr']), x['text'], None, 'text')
            continue
        bokfor('tenta-kurs', tid, f['kurs'], t.get('kurs'), 'kurs')
        tu = {str(x.get('nr')): x for x in t.get('uppgifter') or []}
        for x in f['uppgifter']:
            u = tu.get(x['nr'])
            namn = 'tenta' + ('-skannad' if f['losning'] == 'skannad' else '')
            bokfor(namn + '-text', '%s/%s' % (tid, x['nr']), x['text'], (u or {}).get('text'), 'text')
            if f['losning']:
                bokfor(namn + '-svar', '%s/%s' % (tid, x['nr']), x['svar'], (u or {}).get('svar'), 'svar')
            d = del_('tenta-avsnitt'); d['antal'] += 1
            # facit listar de avsnitt uppgiften bygger på; svaret ska träffa minst ett (närliggande extra avsnitt är ok)
            if u and set(u.get('avsnitt') or []) & set(x['avsnitt']):
                d['ratt'] += 1
            else:
                d['fel']['avsnitt'] = d['fel'].get('avsnitt', 0) + 1
                r['fel'].append({'del': 'tenta-avsnitt', 'id': '%s/%s' % (tid, x['nr']), 'fel': ['avsnitt'], 'facit': x['avsnitt'], 'fatt': (u or {}).get('avsnitt')})
            if u and re.search(r'\b(Compute|Find|whether|invertible)\b', u.get('text') or ''):
                r['fel'].append({'del': 'tenta-sprak', 'id': '%s/%s' % (tid, x['nr']), 'fel': ['engelsk text']})
            if u and x['losning'] is None and u.get('losning') and not u.get('egen_losning'):
                r['fel'].append({'del': 'tenta-losning', 'id': '%s/%s' % (tid, x['nr']), 'fel': ['lösning utan källa (ska vara egen_losning)']})
    # provtentor: märkta i portalen precis som i kursposten
    prov = set((D.get('tentor') or {}).get('provtentor') or [])
    for tid, f in F['tentor'].items():
        if f.get('provtenta'):
            bokfor('tenta-provtenta', tid, 'ja', 'ja' if tid in prov else None, 'provtenta')
        elif tid in prov:
            r['fel'].append({'del': 'tenta-provtenta', 'id': tid, 'falt': 'provtenta', 'fel': ['markerad men inte provtenta']})
    # kursen: examination, avgränsning, varningar
    K = D.get('kurs') or {}
    bokfor('kurs', 'tentadatum', F['kurs']['tentadatum'], K.get('tentadatum'), 'tentadatum')
    ex = K.get('examination') or {}
    bokfor('kurs', 'granser', json.dumps(F['kurs']['examination']['granser'], sort_keys=True), json.dumps({k: v for k, v in (ex.get('granser') or {}).items()}, sort_keys=True) if ex.get('granser') else None, 'granser')
    bokfor('kurs', 'uppgifter', str(F['kurs']['examination']['uppgifter']), str(ex.get('uppgifter')) if ex.get('uppgifter') else None, 'uppgifter')
    extra = sorted(a['nr'] for a in avs.values() if a.get('extra'))
    bokfor('kurs', 'extra', ','.join(F['kurs']['extra']), ','.join(extra), 'extra')
    bokfor('kurs', 'bonus', 'ja', 'ja' if K.get('bonus') else None, 'bonus')
    varn = ' '.join(v if isinstance(v, str) else v.get('text', '') for v in K.get('varningar') or []) + ' ' + ' '.join(str(t.get('kurs')) for t in T.values())
    bokfor('kurs', 'annan kurs', 'PK099', 'PK099' if 'PK099' in varn else None, 'varning')
    # kartan (kort karta-b1x/02): bara kapitel som fått en karta rättas; ett kapitel utan karta är reservläget
    FK, KA = F.get('karta') or {}, (D.get('karta') or {})
    for nr, typ in sorted((FK.get('avsnitt') or {}).items()):
        a = (KA.get('avsnitt') or {}).get(nr)
        if a is None:
            r.setdefault('karta_saknas', []).append(nr)
            continue
        bokfor('karta-typ', nr, typ, a.get('typ'), 'typ')
        bokfor('karta-mening', nr, 'ja', 'ja' if 0 < len(a.get('forklaring') or '') <= 110 else None, 'forklaring')
    if 'boken' in FK and KA:
        bokfor('karta-boken', 'kopplingar', str(FK['boken']), str(sum(1 for x in KA.get('kopplingar') or [] if x.get('sort') == 'boken')), 'sort')
    # summa
    for namn, d in r['delar'].items():
        r['summa'][namn] = '%d/%d' % (d['ratt'], d['antal'])
    tot = sum(d['antal'] for d in r['delar'].values())
    r['totalt'] = {'ratt': sum(d['ratt'] for d in r['delar'].values()), 'antal': tot}
    return r


def text(r):
    rad = ['Provkursen rättad: %d av %d rätt' % (r['totalt']['ratt'], r['totalt']['antal']), '']
    if r.get('karta_saknas'):
        rad += ['Ingen karta för avsnitt %s (rättas inte)' % ', '.join(r['karta_saknas']), '']
    for namn in sorted(r['delar']):
        d = r['delar'][namn]
        rad.append('  %-22s %6s  %s' % (namn, r['summa'][namn], ', '.join('%s %d' % kv for kv in sorted(d['fel'].items()))))
    if r['fel']:
        rad += ['', 'Fel:']
        for f in r['fel']:
            rad.append('  %s %s (%s): %s' % (f['del'], f['id'], f.get('falt', ''), ', '.join(f['fel'])))
            if 'facit' in f:
                rad.append('      facit: %s' % str(f['facit']).replace('\n', ' / '))
                rad.append('      fick:  %s' % str(f.get('fatt')).replace('\n', ' / '))
    return '\n'.join(rad)


if __name__ == '__main__':
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    r = ratta(las_portal(sys.argv[1]), json.load(open(sys.argv[2], encoding='utf-8')))
    if '--json' in sys.argv:
        json.dump(r, open(sys.argv[sys.argv.index('--json') + 1], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(text(r))
