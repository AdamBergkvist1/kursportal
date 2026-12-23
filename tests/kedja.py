"""Byggkedjan för en kurs i Mina kurser, utan AI (BESLUT 2026-12-23): följer docs/BYGGKORNING.md steg för steg med de
riktiga skripten och en låtsad databas som nekar en skrivning utan rätt version, som den riktiga. Underagenternas svar
tas ur provkursens facit.

    python3 tests/kedja.py <utmapp>

Ger <utmapp>/lage-<n>.json (hela databasen efter varje körning) och <utmapp>/_blob/<id> (fillagret):
  0  före första bygget, 1  kapitel 1 byggt i en ny kurs, 2  kapitel 2 byggt, 3  kapitel 1 ombyggt
Används av tests/test_kedja.py och tests/ui/kedja.js."""
import glob, hashlib, json, os, shutil, subprocess, sys

HAR = os.path.dirname(os.path.abspath(__file__))
ROT = os.path.dirname(HAR)
sys.path[:0] = [os.path.join(ROT, 'bygg'), os.path.join(HAR, 'provkurs')]
import gor  # noqa: E402

KURS, SIDA, MOTOR, TRIGGER = 'kurs-ny1', 'https://claude.ai/artifact/MinaKurserNyPerson', 'https://claude.ai/artifact/MotorNyPerson', 'trig_NyPerson1'
OM = ' (ombyggd)'


def las(p):
    with open(p, encoding='utf-8') as f:
        return json.load(f)


def skriv(p, d):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(d, f, ensure_ascii=False)


class MinaKurser:
    """Databasen och fillagret i Mina kurser. Allt en körning skriver går hit."""
    def __init__(self, mapp):
        self.doc, self.blob, self.n = {}, os.path.join(mapp, '_blob'), 0
        os.makedirs(self.blob, exist_ok=True)

    def get(self, vag):
        return self.doc.get(vag, {}).get('data')

    def version(self, vag):
        return self.doc.get(vag, {}).get('version')

    def lista(self, samling):
        return {v[len(samling) + 1:]: d for v, d in self.doc.items() if v.startswith(samling + '/') and '/' not in v[len(samling) + 1:]}

    def batch(self, skrivningar):
        """Allt eller inget. Ger versionen per dokument."""
        for w in skrivningar:
            vag = w['collection'] + '/' + w['doc_id']
            if self.version(vag) != w.get('if_version') and not (w['op'] == 'update' and 'if_version' not in w):
                raise RuntimeError('nekad: %s har version %s, skrivningen %s' % (vag, self.version(vag), w.get('if_version')))
        for w in skrivningar:
            vag = w['collection'] + '/' + w['doc_id']
            data = w['data'] if 'data' in w else las(w['file_path'])
            if w['op'] == 'update':
                data = dict(self.get(vag), **data)
            self.doc[vag] = {'data': json.loads(json.dumps(data)), 'version': (self.version(vag) or 0) + 1}
        return {w['collection'] + '/' + w['doc_id']: self.version(w['collection'] + '/' + w['doc_id']) for w in skrivningar}

    def set(self, vag, data):
        c, i = vag.rsplit('/', 1)
        w = {'op': 'set', 'collection': c, 'doc_id': i, 'data': data}
        if self.version(vag):
            w['if_version'] = self.version(vag)
        self.batch([w])

    def ladda_upp(self, fil):
        self.n += 1
        i = hashlib.md5(('%d %s' % (self.n, fil)).encode()).hexdigest()
        shutil.copyfile(fil, os.path.join(self.blob, i))
        return i


