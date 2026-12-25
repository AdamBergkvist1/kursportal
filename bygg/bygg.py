"""Bygger kursportalen ur en kursmapp i mallens dataformat.

Körs:  python3 bygg/bygg.py <kursmapp> <utmapp>
Resultat: <utmapp>/index.html (en sida, publiceras som artefakt) och, om kursens sidbilder
pekar på lokala filer, en kopia av dem under <utmapp>/ med samma relativa sökväg.

Kursen kontrolleras först med validera.py. Finns fel byggs inget.
"""
import base64, json, os, re, shutil, subprocess, sys

HAR = os.path.dirname(os.path.abspath(__file__))
ROT = os.path.dirname(HAR)
SIDA = os.path.join(ROT, 'sida')
sys.path.insert(0, HAR)
import validera  # noqa: E402

FILER = ['kurs', 'struktur', 'uppgifter', 'tentor', 'karna', 'karta', 'videor', 'kurstext']


def _las(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


def katex_css():
    """KaTeX-css med typsnitten inbakade (bara woff2), så att sidan inte behöver egna filer."""
    mapp = os.path.join(SIDA, 'vendor', 'katex')
    css = _las(os.path.join(mapp, 'katex.min.css'))

    def src(m):
        delar = re.findall(r'url\(fonts/([^)]+\.woff2)\) format\("woff2"\)', m.group(0))
        if not delar:
            return m.group(0)
        with open(os.path.join(mapp, 'fonts', delar[0]), 'rb') as f:
            b64 = base64.b64encode(f.read()).decode('ascii')
        return 'src:url(data:font/woff2;base64,%s) format("woff2")' % b64
    return re.sub(r'src:[^;}]+', src, css)


# Google Fonts latinska urval; andra tecken visas med systemets typsnitt
LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
TYPSNITT = [('Source Serif 4', '500 600', 'source-serif-4.woff2'), ('Public Sans', '400 700', 'public-sans.woff2'),
            ('IBM Plex Mono', '500', 'ibm-plex-mono-500.woff2')]


def typsnitt_css():
    """Sidornas typsnitt inbakade, så att inget hämtas från Google när någon öppnar sidan (säkerhetsrapporten, L1)."""
    ut = []
    for namn, vikt, fil in TYPSNITT:
        with open(os.path.join(SIDA, 'vendor', 'typsnitt', fil), 'rb') as f:
            b64 = base64.b64encode(f.read()).decode('ascii')
        ut.append('@font-face{font-family:"%s";font-style:normal;font-weight:%s;font-display:swap;'
                  'src:url(data:font/woff2;base64,%s) format("woff2");unicode-range:%s}' % (namn, vikt, b64, LATIN))
    return ''.join(ut)


def skript(text):
    """Text som ska ligga i ett <script>: får aldrig innehålla </script."""
    return text.replace('</script', '<\\/script').replace('<!--', '<\\!--')


def version():
    """Kodens version, som står i en felrapport: motorns manifest i en byggkörning, annars senaste commit som rörde sidorna."""
    v = ''
    try:
        with open(os.path.join(ROT, 'manifest.json'), encoding='utf-8') as f:
            v = json.load(f).get('version')
    except (OSError, ValueError, AttributeError):
        try:
            v = subprocess.run(['git', '-C', ROT, 'log', '-1', '--format=%h', '--', 'sida', 'uppstart'], capture_output=True, text=True, check=True).stdout.strip()
        except (OSError, subprocess.CalledProcessError):
            pass
    return v if isinstance(v, str) and re.fullmatch(r'[0-9A-Za-zåäö._-]{1,40}', v) else 'okänd'


def rapport_js():
    """"Fel eller förslag?" (sida/rapport.js) med versionen ifylld. Samma i portalen och Mina kurser."""
    return skript(_las(os.path.join(SIDA, 'rapport.js')).replace('@VERSION@', version()))


def sida_html(titel, data):
    """Kurssidan. data = kursens data som JSON-text; 'null' ger sidan som visas inuti Mina kurser (kurs.html)."""
    ersatt = {
        '{{TITEL}}': titel.replace('<', ''),
        '{{TYPSNITT_CSS}}': typsnitt_css(),
        '{{KATEX_CSS}}': katex_css(),
        '{{DATA}}': data.replace('<', '\\u003c'),
        '{{KATEX_JS}}': skript(_las(os.path.join(SIDA, 'vendor', 'katex', 'katex.min.js'))),
        '{{MATTE_JS}}': skript(_las(os.path.join(SIDA, 'matte.js'))),
        '{{FIGUR3D_JS}}': skript(_las(os.path.join(SIDA, 'figur3d.js'))),
        '{{RAPPORT_JS}}': rapport_js(),
        '{{LOGIK_JS}}': skript(_las(os.path.join(SIDA, 'logik.js'))),
        '{{APP_JS}}': skript(_las(os.path.join(SIDA, 'app.js'))),
    }
    return re.sub(r'\{\{(TITEL|TYPSNITT_CSS|KATEX_CSS|DATA|KATEX_JS|MATTE_JS|FIGUR3D_JS|RAPPORT_JS|LOGIK_JS|APP_JS)\}\}', lambda m: ersatt[m.group(0)], _las(os.path.join(SIDA, 'mall.html')))


def bygg(kursmapp, utmapp):
    """Ger <utmapp>/index.html (fristående sida, för kontrollen och äldre portaler) och <utmapp>/kurs.json (samma data,
    som laddas upp till Mina kursers fillager när kursen ligger där, BESLUT 2026-12-23)."""
    fel = validera.validera(kursmapp)
    if fel:
        raise SystemExit('Kursen har fel, inget byggt:\n' + '\n'.join('  ' + x for x in fel))
    data, _ = validera.lasa(kursmapp)
    D = {k: data[k] for k in FILER if data.get(k) is not None}
    os.makedirs(utmapp, exist_ok=True)
    # lokala bilder (bokens sidor, tentornas och lektionernas uppgifter och lösningar) kopieras med;
    # uppladdade (/_blob/…) och https lämnas som de är
    bilder = list(((D['struktur'].get('sidbilder')) or {}).values())
    for t in ((D.get('tentor') or {}).get('tentor') or []):
        for lista in (t.get('original') or {}).values():
            bilder += [b for b in lista if b]
        for u in t.get('uppgifter') or []:
            bilder += [b for b in ((u.get('bild') or {}).values()) if b]
    for u in (D.get('uppgifter') or {}).values():
        bilder += [b for b in ((u.get('bild') or {}).values()) if b]
    saknas = [p for p in bilder if not (p.startswith('/') or '://' in p) and not os.path.isfile(os.path.join(kursmapp, p))]
    if saknas:
        raise SystemExit('Bilder saknas, inget byggt:\n' + '\n'.join('  ' + x for x in saknas))
    for p in bilder:
        if p.startswith('/') or '://' in p:
            continue
        mal = os.path.join(utmapp, p)
        os.makedirs(os.path.dirname(mal), exist_ok=True)
        shutil.copyfile(os.path.join(kursmapp, p), mal)
    data = json.dumps(D, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(utmapp, 'kurs.json'), 'w', encoding='utf-8') as f:
        f.write(data)
    sida = sida_html(D['kurs'].get('namn', 'Kursportal'), data)
    ut = os.path.join(utmapp, 'index.html')
    with open(ut, 'w', encoding='utf-8') as f:
        f.write(sida)
    return ut


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit('Användning: python3 bygg/bygg.py <kursmapp> <utmapp>')
    p = bygg(sys.argv[1], sys.argv[2])
    print('Byggt: %s (%.0f kB)' % (p, os.path.getsize(p) / 1024))
