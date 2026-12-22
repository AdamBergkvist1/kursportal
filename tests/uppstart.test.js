// node --test tests/*.test.js — uppstartens logik
const test = require('node:test');
const assert = require('node:assert');
const U = require('../uppstart/logik.js');

test('stegen i beslutad ordning, bara kursen kan inte hoppas över', () => {
  assert.deepStrictEqual(U.STEG.map((s) => s.id), ['kurs', 'tentor', 'bok', 'videor', 'kursplan', 'schema', 'info', 'val', 'klart']);
  assert.ok(!/\b(jag|mig)\b/i.test(JSON.stringify(U.STEG)), 'opersonlig ton');
});

test('filtyper: PDF och bilder tas emot, annat får ett tips', () => {
  assert.deepStrictEqual(U.filtyp('Tenta 2024.PDF'), { ok: true, typ: 'application/pdf', ext: 'pdf' });
  assert.strictEqual(U.filtyp('sida.jpeg').typ, 'image/jpeg');
  assert.strictEqual(U.filtyp('anteckningar.md').typ, 'text/markdown');
  assert.match(U.filtyp('kursplan.docx').tips, /PDF/);
  assert.match(U.filtyp('kurssida.html').tips, /Skriv ut/);
  assert.match(U.filtyp('IMG_1.HEIC').tips, /JPG/);
  assert.match(U.filtyp('allt.zip').tips, /Packa upp/);
  assert.strictEqual(U.filtyp('utan_andelse').ok, false);
});

test('stora PDF:er delas i jämna sidintervall under gränsen', () => {
  assert.deepStrictEqual(U.delaPlan(300, 10e6), [[0, 299]]);
  const p = U.delaPlan(300, 50 * 1048576);
  assert.strictEqual(p.length, 3);
  assert.deepStrictEqual(p[0][0], 0); assert.deepStrictEqual(p[p.length - 1][1], 299);
  for (let i = 1; i < p.length; i++) assert.strictEqual(p[i][0], p[i - 1][1] + 1, 'inga glapp');
  assert.strictEqual(U.delaPlan(2, 100 * 1048576).length, 2, 'aldrig fler delar än sidor');
  assert.strictEqual(U.storlek(1536), '2 kB');
  assert.strictEqual(U.storlek(25 * 1048576), '25,0 MB');
});

test('stegets läge ur svaren', () => {
  const s = { namn: ' Linjär algebra II ', filer: { tentor: [{ id: 'a' }], lektioner: [{ id: 'b' }] }, hoppat: { kursplan: true, tentor: true }, lankar: { videor: [] }, installningar: { videosok: true }, tentadatum: '2027-03-15', besokt: { val: true } };
  assert.strictEqual(U.lage(s, 'kurs'), 'klart');
  assert.strictEqual(U.lage(s, 'tentor'), 'klart', 'filer vinner över överhoppat');
  assert.strictEqual(U.lage(s, 'bok'), 'klart', 'lektionsblad räcker');
  assert.strictEqual(U.lage(s, 'videor'), 'klart', 'videosök räknas');
  assert.strictEqual(U.lage(s, 'kursplan'), 'hoppat');
  assert.strictEqual(U.lage(s, 'schema'), 'klart');
  assert.strictEqual(U.lage(s, 'info'), 'tomt');
  assert.strictEqual(U.lage({ installningar: { canvas: true } }, 'info'), 'klart', 'Canvas räknas');
  assert.strictEqual(U.lage(s, 'val'), 'klart');
  assert.strictEqual(U.lage({}, 'kurs'), 'tomt');
  assert.ok(!U.kanBygga({ namn: '  ' })); assert.ok(U.kanBygga(s));
  const sm = U.sammanfattning(s);
  assert.deepStrictEqual(sm.map((x) => x.id), ['kurs', 'tentor', 'bok', 'videor', 'kursplan', 'schema', 'info']);
});

test('videolänkar: bara YouTube, dubbletter bort', () => {
  const r = U.videolankar('https://www.youtube.com/playlist?list=PL1\nyoutu.be/abc  https://youtu.be/abc\nhttps://vimeo.com/1\nhttp://youtube.com/@3blue1brown');
  assert.deepStrictEqual(r.ok, ['https://www.youtube.com/playlist?list=PL1', 'https://youtu.be/abc', 'https://youtube.com/@3blue1brown']);
  assert.deepStrictEqual(r.fel, ['https://vimeo.com/1']);
  assert.deepStrictEqual(U.videolankar('').ok, []);
});

test('kurs.json enligt dataformatet', () => {
  const k = U.kursJson({ namn: 'Linjär algebra II', kod: '1MA351', tentadatum: '2027-03-15', filer: { bok: [{}] }, hoppat: { tentor: true }, installningar: { figur: '3d', ledtrad: false, plan: true, canvas: true } });
  assert.strictEqual(k.namn, 'Linjär algebra II'); assert.strictEqual(k.kod, '1MA351'); assert.strictEqual(k.larosate, null);
  assert.deepStrictEqual(k.underlag, { tentor: 'overhoppat', bok: 'tillagt', videor: 'overhoppat', kursplan: 'overhoppat', schema: 'tillagt', info: 'tillagt' });
  assert.deepStrictEqual(k.installningar, { figur: '3d', ledtrad: false, plan: true, videosok: false, intuition: false, canvas: true });
  assert.strictEqual(k.varningar.length, 1);
  assert.strictEqual(U.kursJson({ namn: 'X', tentadatum: '2027-13-40' }).tentadatum, null);
  assert.strictEqual(U.kursJson({ namn: 'X' }).installningar.ledtrad, true, 'ledtråd på som standard');
});

test('id och datum', () => {
  assert.strictEqual(U.nyttId('Linjär algebra II', 'ab12c'), 'linjar-algebra-ii-ab12c');
  assert.strictEqual(U.nyttId('', 'x'), 'kurs-x');
  assert.ok(U.giltigtDatum('2027-03-15')); assert.ok(!U.giltigtDatum('15/3'));
});

test('inklistrad text och övrigt material räknas', () => {
  assert.strictEqual(U.lage({ text: { kursplan: 'Lärandemål …' } }, 'kursplan'), 'klart');
  assert.strictEqual(U.lage({ text: { kursplan: '   ' } }, 'kursplan'), 'tomt');
  assert.strictEqual(U.lage({ text: { info: 'Tentan äger rum …' } }, 'info'), 'klart');
  assert.strictEqual(U.lage({ filer: { ovrigt: [{ id: 'x' }] } }, 'info'), 'klart');
  assert.deepStrictEqual(U.GRUPPER.map((g) => g[0]), ['tentor', 'bok', 'lektioner', 'kursplan', 'schema', 'info', 'ovrigt']);
});