class Korning:
    """En körning i en ny maskin: tomma mappar, allt som ska minnas kommer ur Mina kurser."""
    def __init__(self, mk, mapp, filer, indata, F):
        self.mk, self.hem, self.filer, self.ind, self.F = mk, mapp, filer, indata, F
        self.arbete, self.kurs, self.ut, self.dist = [os.path.join(mapp, x) for x in ('arbete', 'kurs', 'ut', 'dist')]
        self.karta = os.path.join(self.arbete, 'bilder.json')
        self.versioner = {}

    def kor(self, skript, *arg):
        p = subprocess.run([sys.executable, os.path.join(ROT, 'bygg', skript), *arg], capture_output=True, text=True)
        if p.returncode:
            raise RuntimeError('%s %s: %s %s' % (skript, arg[:1], p.stdout[-600:], p.stderr[-600:]))
        return p.stdout.strip()

    def arg(self, namn, data):
        skriv(os.path.join(self.hem, 'arg', namn + '.json'), data)
        return '@' + os.path.join(self.hem, 'arg', namn + '.json')

    def status(self, **falt):
        self.mk.set('bygg/' + KURS, dict(self.mk.get('bygg/' + KURS) or {}, uppdaterad='2026-12-23T12:00:00Z', **falt))

    def portal(self, vag):
        return self.rot + vag

    def fyll(self):
        r = json.loads(self.kor('grund.py', 'fyll', self.arbete, self.kurs, self.ut, self.karta, KURS, self.arg('versioner', self.versioner)))
        self.rad = r
        return r

    def skicka(self):
        """Påfyllningen, punkt 2 och 3."""
        for fil, bas in (('portal-batch.json', self.rot), ('minakurser-batch.json', 'bygg/%s/' % KURS)):
            for vag, v in self.mk.batch(las(os.path.join(self.ut, fil))).items():
                if vag.startswith(bas):
                    self.versioner[vag[len(bas):]] = v
        self.status(delar=self.rad['status'])

    def lagg_ut(self):
        self.kor('bygg.py', self.kurs, self.dist)
        fil = self.mk.ladda_upp(os.path.join(self.dist, 'kurs.json'))
        self.mk.set('portaler/' + KURS, {'data': fil, 'uppdaterad': '2026-12-23T12:00:00Z'})

    def underagent(self, fil):
        """Svaren ur facit, i resultatfilerna som uppdraget anger. Kartan och Tentakärnan lämnas utan svar (reservläget)."""
        d, F, om = las(fil), self.F, OM if self.ind.get('om') else ''
        for g in d.get('uppgiftsgrupper') or []:
            skriv(g['resultat'], {x['nr']: {'text': F['uppgifter'][x['nr']]['text'] + om, 'svar': F['uppgifter'][x['nr']]['svar'],
                                            'facit_typ': F['uppgifter'][x['nr']]['facit_typ'] or 'svar', 'facit_text': F['uppgifter'][x['nr']]['facit_text'], 'bokfel': None} for x in g['uppgifter']})
        for b in d.get('blad') or []:
            uu = {k[len(b['prefix']):]: v for k, v in F['uppgifter'].items() if k.startswith(b['prefix'])}
            skriv(b['resultat'], {'samling': b['samling'], 'uppgifter': {n: {'avsnitt': v['avsnitt'], 'text': v['text'], 'svar': v['svar'], 'losning': v['svar']} for n, v in uu.items()}})

    def hela(self):
        mk, ind = self.mk, self.ind
        # 1–2: status, platsen, kursposten, filerna och mellanresultaten
        st = mk.get('bygg/' + KURS)
        p = json.loads(self.kor('grund.py', 'plats', self.ut, self.arg('status', st), self.arg('portaler', mk.get('portaler/' + KURS)), KURS, ind['sida']))
        assert p['url'] == SIDA, p
        self.rot = p['rot']
        if ind.get('kalla') == 'portal':
            assert self.kor('grund.py', 'sparr', self.arg('status', st), self.arg('ko', mk.get(self.portal('portal/byggko'))), self.arg('indata', ind), '2026-12-23T12:00:00Z') == 'null'
        if st and st.get('portal'):
            r = json.loads(self.kor('grund.py', 'ko-start', self.arg('ko', mk.get(self.portal('portal/byggko'))), self.arg('indata', ind)))
            if r['skriv']:
                mk.set(self.portal('portal/byggko'), r['ko'])
        inn = os.path.join(self.hem, 'in')
        skriv(os.path.join(inn, 'kurspost.json'), mk.get('kurser/' + KURS))
        shutil.copytree(self.filer, os.path.join(inn, 'filer'))
        for i, d in mk.lista('bygg/%s/resultat' % KURS).items():
            skriv(self.karta if i == 'bilder' else os.path.join(self.arbete, 'resultat', i + '.json'), d['data']['data'])
            self.versioner['resultat/' + i] = d['version']
        for i, d in mk.lista(self.portal('innehall')).items():
            self.versioner['innehall/' + i] = d['version']
        self.status(status='kör', ko_portal=None, kapitel=ind['kapitel'])
        self.kor('grund.py', 'forbered', inn, self.arbete, ind['sida'])
        # 4: grundportalen: bilderna, sidan, påfyllningen, kopplingen
        self.fyll()
        kvar = [x for x in self.kor('bilder.py', 'lista', self.kurs, self.karta).split('\n') if x]
        k = las(self.karta) if os.path.exists(self.karta) else {}
        k.update({os.path.relpath(x, os.path.abspath(self.kurs)): '/_blob/' + mk.ladda_upp(x) for x in kvar})
        skriv(self.karta, k)
        self.nya_bilder = len(kvar)
        assert self.fyll()['utan_adress'] == 0
        self.lagg_ut()
        self.skicka()
        self.status(portal=p['portal'])
        nu = self.portal('installning/bygg')
        skriv(os.path.join(self.ut, 'koppling-nu.json'), {'data': mk.get(nu), 'version': mk.version(nu), 'capabilities': None})
        r = json.loads(self.kor('grund.py', 'koppling', self.ut, os.path.join(self.ut, 'koppling-nu.json'), mk.get('installning/bygg')['trigger'], ind['sida'], KURS, ind['motor']))
        assert r['bygg'] != 'stopp' and r['deklaration'] == 'ok', r
        mk.batch(las(os.path.join(self.ut, 'koppling-batch.json')))
        # 6–8: AI-delarna för kapitlet
        val = {'kapitel': ind['kapitel'], **({'om': True} if ind.get('om') else {})}
        for g in json.loads(self.kor('grund.py', 'grupper', self.arbete, 'bild', self.arg('val', val)))['grupper']:
            self.underagent(g['fil'])
            self.fyll()
            self.skicka()
        # 9–11: slutsteget, klart, kön
        assert self.fyll()['fel'] == 0
        self.lagg_ut()
        self.skicka()
        self.status(status='klar', sammanfattning='Kapitel %s byggt.' % ind['kapitel'][0])
        r = json.loads(self.kor('grund.py', 'ko-efter', self.arg('ko', mk.get(self.portal('portal/byggko'))), self.arg('indata', ind), 'ok', self.arg('poster', [])))
        mk.set(self.portal('portal/byggko'), r['ko'])
        self.status(ko_portal=r['ko_portal'])
        return r


