"""Var portalen ligger: i Mina kurser (nya kurser) eller i en egen artefakt (byggda före BESLUT 2026-12-23)."""
import json, os, subprocess, sys

ROT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROT, 'bygg'))
import bygg_uppstart, grund, videor  # noqa: E402

MK, GAMMAL, MOTOR = 'https://claude.ai/artifact/mk', 'https://claude.ai/artifact/gammal', 'https://claude.ai/artifact/motor'
HAR = {'url': MK, 'rot': 'portaler/k1/', 'portal': '#p-k1'}


def test_ny_kurs_flyttad_kurs_och_gammal_portal(tmp_path):
    ut = str(tmp_path)
    assert grund.plats(ut, None, False, 'k1', MK) == HAR
    assert grund.plats(ut, {'portal': None}, False, 'k1', MK) == HAR
    assert grund.plats(ut, {'portal': '#p-k1'}, True, 'k1', MK) == HAR
    assert grund.plats(ut, {'portal': GAMMAL}, True, 'k1', MK) == HAR, 'kursen är flyttad hit: den gamla portalen rörs inte'
    assert grund.rot(ut) == 'portaler/k1/'
    assert grund.plats(ut, {'portal': GAMMAL}, False, 'k1', MK) == {'url': GAMMAL, 'rot': '', 'portal': GAMMAL}
    assert grund.rot(ut) == ''


def test_portaler_dokumentet_maste_ha_en_fil(tmp_path):
    """Finns inget dokument kan läsningen ge ett svar som ändå är JSON. Då ligger kursen inte här."""
    def kor(dok):
        p = subprocess.run([sys.executable, os.path.join(ROT, 'bygg', 'grund.py'), 'plats', str(tmp_path),
                            json.dumps({'portal': GAMMAL}), json.dumps(dok), 'k1', MK], capture_output=True, text=True, check=True)
        return json.loads(p.stdout)['url']
    for dok in (None, {}, {'exists': False}, {'exists': False, 'data': None}, {'data': ''}):
        assert kor(dok) == GAMMAL, dok
    for dok in ({'data': 'ab12', 'uppdaterad': 'x'}, {'exists': True, 'version': 2, 'data': {'data': 'ab12'}}):
        assert kor(dok) == MK, dok


def test_konstigt_kurs_id_stoppas(tmp_path):
    for k in ('../k2', 'a/b', '', None):
        try:
            grund.plats(str(tmp_path), None, False, k, MK)
        except ValueError:
            continue
        raise AssertionError(k)


def test_kopplingen_hamnar_i_kursens_del_och_ror_inte_deklarationen(tmp_path):
    ut = str(tmp_path)
    grund.plats(ut, None, False, 'k1', MK)
    r = grund.koppling(ut, {'data': None, 'version': None, 'capabilities': {'db': {}}}, 'trig_1', MK, 'k1', MOTOR)
    assert r == {'bygg': 'skrivs', 'deklaration': 'ok', 'batch': 1}
    w = json.load(open(os.path.join(ut, 'koppling-batch.json')))[0]
    assert (w['collection'], w['doc_id']) == ('portaler/k1/installning', 'bygg')
    assert not os.path.exists(os.path.join(ut, 'deklaration.json'))


def test_videobatchen_hamnar_i_kursens_del(tmp_path):
    arb, ut = str(tmp_path / 'arbete'), str(tmp_path / 'ut')
    os.makedirs(os.path.join(arb, 'resultat'))
    json.dump({'kapitel': '4', 'videor': []}, open(os.path.join(arb, 'resultat', 'videor-kap4.json'), 'w'))
    grund.plats(ut, None, False, 'k1', MK)
    videor.batch(arb, ut, 'k1', {'innehall/videor-kap4': 3}, ['4'])
    p = json.load(open(os.path.join(ut, 'portal-batch.json')))
    assert [(w['collection'], w['doc_id'], w['if_version']) for w in p] == [('portaler/k1/innehall', 'videor-kap4', 3)]


def test_kommandot(tmp_path):
    p = subprocess.run([sys.executable, os.path.join(ROT, 'bygg', 'grund.py'), 'plats', str(tmp_path), 'null', 'null', 'k1', MK], capture_output=True, text=True, check=True)
    assert json.loads(p.stdout) == HAR


def test_mina_kurser_har_kurssidan_utan_data(tmp_path):
    bygg_uppstart.bygg(str(tmp_path))
    k = (tmp_path / 'kurs.html').read_text(encoding='utf-8')
    assert k.startswith('<!doctype html>') and '<script id="kursdata" type="application/json">null</script>' in k and '{{' not in k.split('</style>')[0]
    assert '"permissions":["overlay","menu-bar"]' in (tmp_path / 'index.html').read_text(encoding='utf-8')
