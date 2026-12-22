"""Kontroll av en kurs i mallens dataformat (docs/DATAFORMAT.md).

Körs:  python3 bygg/validera.py <kursmapp>     (exit 0 = inga fel)
Som modul: validera(mapp) -> lista med feltexter på svenska.

Kontrollerar form och kopplingar: att filerna går att läsa, att id:n är unika, att varje
hänvisning (avsnitt, uppgift, tenta, metod, video, ruta) pekar på något som finns,
att källor finns där de krävs, och att Tentakärnan är granskad. Tentorna granskas inte
(BESLUT 2026-11-07; före: kontrollnivå B krävde granskade tentor också).
Matematiken i Tentakärnans exempel räknas om av grund.py (karna_sympy), inte här.
"""
import json, os, re, sys

KRAVS = ['kurs.json', 'struktur.json', 'uppgifter.json']
VALFRIA = ['tentor.json', 'karna.json', 'karta.json', 'videor.json', 'kurstext.json']


def _las(mapp, namn, fel):
    p = os.path.join(mapp, namn)
    if not os.path.exists(p):
        if namn in KRAVS:
            fel.append('%s saknas' % namn)
        return None
    try:
        with open(p, encoding='utf-8') as f:
            return json.load(f)
    except ValueError as e:
        fel.append('%s går inte att läsa som JSON: %s' % (namn, e))
        return None


GAMMALT_ID = re.compile(r'^K(\d+)$')


def metod_id(x):
    """Metodens id: gamla K<n> (före BESLUT 2026-12-06 "Metodernas id blir M") läst som M<n>. Annat lämnas."""
    m = GAMMALT_ID.match(x) if isinstance(x, str) else None
    return 'M' + m.group(1) if m else x


def _hanvisningar(v, gamla):
    """Hänvisningar i texten till kärnans gamla id ("se K17") som nya (M17); aldrig inuti $…$ (pluggvy 13)."""
    if not gamla:
        return v
    if isinstance(v, str):
        return ''.join(d if i % 2 else re.sub(r'\bK\d+\b', lambda m: metod_id(m.group(0)) if m.group(0) in gamla else m.group(0), d)
                       for i, d in enumerate(re.split(r'(\$[^$]*\$)', v)))
    if isinstance(v, list):
        return [_hanvisningar(x, gamla) for x in v]
    if isinstance(v, dict):
        return {k: _hanvisningar(x, gamla) for k, x in v.items()}
    return v


def karna_metoder(ka):
    """Tentakärnan-data med gamla namnet operationer (före BESLUT 2026-12-06) läst som metoder, också i grupperna,
    och gamla id K<n> läsa som M<n> (pluggvy 13), också i räknereglernas anvands_i. Det enda stället i bygget där
    gamla namn och id läses (spec pluggvy, Namnbytet); allt efter ser bara metoder och M<n>. Finns båda namnen gäller metoder. Annat än en dict lämnas."""
    if not isinstance(ka, dict):
        return ka
    ut = {k: v for k, v in ka.items() if k != 'operationer'}
    if 'metoder' not in ut and 'operationer' in ka:
        ut['metoder'] = ka['operationer']
    if isinstance(ut.get('metoder'), list):
        gamla = {x['id'] for x in ut['metoder'] if isinstance(x, dict) and GAMMALT_ID.match(str(x.get('id')))}
        ut['metoder'] = [dict({k: _hanvisningar(v, gamla) if k != 'id' else v for k, v in x.items()}, id=metod_id(x['id']))
                         if isinstance(x, dict) and 'id' in x else metod_id(x) for x in ut['metoder']]
    if isinstance(ut.get('grupper'), list):
        ut['grupper'] = [karna_metoder(g) for g in ut['grupper']]
    if isinstance(ut.get('regler'), list):   # räknereglernas anvands_i (pluggvy 06) med samma id som metoderna
        ut['regler'] = [dict(r, anvands_i=[metod_id(x) for x in r['anvands_i']])
                        if isinstance(r, dict) and isinstance(r.get('anvands_i'), list) else r for r in ut['regler']]
    return ut


