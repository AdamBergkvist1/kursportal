"""Ombygge utan körning: ta kursdatan ur en live-portal och rendera den med annan kod (NULAGE, Arbetssätt).
Användning: python3 ombygg.py <live.html> <gammal-repo> <ny-repo> <ut.html>
Kontrollerar först att gammal kod + samma data ger exakt live-sidan."""
import re, sys, os, importlib.util

def ladda(repo):
    spec = importlib.util.spec_from_file_location('bygg_%d' % abs(hash(repo)), os.path.join(repo, 'bygg', 'bygg.py'))
    sys.path.insert(0, os.path.join(repo, 'bygg'))
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); sys.path.pop(0)
    return m

def delar(repo):
    B = ladda(repo); S = B.SIDA
    fast = {'{{KATEX_CSS}}': B.katex_css(), '{{KATEX_JS}}': B.skript(B._las(os.path.join(S, 'vendor', 'katex', 'katex.min.js'))),
            '{{MATTE_JS}}': B.skript(B._las(os.path.join(S, 'matte.js'))), '{{FIGUR3D_JS}}': B.skript(B._las(os.path.join(S, 'figur3d.js'))),
            '{{LOGIK_JS}}': B.skript(B._las(os.path.join(S, 'logik.js'))), '{{APP_JS}}': B.skript(B._las(os.path.join(S, 'app.js')))}
    if hasattr(B, 'typsnitt_css'): fast['{{TYPSNITT_CSS}}'] = B.typsnitt_css()  # saknas i kod före 2026-12-23
    if hasattr(B, 'rapport_js'): fast['{{RAPPORT_JS}}'] = B.rapport_js()  # saknas i kod före 2026-12-25
    mall = B._las(os.path.join(S, 'mall.html'))
    return re.split(r'(\{\{(?:TITEL|TYPSNITT_CSS|KATEX_CSS|DATA|KATEX_JS|MATTE_JS|FIGUR3D_JS|RAPPORT_JS|LOGIK_JS|APP_JS)\}\})', mall), fast

def rendera(repo, titel, data):
    bitar, fast = delar(repo)
    return ''.join(titel if b == '{{TITEL}}' else data if b == '{{DATA}}' else fast.get(b, b) for b in bitar)

def main(live_p, gammal, ny, ut):
    live = open(live_p, encoding='utf-8').read()
    bitar, fast = delar(gammal)
    monster = ''.join('(?P<t%d>.*?)' % i if b == '{{TITEL}}' else '(?P<data>.*)' if b == '{{DATA}}' else re.escape(fast.get(b, b)) for i, b in enumerate(bitar))
    m = re.search(monster, live, re.S)
    if not m: sys.exit('Gammal kod ger inte live-sidan: hittar inte mallen i den.')
    titlar = {v for k, v in m.groupdict().items() if k.startswith('t')}
    if len(titlar) != 1: sys.exit('Titeln skiljer sig mellan platserna.')
    titel, data = titlar.pop(), m.group('data')
    fore, efter = live[:m.start()], live[m.end():]
    if fore + rendera(gammal, titel, data) + efter != live: sys.exit('Gammal kod + samma data ger inte exakt live-sidan.')
    open(ut, 'w', encoding='utf-8').write(fore + rendera(ny, titel, data.replace('<', '\\u003c')) + efter)  # samma escapning som bygg.py; <\\/ blir \\u003c\\/, samma värde i JSON
    print('ok: gammal kod ger exakt live-sidan; ny skriven till', ut, '(skal före %d tecken, efter %d)' % (len(fore), len(efter)))

if __name__ == '__main__':
    main(*sys.argv[1:5])
