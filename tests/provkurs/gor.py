"""Provkursen: en påhittad kurs med känt facit, som mallens byggkörning mäts mot (PLAN 3.7).

    python3 tests/provkurs/gor.py <utmapp>

Skriver i <utmapp>:
  filer/          materialet som det laddas upp i Mina kurser (PDF:er)
  kurspost.json   kursens post utan fil-id:n (fylls i när filerna laddats upp)
  facit.json      exakt det portalen borde innehålla, i mallens format (docs/DATAFORMAT.md)

Allt innehåll är påhittat för mallens tester. Inget kommer från riktiga kurser.
Matematiken skrivs en gång, i mallens skrivsätt ($…$, \\vek{u}, [[1, 2 | 3]]), och översätts till LaTeX
för PDF:erna, så att facit och PDF alltid säger samma sak.
"""
import json, os, random, re, shutil, subprocess, sys, tempfile

HAR = os.path.dirname(os.path.abspath(__file__))

KURS = 'Provkurs i linjär algebra'
KOD = 'PK101'

# ---------------------------------------------------------------- kursboken
KAPITEL = [
    ('1', 'Vektorer', [
        ('1.1', 'Vektorer i rummet', [
            ('Definition', '1.1', 'Vektor', 'En vektor i rummet är en trippel $\\vek{u} = (u_1, u_2, u_3)$ av reella tal.'),
            ('Exempel', '1.1.1', None, 'Summan av $(1, 2, 0)$ och $(0, 1, 3)$ är $(1, 3, 3)$.'),
            ('Definition', '1.2', 'Längd', 'Längden av $\\vek{u}$ är $|\\vek{u}| = \\sqrt{u_1^2 + u_2^2 + u_3^2}$.'),
        ]),
        ('1.2', 'Skalärprodukt', [
            ('Definition', '1.3', 'Skalärprodukt', 'Skalärprodukten är $\\vek{u} \\cdot \\vek{v} = u_1 v_1 + u_2 v_2 + u_3 v_3$.'),
            ('Sats', '1.4', 'Vinkel', 'Vinkeln $\\theta$ mellan två nollskilda vektorer uppfyller $\\cos\\theta = \\frac{\\vek{u} \\cdot \\vek{v}}{|\\vek{u}||\\vek{v}|}$.'),
        ]),
        ('1.3', 'Vektorprodukt', [
            ('Definition', '1.5', 'Vektorprodukt', 'Vektorprodukten $\\vek{u} \\times \\vek{v}$ är vinkelrät mot både $\\vek{u}$ och $\\vek{v}$.'),
            ('Sats', '1.6', 'Area', 'Arean av parallellogrammen är $|\\vek{u} \\times \\vek{v}|$.'),
        ]),
    ]),
    ('2', 'Linjära ekvationssystem', [
        ('2.1', 'Gausselimination', [
            ('Definition', '2.1', 'Totalmatris', 'Totalmatrisen till ett system skrivs med ett lodstreck före högerledet.'),
            ('Metod', '2.2', 'Gausselimination', 'Radreducera totalmatrisen till trappstegsform med radoperationer.'),
            ('Exempel', '2.1.1', None, 'Systemet $x + y = 3$, $x - y = 1$ har lösningen $x = 2$, $y = 1$.'),
        ]),
        ('2.2', 'Lösningsmängder', [
            ('Sats', '2.3', 'Antal lösningar', 'Ett linjärt system har ingen, exakt en eller oändligt många lösningar.'),
            ('Definition', '2.4', 'Parameterlösning', 'Fria variabler ges parametrar, till exempel $x_3 = t$.'),
        ]),
    ]),
    ('3', 'Matriser', [
        ('3.1', 'Matrisräkning', [
            ('Definition', '3.1', 'Matrisprodukt', 'Elementet på plats $(i, j)$ i $AB$ är $\\sum_k a_{ik} b_{kj}$.'),
            ('Sats', '3.2', 'Transponat', 'För matriser gäller $(AB)^T = B^T A^T$.'),
        ]),
        ('3.2', 'Invers', [
            ('Definition', '3.3', 'Invers matris', 'En kvadratisk matris $A$ är inverterbar om det finns $A^{-1}$ med $A A^{-1} = I$.'),
            ('Metod', '3.4', 'Inversen med radoperationer', 'Radreducera $[A | I]$ till $[I | A^{-1}]$.'),
        ]),
        ('3.3', 'Determinant', [
            ('Definition', '3.5', 'Determinant av ordning 2', 'För en $2 \\times 2$-matris är $\\det A = a_{11} a_{22} - a_{12} a_{21}$.'),
            ('Sats', '3.6', 'Inverterbarhet', '$A$ är inverterbar om och endast om $\\det A \\neq 0$.'),
        ]),
        # avsnitt utan uppgifter: avsnittssidan ska peka vidare (PLAN 6.5)
        ('3.4', 'Determinant av ordning 3', [
            ('Definition', '3.7', 'Determinant av ordning 3', 'En $3 \\times 3$-determinant utvecklas efter första raden i tre $2 \\times 2$-determinanter.'),
            ('Sats', '3.8', 'Radbyte', 'Byter två rader plats byter determinanten tecken.'),
        ]),
    ]),
]

