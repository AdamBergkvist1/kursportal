"""Parar ihop uppladdade filer: tentor med sina lösningar, lektionsblad med sina lösningsblad.

Namnen avgör: "2024-01-05.pdf" och "2024-01-05losn.pdf" blir ett par, liksom "arbetsblad_3.pdf"
och "arbetsblad_3_losningar.pdf". En fil utan par kan innehålla både uppgifter och lösningar;
det avgör byggkörningen genom att läsa den.
"""
import re, subprocess

LOSNING_RE = re.compile(r'[\s_\-]*(l[oö]sn(ing(ar|sförslag)?)?|losningar|solutions?|sol|facit|svar)$', re.I)
DATUM_RE = re.compile(r'(\d{4})-?(\d{2})-?(\d{2})')


def kor(arg, tid=300, check=False):
    """Kör pdftotext eller pdftoppm med tidsgräns, så att en trasig PDF aldrig hänger bygget."""
    try:
        return subprocess.run(arg, check=check, capture_output=True, timeout=tid)
    except subprocess.TimeoutExpired:
        raise ValueError('%s tog för lång tid (över %d s)' % (arg[0], tid))


def dpi_ryms(pdf, dpi, mest=12000):
    """Upplösningen, sänkt om filens största sida annars blir över mest bildpunkter (en sida kan vara hur stor som helst)."""
    r = kor(['pdfinfo', '-f', '1', '-l', '100000', pdf])
    sidor = re.findall(r'size:\s+([\d.]+) x ([\d.]+) pts', r.stdout.decode('utf-8', 'replace'))
    storst = max([float(x) for s in sidor for x in s] or [0])
    return min(dpi, max(1, int(mest * 72 / storst))) if storst else dpi


def _bas(namn):
    stam = re.sub(r'\.[a-z0-9]+$', '', namn, flags=re.I).strip()
    stam = re.sub(r'\s*\(\d+\)$', '', stam)  # "R3 (2)" från en dubbel nedladdning
    m = LOSNING_RE.search(stam)
    return (stam[:m.start()].strip(' _-') if m else stam), bool(m)


def para(filer):
    """filer: [{"id", "namn", …}]. Ger [{"nyckel", "uppgifter": fil|None, "losning": fil|None}] i namnordning."""
    grupper = {}
    for f in filer:
        bas, ar_losning = _bas(f['namn'])
        g = grupper.setdefault(bas.lower(), {'nyckel': bas, 'uppgifter': None, 'losning': None})
        if ar_losning and g['losning'] is None:
            g['losning'] = f
        elif not ar_losning and g['uppgifter'] is None:
            g['uppgifter'] = f
        else:  # dubblett: behåll den första, notera resten
            g.setdefault('dubbletter', []).append(f)
    return sorted(grupper.values(), key=lambda g: _sortnyckel(g['nyckel']))


def _sortnyckel(n):
    return [int(x) if x.isdigit() else x.lower() for x in re.split(r'(\d+)', n)]


def datum(namn):
    """"2024-01-05" ur ett filnamn, eller None."""
    m = DATUM_RE.search(namn)
    if not m:
        return None
    a, b, c = m.groups()
    return '%s-%s-%s' % (a, b, c) if 1 <= int(b) <= 12 and 1 <= int(c) <= 31 else None


def samlingsnamn(nyckel):
    """Visningsnamn för ett blad: "arbetsblad_3" -> "Arbetsblad 3", "R1" -> "Räkneövning 1"."""
    n = re.sub(r'[_\-]+', ' ', nyckel).strip()
    m = re.match(r'^[Rr]\s*(\d+)$', n)
    if m:
        return 'Räkneövning ' + m.group(1)
    m = re.match(r'^[Ll]\s*(\d+)$', n)
    if m:
        return 'Lektion ' + m.group(1)
    return n[:1].upper() + n[1:]
