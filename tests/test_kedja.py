"""Hela byggkedjan utan AI (tests/kedja.py): en ny kurs byggs, byggs på och byggs om i Mina kurser."""
import json, os

import kedja


def test_ny_kurs_nasta_kapitel_och_ombygge(tmp_path):
    mk, korningar = kedja.kedja(str(tmp_path))
    assert mk.get('bygg/' + kedja.KURS)['portal'] == '#p-' + kedja.KURS
    utanfor = [v for v in mk.doc if not v.startswith(('portaler/' + kedja.KURS, 'bygg/' + kedja.KURS)) and v not in ('kurser/' + kedja.KURS, 'installning/bygg')]
    assert not utanfor, 'allt ligger i kursens egna delar'
    nu = mk.get('portaler/%s/installning/bygg' % kedja.KURS)
    assert (nu['trigger'], nu['sida'], nu['motor']) == (kedja.TRIGGER, kedja.SIDA, kedja.MOTOR), 'kursen startar byggen med samma persons adresser'
    assert korningar[0].nya_bilder > 0 and korningar[2].nya_bilder == 0, 'bilderna laddas upp en gång'
    with open(os.path.join(mk.blob, mk.get('portaler/' + kedja.KURS)['data']), encoding='utf-8') as f:
        uu = json.load(f)['uppgifter']
    assert all(u['inlast'] and u['text'].endswith(kedja.OM) == n.startswith('1.') for n, u in uu.items() if n[:2] in ('1.', '2.'))