test('bygget: uppskattad tid och läge', () => {
  const u = U.uppskattning({ filer: { bok: [{ namn: 'k.pdf' }], tentor: [{ namn: '2024-01-05.pdf' }, { namn: '2024-01-05losn.pdf' }, { namn: '2024-03-11.pdf' }], lektioner: [{ namn: 'arbetsblad_1.pdf' }, { namn: 'arbetsblad_1_losningar.pdf' }, { namn: 'R3 (2).pdf' }] } });
  assert.deepStrictEqual(u, { minuter: 4 + 1 + 1, tentor: 2, blad: 2, bok: true });
  assert.strictEqual(U.tidText(42), 'ca 40 minuter');
  assert.strictEqual(U.tidText(95), 'ca 1,5 timmar');
  const nu = Date.parse('2026-11-03T10:00:00Z');
  assert.strictEqual(U.byggLage(null, nu), 'ingen');
  assert.strictEqual(U.byggLage({ status: 'kor', uppdaterad: '2026-11-03T09:50:00Z' }, nu), 'kor');
  assert.strictEqual(U.byggLage({ status: 'kör', uppdaterad: '2026-11-03T09:20:00Z' }, nu), 'tyst');
  assert.strictEqual(U.byggLage({ status: 'startar', uppdaterad: '2026-11-03T09:58:00Z' }, nu), 'startar');
  assert.strictEqual(U.byggLage({ status: 'klar' }, nu), 'klar');
  assert.strictEqual(U.byggLage({ status: 'kor', uppdaterad: '2026-11-03T09:20:00Z' }, nu, nu - 60000), 'kor', 'en ändring sidan själv såg nyss räknas, även om körningens klocka ligger efter');
  assert.strictEqual(U.BYGGORDNING.length, 9);
  assert.deepStrictEqual(U.BYGGORDNING.slice(0, 4), ['motor', 'hamta', 'forbered', 'grundportal'], 'portalen publiceras före AI-stegen');
  assert.ok(U.BYGGORDNING.every((id) => U.BYGGSTEG[id]), 'varje steg har en rubrik');
  assert.strictEqual(U.BYGGSTEG.videor, 'Videoförslag');
});

test('gissaGrupp: filnamnet avgör (FORBATTRINGAR 15)', () => {
  const g = (namn, info) => U.gissaGrupp(namn, info).grupp;
  assert.strictEqual(g('Tenta 2023-08-15.pdf'), 'tentor');
  assert.strictEqual(g('omtenta_linalg.pdf'), 'tentor');
  assert.strictEqual(g('Exam January.pdf'), 'tentor');
  assert.strictEqual(g('dugga2.pdf'), 'tentor');
  assert.strictEqual(g('2024-01-05.pdf'), 'tentor', 'bara ett datum ger Tentor');
  assert.strictEqual(g('230815.pdf'), 'tentor', 'kort datum');
  assert.strictEqual(g('Kursplan 1MA351.pdf'), 'kursplan');
  assert.strictEqual(g('syllabus.pdf'), 'kursplan');
  assert.strictEqual(g('TimeEdit_export.pdf'), 'schema');
  assert.strictEqual(g('Schema VT27.pdf'), 'schema');
  assert.strictEqual(g('arbetsblad_1.pdf'), 'lektioner');
  assert.strictEqual(g('Lektion 3.pdf'), 'lektioner');
  assert.strictEqual(g('ovning4.pdf'), 'lektioner');
  assert.strictEqual(g('R3 (2).pdf'), 'lektioner', 'räkneövning som i bygg/filer.py');
  assert.strictEqual(g('Kurs-PM.pdf'), 'info');
  assert.strictEqual(g('studiehandledning.pdf'), 'info');
  assert.strictEqual(g('kursinfo vt27.pdf'), 'info');
});

test('gissaGrupp: lösningar följer sin tenta eller sitt blad', () => {
  const r = U.gissaGrupp('2024-01-05losn.pdf');
  assert.deepStrictEqual([r.grupp, r.losning, r.osaker], ['tentor', true, false]);
  assert.strictEqual(U.gissaGrupp('arbetsblad_1_losningar.pdf').grupp, 'lektioner');
  assert.strictEqual(U.gissaGrupp('Tenta 2023-08-15 facit.pdf').grupp, 'tentor');
  assert.strictEqual(U.gissaGrupp('arbetsblad_1.pdf').losning, false);
});

test('gissaGrupp: strukturen och titeln', () => {
  assert.strictEqual(U.gissaGrupp('linalg.pdf', { sidor: 320, bokmarken: 40 }).grupp, 'bok');
  assert.strictEqual(U.gissaGrupp('linalg.pdf', { sidor: 4 }).grupp, 'ovrigt');
  assert.strictEqual(U.gissaGrupp('Kompendium.pdf').grupp, 'bok');
  assert.strictEqual(U.gissaGrupp('dokument1.pdf', { titel: 'Tentamen i Linjär algebra II' }).grupp, 'tentor', 'titeln som extra namn');
  assert.strictEqual(U.gissaGrupp('Tenta 2023-08-15.pdf', { sidor: 200 }).grupp, 'tentor', 'namnet vinner över sidantalet');
});

test('gissaGrupp: säkert reservläge', () => {
  assert.deepStrictEqual(U.gissaGrupp('scan0001.pdf'), { grupp: 'ovrigt', osaker: true, losning: false });
  const motstridig = U.gissaGrupp('Tenta schema.pdf');
  assert.deepStrictEqual([motstridig.grupp, motstridig.osaker], ['ovrigt', true]);
  assert.strictEqual(U.gissaGrupp('').grupp, 'ovrigt');
  assert.strictEqual(U.gissaGrupp('Tenta 2023-08-15.pdf').osaker, false);
  assert.strictEqual(U.gissaGrupp('2099-99-99.pdf').grupp, 'ovrigt', 'ogiltigt datum är inget datum');
  assert.ok(U.GRUPPER.some((x) => x[0] === U.gissaGrupp('x').grupp));
});

test('hjulet: vinklar som i dragshift/radial.py', () => {
  assert.deepStrictEqual(U.HJUL, { R_UT: 158, R_IN: 60, NAV: 50, GLIPA: 3.2 });
  const [a0, a1] = U.hjulVinklar(7, 0);
  assert.ok(Math.abs((a0 + a1) / 2 - 90) < 1e-9, 'första delen mitt på klockan tolv');
  assert.ok(Math.abs(a1 - a0 - (360 / 7 - 3.2)) < 1e-9, 'glipan dras av');
  assert.ok(U.hjulVinklar(7, 1)[0] < a0, 'sedan medurs');
});

test('hjulTraff: nav, utanför och delarna (skärmens y nedåt)', () => {
  assert.strictEqual(U.hjulTraff(0, 0, 7), -2);
  assert.strictEqual(U.hjulTraff(53, 0, 7), -2, 'navet har 4 px marginal');
  assert.strictEqual(U.hjulTraff(0, -100, 7), 0, 'rakt upp är första delen');
  assert.strictEqual(U.hjulTraff(100, 0, 7), 2, 'klockan tre');
  assert.strictEqual(U.hjulTraff(-100, 0, 7), 5, 'klockan nio');
  assert.strictEqual(U.hjulTraff(-100, -60, 7), 6, 'uppe till vänster är sista delen');
  assert.strictEqual(U.hjulTraff(0, -187, 7), 0, 'upp till 30 px utanför räknas');
  assert.strictEqual(U.hjulTraff(0, -189, 7), -1);
  assert.strictEqual(U.hjulTraff(0, -100, 0), -1, 'inga delar');
  for (let i = 0; i < 7; i++) {
    const [b0, b1] = U.hjulVinklar(7, i), m = (b0 + b1) / 2 * Math.PI / 180;
    assert.strictEqual(U.hjulTraff(110 * Math.cos(m), -110 * Math.sin(m), 7), i, 'mitten av del ' + i);
  }
});

test('hjulSektor: SVG-väg kring mitten', () => {
  const d = U.hjulSektor(60, 158, 0, 90);
  assert.match(d, /^M158 0 A158 158 0 0 0 0 -158 L0 -60 A60 60 0 0 1 60 0 Z$/);
  assert.match(U.hjulSektor(60, 158, 0, 200), / A158 158 0 1 0 /, 'stora bågen');
});