# Uppgifterna: (nr, avsnitt, text, facit). facit None = boken har inget facit till uppgiften.
# Facit som börjar med "Ledning:" är en ledtråd i stället för ett svar.
UPPGIFTER = [
    ('1.1', '1.1', 'Beräkna $(1, 2, 3) + (4, -1, 2)$.', '$(5, 1, 5)$'),
    ('1.2', '1.1', 'Bestäm längden av $\\vek{u} = (2, -1, 2)$.', '$3$'),
    ('1.3', '1.1', 'Låt $\\vek{u} = (1, 0, 2)$ och $\\vek{v} = (3, 1, -1)$. Beräkna\na) $\\vek{u} + \\vek{v}$\nb) $2\\vek{u} - \\vek{v}$\nc) $|\\vek{v}|$',
     'a) $(4, 1, 1)$\nb) $(-1, -1, 5)$\nc) $\\sqrt{11}$'),
    ('1.4', '1.1', 'Skriv vektorn $(3, -2, 5)$ som en kolumnvektor.', '[[3], [-2], [5]]'),
    ('1.5', '1.2', 'Beräkna $\\vek{u} \\cdot \\vek{v}$ för $\\vek{u} = (1, -2, 3)$ och $\\vek{v} = (4, 0, -1)$.', '$1$'),
    ('1.6', '1.2', 'Bestäm vinkeln mellan $(1, 0, 0)$ och $(1, 1, 0)$.', '$\\frac{\\pi}{4}$'),
    ('1.7', '1.2', 'För vilka $a$ är $(a, 2, -1)$ och $(3, a, 4)$ vinkelräta?', '$a = \\frac{4}{5}$'),
    ('1.8', '1.2', 'Visa att $|\\vek{u} + \\vek{v}|^2 = |\\vek{u}|^2 + 2\\vek{u} \\cdot \\vek{v} + |\\vek{v}|^2$.', None),
    ('1.9', '1.3', 'Beräkna $(1, 2, 0) \\times (0, 1, 3)$.', '$(6, -3, 1)$'),
    ('1.10', '1.3', 'Bestäm arean av parallellogrammen som spänns upp av $(2, 0, 0)$ och $(1, 3, 0)$.', '$6$'),
    ('2.1', '2.1', 'Lös systemet $x + 2y = 5$, $3x - y = 1$.', '$x = 1$, $y = 2$'),
    ('2.2', '2.1', 'Skriv totalmatrisen till systemet $x + y - z = 2$, $2x - y + 3z = 1$, $y + z = 0$.', '[[1, 1, -1 | 2], [2, -1, 3 | 1], [0, 1, 1 | 0]]'),
    ('2.3', '2.1', 'Radreducera [[1, 2 | 4], [2, 5 | 9]] till trappstegsform.', '[[1, 2 | 4], [0, 1 | 1]]'),
    ('2.4', '2.1', 'Lös systemet med totalmatrisen [[1, 0, 2 | 3], [0, 1, -1 | 1], [0, 0, 1 | 2]].', '$x = -1$, $y = 3$, $z = 2$'),
    ('2.5', '2.2', 'Lös systemet $x + y + z = 1$, $x - y + z = 3$.', '$x = 2 - t$, $y = -1$, $z = t$'),
    ('2.6', '2.2', 'För vilka värden på $a$ har systemet $x + ay = 1$, $ax + y = 1$ oändligt många lösningar?', '$a = 1$'),
    ('2.7', '2.2', 'Avgör om systemet $x + y = 1$, $2x + 2y = 3$ har någon lösning.', 'Ledning: jämför de två ekvationerna.'),
    ('3.1', '3.1', 'Beräkna $AB$ där $A =$ [[1, 2], [0, 1]] och $B =$ [[3, 0], [1, 2]].', '[[5, 4], [1, 2]]'),
    ('3.2', '3.1', 'Beräkna $A^T$ för $A =$ [[1, 2, 3], [4, 5, 6]].', '[[1, 4], [2, 5], [3, 6]]'),
    ('3.3', '3.1', 'Låt $A =$ [[2, 1], [1, 1]]. Beräkna\na) $A^2$\nb) $A^2 - 3A$',
     'a) [[5, 3], [3, 2]]\nb) [[-1, 0], [0, -1]]'),
    ('3.4', '3.2', 'Bestäm inversen till [[2, 1], [5, 3]].', '[[3, -1], [-5, 2]]'),
    ('3.5', '3.2', 'Visa att $(A^{-1})^T = (A^T)^{-1}$ för inverterbara $A$.', None),
    ('3.6', '3.3', 'Beräkna $\\det$ [[3, -2], [4, 1]].', '$11$'),
    ('3.7', '3.3', 'För vilka $t$ är [[t, 2], [3, t - 1]] inverterbar?', '$t \\neq 3$ och $t \\neq -2$'),
    ('3.8', '3.3', 'Beräkna $\\det(2A)$ om $A$ är en $2 \\times 2$-matris med $\\det A = \\frac{1}{2}$.', '$2$'),
    ('3.9', '3.3', 'Beräkna $\\det$ [[1, 2], [3, 4]].', '$10$'),
]
# Tryckfel i bokens facit (PLAN 6.5): svaret skrivs av som det står, och felet rapporteras som bokfel.
BOKFEL = {'3.9': 'Facit säger 10, rätt är $1 \\cdot 4 - 2 \\cdot 3 = -2$.'}