def tentor_metoder(te):
    """tentor.json med tentauppgifternas koppling (metoder, gamla namnet operationer) i gamla id K<n> läst som M<n>."""
    if not isinstance(te, dict) or not isinstance(te.get('tentor'), list):
        return te
    def upp(u):
        if not isinstance(u, dict):
            return u
        ut = {k: v for k, v in u.items() if k != 'operationer'}
        lista = u.get('metoder') if 'metoder' in u else u.get('operationer')
        if isinstance(lista, list):
            ut['metoder'] = [metod_id(x) for x in lista]
        return ut
    return dict(te, tentor=[dict(t, uppgifter=[upp(u) for u in t.get('uppgifter') or []]) if isinstance(t, dict) else t
                            for t in te['tentor']])


def lasa(mapp):
    """Läser alla filer. Returnerar (data, fel)."""
    fel = []
    data = {n[:-5]: _las(mapp, n, fel) for n in KRAVS + VALFRIA}
    data['karna'] = karna_metoder(data['karna'])
    data['tentor'] = tentor_metoder(data['tentor'])
    return data, fel


def _tid(t):
    m = re.match(r'^(\d+):(\d{2})(?::(\d{2}))?$', str(t))
    if not m:
        return None
    a, b, c = m.groups()
    return int(a) * 60 + int(b) if c is None else int(a) * 3600 + int(b) * 60 + int(c)


def _pos(x, var, fel):
    """Position på boksidan: y (överkant) och h (höjd) som andel av sidans höjd."""
    if 'pos' not in x or x['pos'] is None:
        return
    p = x['pos']
    ok = isinstance(p, dict) and isinstance(p.get('y'), (int, float)) and 0 <= p['y'] <= 1 and \
        (p.get('h') is None or (isinstance(p['h'], (int, float)) and 0 < p['h'] <= 1))
    if not ok:
        fel.append('%s: pos ska vara {"y": 0–1, "h": 0–1}' % var)


FIGUR3D = {'plan': ['normal', 'punkt'], 'vektor': ['till'], 'linje': ['punkt', 'riktning'], 'punkt': ['p']}
FIGUR3D_MAX_TAL = 1e6  # större koordinater går inte att rita (och 10**400 går inte ens att göra om till flyttal)


def _figur3d(f, var, fel):
    """3D-figur: objekt av typerna plan, vektor, linje och punkt med koordinater i tre dimensioner."""
    if not isinstance(f, dict) or not isinstance(f.get('objekt'), list) or not f['objekt']:
        fel.append('%s: figur3d ska ha en lista objekt' % var)
        return
    def tre(v):
        # inte bool, NaN eller inf; jämförelsen med en flyttalsgräns går även för mycket stora heltal
        return isinstance(v, list) and len(v) == 3 and all(
            isinstance(x, (int, float)) and not isinstance(x, bool) and abs(x) <= FIGUR3D_MAX_TAL for x in v)
    for i, o in enumerate(f['objekt']):
        typ = o.get('typ') if isinstance(o, dict) else None
        if typ not in FIGUR3D:
            fel.append('%s: figur3d objekt %d har okänd typ %s' % (var, i + 1, typ))
            continue
        for falt in FIGUR3D[typ] + (['fran'] if typ == 'vektor' and 'fran' in o else []):
            if not tre(o.get(falt)):
                fel.append('%s: figur3d objekt %d (%s) behöver %s med tre ändliga tal (beloppet högst %d)' % (var, i + 1, typ, falt, FIGUR3D_MAX_TAL))