test('sorteringsrad efter släpp på navet', () => {
  assert.strictEqual(U.sorteringsrad({ tentor: 8, bok: 1, kursplan: 1, ovrigt: 2 }, 2), '12 filer: 8 tentor, 1 kursbok, 1 kursplan, 2 osäkra i Övrigt');
  assert.strictEqual(U.sorteringsrad({ lektioner: 1 }, 0), '1 fil: 1 lektionsblad');
  assert.strictEqual(U.sorteringsrad({ ovrigt: 3 }, 1), '3 filer: 2 övrigt, 1 osäker i Övrigt');
  assert.strictEqual(U.sorteringsrad({ tentor: 1, schema: 2, info: 1 }, 0), '4 filer: 1 tenta, 2 scheman, 1 kursinformation');
});

test('bygget: kapitelLage ur delar.kapitel_lista', () => {
  assert.strictEqual(U.kapitelLage(null), null);
  assert.strictEqual(U.kapitelLage({}), null);
  assert.strictEqual(U.kapitelLage({ delar: {} }), null);
  assert.deepStrictEqual(U.kapitelLage({ delar: { kapitel_lista: [{ nr: '1', klar: true }, { nr: '2', klar: false }, { nr: '3', klar: false }] } }),
    { lista: [{ nr: '1', klar: true }, { nr: '2', klar: false }, { nr: '3', klar: false }], klara: 1, totalt: 3, nasta: '2' });
  const alla = U.kapitelLage({ delar: { kapitel_lista: [{ nr: '1', klar: true }] } });
  assert.deepStrictEqual([alla.klara, alla.totalt, alla.nasta], [1, 1, null]);
});

test('bygget: byggVal, vad startknappen gör', () => {
  const lista = [{ nr: '1', klar: true }, { nr: '2', klar: false }];
  const med = { status: 'klar', portal: 'https://p', delar: { kapitel_lista: lista } };
  assert.strictEqual(U.byggVal(med, 'kor'), null);
  assert.strictEqual(U.byggVal(med, 'startar'), null);
  assert.deepStrictEqual(U.byggVal(null, 'ingen'), { text: 'Bygg grunden', kapitel: null });
  assert.deepStrictEqual(U.byggVal({ status: 'klar' }, 'klar'), { text: 'Bygg grunden', kapitel: null }, 'ingen portal: grunden först');
  assert.deepStrictEqual(U.byggVal({ status: 'fel', kapitel: ['2'] }, 'fel'), { text: 'Bygg grunden', kapitel: null }, 'ingen portal: grunden först');
  assert.deepStrictEqual(U.byggVal({ status: 'fel', portal: 'https://p', kapitel: ['2'] }, 'fel'), { text: 'Fortsätt bygget', kapitel: ['2'] });
  assert.deepStrictEqual(U.byggVal({ status: 'kor', portal: 'https://p' }, 'tyst'), { text: 'Fortsätt bygget', kapitel: null });
  assert.deepStrictEqual(U.byggVal(med, 'klar'), { text: 'Bygg kapitel 2', kapitel: ['2'] });
  assert.strictEqual(U.byggVal({ status: 'klar', portal: 'https://p', delar: { kapitel_lista: [{ nr: '1', klar: true }] } }, 'klar'), null);
  assert.deepStrictEqual(U.byggVal({ status: 'klar', portal: 'https://p' }, 'klar'), { text: 'Bygg nästa kapitel', kapitel: null });
});

test('bygget: delarRader', () => {
  assert.deepStrictEqual(U.delarRader(), []);
  assert.deepStrictEqual(U.delarRader({ kapitel: [2, 5], tentor: [13, 13], blad: [3, 8] }), ['Kapitel 2 av 5', 'Tentor 13 av 13', 'Blad 3 av 8']);
  assert.deepStrictEqual(U.delarRader({ kapitel: [1, 2], tentor: [13, 13], blad: [0, 0] }), ['Kapitel 1 av 2', 'Tentor 13 av 13']);
  assert.deepStrictEqual(U.delarRader({ kapitel: [1, 2] }), ['Kapitel 1 av 2']);
});

test('bygget: uppskattning för ett kapitel efter det första', () => {
  assert.deepStrictEqual(U.uppskattning({ filer: { bok: [{ namn: 'k.pdf' }] } }, true).minuter, 4);
  assert.strictEqual(U.uppskattning({ filer: { bok: [{ namn: 'k.pdf' }] } }, false).minuter, 4);
  assert.strictEqual(U.uppskattning({ filer: { bok: [{ namn: 'k.pdf' }] } }).minuter, 4);
  assert.strictEqual(U.uppskattning({ filer: { bok: [{ namn: 'k.pdf' }] }, installningar: { videosok: true } }, true).minuter, 5);
});

test('bygget: uppskattningen kalibrerad mot provkursen 2026-12-01 (5 tentor, 3 blad, videosök: 6,5 min)', () => {
  const t = ['2026-01-12', '2025-08-20', '2025-01-14', 'Provtenta', '2024-10-28'].map(n => ({ namn: n + '.pdf' }));
  const k = { filer: { bok: [{ namn: 'k.pdf' }], tentor: t, lektioner: [1, 2, 3].map(i => ({ namn: 'arbetsblad_' + i + '.pdf' })) }, installningar: { videosok: true } };
  assert.strictEqual(U.uppskattning(k).minuter, 9);
  assert.strictEqual(U.tidText(U.uppskattning(k).minuter), 'ca 10 minuter');
  assert.strictEqual(U.tidText(U.uppskattning(k, true).minuter), 'ca 5 minuter');
});

test('videoRad: raden "Videoförslag till kapitel N" när förslag finns och bygget inte pågår', () => {
  const b = { videoforslag: { kapitel: '3', antal: 7 } };
  assert.deepStrictEqual(U.videoRad(b, 'klar'), { text: 'Videoförslag till kapitel 3', hash: '#kap-3' });
  assert.deepStrictEqual(U.videoRad(b, 'fel'), { text: 'Videoförslag till kapitel 3', hash: '#kap-3' });
  assert.strictEqual(U.videoRad({ videoforslag: { kapitel: '3', antal: 0 } }, 'klar'), null, 'antal 0');
  assert.strictEqual(U.videoRad({ videoforslag: null }, 'klar'), null, 'null');
  assert.strictEqual(U.videoRad({}, 'klar'), null, 'saknas');
  assert.strictEqual(U.videoRad(null, 'ingen'), null, 'inget dokument');
  assert.strictEqual(U.videoRad(b, 'kor'), null, 'bygget kör');
  assert.strictEqual(U.videoRad(b, 'startar'), null, 'bygget startar');
});

test('koKapitel: vilket kapitel "Lägg i kö" lägger till medan ett bygge pågår (BESLUT 2026-11-30)', () => {
  const lista = [{ nr: '1', klar: true }, { nr: '2', klar: false }, { nr: '3', klar: false }, { nr: '4', klar: false }];
  assert.strictEqual(U.koKapitel(null, null), null);
  assert.strictEqual(U.koKapitel({ kapitel: ['2'], delar: {} }, null), null, 'utan kapitellista (första bygget): ingen kö');
  assert.strictEqual(U.koKapitel({ kapitel: ['2'], delar: { kapitel_lista: lista } }, null), '3', 'nästa efter det som byggs');
  assert.strictEqual(U.koKapitel({ kapitel: ['2'], delar: { kapitel_lista: lista } }, { poster: [{ typ: 'kapitel', nr: '3' }] }), '4', 'hoppar över det som redan står i kön');
  assert.strictEqual(U.koKapitel({ kapitel: null, delar: { kapitel_lista: lista } }, null), '3', 'utan kapitel byggs det första olästa');
  assert.strictEqual(U.koKapitel({ kapitel: ['3'], delar: { kapitel_lista: lista.slice(0, 3) } }, { poster: [{ typ: 'kapitel', nr: '2' }] }), null, 'inget kvar');
});