# ---------------------------------------------------------------- tentor
TENTOR = [
    {'fil': '2026-01-12', 'id': '26-01-12', 'datum': '2026-01-12', 'kurs': KOD, 'losning': 'maskin', 'sprak': 'sv', 'uppgifter': [
        ('1', 5, ['1.1', '1.2'], 'Bestäm längden av $(1, -2, 2)$ och beräkna $(1, -2, 2) \\cdot (2, 1, 0)$.', 'Längden är $\\sqrt{1 + 4 + 4} = 3$. Skalärprodukten är $2 - 2 + 0 = 0$.', '$3$ och $0$'),
        ('2', 5, ['2.1'], 'Lös systemet med totalmatrisen [[1, 1 | 3], [1, -1 | 1]].', 'Rad 2 minus rad 1 ger [[1, 1 | 3], [0, -2 | -2]], så $y = 1$ och $x = 2$.', '$x = 2$, $y = 1$'),
        ('3', 5, ['3.2'], 'Bestäm inversen till $A =$ [[1, 2], [3, 7]].', '$\\det A = 7 - 6 = 1$, så $A^{-1} =$ [[7, -2], [-3, 1]].', '[[7, -2], [-3, 1]]'),
        ('4', 5, ['3.3'], 'Beräkna $\\det$ [[2, 5], [1, 3]].', '$2 \\cdot 3 - 5 \\cdot 1 = 1$.', '$1$'),
    ]},
    {'fil': '2025-08-20', 'id': '25-08-20', 'datum': '2025-08-20', 'kurs': KOD, 'losning': 'skannad', 'sprak': 'sv', 'uppgifter': [
        ('1', 5, ['1.2'], 'Bestäm vinkeln mellan $(1, 1, 0)$ och $(0, 1, 1)$.', '$\\cos\\theta = \\frac{1}{\\sqrt{2}\\sqrt{2}} = \\frac{1}{2}$, så $\\theta = \\frac{\\pi}{3}$.', '$\\frac{\\pi}{3}$'),
        ('2', 5, ['2.2'], 'Lös systemet $x + 2y - z = 1$, $2x + 4y - 2z = 2$.', 'Andra ekvationen är två gånger den första. Sätt $y = s$, $z = t$: $x = 1 - 2s + t$.', '$x = 1 - 2s + t$, $y = s$, $z = t$'),
        ('3', 5, ['3.1'], 'Beräkna $A^2$ för $A =$ [[0, 1], [1, 0]].', '$A^2 =$ [[1, 0], [0, 1]].', '[[1, 0], [0, 1]]'),
    ]},
    {'fil': '2025-01-14', 'id': '25-01-14', 'datum': '2025-01-14', 'kurs': 'PK099', 'losning': 'maskin', 'sprak': 'sv+en', 'uppgifter': [
        ('1', 5, ['1.3'], 'Beräkna $(1, 0, 0) \\times (0, 1, 0)$.', '$(0, 0, 1)$ enligt högerhandsregeln.', '$(0, 0, 1)$'),
        ('2', 5, ['3.3'], 'Bestäm $\\det$ [[1, 2], [2, 4]] och avgör om matrisen är inverterbar.', '$4 - 4 = 0$, så matrisen är inte inverterbar.', '$0$, inte inverterbar'),
    ]},
    # provtentan laddas upp med rutan Provtenta ikryssad (PLAN 6.5)
    {'fil': 'Provtenta', 'id': 'provtenta', 'datum': None, 'kurs': KOD, 'losning': 'maskin', 'sprak': 'sv', 'provtenta': True, 'uppgifter': [
        ('1', 5, ['3.2'], 'Bestäm inversen till $A =$ [[1, 1], [1, 2]].', '$\\det A = 2 - 1 = 1$, så $A^{-1} =$ [[2, -1], [-1, 1]].', '[[2, -1], [-1, 1]]'),
        ('2', 5, ['2.2'], 'Avgör om systemet $x + y = 2$, $x + y = 3$ har någon lösning.', 'Ekvationerna har samma vänsterled men olika högerled, så systemet saknar lösning.', 'Ingen lösning'),
    ]},
    {'fil': '2024-10-28', 'id': '24-10-28', 'datum': '2024-10-28', 'kurs': KOD, 'losning': None, 'sprak': 'sv', 'uppgifter': [
        ('1', 5, ['1.1'], 'Beräkna $3(1, 2, -1) - (2, 0, 1)$.', None, '$(1, 6, -4)$'),
        ('2', 5, ['2.1'], 'Lös systemet $2x + y = 4$, $x - y = 2$.', None, '$x = 2$, $y = 0$'),
    ]},
]
ENGELSKA = {'1': 'Compute $(1, 0, 0) \\times (0, 1, 0)$.', '2': 'Find $\\det$ [[1, 2], [2, 4]] and decide whether the matrix is invertible.'}

