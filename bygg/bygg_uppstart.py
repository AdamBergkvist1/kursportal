"""Bygger sidan Mina kurser (uppstarten) till en fil.

Körs:  python3 bygg/bygg_uppstart.py <utmapp>   ->  <utmapp>/index.html
Publiceras som egen artefakt med capabilities db och assets.
"""
import os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bygg import skript, typsnitt_css  # noqa: E402

ROT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UPP = os.path.join(ROT, 'uppstart')


def _las(n):
    with open(os.path.join(UPP, n), encoding='utf-8') as f:
        return f.read()


def bygg(utmapp):
    ersatt = {'{{TYPSNITT_CSS}}': typsnitt_css(), '{{LOGIK_JS}}': skript(_las('logik.js')), '{{PDFSTRUKTUR_JS}}': skript(_las('pdfstruktur.js')), '{{APP_JS}}': skript(_las('app.js')),
              '{{FIGUR3D_JS}}': skript(_las(os.path.join('..', 'sida', 'figur3d.js')))}
    sida = re.sub(r'\{\{(TYPSNITT_CSS|LOGIK_JS|PDFSTRUKTUR_JS|FIGUR3D_JS|APP_JS)\}\}', lambda m: ersatt[m.group(0)], _las('sida.html'))
    os.makedirs(utmapp, exist_ok=True)
    ut = os.path.join(utmapp, 'index.html')
    with open(ut, 'w', encoding='utf-8') as f:
        f.write(sida)
    return ut


if __name__ == '__main__':
    p = bygg(sys.argv[1] if len(sys.argv) > 1 else 'dist-uppstart')
    print('Byggt: %s (%.0f kB)' % (p, os.path.getsize(p) / 1024))
