// node --test tests/*.test.js — uppstartens logik
const test = require('node:test');
const assert = require('node:assert');
const U = require('../uppstart/logik.js');

test('stegen i beslutad ordning, bara kursen kan inte hoppas över', () => {
  assert.deepStrictEqual(U.STEG.map((s) => s.id), ['kurs', 'tentor', 'bok', 'videor', 'kursplan', 'schema', 'info', 'val', 'klart']);
  assert.ok(U.STEG.filter((s) => !['kurs', 'val', 'klart'].includes(s.id)).every((s) => s.skip.length > 10), 'varje valfritt steg säger vad som händer');
  assert.match(U.STEG[1].skip, /Tentakärna/);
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
  assert.match(sm.find((x) => x.id === 'kursplan').foljd, /Avgränsningen/);
  assert.strictEqual(sm.find((x) => x.id === 'tentor').foljd, '');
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

test('id, datum och nedräkning', () => {
  assert.strictEqual(U.nyttId('Linjär algebra II', 'ab12c'), 'linjar-algebra-ii-ab12c');
  assert.strictEqual(U.nyttId('', 'x'), 'kurs-x');
  assert.ok(U.giltigtDatum('2027-03-15')); assert.ok(!U.giltigtDatum('15/3'));
  assert.strictEqual(U.dagarKvar('2027-03-15', '2027-03-01'), 14);
  assert.strictEqual(U.dagarKvar(null, '2027-03-01'), null);
});

test('inklistrad text och övrigt material räknas', () => {
  assert.strictEqual(U.lage({ text: { kursplan: 'Lärandemål …' } }, 'kursplan'), 'klart');
  assert.strictEqual(U.lage({ text: { kursplan: '   ' } }, 'kursplan'), 'tomt');
  assert.strictEqual(U.lage({ text: { info: 'Tentan äger rum …' } }, 'info'), 'klart');
  assert.strictEqual(U.lage({ filer: { ovrigt: [{ id: 'x' }] } }, 'info'), 'klart');
  assert.deepStrictEqual(U.GRUPPER.map((g) => g[0]), ['tentor', 'bok', 'lektioner', 'kursplan', 'schema', 'info', 'ovrigt']);
  assert.match(U.STEG.find((s) => s.id === 'info').titel, /övrigt material/);
});

test('bygget: uppskattad tid och läge', () => {
  const u = U.uppskattning({ filer: { bok: [{ namn: 'k.pdf' }], tentor: [{ namn: '2024-01-05.pdf' }, { namn: '2024-01-05losn.pdf' }, { namn: '2024-03-11.pdf' }], lektioner: [{ namn: 'arbetsblad_1.pdf' }, { namn: 'arbetsblad_1_losningar.pdf' }, { namn: 'R3 (2).pdf' }] } });
  assert.deepStrictEqual(u, { minuter: 8 + 20 + 10 + 4, tentor: 2, blad: 2, bok: true });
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
