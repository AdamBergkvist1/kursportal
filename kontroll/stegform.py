"""Formregler och räkningskontroll för exempelstegen i metodboken (stegformat A1 och fallkort B1).

Körs: python3 stegform.py [kap3.json ...]   (utan argument: de kapitel som står i NYA_FORMATET)
Se BESLUT.md, "Läsbarhet: stegformat A1, fall B1, KaTeX", och STILGUIDE (PLAN 7j).

Formregler (kapitel i nya formatet):
  - inget steg har fältet "text" (löptext med matris i mitten var det som blev svårläst)
  - "gor" är en kort mening (högst 140 tecken) utan matris
  - "kedja" innehåller bara matriser, radoperationer, ∼, ⇔ och (∗), samt (kapitel 4) =, +, −, ·, tal och namn i $…$
  - "varning" är högst 90 tecken
  - LaTeX-fält (rakning v/h, fall villkor/rader, svar_fall villkor) använder ASCII: - och \\cdot, inte − och ·
  - antalet $ i varje textfält är jämnt
  - fallkort har utfall en/oandl/ingen, och ett exempel med fall har svar_fall
Räkningskontroll:
  - varje rad i "rakning" (v = h) räknas om i sympy och måste stämma
  - i fallkorten: ett h med flera led (A = B = C) måste ha lika led; ett v som är en enda
    variabel räknas som en definition och sätts in i senare rader i samma kort
"""
import glob, json, os, re, sys
from sympy import Symbol, simplify, sqrt, sympify
from sympy.parsing.sympy_parser import parse_expr, standard_transformations, implicit_multiplication_application, convert_xor

NYA_FORMATET = ['kap1.json', 'kap2.json', 'kap3.json', 'kap4.json', 'kap5.json', 'kap6.json', 'kap7.json']
TR = standard_transformations + (implicit_multiplication_application,)
SYM = {n: Symbol(n) for n in 'abcdhkstxyzuvw'}
SYM['lambda'] = Symbol('lambda')

def _grupp(s, i):
    """s[i] == '{' -> (innehåll, index efter '}')"""
    d = 0
    for j in range(i, len(s)):
        if s[j] == '{': d += 1
        elif s[j] == '}':
            d -= 1
            if d == 0: return s[i + 1:j], j + 1
    raise ValueError('obalanserad { i ' + s)

class V:
    """Vektor i räkningskontrollen: (1, 2, 3) i LaTeX. \\times = vektorprodukt, \\cdot mellan vektorer = skalärprodukt."""
    def __init__(self, *k): self.k = [sympify(x) for x in k]
    def _v(self, o, f):
        if not isinstance(o, V) or len(o.k) != len(self.k): raise TypeError('olika vektorer')
        return V(*[f(a, b) for a, b in zip(self.k, o.k)])
    def __add__(self, o): return self._v(o, lambda a, b: a + b)
    def __sub__(self, o): return self._v(o, lambda a, b: a - b)
    def __neg__(self): return V(*[-a for a in self.k])
    def __mul__(self, o):
        if isinstance(o, V): return sum((a * b for a, b in zip(self.k, o.k)), sympify(0))
        return V(*[a * o for a in self.k])
    __rmul__ = __mul__
    def __truediv__(self, o): return V(*[a / o for a in self.k])
    def __matmul__(self, o):
        (a1, a2, a3), (b1, b2, b3) = self.k, o.k
        return V(a2 * b3 - a3 * b2, a3 * b1 - a1 * b3, a1 * b2 - a2 * b1)

def norm(x): return sqrt(x * x) if isinstance(x, V) else abs(x)

def _tupler(s):
    """(a, b, c) med komma på översta nivån inne i parentesen -> V(a, b, c)"""
    ut, stack = list(s), []
    for i, c in enumerate(s):
        if c == '(': stack.append([i, False])
        elif c == ',' and stack: stack[-1][1] = True
        elif c == ')' and stack:
            j, komma = stack.pop()
            if komma: ut[j] = 'V('
    return ''.join(ut)

def latex_till_sympy(s):
    s = s.replace('\\left', '').replace('\\right', '').replace('\\,', '').replace('\\!', '').replace('\\;', '')
    while '\\frac' in s or '\\dfrac' in s or '\\sqrt' in s:
        m = re.search(r'\\d?frac|\\sqrt', s)
        i = m.end()
        if m.group(0) == '\\sqrt':
            a, j = _grupp(s, i); s = s[:m.start()] + '(sqrt(' + a + '))' + s[j:]
        else:
            a, j = _grupp(s, i); b, k = _grupp(s, j); s = s[:m.start()] + '((' + a + ')/(' + b + '))' + s[k:]
    s = re.sub(r'\\vek\{([a-z])\}', r'\1', s)
    s = re.sub(r'\\\|(.+?)\\\|', r' N(\1) ', s)
    s = s.replace('\\times', ' @ ').replace('\\bullet', '*').replace('\\cdot', '*').replace('\\lambda', ' lambda ').replace('^', '**').replace('{', '(').replace('}', ')')
    s = _tupler(s)
    if '\\' in s: raise ValueError('okänt LaTeX-kommando: ' + s)
    return parse_expr(s, local_dict=dict(SYM, sqrt=sqrt, V=V, N=norm), transformations=TR)