# ---------------------------------------------------------------- blad
BLAD = [
    {'fil': 'arbetsblad_1', 'samling': 'Arbetsblad 1', 'prefix': 'A1.', 'losning': True, 'uppgifter': [
        ('1', '1.1', 'Beräkna $(2, 1, 0) + (1, 2, 3)$.', '$(3, 3, 3)$'),
        ('2', '1.2', 'Beräkna $(1, 1, 1) \\cdot (2, -1, 3)$.', '$4$'),
        ('3', '2.1', 'Lös systemet $x + y = 4$, $x - y = 2$.', '$x = 3$, $y = 1$'),
    ]},
    {'fil': 'arbetsblad_2', 'samling': 'Arbetsblad 2', 'prefix': 'A2.', 'losning': False, 'uppgifter': [
        ('1', '3.1', 'Beräkna $AB$ där $A =$ [[1, 0], [2, 1]] och $B =$ [[1, 1], [0, 1]].', None),
        ('2', '3.3', 'Beräkna $\\det$ [[4, 1], [2, 3]].', None),
    ]},
    # inskannat blad med lösningar: inget textlager, så kapitlet kan inte gissas ur texten (PLAN 6.5)
    {'fil': 'arbetsblad_3', 'samling': 'Arbetsblad 3', 'prefix': 'A3.', 'losning': True, 'skannad': True, 'uppgifter': [
        ('1', '2.2', 'Lös systemet $x - y + z = 0$, $y - z = 1$.', '$x = 1$, $y = 1 + t$, $z = t$'),
        ('2', '3.2', 'Bestäm inversen till [[3, 1], [2, 1]].', '[[1, -1], [-2, 3]]'),
        ('3', '3.3', 'Beräkna $\\det$ [[5, 2], [3, 2]].', '$4$'),
    ]},
]

