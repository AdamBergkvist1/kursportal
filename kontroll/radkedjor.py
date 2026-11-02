"""Kontrollerar varje radoperation i metodboken: i "[[M]]{ops} ∼ [[N]]" måste N vara M efter ops.

Körs: python3 radkedjor.py [kap3.json ...]   (utan argument: portal/data/metodbok/kap*.json)
Operationer: {r2 + 2r1}, {r3 − (a + 1)r2}, {(1/2)r3}, {r1 ↔ r2}; flera med ;. De utförs i ordning.
"""
import glob, json, os, re, sys
from sympy import sympify, simplify, Symbol

def tal(s):
    s = s.strip().replace('−', '-').replace('·', '*').replace('√', 'sqrt').replace('²', '**2').replace('³', '**3')
    s = re.sub(r'(\d)\s*([a-z(])', r'\1*\2', s)
    s = re.sub(r'\)\s*\(', ')*(', s)
    return sympify(s, locals={'a': Symbol('a'), 'b': Symbol('b'), 'c': Symbol('c'), 't': Symbol('t')})

def matris(inre):
    rader = re.split(r'\],\s*\[', inre)
    return [[tal(c) for c in re.split(r',\s*', r.replace('|', ','))] for r in rader]

def op(M, s):
    s = re.sub(r'\s+', ' ', s.strip())
    m = re.match(r'^r(\d+) ?(↔|<->) ?r(\d+)$', s)
    if m:
        i, j = int(m.group(1)) - 1, int(m.group(3)) - 1; M[i], M[j] = M[j], M[i]; return
    m = re.match(r'^r(\d+) ?([+−-]) ?(.*?) ?·? ?r(\d+)$', s)
    if m:
        mal, fran = int(m.group(1)) - 1, int(m.group(4)) - 1
        k = tal(m.group(3)) if m.group(3).strip() else 1
        if m.group(2) != '+': k = -k
        M[mal] = [x + k * y for x, y in zip(M[mal], M[fran])]; return
    m = re.match(r'^(.+?) ?·? ?r(\d+)$', s)
    if m:
        k = tal(m.group(1)); i = int(m.group(2)) - 1; M[i] = [k * x for x in M[i]]; return
    raise ValueError('okänd radoperation: ' + s)

KEDJA = re.compile(r'\[\[((?:(?!\]\]).)+)\]\]\{([^{}]*)\}\s*∼\s*(?:\(\*\)\s*)?\[\[((?:(?!\]\]).)+)\]\]')

def kontrollera(text, var):
    fel, antal = [], 0
    pos = 0
    while True:
        m = KEDJA.search(text, pos)
        if not m: break
        antal += 1
        M = matris(m.group(1))
        for s in m.group(2).split(';'):
            op(M, s)
        N = matris(m.group(3))
        if len(M) != len(N) or any(len(r) != len(q) or any(simplify(x - y) != 0 for x, y in zip(r, q)) for r, q in zip(M, N)):
            fel.append('%s: %s' % (var, m.group(0)[:160]))
        pos = m.start(3) - 2   # nästa kedja kan börja med N
    return antal, fel

def gå(x, var, ut):
    if isinstance(x, str):
        a, f = kontrollera(x, var); ut[0] += a; ut[1] += f
    elif isinstance(x, list):
        for i, y in enumerate(x): gå(y, var, ut)
    elif isinstance(x, dict):
        for k, y in x.items(): gå(y, x.get('id', var) if isinstance(x.get('id'), str) else var, ut)

if __name__ == '__main__':
    filer = sys.argv[1:] or sorted(glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'data', 'metodbok', 'kap*.json')))
    tot, allafel = 0, []
    for f in filer:
        ut = [0, []]; gå(json.load(open(f, encoding='utf-8')), os.path.basename(f), ut)
        tot += ut[0]; allafel += ut[1]
    for f in allafel: print('FEL', f)
    print('%d radoperationssteg kontrollerade, %d fel' % (tot, len(allafel)))
    sys.exit(1 if allafel else 0)