def lika(x, y):
    if isinstance(x, V) or isinstance(y, V):
        return isinstance(x, V) and isinstance(y, V) and len(x.k) == len(y.k) and all(simplify(a - b) == 0 for a, b in zip(x.k, y.k))
    return simplify(x - y) == 0

TEXTFALT = ('gor', 'varning', 'varfor', 'text', 'rad', 'losning', 'etikett', 'kedja')
LATEXFALT = ('v', 'h', 'villkor')

def kontrollera_kort(m, fel, nytt):
    ex = m.get('exempel') or {}
    harfall = False
    for i, st in enumerate(ex.get('steg', [])):
        var = '%s steg %d' % (m['id'], i + 1)
        if nytt:
            if 'text' in st: fel.append(var + ': har fortfarande löptext ("text")')
            if not st.get('gor'): fel.append(var + ': saknar "gor"')
            elif '[[' in st['gor'] or len(st['gor']) > 140: fel.append(var + ': "gor" ska vara en kort mening utan matris')
            if st.get('kedja'):
                rest = re.sub(r'\[\[(?:(?!\]\]).)+\]\](?:\{[^{}]*\})?', '', st['kedja'])
                # kapitel 4: matrisräkning (summor, tal gånger matris, produkter) och namn i $…$ är tillåtna; matrisalgebra.py räknar om dem
                rest = re.sub(r'\$[^$]*\$', '', rest)
                if re.sub(r'\(∗\)|[\s∼⇔=+−\-·/().\d]', '', rest): fel.append(var + ': "kedja" innehåller annat än matriser: ' + rest.strip()[:60])
            if st.get('varning') and len(st['varning']) > 90: fel.append(var + ': "varning" är för lång')
        for r in st.get('rakning', []):
            if 'text' in r: continue
            try:
                vv = latex_till_sympy(r['v'])
                if not all(lika(vv, latex_till_sympy(x)) for x in r['h'].split('=')):
                    fel.append('%s: räkningen stämmer inte: %s = %s' % (var, r['v'], r['h']))
            except Exception as e:
                fel.append('%s: kan inte tolka räkningen %r = %r (%s)' % (var, r.get('v'), r.get('h'), e))
        for f in st.get('fall', []):
            harfall = True
            if f.get('utfall') not in ('en', 'oandl', 'ingen'): fel.append(var + ': fallkort utan giltigt utfall')
            defs = {}
            for r in f.get('rader', []):
                if 'text' in r: continue
                try:
                    led = [latex_till_sympy(x).subs(defs) for x in r['h'].split('=')]
                    if not all(lika(led[0], y) for y in led[1:]):
                        fel.append('%s fall %s: leden är inte lika: %s' % (var, f.get('villkor'), r['h']))
                    if re.fullmatch(r'\s*[a-z]\s*', r['v']): defs[SYM[r['v'].strip()]] = led[-1]
                    elif not lika(latex_till_sympy(r['v']).subs(defs), led[0]):
                        fel.append('%s fall %s: %s = %s stämmer inte' % (var, f.get('villkor'), r['v'], r['h']))
                except Exception as e:
                    fel.append('%s fall %s: kan inte tolka %r = %r (%s)' % (var, f.get('villkor'), r.get('v'), r.get('h'), e))
    if nytt and harfall and not ex.get('svar_fall'):
        fel.append(m['id'] + ': exemplet har fall men ingen svarstabell ("svar_fall")')

def ga(x, var, fel):
    """Teckenregler i alla fält."""
    if isinstance(x, dict):
        for k, y in x.items():
            if isinstance(y, str):
                if k in LATEXFALT and re.search('[−·²³]', y): fel.append('%s: LaTeX-fältet %s har − · ² eller ³ (skriv - \\cdot ^2): %s' % (var, k, y[:60]))
                if k in TEXTFALT + ('svar', 'uppgift', 'kontroll') and y.count('$') % 2: fel.append('%s: udda antal $ i %s' % (var, k))
            else: ga(y, x.get('id', var) if isinstance(x.get('id'), str) else var, fel)
    elif isinstance(x, list):
        for y in x: ga(y, var, fel)

def kontrollera_fil(f, nytt):
    fel = []
    d = json.load(open(f, encoding='utf-8'))
    for m in d.get('metoder') or d.get('operationer') or []:   # metodbok (1MA350) eller karna.json (mallen)
        kontrollera_kort(m, fel, nytt)
    ga(d, os.path.basename(f), fel)
    return fel

if __name__ == '__main__':
    dirn = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'data', 'metodbok')
    filer = sys.argv[1:] or [os.path.join(dirn, k) for k in NYA_FORMATET]
    allt = []
    for f in filer:
        allt += kontrollera_fil(f, os.path.basename(f) in NYA_FORMATET or os.path.basename(f) == 'karna.json')
    for x in allt: print('FEL', x)
    print('%d fel' % len(allt))
    sys.exit(1 if allt else 0)