# ---------------------------------------------------------------- kursinformation
INFO = """Välkommen till Provkurs i linjär algebra (PK101)!

Kursen går i läsperiod 2. Föreläsningar måndagar och onsdagar, lektioner torsdagar.
Kursbok: Kompendium i linjär algebra (laddas upp i Studium).

Examination
Skriftlig tentamen fredagen den 15 januari 2027 kl 8–13 i Bergsbrunnagatan.
Tentamen har 6 uppgifter om 5 poäng vardera. Betygsgränser: 3: 15 poäng, 4: 20 poäng, 5: 25 poäng.
Inga hjälpmedel är tillåtna.

Bonus
Den som lämnar in alla tre inlämningsuppgifterna i tid får 2 bonuspoäng på ordinarie tentamen.

Kursutvärderingen öppnar i december. Kaffe finns i lunchrummet."""

KURSPLAN = """Kursplan för Provkurs i linjär algebra, 5 hp (PK101)

Mål
Efter kursen ska studenten kunna räkna med vektorer i rummet, lösa linjära ekvationssystem med
Gausselimination och räkna med matriser, inverser och determinanter.

Innehåll
Vektorer i rummet och skalärprodukt (kapitel 1.1–1.2). Linjära ekvationssystem (kapitel 2).
Matriser, invers och determinant (kapitel 3).
Vektorprodukten (avsnitt 1.3) ingår inte i kursen.

Examination
Skriftlig tentamen, 5 hp. Betyg: 3, 4 eller 5."""

SCHEMA = """Schema för Provkurs i linjär algebra (PK101), läsperiod 2

Föreläsningar
F1 mån 2 nov: Vektorer i rummet (1.1)
F2 ons 4 nov: Skalärprodukt (1.2)
F3 mån 9 nov: Gausselimination (2.1)
F4 ons 11 nov: Lösningsmängder (2.2)
F5 mån 16 nov: Matrisräkning (3.1)
F6 ons 18 nov: Invers (3.2)
F7 mån 23 nov: Determinant (3.3 och 3.4)
F8 ons 25 nov: Repetition

Lektioner torsdagar: Arbetsblad 1, 2 och 3.
Tentamen fredag 15 januari 2027 kl 8–13."""

OVRIGT = """Tillämpning: datorgrafik

Rotationer i planet beskrivs av matriser [[cos v, -sin v], [sin v, cos v]]. Den här texten är
fördjupning och ingår inte i kursen."""


# ---------------------------------------------------------------- mallens skrivsätt -> LaTeX
def _matris(s):
    rader = [r.strip() for r in re.findall(r'\[([^\[\]]*)\]', s)]
    celler = [[c.strip() for c in re.split(r',|\|', r)] for r in rader]
    streck = '|' in rader[0]
    n = len(celler[0])
    spec = ('c' * (n - 1) + '|c') if streck else 'c' * n
    kropp = ' \\\\ '.join(' & '.join(c) for c in celler)
    return '$\\left(\\begin{array}{%s} %s \\end{array}\\right)$' % (spec, kropp)


