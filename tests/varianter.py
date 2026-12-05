"""Varianter av testkursen: samma kurs som om delar hoppats över i uppstarten.

Varje variant görs om ur fixturen så som byggkörningen skulle lämna den (ingen tenta: ingen
Tentakärna; ingen bok: inga sidor, rutor, bokens uppgifter eller bokens text; och så vidare),
kontrolleras med validera.py och byggs. Körs av tests/ui/varianter.js.

    python3 tests/varianter.py <utmapp>   ->  <utmapp>/<variant>/index.html
"""
import copy, json, os, shutil, sys

HAR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HAR, '..', 'bygg'))
import bygg, validera  # noqa: E402

FIXTUR = os.path.join(HAR, 'fixtur', 'kurs')


def las(m, n):
    p = os.path.join(m, n + '.json')
    return json.load(open(p, encoding='utf-8')) if os.path.exists(p) else None


def skriv(m, n, d):
    json.dump(d, open(os.path.join(m, n + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


def ta_bort(m, *namn):
    for n in namn:
        p = os.path.join(m, n + '.json')
        if os.path.exists(p):
            os.remove(p)


def byt_kallor(x, test, ny):
    """Byter varje kalla-fält som test() godkänner mot ny(kalla)."""
    if isinstance(x, dict):
        for k, v in list(x.items()):
            if k == 'kalla' and isinstance(v, dict) and test(v):
                x[k] = ny(v)
            else:
                byt_kallor(v, test, ny)
    elif isinstance(x, list):
        for v in x:
            byt_kallor(v, test, ny)


def utan_tentor(m):
    ta_bort(m, 'tentor', 'karna')
    b = las(m, 'begrepp')
    for k in b['kapitel'].values():
        for x in k['begrepp']:
            x['operationer'] = []
        if k.get('pa_en_bild'):
            for r in k['pa_en_bild'].get('rader') or []:
                r['operationer'] = []
    skriv(m, 'begrepp', b)
    k = las(m, 'kurs'); k['underlag']['tentor'] = 'overhoppat'; skriv(m, 'kurs', k)


def utan_bok(m):
    st = las(m, 'struktur')
    sida = {'%s %s' % (r['typ'], r['nr']): r['sida'] for r in st['rutor']}
    st['rutor'] = []; st['sidbilder'] = {}
    for kap in st['kapitel']:
        for a in kap['avsnitt']:
            a.pop('sidor', None)
    skriv(m, 'struktur', st)
    skriv(m, 'uppgifter', {})
    ta_bort(m, 'kurstext')
    shutil.rmtree(os.path.join(m, 'sidor'))
    # utan bok finns inga sidor att hänvisa till: källorna blir tentor och egna exempel
    for n in ['karna', 'begrepp', 'karta']:
        d = las(m, n)
        byt_kallor(d, lambda k: 'ruta' in k or 'sida' in k, lambda k: {'egen': True})
        if n == 'karna':
            for o in d['operationer']:
                o['ova'] = []
        if n == 'karta':
            d['kopplingar'] = [x for x in d['kopplingar'] if x['sort'] != 'boken']
        skriv(m, n, d)
    k = las(m, 'kurs'); k['underlag']['bok'] = 'overhoppat'; k['examination']['kalla'] = {'egen': True}; skriv(m, 'kurs', k)


def utan_videor(m):
    ta_bort(m, 'videor')
    d = las(m, 'karna')
    for o in d['operationer']:
        o['videor'] = []
    byt_kallor(d, lambda k: 'video' in k, lambda k: {'egen': True})
    skriv(m, 'karna', d)
    k = las(m, 'kurs'); k['underlag']['videor'] = 'overhoppat'; skriv(m, 'kurs', k)


def bara_bok(m):
    utan_tentor(m); utan_videor_om_finns(m)
    ta_bort(m, 'begrepp', 'karta')


def utan_videor_om_finns(m):
    ta_bort(m, 'videor')
    k = las(m, 'kurs'); k['underlag']['videor'] = 'overhoppat'; skriv(m, 'kurs', k)


def bara_tentor(m):
    utan_bok(m); utan_videor(m)
    ta_bort(m, 'begrepp', 'karta')


def minimal(m):
    for n in ['tentor', 'karna', 'begrepp', 'karta', 'videor', 'kurstext']:
        ta_bort(m, n)
    shutil.rmtree(os.path.join(m, 'sidor')); shutil.rmtree(os.path.join(m, 'tentor'))
    st = las(m, 'struktur'); st['rutor'] = []; st['sidbilder'] = {}
    for kap in st['kapitel']:
        for a in kap['avsnitt']:
            a.pop('sidor', None)
    skriv(m, 'struktur', st); skriv(m, 'uppgifter', {})
    skriv(m, 'kurs', {'namn': 'Bara ett kursnamn'})


def andra_val(m):
    k = las(m, 'kurs')
    k['installningar'] = {'figur': '3d', 'ledtrad': False, 'plan': True, 'videosok': True, 'intuition': True}
    k['tentadatum'] = '2099-06-01'  # långt fram, så att nedräkningen alltid syns
    k['varningar'] = []
    skriv(m, 'kurs', k)


def utan_sidbilder(m):
    st = las(m, 'struktur'); st['sidbilder'] = {}; skriv(m, 'struktur', st)
    shutil.rmtree(os.path.join(m, 'sidor'))
    t = las(m, 'tentor')
    for x in t['tentor']:
        for u in x['uppgifter']:
            u['bild'] = None
    skriv(m, 'tentor', t)


VARIANTER = {
    'utan_tentor': utan_tentor, 'utan_bok': utan_bok, 'utan_videor': utan_videor, 'utan_sidbilder': utan_sidbilder,
    'bara_bok': bara_bok, 'bara_tentor': bara_tentor, 'minimal': minimal, 'andra_val': andra_val,
}


def gor(ut):
    os.makedirs(ut, exist_ok=True)
    for namn, f in VARIANTER.items():
        m = os.path.join(ut, '_kurs', namn)
        shutil.rmtree(m, ignore_errors=True)
        shutil.copytree(FIXTUR, m)
        f(m)
        fel = validera.validera(m)
        if fel:
            raise SystemExit('Varianten %s är ogiltig:\n  %s' % (namn, '\n  '.join(fel)))
        bygg.bygg(m, os.path.join(ut, namn))
        print('byggd:', namn)


if __name__ == '__main__':
    gor(sys.argv[1] if len(sys.argv) > 1 else 'dist-varianter')
