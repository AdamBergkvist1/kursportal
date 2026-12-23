"""Installationen av Kursportal i en ny persons eget Claude-konto. Claude följer INSTALLERA.md och kör:

    python3 bygg/installera.py paket <utmapp>                  -> filerna till Mina kurser och motorn, och deklarationen
    python3 bygg/installera.py uppgift <Mina kurser> <motorn>  -> texten till den schemalagda uppgiften
    python3 bygg/installera.py koppling <uppgiftens id> <Mina kurser> <motorn>  -> dokumentet installning/bygg

Länkarna kontrolleras hårt: uppgiften lyder bara de två sidor som står i texten.
"""
import json, os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bygg_uppstart  # noqa: E402
import motor  # noqa: E402

ROT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEKLARATION = {'assets': {}, 'db': {'rules': [{'path': '', 'read': 'owner', 'write': 'owner'}]}, 'desktop': {},
               'mcp': {'servers': [{'server': 'Claude Code Remote', 'tools': ['fire_trigger']}]}, 'sample': {}}


def _lank(s):
    if not re.fullmatch(r'https://claude\.ai/(code/)?artifact/[A-Za-z0-9-]+', s or ''):
        raise ValueError('Inte en länk till en sida i Claude: %r' % s)
    return s


def _tva(mina, motorn):
    if _lank(mina) == _lank(motorn):
        raise ValueError('Mina kurser och motorn ska vara två olika sidor.')


def paket(ut):
    p = {'mina_kurser': os.path.join(ut, 'mina-kurser'), 'motor': os.path.join(ut, 'motor'), 'deklaration': os.path.join(ut, 'deklaration.json')}
    bygg_uppstart.bygg(p['mina_kurser'])
    motor.bygg(p['motor'])
    # en ny .py tas inte emot i en artefakt; byggkörningen byter tillbaka namnen (BYGGKORNING steg 1)
    for mapp, _, filer in os.walk(p['motor']):
        for f in filer:
            if f.endswith('.py'):
                os.rename(os.path.join(mapp, f), os.path.join(mapp, f + '.txt'))
    with open(p['deklaration'], 'w', encoding='utf-8') as f:
        json.dump(DEKLARATION, f, ensure_ascii=False, indent=1)
    return p


def uppgift(mina, motorn):
    _tva(mina, motorn)
    with open(os.path.join(ROT, 'docs', 'BYGGUPPGIFT.md'), encoding='utf-8') as f:
        text = re.search(r'## Uppgiftens text\s+```text\n(.*?)\n```', f.read(), re.S).group(1).strip()
    return text.replace('{{MINA_KURSER}}', mina).replace('{{MOTOR}}', motorn)


def koppling(trigger, mina, motorn):
    _tva(mina, motorn)
    if not re.fullmatch(r'trig_[A-Za-z0-9]+', trigger or ''):
        raise ValueError('Inte ett id för en schemalagd uppgift: %r' % trigger)
    return {'trigger': trigger, 'sida': mina, 'motor': motorn, 'modell': 'sonnet'}


KOMMANDON = {'paket': (1, lambda a: json.dumps(paket(*a), ensure_ascii=False)), 'uppgift': (2, lambda a: uppgift(*a)),
             'koppling': (3, lambda a: json.dumps(koppling(*a), ensure_ascii=False))}


if __name__ == '__main__':
    namn, arg = (sys.argv[1] if len(sys.argv) > 1 else ''), sys.argv[2:]
    if namn not in KOMMANDON or len(arg) != KOMMANDON[namn][0]:
        sys.exit(__doc__)
    try:
        print(KOMMANDON[namn][1](arg))
    except ValueError as e:
        sys.exit(str(e))