def kedja(ut):
    pk = os.path.join(ut, 'material')
    F = gor.gor(pk)
    post, filer = las(os.path.join(pk, 'kurspost.json')), os.path.join(ut, 'filer')
    os.makedirs(filer)
    for n, f in enumerate((f for lista in post['filer'].values() for f in lista), 1):
        f['id'] = 'f%02d' % n
        shutil.copyfile(os.path.join(pk, 'filer', f.get('fil', f['namn'])), os.path.join(filer, f['id'] + '.pdf'))
    post.update(skapad='2026-12-23T10:00:00Z', uppdaterad='2026-12-23T10:00:00Z')
    mk = MinaKurser(ut)
    mk.set('installning/bygg', {'trigger': TRIGGER, 'sida': SIDA, 'motor': MOTOR, 'modell': 'sonnet'})
    mk.set('kurser/' + KURS, post)
    skriv(os.path.join(ut, 'lage-0.json'), {v: d['data'] for v, d in mk.doc.items()})
    bas = {'sida': SIDA, 'kurs': KURS, 'del': 'grund', 'motor': MOTOR, 'modell_skriv': 'sonnet'}
    ut_k = []
    for n, x in enumerate(({'kapitel': ['1']}, {'kapitel': ['2'], 'kalla': 'portal'}, {'kapitel': ['1'], 'om': True}), 1):
        k = Korning(mk, os.path.join(ut, 'korning-%d' % n), filer, dict(bas, **x), F)
        k.hela()
        ut_k.append(k)
        skriv(os.path.join(ut, 'lage-%d.json' % n), {v: d['data'] for v, d in mk.doc.items()})
    return mk, ut_k


if __name__ == '__main__':
    mk, k = kedja(os.path.abspath(sys.argv[1]))
    print('Kedjan klar: %d dokument, %d filer, nya bilder per körning: %s' % (len(mk.doc), len(glob.glob(mk.blob + '/*')), [x.nya_bilder for x in k]))