def tex(s):
    """Mallens text -> LaTeX: matriser [[…]] utanför $…$ blir array, radbrytningar egna stycken."""
    s = re.sub(r'\[\[[^$]*?\]\]', lambda m: _matris(m.group(0)), s)
    return s.replace('\n', '\n\n\\noindent ')


HUVUD = r"""\documentclass[a5paper,11pt]{%s}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{amsmath,amssymb}
\usepackage[hidelinks]{hyperref}
\renewcommand{\contentsname}{Innehåll}
\makeatletter\providecommand{\@chapapp}{}\renewcommand{\@chapapp}{Kapitel}\makeatother
\newcommand{\vek}[1]{\mathbf{#1}}
\setlength{\parskip}{4pt}
\begin{document}
"""


def _pdf(namn, kropp, mapp, klass='article'):
    tmp = tempfile.mkdtemp()
    with open(os.path.join(tmp, 'd.tex'), 'w', encoding='utf-8') as f:
        f.write(HUVUD % klass + kropp + '\n\\end{document}\n')
    for _ in range(2):
        r = subprocess.run(['pdflatex', '-interaction=nonstopmode', 'd.tex'], cwd=tmp, capture_output=True)
    logg = r.stdout.decode('utf-8', 'replace')
    fel = [l for l in logg.splitlines() if l.startswith('! ')]
    if fel or not os.path.exists(os.path.join(tmp, 'd.pdf')):
        sys.exit('LaTeX-fel i %s:\n%s' % (namn, '\n'.join(fel) or logg[-2500:]))
    ut = os.path.join(mapp, namn + '.pdf')
    shutil.copyfile(os.path.join(tmp, 'd.pdf'), ut)
    shutil.rmtree(tmp)
    return ut


def bok_tex():
    k = ['\\tableofcontents']
    for knr, ktitel, avsnitt in KAPITEL:
        k.append('\\chapter{%s}' % ktitel)
        k.append('Kapitlet handlar om %s.' % ktitel.lower())
        for anr, atitel, rutor in avsnitt:
            k.append('\\section{%s}' % atitel)
            for typ, nr, namn, text in rutor:
                k.append('\\noindent\\textbf{%s %s%s}\\\\\n%s\n' % (typ, nr, (': ' + namn) if namn else '', text))
            k.append('\\newpage')
        k.append('\\section*{Uppgifter}\\addcontentsline{toc}{section}{Uppgifter}')
        k.append('\\noindent Uppgifter till Kapitel %s\n' % knr)
        for anr, _, _ in avsnitt:
            if not any(a == anr for _, a, _, _ in UPPGIFTER):
                continue
            k.append('\\noindent Avsnitt %s\n' % anr)
            for nr, a, text, _ in UPPGIFTER:
                if a == anr:
                    k.append('\\noindent %s) %s\n' % (nr, tex(text)))
    k.append('\\chapter{Lösningar och svar}')
    for knr, _, avsnitt in KAPITEL:
        for anr, _, _ in avsnitt:
            if not any(a == anr and f for _, a, _, f in UPPGIFTER):
                continue
            k.append('\\noindent Avsnitt %s\n' % anr)
            for nr, a, _, facit in UPPGIFTER:
                if a == anr and facit:
                    k.append('\\noindent %s) %s\n' % (nr, tex(facit)))
    return '\n'.join(k)