def validera(mapp):
    d, fel = lasa(mapp)
    kurs, st, upp = d['kurs'], d['struktur'], d['uppgifter']
    if fel and (kurs is None or st is None or upp is None):
        return fel

    # ---- kurs.json ----
    if not str(kurs.get('namn') or '').strip():
        fel.append('kurs.json: namn saknas')
    if kurs.get('minakurser') is not None and not re.match(r'^https://claude\.ai/(code/)?artifact/[A-Za-z0-9-]+$', str(kurs['minakurser'])):
        fel.append('kurs.json: minakurser ska vara en länk till en artefakt på claude.ai')

    # ---- struktur.json ----
    avsnitt = {}
    for k in st.get('kapitel') or []:
        for a in k.get('avsnitt') or []:
            nr = a.get('nr')
            if nr in avsnitt:
                fel.append('struktur.json: avsnitt %s finns dubbelt' % nr)
            avsnitt[nr] = a
            if not a.get('titel'):
                fel.append('struktur.json: avsnitt %s saknar titel' % nr)
            _pos(a, 'struktur.json: avsnitt %s' % nr, fel)
    rutor = {}
    for r in st.get('rutor') or []:
        namn = '%s %s' % (r.get('typ'), r.get('nr'))
        if namn in rutor:
            fel.append('struktur.json: %s finns dubbelt' % namn)
        rutor[namn] = r
        if r.get('avsnitt') not in avsnitt:
            fel.append('struktur.json: %s hör till avsnitt %s som inte finns' % (namn, r.get('avsnitt')))
        _pos(r, 'struktur.json: %s' % namn, fel)
    sidbilder = {str(k) for k in (st.get('sidbilder') or {})}

    def kalla_ok(k, var):
        """Kontrollerar ett kalla-fält. Returnerar True om det finns och pekar rätt."""
        if not isinstance(k, dict) or not k:
            fel.append('%s saknar källa' % var)
            return False
        if 'ruta' in k and k['ruta'] not in rutor:
            fel.append('%s: källan %s finns inte bland bokens rutor' % (var, k['ruta']))
        if 'tenta' in k and k['tenta'] not in tentor:
            fel.append('%s: källan tenta %s finns inte' % (var, k['tenta']))
        if 'video' in k and k['video'] not in videor:
            fel.append('%s: källan video %s finns inte' % (var, k['video']))
        if not any(x in k for x in ('sida', 'ruta', 'tenta', 'video', 'egen')):
            fel.append('%s saknar källa' % var)
            return False
        return True

    # ---- videor.json ----
    videor = {}
    vtider = {}
    if d['videor']:
        serier = {s.get('id') for s in d['videor'].get('serier') or []}
        for v in d['videor'].get('videor') or []:
            vid = v.get('id')
            videor[vid] = v
            if v.get('serie') not in serier:
                fel.append('videor.json: %s hör till serien %s som inte finns' % (vid, v.get('serie')))
            for a in v.get('avsnitt') or []:
                if a not in avsnitt:
                    fel.append('videor.json: %s pekar på avsnitt %s som inte finns' % (vid, a))
            for n in v.get('nedslag') or []:
                if n.get('avsnitt') and n['avsnitt'] not in avsnitt:
                    fel.append('videor.json: %s nedslag %s pekar på avsnitt %s som inte finns' % (vid, n.get('tid'), n['avsnitt']))
                if _tid(n.get('tid')) is None:
                    fel.append('videor.json: %s har en tid i fel form: %s' % (vid, n.get('tid')))
                elif n.get('verifierad'):
                    vtider.setdefault(vid, set()).add(_tid(n['tid']))

    # ---- tentor.json ----
    tentor = {}
    tentaorig = {}
    provtentor = []
    if d['tentor']:
        for t in d['tentor'].get('tentor') or []:
            tentor[t.get('id')] = {str(u.get('nr')): u for u in t.get('uppgifter') or []}
            tentaorig[t.get('id')] = t.get('original') if isinstance(t.get('original'), dict) else {}
            var = 'tentor.json: %s' % t.get('id')
            if 'inlast' in t and not isinstance(t['inlast'], bool):
                fel.append('%s: inlast ska vara true eller false' % var)
            org = t.get('original')
            if org is not None and not (isinstance(org, dict) and all(isinstance(v, list) and all(isinstance(b, str) for b in v) for v in org.values())):
                fel.append('%s: original ska vara {"uppgift": [bilder], "losning": [bilder]}' % var)
            if t.get('inlast') is False:
                # inte inläst än: originalet visas, uppgifterna kommer när tentan är uppdelad
                if t.get('uppgifter'):
                    fel.append('%s är inte inläst men har uppgifter' % var)
                if not (isinstance(org, dict) and org.get('uppgift')):
                    fel.append('%s är inte inläst och saknar original att visa' % var)
        provtentor = d['tentor'].get('provtentor') or []
        for p in provtentor:
            if p not in tentor:
                fel.append('tentor.json: provtentan %s finns inte bland tentorna' % p)

    # ---- uppgifter.json ----
    for nr, u in (upp or {}).items():
        if u.get('avsnitt') not in avsnitt:
            fel.append('uppgifter.json: uppgift %s hör till avsnitt %s som inte finns' % (nr, u.get('avsnitt')))
        if not isinstance(u.get('kontroll'), dict):
            fel.append('uppgifter.json: uppgift %s saknar kontroll' % nr)
        if 'samling' in u and not (isinstance(u['samling'], str) and u['samling'].strip()):
            fel.append('uppgifter.json: uppgift %s har en samling som inte är en text' % nr)
        if u.get('bild') is not None and not (isinstance(u['bild'], dict) and all(isinstance(v, str) for v in u['bild'].values())):
            fel.append('uppgifter.json: uppgift %s har en bild i fel format' % nr)
        _pos(u, 'uppgifter.json: uppgift %s' % nr, fel)
        if 'inlast' in u and not isinstance(u['inlast'], bool):
            fel.append('uppgifter.json: uppgift %s: inlast ska vara true eller false' % nr)

    # ---- Tentakärnan ----
    metoder = {}
    if d['karna']:
        ka = d['karna']
        for o in ka.get('metoder') or []:
            oid = o.get('id')
            if oid in metoder:
                fel.append('karna.json: metod %s finns dubbelt' % oid)
            metoder[oid] = o
            var = 'karna.json: %s' % oid
            for a in o.get('avsnitt') or []:
                if a not in avsnitt:
                    fel.append('%s pekar på avsnitt %s som inte finns' % (var, a))
            for nr in o.get('ova') or []:
                if nr not in (upp or {}):
                    fel.append('%s: uppgift %s under Öva finns inte' % (var, nr))
            for t in o.get('tentor') or []:
                if str(t.get('nr')) not in tentor.get(t.get('tenta'), {}):
                    fel.append('%s: tentauppgift %s nr %s finns inte' % (var, t.get('tenta'), t.get('nr')))
            for v in o.get('videor') or []:
                if v.get('video') not in videor:
                    fel.append('%s: video %s finns inte' % (var, v.get('video')))
                elif v.get('tid') and _tid(v['tid']) not in vtider.get(v['video'], set()):
                    fel.append('%s: tiden %s i %s är inte ett verifierat nedslag' % (var, v['tid'], v['video']))
            if o.get('figur3d') is not None:
                _figur3d(o['figur3d'], var, fel)
            # Utan steg är metoden bara överblick (BESLUT 2026-11-07): varför kommer med kapitlet.
            if not o.get('steg') and 'varfor' not in o:
                pass
            elif not isinstance(o.get('varfor'), dict) or 'kalla' not in o['varfor']:
                fel.append('%s: varför saknar källa' % var)
            else:
                kalla_ok(o['varfor']['kalla'], var + ' (varför)')
            ex = o.get('exempel')
            if ex:
                kalla_ok(ex.get('kalla'), var + ' (exempel)')
                text = json.dumps(ex, ensure_ascii=False)
                for p in provtentor:
                    if p in text:
                        fel.append('%s: exemplet nämner provtentan %s' % (var, p))
            k = o.get('kontroll') or {}
            if not k.get('granskad'):
                fel.append('%s är inte granskad (Tentakärnan kräver oberoende granskning)' % var)
        i_grupper = [x for g in ka.get('grupper') or [] for x in g.get('metoder') or []]
        for oid in metoder:
            if oid not in i_grupper:
                fel.append('karna.json: %s ligger inte i någon grupp' % oid)
        for oid in i_grupper:
            if oid not in metoder:
                fel.append('karna.json: gruppen pekar på %s som inte finns' % oid)
        for i, r in enumerate(ka.get('regler') or []):
            if 'kalla' not in r:
                fel.append('karna.json: regel %d (%s) saknar källa' % (i + 1, r.get('regel', '')[:30]))
            else:
                kalla_ok(r['kalla'], 'karna.json: regel %d' % (i + 1))
            if 'anvands_i' in r:   # pluggvy 06: valfritt, rensat av bygget
                ai = r['anvands_i']
                if not isinstance(ai, list) or not ai:
                    fel.append('karna.json: regel %d har anvands_i som inte är en lista med metoder' % (i + 1))
                else:
                    for oid in ai:
                        if not isinstance(oid, str) or oid not in metoder:
                            fel.append('karna.json: regel %d används i %s som inte finns' % (i + 1, oid))

    # ---- tentauppgifter: koppling ----
    for tid_, uppg in tentor.items():
        for nr, u in uppg.items():
            var = 'tentor.json: %s uppgift %s' % (tid_, nr)
            for a in u.get('avsnitt') or []:
                if a not in avsnitt:
                    fel.append('%s pekar på avsnitt %s som inte finns' % (var, a))
            for oid in u.get('metoder') or []:   # gamla namnet och id lästa i lasa (pluggvy 04, 13)
                if d['karna'] and oid not in metoder:
                    fel.append('%s pekar på metod %s som inte finns' % (var, oid))
            for falt, lista in (('orig', 'uppgift'), ('losning_orig', 'losning')):
                o = u.get(falt)
                if o is None:
                    continue
                antal = len((tentaorig.get(tid_) or {}).get(lista) or [])
                if not (isinstance(o, dict) and isinstance(o.get('sida'), int) and 1 <= o['sida'] <= antal):
                    fel.append('%s: %s.sida ska vara 1–%d (sidan i originalets %s)' % (var, falt, antal, lista))
                else:
                    _pos(o, '%s: %s' % (var, falt), fel)

    # ---- karta ----
    if d['karta']:
        for nr in (d['karta'].get('avsnitt') or {}):
            if nr not in avsnitt:
                fel.append('karta.json: avsnitt %s finns inte' % nr)
            typ = ((d['karta'].get('avsnitt') or {}).get(nr) or {}).get('typ')
            if typ not in ('ny', 'sam', 'knyt'):
                fel.append('karta.json: avsnitt %s har typen %r (ska vara ny, sam eller knyt)' % (nr, typ))
        for x in d['karta'].get('kopplingar') or []:
            for a in (x.get('fran'), x.get('till')):
                if a not in avsnitt:
                    fel.append('karta.json: koppling %s → %s pekar på avsnitt %s som inte finns' % (x.get('fran'), x.get('till'), a))
            k = x.get('kalla') or {}
            if x.get('sort') == 'boken' and not ('sida' in k or 'ruta' in k):
                fel.append('karta.json: koppling %s → %s är märkt boken men saknar sida eller ruta' % (x.get('fran'), x.get('till')))

    return fel


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('Användning: python3 bygg/validera.py <kursmapp>')
    f = validera(sys.argv[1])
    for x in f:
        print('FEL:', x)
    print('OK' if not f else '%d fel' % len(f))
    sys.exit(1 if f else 0)