test('bygget: loggens klockslag i lokal tid, inte UTC (Adam 2026-12-01: en timme fel)', () => {
  const tz = process.env.TZ; process.env.TZ = 'Europe/Stockholm';
  try {
    assert.strictEqual(U.klocka('2026-12-01T12:21:00Z'), '13:21');
    assert.strictEqual(U.klocka('2026-07-01T12:21:00.500Z'), '14:21');
    assert.strictEqual(U.klocka(''), '');
    assert.strictEqual(U.klocka('inte en tid'), '');
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});

test('kort 6.6/02: nästa i portalens kö står på tur (BESLUT 2026-12-01, variant B)', () => {
  const nu = Date.parse('2026-12-01T13:30:00Z'), k3 = { typ: 'kapitel', nr: '3' };
  const b = { status: 'klar', portal: 'https://p', ko_portal: [k3, { typ: 'kapitel', nr: '4' }], delar: { kapitel_lista: [{ nr: '1', klar: true }, { nr: '2', klar: true }, { nr: '3', klar: false }] } };
  assert.strictEqual(U.byggLage(b, nu), 'vantar');
  assert.strictEqual(U.byggLage(Object.assign({}, b, { ko_portal: [] }), nu), 'klar', 'tom kö: klar som förut');
  assert.strictEqual(U.byggLage(Object.assign({}, b, { status: 'fel' }), nu), 'fel', 'fel går före');
  assert.strictEqual(U.byggLage(Object.assign({}, b, { status: 'kör', uppdaterad: '2026-12-01T13:29:00Z' }), nu), 'kor', 'nästa körning har börjat');
  assert.strictEqual(U.byggVal(b, 'vantar'), null, 'ingen Bygg-knapp medan något står på tur');
  assert.strictEqual(U.videoRad(Object.assign({ videoforslag: { kapitel: '2', antal: 3 } }, b), 'vantar'), null);
  assert.deepStrictEqual(U.paTur(b), { rubrik: 'Kapitel 3 står på tur', kapitel: '3' });
  assert.deepStrictEqual(U.paTur({ ko_portal: [{ typ: 'avsnitt', nr: '2.4' }] }), { rubrik: 'Avsnitt 2.4 står på tur', kapitel: '2' });
  assert.strictEqual(U.paTur({ ko_portal: [] }), null);
  assert.strictEqual(U.paTur(null), null);
});

test('kort 6.7/02: Ny kurs på en sida, fem delar med de gamla stegen inuti', () => {
  assert.deepStrictEqual(U.DELAR.map((d) => d.id), ['tentor', 'bok', 'videor', 'ovrigt', 'val']);
  assert.deepStrictEqual(U.DELAR.find((d) => d.id === 'ovrigt').steg, ['kursplan', 'schema', 'info']);
  // gamla länkar #k-<kurs>/<steg> leder till rätt del
  assert.strictEqual(U.delForSteg('schema'), 'ovrigt');
  assert.strictEqual(U.delForSteg('info'), 'ovrigt');
  assert.strictEqual(U.delForSteg('val'), 'val');
  assert.strictEqual(U.delForSteg('tentor'), 'tentor');
  assert.strictEqual(U.delForSteg('klart'), 'bygg');
  assert.strictEqual(U.delForSteg('kurs'), null);
  assert.strictEqual(U.delForSteg('okänt'), null);
  assert.ok(!/\b(jag|mig)\b/i.test(JSON.stringify(U.DELAR)), 'opersonlig ton');
});

test('kort 6.7/02: delarnas läge och korta rad', () => {
  const tom = { namn: 'X' };
  const d0 = U.delar(tom);
  assert.deepStrictEqual(d0.map((d) => d.lage), ['tomt', 'tomt', 'tomt', 'tomt', 'klart'], 'Inställningar har alltid standardvärden');
  assert.deepStrictEqual(d0.filter((d) => d.oppen).map((d) => d.id), ['tentor'], 'före släpp: Gamla tentor utfälld');
  d0.forEach((d) => assert.ok(d.rad.length > 3 && d.rad.length < 60, 'kort rad: ' + d.rad));
  const k = { namn: 'X', tentadatum: '2027-01-15',
    filer: { tentor: [{ namn: 'tenta-2024-06-03.pdf' }, { namn: 'tenta-2024-06-03-losning.pdf' }, { namn: 'Provtenta.pdf', provtenta: true }],
      bok: [{ namn: 'kompendium.pdf' }], lektioner: [{ namn: 'l1.pdf' }, { namn: 'l2.pdf' }], kursplan: [{ namn: 'kp.pdf' }], ovrigt: [{ namn: 'anteckningar.txt' }] },
    installningar: { videosok: true, figur: '3d', ledtrad: true, plan: true } };
  const d = U.delar(k), rad = (id) => d.find((x) => x.id === id).rad;
  assert.deepStrictEqual(d.map((x) => x.lage), ['klart', 'klart', 'klart', 'klart', 'klart']);
  assert.deepStrictEqual(d.filter((x) => x.oppen).map((x) => x.id), [], 'efter släpp: inget utfällt utan fråga');
  assert.strictEqual(rad('tentor'), '2 tentor, 1 lösning, varav 1 provtenta');
  assert.strictEqual(rad('bok'), '1 kursbok, 2 blad');
  assert.strictEqual(rad('videor'), 'Sök per avsnitt');
  assert.strictEqual(rad('ovrigt'), 'Kursplan, tenta 15 jan, 1 övrig fil');
  assert.strictEqual(rad('val'), '3D-figurer, ledtråd, nedräkning');
  // en stor PDF som delats räknas som en bok
  assert.strictEqual(U.delar({ filer: { bok: [{ namn: 'b (del 1).pdf', delAv: 'a' }, { namn: 'b (del 2).pdf', delAv: 'a' }] } })[1].rad, '1 kursbok');
  // videor: länk räcker, ett reglage räcker
  assert.strictEqual(U.delar({ lankar: { videor: ['https://youtu.be/x'] } })[2].lage, 'klart');
  assert.strictEqual(U.delar({ installningar: { intuition: true } })[2].rad, 'Intuitionsserie');
});

test('kort 6.7/02: filer släppta men inga tentor: Gamla tentor fälls ut med varningen', () => {
  const d = U.delar({ namn: 'X', filer: { bok: [{ namn: 'bok.pdf' }] } });
  assert.deepStrictEqual(d.filter((x) => x.oppen).map((x) => x.id), ['tentor']);
});

test('kort 6.7/02 ticket 02: "Hör de till samma bok?" när flera kursböcker ligger utan svar', () => {
  const f = (namn, extra) => Object.assign({ id: namn, namn: namn }, extra || {});
  assert.strictEqual(U.bokFraga({ filer: { bok: [f('a.pdf')] } }), null, 'en bok: ingen fråga');
  assert.strictEqual(U.bokFraga({ filer: { bok: [f('a.pdf', { delAv: 'x' }), f('a.pdf', { delAv: 'x' })] } }), null, 'en delad PDF är en bok');
  assert.deepStrictEqual(U.bokFraga({ filer: { bok: [f('del2.pdf'), f('del1.pdf')] } }), { antal: 2 });
  assert.deepStrictEqual(U.bokFraga({ filer: { bok: [f('b.pdf'), f('a.pdf', { delAv: 'x' }), f('a.pdf', { delAv: 'x' })] } }), { antal: 2 }, 'delad PDF + en fil = två böcker');
  assert.strictEqual(U.bokFraga({ bokSvar: { flera: 2 }, filer: { bok: [f('a.pdf'), f('b.pdf')] } }), null, 'Två böcker: ingen fråga igen');
  assert.deepStrictEqual(U.bokFraga({ bokSvar: { flera: 2 }, filer: { bok: [f('a.pdf'), f('b.pdf'), f('c.pdf')] } }), { antal: 3 }, 'en bok till: frågan kommer tillbaka');
  // frågan syns i delen och räknas
  const d = U.delar({ namn: 'X', filer: { tentor: [f('t.pdf')], bok: [f('a.pdf'), f('b.pdf')] } }).find((x) => x.id === 'bok');
  assert.strictEqual(d.lage, 'kolla'); assert.strictEqual(d.oppen, true); assert.deepStrictEqual(d.fragor, [{ typ: 'bok', antal: 2 }]);
  // Ja, samma bok: gemensamt delAv, i namnordning (naturlig), delade PDF:er behåller sin inbördes ordning
  const ihop = U.slaIhopBocker([f('Kompendium del 10.pdf'), f('Kompendium del 2.pdf', { delAv: 'x', sidor: [1, 5] }), f('Kompendium del 2.pdf', { delAv: 'x', sidor: [6, 9] }), f('Kompendium del 1.pdf')], 'bok-1');
  assert.deepStrictEqual(ihop.map((x) => x.namn + (x.sidor ? x.sidor[0] : '')), ['Kompendium del 1.pdf', 'Kompendium del 2.pdf1', 'Kompendium del 2.pdf6', 'Kompendium del 10.pdf']);
  assert.ok(ihop.every((x) => x.delAv === 'bok-1' && x.ihop));
  // bokmärken och sidnummer gällde en fil; ihopslagna med en annan skulle de peka fel, så de tas bort (säkert reservläge)
  const bm = U.slaIhopBocker([f('b.pdf'), f('a.pdf', { delAv: 'x', bokmarken: [[0, '1', 2]], sidnummer: [1] })], 'y');
  assert.ok(bm.every((x) => !x.bokmarken && !x.sidnummer));
  assert.strictEqual(U.bokFraga({ filer: { bok: ihop } }), null, 'efter Ja: en bok, ingen fråga');
});

test('byggVy: variant B, läget till vänster och det man kan göra till höger (kort 6.6/05, BESLUT 2026-12-09)', () => {
  const lista = [{ nr: '1', klar: true }, { nr: '2', klar: true }, { nr: '3', klar: false }, { nr: '4', klar: false }];
  const delar = { kapitel_lista: lista };
  const ord = ['motor', 'hamta', 'uppgifter', 'portal'];
  const P = 'https://claude.ai/artifact/p';
  const kor = { status: 'kör', kapitel: ['3'], startad: '2026-12-09T13:03:00Z', ordning: ord, steg: { motor: { lage: 'klar' }, hamta: { lage: 'klar', text: '14 filer' }, uppgifter: { lage: 'kor', text: '18 av 42 uppgifter' } }, delar, portal: P };
  const u = { minuter: 15, tentor: 3, blad: 1 };
  const texter = (c) => (c || []).map((x) => x.text);
  // startar: Nu med tom stegmätare, klockslag och "sidan kan stängas"; ingen startknapp
  let v = U.byggVy(Object.assign({}, kor, { status: 'startar', steg: {} }), 'startar', null, { u });
  assert.deepStrictEqual([v.ton, v.rubrik, v.titel], ['nu', 'Nu', 'Kapitel 3 startar']);
  assert.deepStrictEqual(texter(v.chips), ['startade ' + U.klocka(kor.startad), 'körs i molnet · sidan kan stängas']);
  assert.deepStrictEqual([v.mater.nr, v.mater.av, v.mater.namn, v.mater.steg.map((s) => s.lage)], [1, 4, 'Hämtar mallen', ['', '', '', '']]);
  assert.deepStrictEqual(v.marken.map((m) => m.lage), ['klar', 'klar', 'byggs', ''], 'märkenas lägen är klassnamnen');
  assert.strictEqual(v.gor, null, 'ingen startknapp medan bygget pågår');
  // kör: stegmätaren med steget som kör och delen inom steget; Öppna portalen liten i Nu; Kön till höger
  v = U.byggVy(kor, 'kor', null, { u });
  assert.deepStrictEqual([v.titel, texter(v.chips)], ['Kapitel 3 byggs', ['körs i molnet · sidan kan stängas']]);
  assert.deepStrictEqual([v.mater.nr, v.mater.av, v.mater.namn, v.mater.text, v.mater.steg.map((s) => s.lage)], [3, 4, 'Bokens uppgifter', '18 av 42 uppgifter', ['klar', 'klar', 'kor', '']]);
  assert.ok(Math.abs(v.mater.del - 18 / 42) < 1e-9, 'delen inom steget ur "18 av 42"');
  assert.strictEqual(v.portal, 'sek');
  assert.deepStrictEqual(v.ko, { rader: [], lagg: { nr: '4', stil: 'prim', text: 'Lägg kapitel 4 i kö', efter: 'startar när kapitel 3 är klart' } });
  assert.strictEqual(U.byggVy(kor, 'kor', null, { u, kanKo: false }).ko, null, 'utan connector: ingen kö att lägga i');
  // i kö: raderna med Ta bort ur kön, portalen blir huvudknappen, köknappen sekundär
  v = U.byggVy(kor, 'kor', { poster: [{ typ: 'kapitel', nr: '4' }] }, { u });
  assert.deepStrictEqual(v.marken.map((m) => m.lage), ['klar', 'klar', 'byggs', 'iko'], 'det som står i kön märks');
  assert.deepStrictEqual(v.ko, { rader: [{ typ: 'kapitel', nr: '4', namn: 'Kapitel 4', text: 'startar efter kapitel 3' }], lagg: null });
  assert.strictEqual(v.portal, 'prim');
  v = U.byggVy(Object.assign({}, kor, { delar: { kapitel_lista: lista.concat([{ nr: '5', klar: false }, { nr: '6', klar: false }]) } }), 'kor', { poster: [{ typ: 'kapitel', nr: '4' }, { typ: 'avsnitt', nr: '5.2' }] }, { u });
  assert.deepStrictEqual(v.ko.rader.map((r) => r.namn + ' ' + r.text), ['Kapitel 4 startar efter kapitel 3', 'Avsnitt 5.2 startar efter kapitel 4']);
  assert.deepStrictEqual(v.ko.lagg, { nr: '5', stil: 'sek', text: 'Lägg kapitel 5 i kö', efter: 'startar efter avsnitt 5.2' });
  // första bygget som kör: inga märken, steget som står på tur, inget att öppna
  v = U.byggVy({ status: 'kör', kapitel: null, ordning: ord, steg: {} }, 'kor', null, { u });
  assert.deepStrictEqual([v.titel, v.marken, v.mater.nr, v.mater.namn, v.portal, v.ko], ['Grunden byggs', null, 1, 'Hämtar mallen', '', null]);
  // står på tur: Plugga under tiden med Öppna portalen; inget "Gör så här"
  const klar3 = lista.map((x) => Object.assign({}, x, { klar: x.nr !== '4' }));
  v = U.byggVy(Object.assign({}, kor, { status: 'klar', uppdaterad: '2026-12-09T13:41:00Z', delar: { kapitel_lista: klar3 }, ko_portal: [{ typ: 'kapitel', nr: '4' }] }), 'vantar', null, { u });
  assert.deepStrictEqual([v.ton, v.titel, v.mater], ['patur', 'Kapitel 4 står på tur', null]);
  assert.deepStrictEqual(texter(v.chips), ['kapitel 3 klart ' + U.klocka('2026-12-09T13:41:00Z')]);
  assert.deepStrictEqual(v.marken.map((m) => m.lage), ['klar', 'klar', 'klar', 'patur']);
  assert.strictEqual(v.gor.rubrik, 'Plugga under tiden');
  assert.deepStrictEqual(v.gor.val.map((x) => [x.vad, x.stil, x.text]), [['portal', 'prim', 'Öppna portalen']]);
  assert.deepStrictEqual(texter(v.gor.val[0].chips), ['kapitel 1–3 är klara att plugga', 'kapitel 4 byggs under tiden; startar inom någon minut när portalen är öppen']);
  // klar: blå med grön bock; Öppna kursen huvudknapp, nästa kapitel bredvid med tid och kostnad
  v = U.byggVy(Object.assign({}, kor, { status: 'klar', sammanfattning: '6 avsnitt, 42 uppgifter.', delar: { kapitel_lista: klar3, tentor: [3, 3] }, videoforslag: { kapitel: '3', antal: 4 } }), 'klar', null, { u });
  assert.deepStrictEqual([v.ton, v.rubrik, v.titel, texter(v.chips)], ['klar', 'Nu', 'Kapitel 3 byggt', ['6 avsnitt, 42 uppgifter']]);
  assert.deepStrictEqual(v.video, { text: 'Videoförslag till kapitel 3', hash: '#kap-3', iDetaljer: false });
  assert.strictEqual(v.gor.rubrik, 'Nästa steg');
  assert.deepStrictEqual(v.gor.val.map((x) => [x.vad, x.stil, x.text, x.kapitel || null]), [['kurs', 'prim', 'Öppna kursen', null], ['bygg', 'sek', 'Bygg kapitel 4', ['4']], ['omval', 'sek', 'Bygg om ett kapitel', null]]);
  assert.deepStrictEqual(texter(v.gor.val[1].chips), ['ca 15 minuter', 'Claude-användning']);
  assert.strictEqual(U.byggVy(Object.assign({}, kor, { status: 'klar', sammanfattning: 'Kapitel 3 byggt.', delar: { kapitel_lista: klar3 } }), 'klar', null, { u }).chips.length, 0, 'sammanfattningen upprepar inte rubriken');
  v = U.byggVy({ status: 'klar', portal: P, sammanfattning: 'Grunden är byggd.', delar: { kapitel_lista: lista.map((x) => Object.assign({}, x, { klar: true })), tentor: [6, 6], blad: [4, 4] } }, 'klar', null, { u });
  assert.deepStrictEqual([v.titel, texter(v.chips)], ['Alla 4 kapitel är byggda', ['Tentor 6 av 6', 'Blad 4 av 4']], 'allt byggt: delarna i Nu');
  assert.deepStrictEqual(v.gor.val.map((x) => x.text), ['Öppna kursen', 'Bygg om ett kapitel']);
  assert.strictEqual(U.byggVy({ status: 'klar', portal: P, sammanfattning: '5 kapitel, 22 avsnitt.' }, 'klar', null, { u }).titel, 'Grunden byggd');
  // fel: rubriken säger vad som hände, "Gör så här:" vad som ska göras; felet och videon i Detaljer
  const felb = Object.assign({}, kor, { status: 'fel', fel: 'Tidsgränsen nåddes.', steg: Object.assign({}, kor.steg, { uppgifter: { lage: 'fel', text: '18 av 42 uppgifter' } }), videoforslag: { kapitel: '2', antal: 3 } });
  v = U.byggVy(felb, 'fel', null, { u });
  assert.deepStrictEqual([v.ton, v.ikon, v.titel, v.chips], ['fel', '!', 'Kapitel 3 stannade', []]);
  assert.deepStrictEqual([v.mater.nr, v.mater.text, v.mater.steg.map((s) => s.lage)], [3, '', ['klar', 'klar', 'fel', '']]);
  assert.deepStrictEqual(v.marken.map((m) => m.lage), ['klar', 'klar', 'avbrot', '']);
  assert.strictEqual(v.gor.rubrik, 'Gör så här:');
  assert.deepStrictEqual(v.gor.val.map((x) => [x.vad, x.stil, x.text]), [['bygg', 'prim', 'Fortsätt bygget'], ['portal', 'sek', 'Öppna portalen']]);
  assert.deepStrictEqual(texter(v.gor.val[0].chips), ['det som är gjort sparas', 'ca 15 minuter', 'Claude-användning']);
  assert.deepStrictEqual(texter(v.gor.val[1].chips), ['visar det som redan är byggt']);
  assert.deepStrictEqual([v.video.iDetaljer, v.portal], [true, '']);
  assert.strictEqual(U.byggVy(Object.assign({}, felb, { steg: {} }), 'fel', null, { u }).mater, null, 'fel innan något steg körts: ingen mätare');
  assert.strictEqual(U.byggVy(Object.assign({}, felb, { kapitel: null }), 'fel', null, { u }).titel, 'Bygget av grunden stannade');
  // tyst: hur länge och när det senast hördes; steget som körde blir fel
  v = U.byggVy(Object.assign({}, kor, { uppdaterad: '2026-12-09T13:18:00Z' }), 'tyst', null, { u, nu: Date.parse('2026-12-09T13:43:30Z') });
  assert.deepStrictEqual([v.ton, v.ikon, v.titel, texter(v.chips)], ['fel', '?', 'Inget hörts från bygget på 25 min', ['senast hört ' + U.klocka('2026-12-09T13:18:00Z')]]);
  assert.deepStrictEqual(v.mater.steg.map((s) => s.lage), ['klar', 'klar', 'fel', '']);
  assert.strictEqual(v.gor.rubrik, 'Gör så här:');
  // första bygget: grunden först, innehållet som block, Bygg grunden med tid och kostnad; ingen "sidan kan stängas"
  v = U.byggVy(null, 'ingen', null, { u });
  assert.deepStrictEqual([v.ton, v.rubrik, v.titel, texter(v.chips), v.marken, v.mater], ['vila', 'Första bygget', 'Grunden byggs först', ['sedan ett kapitel i taget'], null, null]);
  assert.deepStrictEqual(v.innehall, ['Kapitel och satser', 'Uppgifter med facit', '3 tentor', '1 blad', 'Avgränsning']);
  assert.deepStrictEqual(U.byggVy(null, 'ingen', null, { u: { minuter: 5, tentor: 1, blad: 0 } }).innehall, ['Kapitel och satser', 'Uppgifter med facit', '1 tenta', 'Avgränsning']);
  assert.deepStrictEqual(v.gor.val.map((x) => [x.vad, x.stil, x.text, !!x.av]), [['bygg', 'prim', 'Bygg grunden', false]]);
  v = U.byggVy(null, 'ingen', null, { u, pakopplat: false });
  assert.deepStrictEqual([v.gor.val[0].av, texter(v.gor.val[0].chips)], [true, ['Bygget är inte påkopplat för den här sidan']], 'inte påkopplat: grå knapp med skälet');
  assert.strictEqual(U.byggVy(null, 'ingen', null, { u, kanBygga: false }).gor.val[0].av, true, 'utan kursnamn: grå');
  assert.ok(!/sidan kan stängas/.test(JSON.stringify(U.byggVy(null, 'ingen', null, { u }))), '"sidan kan stängas" bara när bygget körs (BESLUT 2026-12-09)');
  assert.strictEqual(U.byggVy({ status: 'kör', kapitel: ['2.4'], steg: {} }, 'kor', null, { u }).titel, 'Avsnitt 2.4 byggs');
  assert.ok(!/\b(jag|mig)\b/i.test(JSON.stringify(U.byggVy(kor, 'kor', { poster: [{ typ: 'kapitel', nr: '4' }] }, { u }))), 'opersonlig ton');
});

test('kort 6.6/07: Bygg om ett kapitel, en knapp som fäller ut valet (BESLUT 2026-12-22)', () => {
  const P = 'https://claude.ai/artifact/p', u = { minuter: 5 };
  const alla = { status: 'klar', portal: P, sammanfattning: 'Grunden är byggd.', delar: { kapitel_lista: [{ nr: '1', klar: true }, { nr: '2', klar: true }], tentor: [6, 6] } };
  const texter = (c) => (c || []).map((x) => x.text), val = (v) => ((v.gor || {}).val || []).map((x) => x.text);
  const knapp = (v) => val(v).indexOf('Bygg om ett kapitel') >= 0;
  // klar: knappen står under Öppna kursen, märkena visar bara läget
  let v = U.byggVy(alla, 'klar', null, { u });
  assert.deepStrictEqual([v.titel, texter(v.chips), v.gor.rubrik, val(v)], ['Alla 2 kapitel är byggda', ['Tentor 6 av 6'], 'Nästa steg', ['Öppna kursen', 'Bygg om ett kapitel']]);
  assert.deepStrictEqual(v.marken, [{ nr: '1', lage: 'klar' }, { nr: '2', lage: 'klar' }]);
  // med obyggda kapitel står Bygg kapitel N före
  const halv = Object.assign({}, alla, { delar: { kapitel_lista: [{ nr: '1', klar: true }, { nr: '2', klar: false }] } });
  assert.deepStrictEqual(val(U.byggVy(halv, 'klar', null, { u })), ['Öppna kursen', 'Bygg kapitel 2', 'Bygg om ett kapitel']);
  const inget = Object.assign({}, alla, { delar: { kapitel_lista: [{ nr: '1', klar: false }] } });
  assert.ok(!knapp(U.byggVy(inget, 'klar', null, { u })), 'inget byggt: inget att bygga om');
  // inte medan ett bygge pågår, står på tur eller har stannat (där är Fortsätt bygget huvudknappen)
  const kor = Object.assign({}, halv, { status: 'kör', kapitel: ['2'], steg: {} });
  assert.ok(!knapp(U.byggVy(kor, 'kor', null, { u })));
  assert.ok(!knapp(U.byggVy(Object.assign({}, kor, { status: 'startar' }), 'startar', null, { u })));
  assert.ok(!knapp(U.byggVy(Object.assign({}, alla, { ko_portal: [{ typ: 'kapitel', nr: '2' }] }), 'vantar', null, { u })));
  assert.ok(!knapp(U.byggVy(Object.assign({}, kor, { status: 'fel' }), 'fel', null, { u })));
  assert.ok(!knapp(U.byggVy(kor, 'tyst', null, { u, nu: Date.now() })));
  // inte när bygget inte går att starta
  assert.ok(!knapp(U.byggVy(alla, 'klar', null, { u, pakopplat: false })));
  assert.ok(!knapp(U.byggVy(alla, 'klar', null, { u, kanBygga: false })));
  // utfällt utan val: bara byggda kapitel, Bygg om är grå
  v = U.byggVy(halv, 'klar', null, { u, omBygg: '' });
  assert.deepStrictEqual([v.gor.rubrik, v.gor.omval], ['Bygg om ett kapitel', [{ nr: '1', vald: false }]]);
  assert.deepStrictEqual(v.gor.val.map((x) => [x.vad, x.stil, x.text, x.kapitel, x.av, x.avbryt]), [['bygg', 'prim', 'Bygg om', undefined, true, 'Avbryt']]);
  // valt kapitel: knappen säger vilket, Nu är oförändrat
  v = U.byggVy(alla, 'klar', null, { u, omBygg: '1' });
  assert.deepStrictEqual([v.titel, v.gor.omval], ['Alla 2 kapitel är byggda', [{ nr: '1', vald: true }, { nr: '2', vald: false }]]);
  assert.deepStrictEqual(v.gor.val.map((x) => [x.text, x.kapitel, x.av, x.om]), [['Bygg om kapitel 1', ['1'], undefined, true]]);
  const vanlig = U.byggVy(halv, 'klar', null, { u }).gor.val[1];
  assert.deepStrictEqual(texter(v.gor.val[0].chips).slice(0, 2), texter(vanlig.chips), 'samma tid och kostnad som Bygg kapitel N');
  assert.deepStrictEqual(texter(v.gor.val[0].chips), ['ca 5 minuter', 'Claude-användning', 'framstegen ligger kvar']);
  assert.strictEqual(vanlig.om, undefined);
  // ett ombygge som stannat börjar om som ombygge, ett vanligt bygge gör det inte
  const stannat = Object.assign({}, alla, { status: 'fel', kapitel: ['1'], steg: {}, om: true });
  let sv = U.byggVy(stannat, 'fel', null, { u }).gor.val[0];
  assert.deepStrictEqual([sv.om, sv.kapitel, sv.chips[0].text], [true, ['1'], 'det gamla innehållet finns kvar']);
  sv = U.byggVy(Object.assign({}, stannat, { om: false }), 'fel', null, { u }).gor.val[0];
  assert.deepStrictEqual([sv.om, sv.chips[0].text], [undefined, 'det som är gjort sparas']);
  // ett val som inte gäller: okänt eller obyggt kapitel är inte valt, och startat eller urkopplat bygge fäller ihop
  assert.strictEqual(U.byggVy(alla, 'klar', null, { u, omBygg: '7' }).gor.val[0].av, true);
  assert.strictEqual(U.byggVy(halv, 'klar', null, { u, omBygg: '2' }).gor.val[0].av, true);
  assert.strictEqual(U.byggVy(Object.assign({}, kor, { status: 'startar' }), 'startar', null, { u, omBygg: '1' }).gor, null);
  assert.strictEqual(U.byggVy(alla, 'klar', null, { u, omBygg: '1', pakopplat: false }).gor.omval, undefined);
  assert.ok(!/\b(jag|mig)\b/i.test(JSON.stringify(v)), 'opersonlig ton');
});

test('bygget: ett kapitel till tar lika lång tid som kursens förra bygge, när det är mätt (BESLUT 2026-12-22)', () => {
  const k = { filer: { bok: [{ namn: 'k.pdf' }] }, installningar: { videosok: true } }, b = (min, status) => ({ status: status || 'klar', startad: '2026-12-19T13:09:00Z', uppdaterad: new Date(Date.parse('2026-12-19T13:09:00Z') + min * 60000).toISOString() });
  assert.strictEqual(U.tidText(U.uppskattning(k, true, b(15)).minuter), 'ca 15 minuter');
  assert.strictEqual(U.uppskattning(k, true, b(2)).minuter, 5, 'aldrig under formeln');
  assert.strictEqual(U.uppskattning(k, true, b(600)).minuter, 5, 'orimlig tid räknas inte');
  assert.strictEqual(U.uppskattning(k, true, b(15, 'fel')).minuter, 5, 'ett bygge som stannat är inget mått');
  assert.strictEqual(U.uppskattning(k, true, { status: 'klar' }).minuter, 5);
  assert.strictEqual(U.uppskattning(k, false, b(15)).minuter, 5, 'första bygget: bara formeln');
});

// Ta bort kurs (kort 6.6/04, BESLUT 2026-12-09 frågorna 7–10)
const radText = (r) => r.map((x) => x.chip || x.text).join('');
test('taBortRad: en rad om vad som tas bort, chip för filerna, portalen finns kvar', () => {
  const tom = { namn: '', filer: {}, lankar: {}, hoppat: {}, besokt: {}, installningar: { figur: 'platta', ledtrad: true, plan: true } };
  assert.deepStrictEqual(U.taBortRad(tom, null), [], 'tom kurs: inget mer än rubriken');
  assert.deepStrictEqual(U.taBortRad(Object.assign({}, tom, { namn: 'Analys' }), null), [], 'bara ett namn: står redan i rubriken');
  const fil = (id, mb, extra) => Object.assign({ id, namn: id + '.pdf', storlek: mb * 1048576 }, extra || {});
  const full = Object.assign({}, tom, { namn: 'Analys', tentadatum: '2027-01-14',
    filer: { tentor: [fil('a', 10), fil('b', 11)], bok: [fil('c', 10, { delAv: 'd1' }), fil('d', 10, { delAv: 'd1' })] } });
  const r = U.taBortRad(full, { status: 'klar', portal: 'https://claude.ai/artifact/x' });
  assert.deepStrictEqual(r.filter((x) => x.chip).map((x) => x.chip), ['3 filer · 41,0 MB'], 'en delad PDF räknas som en fil, storleken är alla delar');
  assert.strictEqual(radText(r), 'Svaren, 3 filer · 41,0 MB och byggets mellanresultat tas bort. Portalen finns kvar i Claude.');
  assert.strictEqual(radText(U.taBortRad(Object.assign({}, full, { filer: {} }), null)), 'Svaren tas bort.');
  assert.strictEqual(radText(U.taBortRad(Object.assign({}, tom, { namn: 'X', filer: { ovrigt: [fil('e', 1)] } }), null)), 'Svaren och 1 fil · 1,0 MB tas bort.', 'en fil: singular');
  assert.strictEqual(radText(U.taBortRad(tom, { status: 'fel' })), 'Byggets mellanresultat tas bort.', 'bygge utan portal');
  assert.ok(!/\b(jag|mig)\b/i.test(radText(r)), 'opersonlig ton');
});

test('byggPagar: startar, kör och väntar spärrar borttagningen', () => {
  const nu = Date.parse('2026-12-10T12:00:00Z'), t = '2026-12-10T11:59:00Z';
  assert.strictEqual(U.byggPagar(null, nu), false);
  assert.strictEqual(U.byggPagar({ status: 'startar', startad: t }, nu), true);
  assert.strictEqual(U.byggPagar({ status: 'kör', uppdaterad: t }, nu), true);
  assert.strictEqual(U.byggPagar({ status: 'klar', ko_portal: ['3'] }, nu), true, 'väntar på portalens kö');
  assert.strictEqual(U.byggPagar({ status: 'klar' }, nu), false);
  assert.strictEqual(U.byggPagar({ status: 'fel' }, nu), false);
  assert.strictEqual(U.byggPagar({ status: 'kör', uppdaterad: '2026-12-10T10:00:00Z' }, nu), false, 'tyst sedan länge: spärrar inte');
});

test('attRadera: bara märken äldre än RADERA_EFTER raderas vid laddning (andra flikar)', () => {
  assert.strictEqual(U.RADERA_EFTER, 5 * 60000); // Adam 2026-12-10 (före: 10 min)
  const nu = Date.parse('2026-12-10T12:00:00Z');
  const k = { gammal: { borttagen: '2026-12-10T11:40:00Z' }, grans: { borttagen: '2026-12-10T11:55:00Z' }, sex: { borttagen: '2026-12-10T11:54:00Z' }, farsk: { borttagen: '2026-12-10T11:56:00Z' }, vanlig: { namn: 'A' }, trasig: { borttagen: 'x' } };
  assert.deepStrictEqual(U.attRadera(k, nu), ['gammal', 'grans', 'sex', 'trasig'], 'ett märke som inte går att läsa räknas som gammalt');
  assert.deepStrictEqual(U.attRadera({}, nu), []);
});

test('kortLage: kurskortets etikett, samma ord som Visa bygget och inte grön när senaste bygget stannat (kort premium-13dec/02)', () => {
  const nu = Date.parse('2026-12-10T12:00:00Z'), t = '2026-12-10T11:59:00Z', gammal = '2026-12-10T10:00:00Z', P = 'https://p';
  const namnOchBok = { namn: 'X', filer: { bok: [{ id: 'b', namn: 'bok.pdf', storlek: 1 }] } };
  assert.deepStrictEqual(U.kortLage({ namn: '' }, null, nu), ['upp', 'Uppstart']);
  assert.deepStrictEqual(U.kortLage(namnOchBok, null, nu), ['redo', 'Redo att bygga']);
  assert.deepStrictEqual(U.kortLage(namnOchBok, { status: 'kör', uppdaterad: t }, nu), ['redo', 'Bygger …']);
  assert.deepStrictEqual(U.kortLage(namnOchBok, { status: 'klar', portal: P }, nu), ['byggd', 'Byggd']);
  assert.deepStrictEqual(U.kortLage(namnOchBok, { status: 'fel', portal: P }, nu), ['stopp', 'Byggd, senaste bygget stannade']);
  assert.deepStrictEqual(U.kortLage(namnOchBok, { status: 'kör', uppdaterad: gammal, portal: P }, nu), ['stopp', 'Byggd, inget hörts från bygget'], 'tyst med portal: inte grön');
  assert.deepStrictEqual(U.kortLage(namnOchBok, { status: 'fel' }, nu), ['stopp', 'Bygget stannade']);
  assert.deepStrictEqual(U.kortLage(namnOchBok, { status: 'kör', uppdaterad: gammal }, nu), ['stopp', 'Inget hörts från bygget']);
  assert.deepStrictEqual(U.kortLage(namnOchBok, { status: 'kör', uppdaterad: gammal }, nu, nu - 60000), ['redo', 'Bygger …'], 'sett nyss: kör');
  assert.deepStrictEqual(U.kortLage(namnOchBok, { status: 'klar', portal: P, ko_portal: ['2'] }, nu), ['redo', 'Bygger …'], 'väntar på portalens kö: före Byggd');
  assert.deepStrictEqual(U.kortLage(namnOchBok, { status: 'kör', uppdaterad: t, portal: P }, nu), ['redo', 'Bygger …'], 'bygger med portal: före Byggd');
  // samma ord som Visa bygget: titeln där säger "stannade" respektive "Inget hörts från bygget"
  assert.match(U.byggVy({ status: 'fel', portal: P }, 'fel', null, { u: U.uppskattning({}) }).titel, /stannade/);
  assert.match(U.byggVy({ status: 'kör', uppdaterad: gammal, portal: P }, 'tyst', null, { nu, u: U.uppskattning({}) }).titel, /^Inget hörts från bygget/);
});

test('pdf-lib laddas med kontrollsumma (säkerhet, fynd 7)', () => {
  const fs = require('fs'), path = require('path');
  const app = fs.readFileSync(path.join(__dirname, '..', 'uppstart', 'app.js'), 'utf8');
  const fil = fs.readFileSync(require.resolve('pdf-lib/dist/pdf-lib.min.js'));
  const summa = 'sha512-' + require('crypto').createHash('sha512').update(fil).digest('base64');
  assert.ok(app.includes("s.integrity = '" + summa + "'") && app.includes("s.crossOrigin = 'anonymous'"));
});