def _skanna(pdf, ut, seed):
    """Som en inskannad sida: bild utan textlager, lite sned, grå och med brus."""
    from PIL import Image, ImageFilter
    rnd = random.Random(seed)
    tmp = tempfile.mkdtemp()
    subprocess.run(['pdftoppm', '-r', '150', '-png', pdf, os.path.join(tmp, 's')], check=True)
    sidor = []
    for f in sorted(os.listdir(tmp)):
        im = Image.open(os.path.join(tmp, f)).convert('L')
        im = im.rotate(rnd.uniform(-1.2, 1.2), expand=False, fillcolor=255).filter(ImageFilter.GaussianBlur(0.6))
        px = im.load()
        for _ in range(im.size[0] * im.size[1] // 60):
            x, y = rnd.randrange(im.size[0]), rnd.randrange(im.size[1])
            px[x, y] = max(0, px[x, y] - rnd.randrange(40, 120))
        sidor.append(im.point(lambda v: 30 + int(v * 0.85)).convert('RGB'))
    sidor[0].save(ut, 'PDF', resolution=150, save_all=True, append_images=sidor[1:])
    shutil.rmtree(tmp)


def gor(utmapp):
    filer = os.path.join(utmapp, 'filer')
    os.makedirs(filer, exist_ok=True)
    # kursboken, uppladdad i två delar så som Mina kurser delar en stor PDF (tests/provkurs/dela.js)
    hel = _pdf('_bok_hel', bok_tex(), filer, 'book')
    import pypdf
    r = pypdf.PdfReader(hel)
    delar = json.loads(subprocess.run(['node', os.path.join(HAR, 'dela.js'), hel, filer, 'Kompendium i linjär algebra.pdf', '2'],
                                      check=True, capture_output=True).stdout)
    bok_sidor = len(r.pages)
    # tentor och lösningar
    for t in TENTOR:
        rub = ('\\section*{Provtentamen i %s (%s)}' % (KURS, t['kurs'])) if t.get('provtenta') else \
            '\\section*{Tentamen i %s (%s), %s}' % (KURS, t['kurs'], t['datum'])
        if t['sprak'] == 'sv+en':
            rub += '\n\\noindent\\textit{Exam in Linear algebra (%s), %s. Swedish version first, English version below.}\n' % (t['kurs'], t['datum'])
        k = [rub, 'Skrivtid 5 timmar. Inga hjälpmedel. Varje uppgift ger högst 5 poäng.\n']
        for nr, p, _, text, _, _ in t['uppgifter']:
            k.append('\\noindent %s. %s \\hfill(%dp)\n' % (nr, tex(text), p))
        if t['sprak'] == 'sv+en':
            k.append('\\section*{English version}')
            for nr, p, _, _, _, _ in t['uppgifter']:
                k.append('\\noindent %s. %s \\hfill(%dp)\n' % (nr, tex(ENGELSKA[nr]), p))
        _pdf(t['fil'], '\n'.join(k), filer)
        if t['losning']:
            k = ['\\section*{Lösningar till %s}' % ('provtentamen' if t.get('provtenta') else 'tentamen ' + t['datum'])]
            for nr, _, _, _, los, svar in t['uppgifter']:
                k.append('\\noindent %s. %s\n\n\\noindent Svar: %s\n' % (nr, tex(los), tex(svar)))
            p = _pdf(t['fil'] + ' lösning', '\n'.join(k), filer)
            if t['losning'] == 'skannad':
                _skanna(p, p, seed=t['fil'])
    for b in BLAD:
        k = ['\\section*{%s}' % b['samling']]
        for nr, _, text, _ in b['uppgifter']:
            k.append('\\noindent %s. %s\n' % (nr, tex(text)))
        p = _pdf(b['fil'], '\n'.join(k), filer)
        if b.get('skannad'):
            _skanna(p, p, seed=b['fil'])
        if b['losning']:
            k = ['\\section*{Lösningar till %s}' % b['samling'].lower()]
            for nr, _, _, svar in b['uppgifter']:
                k.append('\\noindent %s. %s\n' % (nr, tex(svar)))
            p = _pdf(b['fil'] + '_losningar', '\n'.join(k), filer)
            if b.get('skannad'):
                _skanna(p, p, seed=b['fil'] + '_losningar')
    _pdf('Kursplan PK101', tex(KURSPLAN).replace('\n\n\\noindent ', '\n\n'), filer)
    _pdf('Tillämpning datorgrafik', tex(OVRIGT), filer)
    _pdf('Schema PK101', tex(SCHEMA).replace('\n\n\\noindent ', '\n\n'), filer)
    os.remove(hel)
    # facit: det portalen borde innehålla
    def svar_och_typ(f):
        if f is None:
            return None, None
        if f.startswith('Ledning:'):
            return None, 'ledning'
        return f, 'svar'
    uppg = {}
    for nr, a, text, f in UPPGIFTER:
        s, typ = svar_och_typ(f)
        uppg[nr] = {'avsnitt': a, 'text': text, 'svar': s, 'facit_typ': typ, 'facit_text': f, 'bokfel': BOKFEL.get(nr)}
    for b in BLAD:
        for nr, a, text, svar in b['uppgifter']:
            uppg[b['prefix'] + nr] = {'avsnitt': a, 'samling': b['samling'], 'text': text, 'svar': svar if b['losning'] else None}
    facit = {
        'om': 'Exakt det portalen borde innehålla för provkursen, i mallens format. Rättas med tests/provkurs/ratta.py.',
        'kurs': {'namn': KURS, 'kod': KOD, 'tentadatum': '2027-01-15',
                 'examination': {'uppgifter': 6, 'poang_per_uppgift': 5, 'granser': {'3': 15, '4': 20, '5': 25}},
                 'bonus': True, 'extra': ['1.3']},
        'bok': {'sidor': bok_sidor, 'kapitel': [{'nr': k, 'titel': t, 'avsnitt': [{'nr': a, 'titel': at} for a, at, _ in av]} for k, t, av in KAPITEL],
                'rutor': ['%s %s' % (typ, nr) for _, _, av in KAPITEL for _, _, rr in av for typ, nr, _, _ in rr]},
        'uppgifter': uppg,
        'tentor': {t['id']: {'datum': t['datum'], 'kurs': t['kurs'], 'losning': t['losning'], 'sprak': t['sprak'], 'provtenta': bool(t.get('provtenta')),
                             'uppgifter': [{'nr': nr, 'poang': p, 'avsnitt': av, 'text': text, 'losning': los, 'svar': svar} for nr, p, av, text, los, svar in t['uppgifter']]}
                   for t in TENTOR},
        'provtentor': [t['id'] for t in TENTOR if t.get('provtenta')],
        'varningar': ['Tentan 25-01-14 är från PK099, inte PK101'],
        # kort karta-b1x/02: kapitel 1 inför tre nya idéer; boken hänvisar aldrig mellan avsnitt, så ingen koppling är "boken"
        'karta': {'avsnitt': {'1.1': 'ny', '1.2': 'ny', '1.3': 'ny'}, 'boken': 0},
    }
    with open(os.path.join(utmapp, 'facit.json'), 'w', encoding='utf-8') as f:
        json.dump(facit, f, ensure_ascii=False, indent=1)
    # kursposten (fil-id:n fylls i vid uppladdningen; namnen avgör gruppen)
    def fil(namn, **x):
        return dict({'namn': namn}, **x)
    post = {'namn': KURS, 'kod': KOD, 'larosate': 'Provuniversitetet', 'tentadatum': None,
            'filer': {'bok': delar,
                      'tentor': [fil(t['fil'] + '.pdf', **({'provtenta': True} if t.get('provtenta') else {})) for t in TENTOR] + [fil(t['fil'] + ' lösning.pdf') for t in TENTOR if t['losning']],
                      'lektioner': [fil(b['fil'] + '.pdf') for b in BLAD] + [fil(b['fil'] + '_losningar.pdf') for b in BLAD if b['losning']],
                      'kursplan': [fil('Kursplan PK101.pdf')], 'schema': [fil('Schema PK101.pdf')], 'info': [], 'ovrigt': [fil('Tillämpning datorgrafik.pdf')]},
            'text': {'info': INFO}, 'lankar': {'videor': []},
            'installningar': {'figur': 'platta', 'ledtrad': True, 'plan': True, 'videosok': True, 'intuition': False, 'canvas': False},
            'hoppat': {'videor': True}, 'besokt': {'val': True, 'klart': True}}
    with open(os.path.join(utmapp, 'kurspost.json'), 'w', encoding='utf-8') as f:
        json.dump(post, f, ensure_ascii=False, indent=1)
    return facit


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    f = gor(sys.argv[1])
    print('Provkursen: %d boksidor, %d uppgifter (%d i boken), %d tentor, %d blad' % (
        f['bok']['sidor'], len(f['uppgifter']), len(UPPGIFTER), len(f['tentor']), len(BLAD)))
