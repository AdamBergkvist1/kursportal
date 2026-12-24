"""Motorartefakten: mallens kod som filer i en egen artefakt, så att byggkörningen kan hämta den
utan GitHub (BESLUT 2026-11-02, Lagring). Gör en mapp som publiceras med Artifact-verktyget.

    python3 bygg/motor.py <utmapp>   ->  <utmapp>/index.html, <utmapp>/manifest.json och filerna
"""
import glob, json, os, shutil, subprocess, sys

ROT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MONSTER = ['bygg/*.py', 'sida/*.js', 'sida/mall.html', 'sida/vendor/katex/katex.min.js', 'sida/vendor/katex/katex.min.css',
           'sida/vendor/katex/fonts/*.woff2', 'sida/vendor/katex/LICENSE.txt', 'sida/vendor/typsnitt/*', 'uppstart/logik.js', 'docs/BYGGKORNING*.md', 'docs/DATAFORMAT.md']


LICENS = 'LICENSE.txt'  # LICENSE i roten: en fil i en artefakt behöver en ändelse


def filer():
    ut = [LICENS]
    for m in MONSTER:
        ut += sorted(os.path.relpath(p, ROT) for p in glob.glob(os.path.join(ROT, m)) if not os.path.basename(p).startswith('test_'))
    return ut


def bygg(utmapp):
    if os.path.exists(utmapp):
        shutil.rmtree(utmapp)
    lista = filer()
    for p in lista:
        os.makedirs(os.path.dirname(os.path.join(utmapp, p)), exist_ok=True)
        shutil.copyfile(os.path.join(ROT, 'LICENSE' if p == LICENS else p), os.path.join(utmapp, p))
    try:
        version = subprocess.run(['git', '-C', ROT, 'rev-parse', '--short', 'HEAD'], capture_output=True, text=True, check=True).stdout.strip()
    except Exception:
        version = 'okänd'
    with open(os.path.join(utmapp, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump({'version': version, 'filer': lista}, f, ensure_ascii=False, indent=1)
    rader = ''.join('<li><code>%s</code></li>' % p for p in lista)
    with open(os.path.join(utmapp, 'index.html'), 'w', encoding='utf-8') as f:
        f.write('<title>Kursportal motor</title><style>:root{color-scheme:light}body{background:#F3F3EF;color:#1F2328;font:15px/1.5 system-ui,sans-serif;margin:0}'
                'main{max-width:720px;margin:0 auto;padding:32px 16px}code{font-size:13px}h1{font-family:Georgia,serif;font-weight:600}</style>'
                '<main><h1>Kursportal motor</h1><p>Mallens kod, version <code>%s</code>. Byggkörningen hämtar filerna härifrån. '
                'Sidan ändras bara när mallen publiceras på nytt.</p><ul>%s</ul></main>' % (version, rader))
    return lista


if __name__ == '__main__':
    l = bygg(sys.argv[1] if len(sys.argv) > 1 else 'dist-motor')
    print('%d filer' % len(l))
