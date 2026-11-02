"""Kontrollerar matrisräkning i metodboken (kapitel 4): summor, tal gånger matris och matrisprodukter.

Körs: python3 matrisalgebra.py [kap4.json ...]   (utan argument: portal/data/metodbok/kap*.json)

I fälten "kedja", "svar", "kontroll" och "text" får en likhetskedja stå med utritade matriser, till exempel
    2[[1, 0], [3, 4]] − [[1, 1], [0, 2]] = [[1, −1], [6, 6]]
    [[1, 2], [3, 4]][[5], [6]] = [[17], [39]]
    (1/2)[[2, 4], [6, 8]] = [[1, 2], [3, 4]]
Kedjan delas vid = på översta nivån. Varje led som bara består av matriser, tal, + − · och parenteser räknas ut
(två matriser i rad = produkt). Alla uträknade led i samma kedja måste vara lika. Led med namn ($A$, $X$ …) hoppas över.
En produkt eller summa som inte är definierad (fel storlekar) räknas som fel, utom när kedjan uttryckligen säger
"ej definierad".
"""
import glob, json, os, re, sys
from sympy import Matrix, S, simplify

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from radkedjor import matris  # noqa: E402

MAT = re.compile(r'\[\[((?:(?!\]\]).)+)\]\]')


def toppniva_split(t, tecken):
    ut, d, start = [], 0, 0
    for i, c in enumerate(t):
        if c in '([{': d += 1
        elif c in ')]}': d -= 1
        elif c == tecken and d == 0:
            ut.append(t[start:i]); start = i + 1
    ut.append(t[start:])
    return ut


def berakna(led):
    """-> sympy-Matrix eller tal, eller None om ledet innehåller namn eller annat som inte ska räknas."""
    mats = []
    led = led.strip().rstrip('.,;:✓ ')
    if ':' in led:                      # "Högerled: [[…]] + …" -> bara räkningen efter kolon
        led = led.rsplit(':', 1)[1]

    def ers(m):
        mats.append(Matrix(matris(m.group(1))))
        return ' _M[%d] ' % (len(mats) - 1)
    t = MAT.sub(ers, led)
    if not mats or '{' in t or '$' in t:
        return None
    t = t.replace('−', '-').replace('·', '*').replace('⋅', '*')
    rest = re.sub(r'_M\[\d+\]', '', t)
    if re.search(r'[^\d\s+\-*/().]', rest):
        return None
    t = re.sub(r'(?<![\w\]])(\d+)', r'S(\1)', t)
    # implicit produkt: ) eller ] eller tal följt av ( eller _M
    t = re.sub(r'([)\]])\s*(?=\(|_M|S\()', r'\1*', t)
    return eval(t, {'__builtins__': {}}, {'_M': mats, 'S': S})


def lika(a, b):
    if hasattr(a, 'shape') != hasattr(b, 'shape'):
        return False
    if hasattr(a, 'shape'):
        return a.shape == b.shape and all(simplify(x - y) == 0 for x, y in zip(a, b))
    return simplify(a - b) == 0


def kontrollera(text, var):
    """-> (antal kontrollerade likheter, fel)"""
    fel, antal = [], 0
    for rad in re.split(r'\n|\.\s+(?=[A-ZÅÄÖ])', str(text)):
        if '=' not in rad or '[[' not in rad:
            continue
        led = toppniva_split(rad, '=')
        varden = []
        for l in led:
            try:
                v = berakna(l)
            except Exception as e:  # ShapeError och liknande: odefinierad räkning
                if 'ej definierad' in rad or 'inte definierad' in rad:
                    continue
                fel.append('%s: kan inte räkna ut %r (%s)' % (var, l.strip()[:80], type(e).__name__))
                continue
            if v is not None:
                varden.append((l.strip(), v))
        for (l0, v0), (l1, v1) in zip(varden, varden[1:]):
            antal += 1
            if not lika(v0, v1):
                fel.append('%s: %s ≠ %s' % (var, l0[:80], l1[:80]))
    return antal, fel


def ga(x, var, ut, falt=None):
    if isinstance(x, str):
        if falt in ('kedja', 'svar', 'kontroll', 'text'):
            a, f = kontrollera(x, var); ut[0] += a; ut[1] += f
    elif isinstance(x, list):
        for y in x: ga(y, var, ut, falt)
    elif isinstance(x, dict):
        v = x.get('id') if isinstance(x.get('id'), str) else var
        for k, y in x.items(): ga(y, v, ut, k)


if __name__ == '__main__':
    filer = sys.argv[1:] or sorted(glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'data', 'metodbok', 'kap*.json')))
    tot, allafel = 0, []
    for f in filer:
        ut = [0, []]; ga(json.load(open(f, encoding='utf-8')), os.path.basename(f), ut)
        tot += ut[0]; allafel += ut[1]
    for f in allafel: print('FEL', f)
    print('%d matrislikheter kontrollerade, %d fel' % (tot, len(allafel)))
    sys.exit(1 if allafel else 0)
