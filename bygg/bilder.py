"""Kursmappens bilder och portalens fillager.

Bilderna (sidbilder, tentornas original, uppgifternas bilder) ligger först som filer i kursmappen.
Byggkörningen laddar upp dem till portalens fillager och skriver om sökvägarna till fillagrets
adresser (/_blob/<id>). En karta {sökväg i kursmappen: adress} sparas mellan omgångarna, så att
inget laddas upp två gånger.

    python3 bygg/bilder.py lista <kursmapp> <karta.json>     bilder kvar att ladda upp (fulla sökvägar)
    python3 bygg/bilder.py skriv_om <kursmapp> <karta.json>  sökvägar -> adresser i kursmappens filer
"""
import json, os, sys


def _las(p, standard=None):
    if not os.path.exists(p):
        return standard
    with open(p, encoding='utf-8') as f:
        return json.load(f)


def _skriv(p, d):
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(d, f, ensure_ascii=False, indent=1)


def _lokal(p):
    """En sökväg inne i kursmappen: aldrig absolut, en länk eller på väg ut ur mappen."""
    return isinstance(p, str) and p and not p.startswith('/') and '://' not in p and '..' not in p.replace('\\', '/').split('/')


def _besok(km, gor):
    """Går igenom alla bildfält; gor(värde) ger nytt värde. Ger {fil: data} för filer som ändrats."""
    andrat = {}
    st = _las(os.path.join(km, 'struktur.json'))
    if st:
        sb = st.get('sidbilder') or {}
        for n in sorted(sb, key=lambda x: int(x) if str(x).isdigit() else 0):
            sb[n] = gor(sb[n])
        andrat['struktur.json'] = st
    up = _las(os.path.join(km, 'uppgifter.json'))
    if up:
        for nr in up:
            b = up[nr].get('bild')
            if isinstance(b, dict):
                for k in b:
                    b[k] = gor(b[k])
        andrat['uppgifter.json'] = up
    te = _las(os.path.join(km, 'tentor.json'))
    if te:
        for t in te.get('tentor') or []:
            for k, lista in (t.get('original') or {}).items():
                t['original'][k] = [gor(p) for p in lista]
            for u in t.get('uppgifter') or []:
                b = u.get('bild')
                if isinstance(b, dict):
                    for k in b:
                        b[k] = gor(b[k])
        andrat['tentor.json'] = te
    return andrat


def lokala(km):
    """Bildsökvägar i kursmappen som ännu inte pekar på fillagret, i fast ordning, utan dubbletter."""
    ut = []
    def gor(p):
        if _lokal(p) and p not in ut:
            ut.append(p)
        return p
    _besok(km, gor)
    return ut


def att_ladda_upp(km, karta):
    return [p for p in lokala(km) if p not in karta]


def skriv_om(km, karta):
    andrat = _besok(km, lambda p: karta.get(p, p) if _lokal(p) else p)
    for namn, d in andrat.items():
        _skriv(os.path.join(km, namn), d)


if __name__ == '__main__':
    if len(sys.argv) != 4 or sys.argv[1] not in ('lista', 'skriv_om'):
        sys.exit(__doc__)
    km, karta = sys.argv[2], _las(sys.argv[3], {}) or {}
    if sys.argv[1] == 'lista':
        print('\n'.join(os.path.join(os.path.abspath(km), p) for p in att_ladda_upp(km, karta)))
    else:
        skriv_om(km, karta)
        kvar = lokala(km)
        print('Omskrivet. %d bilder saknar adress.' % len(kvar))
        sys.exit(1 if kvar else 0)
